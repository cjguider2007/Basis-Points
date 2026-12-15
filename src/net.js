/* Basis Points online layer: sign-in, lobby, live turns, timers, stats.
   The game engine (engine.js, politics.js, ui.js) runs in every browser. One shared
   public state lives in games/{id}; sealed moves sit in games/{id}/moves until both
   players have moved; secret goals sit in games/{id}/secrets until the game ends. */
(function(){
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyCxqn_SqriRtaljrpAd-yWO_NeprDePRkk",
  authDomain: "basis-points.firebaseapp.com",
  projectId: "basis-points",
  storageBucket: "basis-points.firebasestorage.app",
  messagingSenderId: "821864032919",
  appId: "1:821864032919:web:36853b7102bec6711b97d2"
};
const TURN_MS = 5*60*1000, GRACE_MS = 3000;
const ROLE_NAME = {fiscal:'Treasury', cb:'Central bank'};
const PROFILE_NAME = {emerging:'Small emerging', mid:'Mid-size advanced', large:'Large reserve currency'};

/* ---------- backends ---------- */
function firebaseBackend(){
  const F = window.FBSDK, app = F.initializeApp(FIREBASE_CONFIG), auth = F.getAuth(app), db = F.getFirestore(app);
  const gref = id => F.doc(db,'games',id);
  return {
    kind:'firebase',
    onUser(cb){ F.getRedirectResult(auth).catch(()=>{}); F.onAuthStateChanged(auth, u => cb(u ? {uid:u.uid, name:u.displayName||'Player'} : null)); },
    async signIn(){ const p=new F.GoogleAuthProvider(); try { await F.signInWithPopup(auth,p); } catch(e){ if (/popup/.test(e.code||'')) await F.signInWithRedirect(auth,p); else throw e; } },
    signOut(){ return F.signOut(auth); },
    async deleteAccount(){ const u=auth.currentUser; try { await F.deleteUser(u); } catch(e){ if ((e.code||'').includes('requires-recent-login')){ await F.reauthenticateWithPopup(u, new F.GoogleAuthProvider()); await F.deleteUser(u); } else throw e; } },
    async createGame(id, data){ await F.setDoc(gref(id), data); },
    async findLobby(code){ const s=await F.getDocs(F.query(F.collection(db,'games'), F.where('code','==',code), F.where('status','==','lobby'), F.limit(1))); return s.empty?null:{id:s.docs[0].id, data:s.docs[0].data()}; },
    async getGame(id){ const s=await F.getDoc(gref(id)); return s.exists()?s.data():null; },
    watchGame(id, cb){ return F.onSnapshot(gref(id), s=>cb(s.exists()?s.data():null), e=>console.warn('watch',e)); },
    updateGame(id, fields){ return F.updateDoc(gref(id), fields); },
    async publish(id, expectVer, fields){
      return F.runTransaction(db, async tx => { const s=await tx.get(gref(id)); if ((s.data().ver||0)!==expectVer) throw new Error('stale'); tx.update(gref(id), fields); });
    },
    async createMove(id, mid, obj){ await F.setDoc(F.doc(db,'games',id,'moves',mid), obj); }, // rules allow create only, so a second writer is refused
    async getMove(id, mid){ try { const s=await F.getDoc(F.doc(db,'games',id,'moves',mid)); return s.exists()?s.data():null; } catch(e){ return null; } },
    async setSecret(id, uid, obj){ await F.setDoc(F.doc(db,'games',id,'secrets',uid), obj); },
    async getSecret(id, uid){ try { const s=await F.getDoc(F.doc(db,'games',id,'secrets',uid)); return s.exists()?s.data():null; } catch(e){ return null; } },
    async saveResult(uid, gid, rec, name){
      const ur=F.doc(db,'users',uid), gr=F.doc(db,'users',uid,'games',gid);
      await F.runTransaction(db, async tx => {
        const g=await tx.get(gr); if (g.exists()) return;
        const u=await tx.get(ur); const st=u.exists()?u.data():{};
        tx.set(ur, bumpStats(st, rec, name)); tx.set(gr, rec);
      });
    },
    async getStats(uid){ const s=await F.getDoc(F.doc(db,'users',uid)); return s.exists()?s.data():null; },
    async myGames(uid){ const s=await F.getDocs(F.collection(db,'users',uid,'games')); return s.docs.map(d=>({id:d.id, ...d.data()})).sort((a,b)=>b.at-a.at); },
    async saveBoard(id, e){ const r=F.doc(db,'leaderboard',id); await F.runTransaction(db, async tx => { const s=await tx.get(r); if (s.exists() && s.data().quarters>=e.quarters) return; tx.set(r, e); }); },
    async getBoard(diff){ const s=await F.getDocs(F.query(F.collection(db,'leaderboard'), F.where('diff','==',diff))); return s.docs.map(d=>d.data()); },
    async deleteData(uid){ for (const d of ['easy','normal','hard']) for (const m of ['solo','duo']) { try { await F.deleteDoc(F.doc(db,'leaderboard',`${uid}_${d}_${m}`)); } catch(e){} }
      const s=await F.getDocs(F.collection(db,'users',uid,'games')); for (const d of s.docs) await F.deleteDoc(d.ref); await F.deleteDoc(F.doc(db,'users',uid)); }
  };
}
// Test backend: a tiny local server holds the data; this mimics the Firestore rules so two tabs can play.
function mockBackend(user){
  const api=async(op,body)=>{ const r=await fetch('/api/'+op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}); const j=await r.json(); if (r.status===409) throw new Error('exists'); if (r.status!==200) throw new Error('http '+r.status); return j.v; };
  const get=k=>api('get',{k});
  const canReadMove=async(id,mid,m)=>{ const gm=await get('games/'+id), q=mid.split('_')[0]; return m.by===user.uid || gm.status==='ended' || (!!(await get(`games/${id}/moves/${q}_fiscal`)) && !!(await get(`games/${id}/moves/${q}_cb`))); };
  return {
    kind:'mock',
    onUser(cb){ setTimeout(()=>cb(user),0); }, async signIn(){}, async signOut(){}, async deleteAccount(){},
    async createGame(id,data){ await api('create',{k:'games/'+id, v:data}); },
    async findLobby(code){ const l=await api('list',{prefix:'games/'}); const f=l.find(x=>x.k.split('/').length===2 && x.v.code===code && x.v.status==='lobby'); return f?{id:f.k.split('/')[1], data:f.v}:null; },
    async getGame(id){ return get('games/'+id); },
    watchGame(id,cb){ let last='', on=true; const poll=async()=>{ if(!on) return; try { const v=await get('games/'+id); const s=JSON.stringify(v); if (s!==last){ last=s; cb(v); } } catch(e){} setTimeout(poll, 250); }; poll(); return ()=>{ on=false; }; },
    async updateGame(id,f){ const d=await get('games/'+id); if (!d.uids.includes(user.uid) && !(d.status==='lobby'&&d.uids.length<2)) throw new Error('denied'); await api('patch',{k:'games/'+id, f}); },
    async publish(id,ver,f){ try { await api('cas',{k:'games/'+id, ver, f}); } catch(e){ throw new Error('stale'); } },
    async createMove(id,mid,obj){ const d=await get('games/'+id), role=mid.split('_')[1]; if (d.roles[user.uid]!==role && Date.now()<=d.deadline) throw new Error('denied'); await api('create',{k:`games/${id}/moves/${mid}`, v:obj}); },
    async getMove(id,mid){ const m=await get(`games/${id}/moves/${mid}`); if (!m || !(await canReadMove(id,mid,m))) return null; return m; },
    async setSecret(id,uid,obj){ if (uid!==user.uid) throw new Error('denied'); await api('create',{k:`games/${id}/secrets/${uid}`, v:obj}); },
    async getSecret(id,uid){ const s=await get(`games/${id}/secrets/${uid}`); if (!s) return null; if (uid!==user.uid && (await get('games/'+id)).status!=='ended') return null; return s; },
    async saveResult(uid,gid,rec,name){ try { await api('create',{k:`users/${uid}/games/${gid}`, v:rec}); } catch(e){ return; } await api('put',{k:'users/'+uid, v:bumpStats((await get('users/'+uid))||{}, rec, name)}); },
    async getStats(uid){ return get('users/'+uid); },
    async myGames(uid){ const l=await api('list',{prefix:`users/${uid}/games/`}); return l.map(x=>({id:x.k.split('/').pop(), ...x.v})).sort((a,b)=>b.at-a.at); },
    async saveBoard(id,e){ const o=await get('leaderboard/'+id); if (o && o.quarters>=e.quarters) return; await api('put',{k:'leaderboard/'+id, v:e}); },
    async getBoard(diff){ const l=await api('list',{prefix:'leaderboard/'}); return l.map(x=>x.v).filter(v=>v.diff===diff); },
    async deleteData(uid){ const l=(await api('list',{prefix:`users/${uid}`})).concat(await api('list',{prefix:`leaderboard/${uid}_`})); for (const x of l) await api('del',{k:x.k}); }
  };
}
function bumpStats(st, rec, name){
  if (rec.endless) return {...st, name, played:(st.played||0)+1, bestEndless:Math.max(st.bestEndless||0, rec.quarters), byRole:st.byRole||{}, wins:st.wins||0, best:st.best??null, updated:rec.at};
  const by = {...(st.byRole||{})}; const r = {...(by[rec.role]||{played:0,wins:0})}; r.played++; if (rec.won) r.wins++; by[rec.role]=r;
  return {name, played:(st.played||0)+1, wins:(st.wins||0)+(rec.won?1:0), best:Math.max(st.best??-1e9, rec.total), byRole:by, updated:rec.at};
}

/* ---------- state ---------- */
const params = new URLSearchParams(location.search);
const mockUser = params.get('mockuser');
const B = mockUser ? mockBackend({uid:mockUser, name:mockUser[0].toUpperCase()+mockUser.slice(1)}) : firebaseBackend();
let solo=false, me=null, gid=null, gdoc=null, unwatch=null, localVer=-1, myAgenda=null, endReady=false, saved=false, busy=false, notice='', lobbyMsg='', stats=null, history=null;
const P = () => window.BP;
const $ = s => document.querySelector(s);
const esc = s => P().esc(s);
const role = () => solo ? (G().mode==='soloF'?'fiscal':'cb') : gdoc && me ? gdoc.roles[me.uid] : null;
const other = () => gdoc ? gdoc.uids.find(u=>u!==me.uid) : null;
const setG = g => { P().G = g; };
const G = () => P().G;
const render = () => P().render();

function randomCode(){ const A='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const a=crypto.getRandomValues(new Uint32Array(6)); return Array.from(a, x=>A[x%A.length]).join(''); }
function randomId(){ const a=crypto.getRandomValues(new Uint32Array(4)); return Array.from(a, x=>x.toString(36)).join('').slice(0,20); }
const cryptoPick = arr => arr[crypto.getRandomValues(new Uint32Array(1))[0] % arr.length];

function publicState(){
  const S = {...G()};
  for (const k of ['agenda','fromStats','rq','whipDraft']) delete S[k];
  return JSON.stringify(S);
}
function adopt(state){ // replace local G with the shared state, keeping my secret goal
  const g = JSON.parse(state); g.agenda = {}; if (myAgenda) g.agenda[role()] = myAgenda; return g;
}

/* ---------- lobby actions ---------- */
async function createGame(){
  const rl=$('#o-role').value, pr=$('#o-pr').value, df=$('#o-df').value, kind=$('#o-kind').value;
  if (kind.startsWith('chain')){ lobbyMsg='Campaign mode is solo only for now. Pick a single scenario to play it with a friend.'; return showLobby(); }
  const myRole = rl==='random' ? cryptoPick(['fiscal','cb']) : rl;
  const id=randomId(), code=randomCode();
  await B.createGame(id, {code, status:'lobby', hostUid:me.uid, uids:[me.uid], roles:{[me.uid]:myRole}, names:{[me.uid]:me.name}, profile:pr, diff:df, kind, ver:0, q:0, state:'', fiscalLockedQ:0, budget:'', deadline:0, created:Date.now()});
  openGame(id);
}
function startSolo(opt){
  const BP=P(), o = opt || {role:$('#o-role').value, profile:$('#o-pr').value, diff:$('#o-df').value, kind:$('#o-kind').value};
  const r = o.role==='random' ? cryptoPick(['fiscal','cb']) : o.role, md = r==='fiscal'?'soloF':'soloC';
  let kind=o.kind; if (kind==='chain-new'){ try { localStorage.removeItem(chainKey()); } catch(e){} kind='chain'; }
  solo=true; endReady=false; saved=false; notice='';
  setG({seed: crypto.getRandomValues(new Uint32Array(1))[0]||1});
  const g = BP.setupGame({mode:md, profile:o.profile, diff:o.diff, kind, seed:G().seed, chainProg: kind==='chain' ? BP.chainProgress() : null});
  g.soloId=randomId();
  g.agenda = {fiscal:cryptoPick(BP.AGENDAS.fiscal).id, cb:cryptoPick(BP.AGENDAS.cb).id};
  g.news[0].s += ` You run the ${ROLE_NAME[r]}; an AI runs the ${ROLE_NAME[r==='fiscal'?'cb':'fiscal']}. No clock in solo games.`;
  g.phase = md==='soloC'?'agenda-cb':'agenda-fiscal';
  render();
}
const chainKey = () => 'bp_chain_'+(me?me.uid:'x');
function resumeSolo(){ try { const g=JSON.parse(localStorage.getItem('bp_solo_'+me.uid)); if (!g) return; solo=true; endReady=false; saved=false; setG(g); render(); } catch(e){} }
const soloSaved = () => { try { return !!localStorage.getItem('bp_solo_'+me.uid); } catch(e){ return false; } };
async function joinGame(code){
  code=(code||'').trim().toUpperCase(); if (!code){ lobbyMsg='Type the 6-letter code your friend sent.'; return showLobby(); }
  const f=await B.findLobby(code);
  if (!f){ lobbyMsg=`No open game with code ${code}. Check the code, or ask your friend for a new one.`; return showLobby(); }
  if (f.data.uids.includes(me.uid)) return openGame(f.id);
  const theirRole=Object.values(f.data.roles)[0], mine = theirRole==='fiscal'?'cb':'fiscal';
  await B.updateGame(f.id, {uids:[...f.data.uids, me.uid], roles:{...f.data.roles, [me.uid]:mine}, names:{...f.data.names, [me.uid]:me.name}});
  openGame(f.id);
}
function openGame(id){
  if (unwatch) unwatch(); gid=id; gdoc=null; localVer=-1; myAgenda=null; endReady=false; saved=false; notice='';
  try { localStorage.setItem('bp_game', id); } catch(e){}
  history_replace(id);
  setG({phase:'o-loading'}); render();
  unwatch = B.watchGame(id, onGame);
}
function history_replace(id){ try { const u=new URL(location.href); u.searchParams.delete('join'); if (id) u.searchParams.set('g',id); else u.searchParams.delete('g'); window.history.replaceState(null,'',u); } catch(e){} }
async function cancelGame(){ if (gdoc && gdoc.status==='lobby') await B.updateGame(gid,{status:'cancelled'}); toLobby(); }

/* ---------- game start ---------- */
async function startAsHost(){
  const BP=P(), d=gdoc;
  setG({seed: crypto.getRandomValues(new Uint32Array(1))[0]||1});
  const g = BP.setupGame({mode:'duo', profile:d.profile, diff:d.diff, kind:d.kind||'standard', seed:G().seed});
  g.online=true;
  const fN=d.names[d.uids.find(u=>d.roles[u]==='fiscal')], cN=d.names[d.uids.find(u=>d.roles[u]==='cb')];
  g.news[0].s = `${fN} runs the Treasury; ${cN} runs the central bank. ` + g.news[0].s + ' Each turn has a 5-minute clock.';
  try { await B.publish(gid, 0, {state:publicState(), ver:1, q:1, phase:'front', status:'playing', fiscalLockedQ:0, budget:'', deadline:Date.now()+TURN_MS}); } catch(e){ /* the other tab started it */ }
}
async function ensureAgenda(){
  if (myAgenda) return;
  const s = await B.getSecret(gid, me.uid);
  if (s) { myAgenda=s.agenda; return; }
  const a = cryptoPick(P().AGENDAS[role()]).id;
  try { await B.setSecret(gid, me.uid, {agenda:a, role:role()}); myAgenda=a; } catch(e){ const s2=await B.getSecret(gid, me.uid); myAgenda=s2&&s2.agenda; }
}

/* ---------- live updates ---------- */
async function onGame(d){
  if (!d){ lobbyMsg='That game no longer exists.'; return toLobby(); }
  gdoc=d;
  if (!d.uids.includes(me.uid)){ lobbyMsg='You are not a player in that game.'; return toLobby(); }
  if (d.status==='cancelled'){ lobbyMsg='The game was cancelled.'; return toLobby(); }
  if (d.status==='lobby'){
    if (d.uids.length===2 && d.hostUid===me.uid) { startAsHost(); }
    setG({phase:'o-waitjoin'}); return render();
  }
  if (!d.state) return;
  await ensureAgenda();
  if (d.ver > localVer){
    const prevPhase = G() && G().phase, wasMyTurn = prevPhase==='cb' || prevPhase==='fiscal' || prevPhase==='budget';
    const first = localVer<0; localVer=d.ver;
    const g = adopt(d.state); setG(g);
    if (d.status==='ended'){ g.phase='end'; await loadEnd(); return render(); }
    if (first) g.phase = await rejoinPhase(g);
    else if (wasMyTurn && role()==='cb') notice='Time ran out, so the acting staff held the rate where it was.';
    applyLock();
    return render();
  }
  if (G() && G().phase==='extend'){ if (gdoc.uids.every(u=>gdoc[`ext_${u}`]!=null)) decideExtend(false); return render(); }
  if (applyLock()) render(); else updTimer();
}
async function rejoinPhase(g){
  let seen=false; try { seen = localStorage.getItem('bp_seen_'+gid)==='1'; } catch(e){}
  if (g.qn===1 && !seen) return 'agenda-'+role();
  if (role()==='fiscal' && gdoc.fiscalLockedQ===g.qn) return 'wait';
  return g.phase;
}
function applyLock(){ // central bank: the Treasury has moved, so open the desk
  const g=G(); if (!g || role()!=='cb' || g.phase!=='front' || gdoc.fiscalLockedQ!==g.qn) return false;
  if (gdoc.budget){ const b=JSON.parse(gdoc.budget); Object.assign(g, b); g.phase='budget'; } else g.phase='cb';
  return true;
}

/* ---------- moves ---------- */
function fiscalPatch(){
  const g=G(); return JSON.stringify({fiscalMove:g.fiscalMove, choice:g.choice, whip:g.whip, iss:g.iss, pend:(g.pend||{}).fiscal||null, emPkg:!!g.emPkg, passShare:g.passShare??null, passApplied:!!g.passApplied, budgetNews:g.budgetNews||null, oppAction:g.oppAction||null, oppBloc:g.oppBloc||null, seed:g.seed, pol:g.pol});
}
async function fiscalDone(){
  const g=G();
  if (role()==='cb'){ g.phase='cb'; return render(); } // from the public budget page
  if (busy) return; busy=true;
  try {
    await B.createMove(gid, `${g.qn}_fiscal`, {by:me.uid, role:'fiscal', q:g.qn, data:fiscalPatch(), at:Date.now()});
    const pub = (P().isBudget() || g.emPkg) ? JSON.stringify({fiscalMove:g.fiscalMove, budgetNews:g.budgetNews, emPkg:!!g.emPkg, passShare:g.passShare??null}) : '';
    await B.updateGame(gid, {fiscalLockedQ:g.qn, budget:pub, deadline:Date.now()+TURN_MS});
    g.phase='wait';
  } catch(e){ notice='Your move could not be sent (the clock may have run out). '; console.warn(e); }
  busy=false; render();
}
async function cbDone(i){
  const g=G(); if (busy) return; busy=true;
  const cb={i, lolr:!!g.lolr, qe:g.qe||'hold', pend:(g.pend||{}).cb||null, breakPeg:!!g.breakPeg};
  try { await B.createMove(gid, `${g.qn}_cb`, {by:me.uid, role:'cb', q:g.qn, data:JSON.stringify(cb), at:Date.now()}); }
  catch(e){ busy=false; notice='Your decision could not be sent; the clock had run out.'; return render(); }
  await resolveQuarter(cb); busy=false;
}
async function resolveQuarter(cb){
  const d=gdoc, q=JSON.parse(d.state).qn;
  const fm = await B.getMove(gid, `${q}_fiscal`);
  if (!fm){ notice='Waiting for the Treasury move to arrive…'; setTimeout(()=>resolveQuarter(cb), 1500); return; }
  const f=JSON.parse(fm.data), g=adopt(d.state);
  Object.assign(g, {fiscalMove:f.fiscalMove, choice:f.choice, whip:f.whip, iss:f.iss, emPkg:f.emPkg, passShare:f.passShare, passApplied:f.passApplied, budgetNews:f.budgetNews, oppAction:f.oppAction, oppBloc:f.oppBloc, seed:f.seed, pol:f.pol});
  g.pend={fiscal:f.pend, cb:cb.pend}; g.lolr=cb.lolr; g.qe=cb.qe; g.breakPeg=!!cb.breakPeg;
  setG(g);
  P().resolve({...g.fiscalMove, i:cb.i});   // runs the engine and renders the result
  const ng=G();
  try {
    await publishNow(d); return;
  } catch(e){ console.warn('publish', e); }
}
// defaults when the clock runs out
async function defaultFiscal(){
  const g=adopt(gdoc.state), r=P().last(g.E), c=P().CARDS[g.card];
  const patch={fiscalMove:{tax:r.tax, base:r.base, inv:r.inv}, choice:c.choice?(c.choice.aiPick||'b'):null, whip:g.pol.votePending?'for':null, iss:g.iss||'bal', pend:null, emPkg:false, passShare:1, passApplied:g.pol.inOffice, budgetNews:null, oppAction:null, oppBloc:null, seed:g.seed, pol:g.pol};
  try {
    await B.createMove(gid, `${g.qn}_fiscal`, {by:me.uid, role:'fiscal', q:g.qn, data:JSON.stringify(patch), at:Date.now(), auto:true});
    await B.updateGame(gid, {fiscalLockedQ:g.qn, budget:'', deadline:Date.now()+TURN_MS});
    notice='The Treasury ran out of time, so nothing changed on its side this quarter.';
  } catch(e){ /* the Treasury moved after all */ }
}
async function defaultCB(){
  const g=adopt(gdoc.state), r=P().last(g.E);
  const cb={i:g.peg&&g.peg.on?g.peg.anchor:r.i, lolr:false, qe:'hold', pend:null, breakPeg:false};
  try { await B.createMove(gid, `${g.qn}_cb`, {by:me.uid, role:'cb', q:g.qn, data:JSON.stringify(cb), at:Date.now(), auto:true}); }
  catch(e){ return; }
  notice='The central bank ran out of time, so the rate was held.';
  await resolveQuarter(cb);
}
let firing=false;
async function tick(){
  updTimer();
  if (!gdoc || gdoc.status!=='playing' || !gdoc.deadline || firing) return;
  if (Date.now() < gdoc.deadline + GRACE_MS) return;
  const q=gdoc.q; firing=true;
  try {
    if (gdoc.phase==='extend'){ await decideExtend(true); return; }
    if (gdoc.fiscalLockedQ!==q && role()==='cb') await defaultFiscal();
    else if (gdoc.fiscalLockedQ===q && role()==='fiscal') await defaultCB();
  } finally { firing=false; }
}
function timeLeft(){ if (!gdoc || gdoc.status!=='playing' || !gdoc.deadline) return null; return Math.max(0, gdoc.deadline-Date.now()); }
function updTimer(){
  const el=$('#o-timer'); if (!el) return; const t=timeLeft(); if (t==null){ el.textContent=''; return; }
  const s=Math.ceil(t/1000); el.textContent=`${turnLabel()} · ${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
  el.classList.toggle('low', s<=60);
}
function turnLabel(){ if (!gdoc) return ''; if (gdoc.phase==='extend') return 'Vote to continue'; const mine = (gdoc.fiscalLockedQ===gdoc.q) === (role()==='cb'); return mine ? 'Your turn' : `${ROLE_NAME[gdoc.fiscalLockedQ===gdoc.q?'cb':'fiscal']}'s turn`; }

/* ---------- end of game ---------- */
async function loadEnd(){
  const g=G(); const o=other();
  const s = await B.getSecret(gid, o);
  g.agenda = {[role()]:myAgenda}; if (s) g.agenda[s.role]=s.agenda;
  endReady = !!(g.agenda.fiscal && g.agenda.cb);
  if (!endReady){ setTimeout(async()=>{ await loadEnd(); render(); }, 2000); return; }
  if (!saved){ saved=true; saveStats(g).catch(e=>console.warn('stats',e)); }
}
async function saveStats(g){
  const BP=P(), t=BP.totals(g.E, g.played);
  if (g.endless){
    const rec={role:role(), endless:true, quarters:g.played, total:Math.round(t.inPlay*10)/10, won:false, tier:`Endless: ${g.played} quarters`, profile:g.profile, diff:g.diff, at:Date.now(), vs:solo?'AI':(gdoc.names[other()]||''), solo, state:publicState()};
    await B.saveResult(me.uid, solo?g.soloId:gid, rec, me.name);
    await B.saveBoard(`${me.uid}_${g.diff}_${solo?'solo':'duo'}`, {uid:me.uid, name:me.name, quarters:g.played, avg:Math.round((g.played?t.inPlay/g.played:0)*10)/10, diff:g.diff, mode:solo?'solo':'duo', role:role(), profile:g.profile, vs:rec.vs, at:rec.at});
    board[g.diff]=null; loadBoard(g.diff);
    return;
  }
  const a=BP.AGENDAS[role()].find(x=>x.id===g.agenda[role()]);
  const won = ['Golden Age','Steady Hands','Muddled Through'].includes(t.tier) && t.fails===0 && a.check(g.E,g);
  const rec = {role:role(), won, tier:t.tier, total:Math.round(t.total*10)/10, profile:g.profile, diff:g.diff, at:Date.now(), vs:solo?'AI':(gdoc.names[other()]||''), solo, goal:a.t, state:publicState()};
  await B.saveResult(me.uid, solo?g.soloId:gid, rec, me.name);
}

/* ---------- leaderboard ---------- */
const board={}, boardLoading={}; let boardDiff='normal';
async function loadBoard(diff){ if (boardLoading[diff]) return; boardLoading[diff]=true; try { const l=await B.getBoard(diff); board[diff]=l.sort((a,b)=>b.quarters-a.quarters||b.avg-a.avg).slice(0,10); } catch(e){ board[diff]=[]; console.warn(e); } boardLoading[diff]=false; if (['o-lobby','end'].includes(G()&&G().phase)) render(); }
function boardHtml(diff){
  const l=board[diff]; if (!l){ loadBoard(diff); return '<p class="note">Loading…</p>'; }
  if (!l.length) return '<p class="note">No runs yet on this difficulty.</p>';
  return `<ol class="board">${l.map(e=>`<li><b>${e.quarters}</b> quarters · ${esc(e.name)} ${e.mode==='duo'?`+ ${esc(e.vs||'')}`:'(solo)'} · avg ${P().f1(e.avg)}</li>`).join('')}</ol>`;
}
/* ---------- views ---------- */
function vSignin(){
  return `<section class="paper"><div class="mast"><span>Online edition</span><h1>Basis Points</h1><span>Two players, two screens</span></div>
  <div class="front one"><article class="lead"><h2>Run the economy with a friend, from anywhere</h2>
    <p>One of you runs the Treasury, the other the central bank. Each turn has a 5-minute clock. Sign in to play and keep your stats.</p>
    <label class="chk" for="o-age"><input type="checkbox" id="o-age"> I am 13 or older</label>
    <p class="err" id="o-err">${esc(lobbyMsg)}</p>
    <p><button id="o-signin">Sign in with Google</button></p>
    <details><summary>Privacy</summary><p class="note">Basis Points uses Google sign-in so your stats follow you across devices. It saves your display name, your game results and replays, and your season ranking. Leaderboards show your display name, wins and best score. Nothing is sold, there are no ads, and nothing outside the game is collected. You can delete your stats and account at any time from the menu.</p></details>
    <p class="note">Want the pass-the-device version instead? <a href="local.html">Play on one screen</a>.</p></article></div></section>`;
}
function vLobby(){
  const BP=P(); let resume='';
  const pj = params.get('join')||'';
  const st = stats ? `<p>Played <b>${stats.played}</b> · won <b>${stats.wins}</b> (${stats.played?Math.round(stats.wins/stats.played*100):0}%) · best score <b>${stats.best==null?'–':BP.f1(stats.best)}</b></p>
      <p class="note">As Treasury: ${(stats.byRole?.fiscal?.wins)||0} of ${(stats.byRole?.fiscal?.played)||0} won · As central bank: ${(stats.byRole?.cb?.wins)||0} of ${(stats.byRole?.cb?.played)||0} won</p>` : '<p class="note">No finished games yet.</p>';
  const hist = (history||[]).slice(0,10).map((h,k)=>`<li>${new Date(h.at).toLocaleDateString()} · ${ROLE_NAME[h.role]} vs ${esc(h.vs||'?')} · ${esc(h.tier)} · ${h.won?'<b>won</b>':'lost'} <button class="alt2 sm" data-replay="${k}">Replay</button></li>`).join('');
  return `<section class="paper"><div class="mast"><span>Signed in as ${esc(me.name)}</span><h1>Basis Points</h1><span><button class="alt2 sm" id="o-signout">Sign out</button></span></div>
  <div class="front">
    <article class="lead"><h2>Start a game</h2><p class="note">Online games need a friend with the code. Solo games pit you against an AI on the other desk.</p>
      <label class="sel" for="o-role">You play<select id="o-role"><option value="fiscal">Treasury</option><option value="cb">Central bank</option><option value="random">Random</option></select></label>
      <label class="sel" for="o-pr">Economy<select id="o-pr">${Object.entries(PROFILE_NAME).map(([k,t])=>`<option value="${k}" ${k==='mid'?'selected':''}>${t}</option>`).join('')}</select></label>
      <label class="sel" for="o-kind">Game<select id="o-kind">${P().KIND_OPTS().map(([k,t])=>`<option value="${k}">${t}</option>`).join('')}${P().chainProgress().idx>0?'<option value="chain-new">Campaign: start over from era 1</option>':''}</select></label>
      <label class="sel" for="o-df">Difficulty<select id="o-df">${['easy','normal','hard'].map(d=>`<option value="${d}" ${d==='normal'?'selected':''}>${d[0].toUpperCase()+d.slice(1)}</option>`).join('')}</select></label>
      <p><button id="o-create">Create game and get a code</button> <button class="alt2" id="o-solo">Play solo against the AI</button></p>
      ${soloSaved()?'<p><button class="alt2" id="o-solo-resume">Continue my solo game</button></p>':''}
      <h2>Join a game</h2>
      <label class="sel" for="o-code">Code from your friend<input id="o-code" maxlength="6" autocomplete="off" autocapitalize="characters" value="${esc(pj)}" placeholder="ABC123"></label>
      <p class="err">${esc(lobbyMsg)}</p>
      <p><button id="o-join">Join</button></p>
      ${resumeId()?'<p><button class="alt2" id="o-resume">Back to my current game</button></p>':''}
    </article>
    <article class="event"><small>Your record</small>${st}${hist?`<ul class="hist">${hist}</ul>`:''}
      <small>Endless leaderboard</small>
      <p>${['easy','normal','hard'].map(d=>`<button class="alt2 sm ${d===boardDiff?'on':''}" data-board="${d}">${d[0].toUpperCase()+d.slice(1)}</button>`).join(' ')}</p>${boardHtml(boardDiff)}
      ${stats&&stats.bestEndless?`<p class="note">Your best endless run: ${stats.bestEndless} quarters.</p>`:''}
      <details><summary>Delete my stats and account</summary><p class="note">Removes your saved results, replays and sign-in. This can't be undone.</p><button class="alt2" id="o-delete">Delete everything</button></details>
      <p class="note"><a href="local.html">One-screen version</a></p></article>
  </div></section>`;
}
function resumeId(){ try { return localStorage.getItem('bp_game'); } catch(e){ return null; } }
function vWaitJoin(){
  const d=gdoc; if (!d) return vLoading();
  const link = `${location.origin}${location.pathname}?join=${d.code}`;
  return `<section class="paper"><div class="mast"><span>Waiting room</span><h1>Basis Points</h1><span>${esc(PROFILE_NAME[d.profile])} · ${d.diff}</span></div>
  <div class="front one"><article class="lead">${d.uids.length<2?`<h2>Send your friend this code</h2><p class="code">${d.code}</p>
    <p>You play the <b>${ROLE_NAME[d.roles[me.uid]]}</b>. Or send the link: <span class="note">${esc(link)}</span></p>
    <p><button id="o-share">Share invite</button> <button class="alt2" id="o-cancel">Cancel game</button></p><p class="note" id="o-copied"></p>`
    : '<h2>Your friend joined. Setting up the economy…</h2>'}</article></div></section>`;
}
function vLoading(){ return `<section class="paper"><div class="mast"><span></span><h1>Basis Points</h1><span></span></div><p>Loading…</p></section>`; }
function vWait(){
  const g=G();
  return `<section class="pass"><h2>Sealed</h2><p>Your Treasury move for Q${g.qn} is locked in. Waiting for the central bank (${esc(gdoc.names[other()]||'')}).</p><p class="note">The quarter resolves as soon as they decide, or when their clock runs out.</p></section>`;
}
function vEndLoading(){ return `<section class="paper"><div class="mast"><span>Final edition</span><h1>The Basis Points Daily</h1><span></span></div><p>Counting the votes and opening the secret goals…</p></section>`; }

function boardBoxF(){ const g=G(); return `<small>Leaderboard (${g.diff})</small>${boardHtml(g.diff)}`; }
function extendBoxF(){
  const mine=gdoc[`ext_${me.uid}`], theirs=gdoc[`ext_${other()}`];
  const st = v => v===true?'yes':v===false?'no':'not yet';
  return `<p>You: <b>${st(mine)}</b> · ${esc(gdoc.names[other()]||'Other player')}: <b>${st(theirs)}</b></p>
    ${mine==null?'<p><button id="o-ext-yes">Vote yes: 4 more</button> <button class="alt2" id="o-ext-no">Vote no: end the game</button></p>':'<p class="note">Waiting for the other vote. A missing vote counts as no when the clock runs out.</p>'}`;
}
async function voteExtend(yes){ try { await B.updateGame(gid, {[`ext_${me.uid}`]:yes}); } catch(e){ console.warn(e); } }
let deciding=false;
async function decideExtend(force){
  if (deciding || !gdoc || gdoc.hostUid!==me.uid) return;
  const v=gdoc.uids.map(u=>gdoc[`ext_${u}`]);
  if (!force && v.some(x=>x==null)) return;
  deciding=true;
  const d=gdoc, g=adopt(d.state); setG(g);
  P().extendDecision(v.every(x=>x===true));
  await publishNow(d);
  deciding=false;
}
async function publishNow(d){
  const ng=G(), f={state:publicState(), ver:d.ver+1, q:ng.qn, phase:ng.phase, status: ng.phase==='end'?'ended':'playing', fiscalLockedQ:0, budget:'', deadline:Date.now()+TURN_MS};
  for (const u of d.uids) f[`ext_${u}`]=null;
  try { await B.publish(gid, d.ver, f); localVer=d.ver+1; if (ng.phase==='end'){ await loadEnd(); render(); } }
  catch(e){ console.warn('publish', e); localVer=-1; if (gdoc) onGame(gdoc); }
}
async function endRun(){ const d=gdoc, g=adopt(d.state); setG(g); P().endPlay(); await publishNow(d); }
function chainNext(){ if (solo){ const g=G(); startSolo({role:g.mode==='soloF'?'fiscal':'cb', profile:g.profile, diff:g.diff, kind:'chain'}); } }
const VIEWS = {'o-signin':vSignin, 'o-lobby':vLobby, 'o-waitjoin':vWaitJoin, 'o-loading':vLoading, wait:vWait};
const NET = window.NET = {
  _dbg(){ return {gdoc, localVer, role:role(), phase:G()&&G().phase, qn:G()&&G().qn}; },
  role, fiscalDone, cbDone, endRun, chainNext, chainKey, boardBox:boardBoxF, extendBox:extendBoxF,
  live(){ return !!gid && !solo; },
  view(phase){ if (phase==='end' && !endReady && !G().fromStats && !solo) return vEndLoading; return VIEWS[phase] || null; },
  frontGo(){
    if (role()==='fiscal') return `<button id="go-f">Your turn: open the Treasury desk</button>`;
    return `<span class="note">Waiting for the Treasury (${esc(gdoc.names[other()]||'')}) to move. Your desk opens as soon as they do.</span>`;
  },
  agendaDone(){ try { localStorage.setItem('bp_seen_'+gid,'1'); } catch(e){} const g=G(); g.phase=JSON.parse(gdoc.state).phase; if (role()==='fiscal' && gdoc.fiscalLockedQ===g.qn) g.phase='wait'; applyLock(); render(); },
  topbarExtra(){ if (solo) return `<span>Solo vs AI</span><span><button class="alt2 sm" id="o-quit">Lobby</button></span>`; return (gdoc && gdoc.status==='playing' ? `<span>${ROLE_NAME[role()]}: ${esc(me.name)} vs ${esc(gdoc.names[other()]||'')}</span><span id="o-timer" class="timer"></span>` : '') + (notice?`<span class="notice">${esc(notice)}</span>`:''); },
  toLobby, scrollTop(){ return true; },
  bind(){
    const on=(id,fn)=>{ const el=$('#'+id); if (el) el.onclick=fn; };
    on('o-signin', async()=>{ if (!$('#o-age').checked){ $('#o-err').textContent='Please confirm you are 13 or older.'; return; } try { await B.signIn(); } catch(e){ $('#o-err').textContent='Sign-in did not finish: '+(e.code||e.message); } });
    on('o-signout', async()=>{ await B.signOut(); });
    on('o-create', ()=>{ lobbyMsg=''; createGame().catch(e=>{ lobbyMsg='Could not create the game: '+(e.code||e.message); showLobby(); }); });
    on('o-join', ()=>{ lobbyMsg=''; joinGame($('#o-code').value).catch(e=>{ lobbyMsg='Could not join: '+(e.code||e.message); showLobby(); }); });
    on('o-resume', ()=>openGame(resumeId()));
    on('o-solo', ()=>startSolo());
    on('o-ext-yes', ()=>voteExtend(true)); on('o-ext-no', ()=>voteExtend(false));
    for (const b of document.querySelectorAll('[data-board]')) b.onclick=()=>{ boardDiff=b.dataset.board; render(); }; on('o-solo-resume', resumeSolo);
    on('o-quit', ()=>{ toLobby(); });
    if (solo && G() && G().E){
      const g=G();
      if (g.phase==='end'){ try { localStorage.removeItem('bp_solo_'+me.uid); } catch(e){} if (!saved){ saved=true; saveStats(g).catch(e=>console.warn('stats',e)); } }
      else if (g.phase!=='replay'){ try { localStorage.setItem('bp_solo_'+me.uid, JSON.stringify(g)); } catch(e){} }
    }
    on('o-cancel', cancelGame);
    on('o-share', async()=>{ const link=`${location.origin}${location.pathname}?join=${gdoc.code}`, text=`Play Basis Points with me. Code ${gdoc.code}: ${link}`;
      try { if (navigator.share) await navigator.share({title:'Basis Points', text}); else { await navigator.clipboard.writeText(text); $('#o-copied').textContent='Invite copied.'; } } catch(e){} });
    on('o-delete', async()=>{ if (!confirm('Delete all your Basis Points stats and your sign-in?')) return; try { await B.deleteData(me.uid); await B.deleteAccount(); } catch(e){ alert('Could not finish: '+(e.code||e.message)); } });
    for (const b of document.querySelectorAll('[data-replay]')) b.onclick=()=>{ const h=history[+b.dataset.replay]; const g=JSON.parse(h.state); g.agenda={}; g.fromStats=true; g.rq=0; g.phase='replay'; setG(g); render(); };
    updTimer();
    notice='';
    if (G() && G().phase==='front' && gdoc && applyLock()) setTimeout(render, 0);
  }
};
async function showLobby(){
  setG({phase:'o-lobby'}); render();
  if (me){ try { stats=await B.getStats(me.uid); history=await B.myGames(me.uid); } catch(e){ console.warn(e); } if (G().phase==='o-lobby') render(); }
}
function toLobby(){ solo=false; if (unwatch) unwatch(); unwatch=null; gdoc=null; gid=null; endReady=false; notice=''; history_replace(null); showLobby(); }

/* ---------- boot ---------- */
setInterval(tick, 1000);
B.onUser(async u => {
  me=u;
  if (!u){ setG({phase:'o-signin'}); return render(); }
  const g=params.get('g') || resumeId(), j=params.get('join');
  if (j){ lobbyMsg=''; return joinGame(j).catch(e=>{ lobbyMsg='Could not join: '+(e.code||e.message); showLobby(); }); }
  if (g){ const d=await B.getGame(g).catch(()=>null); if (d && d.uids.includes(u.uid) && (d.status==='playing'||d.status==='lobby')) return openGame(g); }
  showLobby();
});
})();
