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
const QMS = () => { const c=gdoc&&gdoc.clock; return c===0 ? 24*3600*1000 : (c||TURN_MS); };   // the host's quarter clock; 0 = off
const ROLE_NAME = {fiscal:'Finance Minister', cb:'Central bank', pm:'Prime Minister', fm:'Finance Minister', opp:'Opposition Leader', fmout:'Former finance minister', pending:'Awaiting a cabinet post'};
const PROFILE_NAME = {emerging:'Republic of Volatilia (small emerging)', mid:'Grand Duchy of Basispointe (mid-size advanced)', large:'Federation of Printmoria (large reserve currency)'};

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
    async setDraft(id, r, obj){ await F.setDoc(F.doc(db,'games',id,'drafts',r), obj); },
    watchDraft(id, r, cb){ return F.onSnapshot(F.doc(db,'games',id,'drafts',r), s=>cb(s.exists()?s.data():null), ()=>{}); },
    async sendNote(id, k, obj){ await F.setDoc(F.doc(db,'games',id,'notes',k), obj); },
    watchNote(id, k, cb){ return F.onSnapshot(F.doc(db,'games',id,'notes',k), s=>cb(s.exists()?s.data():null), ()=>cb(null)); },
    async castBallot(id, q, uid, obj){ await F.setDoc(F.doc(db,'games',id,'ballots',`${q}_${uid}`), obj); },
    async getBallot(id, q, uid){ try { const s=await F.getDoc(F.doc(db,'games',id,'ballots',`${q}_${uid}`)); return s.exists()?s.data():null; } catch(e){ return null; } },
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
    async setAch(uid, obj){ await F.setDoc(F.doc(db,'users',uid), obj, {merge:true}); },
    async myGames(uid){ const s=await F.getDocs(F.collection(db,'users',uid,'games')); return s.docs.map(d=>({id:d.id, ...d.data()})).sort((a,b)=>b.at-a.at); },
    async saveBoard(id, e){ const r=F.doc(db,'leaderboard',id); await F.runTransaction(db, async tx => { const s=await tx.get(r); if (s.exists() && s.data().quarters>=e.quarters) return; tx.set(r, e); }); },
    async getBoard(diff){ const s=await F.getDocs(F.query(F.collection(db,'leaderboard'), F.where('diff','==',diff))); return s.docs.map(d=>d.data()); },
    async putLb(id, e){ await F.setDoc(F.doc(db,'leaderboard',id), e); },
    async getLb(id){ try { const s=await F.getDoc(F.doc(db,'leaderboard',id)); return s.exists()?s.data():null; } catch(e){ return null; } },
    async listDaily(key){ const s=await F.getDocs(F.query(F.collection(db,'leaderboard'), F.where('key','==',key))); return s.docs.map(d=>d.data()); },
    async deleteData(uid){ for (const d of ['easy','normal','hard']) for (const m of ['solo','duo']) { try { await F.deleteDoc(F.doc(db,'leaderboard',`${uid}_${d}_${m}`)); } catch(e){} }
      const s=await F.getDocs(F.collection(db,'users',uid,'games')); for (const d of s.docs) await F.deleteDoc(d.ref); await F.deleteDoc(F.doc(db,'users',uid)); }
  };
}
// Test backend: a tiny local server holds the data; this mimics the Firestore rules so two tabs can play.
function mockBackend(user){
  const api=async(op,body)=>{ const r=await fetch('/api/'+op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}); const j=await r.json(); if (r.status===409) throw new Error('exists'); if (r.status!==200) throw new Error('http '+r.status); return j.v; };
  const get=k=>api('get',{k});
  const canReadMove=async(id,mid,m)=>{ const gm=await get('games/'+id), q=mid.split('_')[0]; const has=async r=>!!(await get(`games/${id}/moves/${q}_${r}`)); return m.by===user.uid || gm.status==='ended' || (mid.split('_')[1]==='pm' && gm.roles[user.uid]==='fm') || (mid.split('_')[1]==='fm' && gm.roles[user.uid]==='pm') || ((await has('fiscal') || await has('fm')) && await has('cb')); };
  return {
    kind:'mock',
    onUser(cb){ this._cb=cb; setTimeout(()=>cb(user.uid==='none'?null:user),0); }, async signIn(){ user={uid:'guest1', name:'Guest'}; this._cb(user); }, async signOut(){ this._cb(null); }, async deleteAccount(){},
    async createGame(id,data){ await api('create',{k:'games/'+id, v:data}); },
    async findLobby(code){ const l=await api('list',{prefix:'games/'}); const f=l.find(x=>x.k.split('/').length===2 && x.v.code===code && x.v.status==='lobby'); return f?{id:f.k.split('/')[1], data:f.v}:null; },
    async getGame(id){ return get('games/'+id); },
    watchGame(id,cb){ let last='', on=true; const poll=async()=>{ if(!on) return; try { const v=await get('games/'+id); const s=JSON.stringify(v); if (s!==last){ last=s; cb(v); } } catch(e){} setTimeout(poll, 250); }; poll(); return ()=>{ on=false; }; },
    async updateGame(id,f){ const d=await get('games/'+id); if (!d.uids.includes(user.uid) && !(d.status==='lobby'&&d.uids.length<(d.np||2))) throw new Error('denied'); await api('patch',{k:'games/'+id, f}); },
    async publish(id,ver,f){ try { await api('cas',{k:'games/'+id, ver, f}); } catch(e){ throw new Error('stale'); } },
    async createMove(id,mid,obj){ const d=await get('games/'+id), role=mid.split('_')[1]; const vals=Object.values(d.roles), mine=d.roles[user.uid], ok = mine===role || (role==='pmr'&&mine==='pm') || (role==='fm'&&mine==='pm'&&!vals.includes('fm')) || (role==='fm'&&!vals.includes('fm')&&!vals.includes('pm')) || (role==='cb'&&!vals.includes('cb')&&d.uids.includes(user.uid)); if (!ok && Date.now()<=d.deadline) throw new Error('denied'); await api('create',{k:`games/${id}/moves/${mid}`, v:obj}); },
    async getMove(id,mid){ const m=await get(`games/${id}/moves/${mid}`); if (!m || !(await canReadMove(id,mid,m))) return null; return m; },
    async setDraft(id,r,obj){ const d=await get('games/'+id); if (d.roles[user.uid]!==r) throw new Error('denied'); await api('put',{k:`games/${id}/drafts/${r}`, v:obj}); },
    async sendNote(id,k,obj){ const d=await get('games/'+id); if (d.roles[user.uid]!=='pm' || !['fm','cb'].includes(obj.to) || String(obj.text).length>140) throw new Error('denied'); await api('create',{k:`games/${id}/notes/${k}`, v:obj}); },
    watchNote(id,k,cb){ let last='', on=true; const poll=async()=>{ if(!on) return; try { const d=await get('games/'+id), v=await get(`games/${id}/notes/${k}`); const ok = v && (v.by===user.uid || d.roles[user.uid]===v.to || d.status==='ended'); const s=JSON.stringify(ok?v:null); if (s!==last){ last=s; cb(ok?v:null); } } catch(e){} setTimeout(poll, 500); }; poll(); return ()=>{ on=false; }; },
    watchDraft(id,r,cb){ let last='', on=true; const poll=async()=>{ if(!on) return; try { const d=await get('games/'+id); const mine=d.roles[user.uid]; if (!(['fm','fiscal'].includes(mine) && r==='cb')){ const v=await get(`games/${id}/drafts/${r}`); const s=JSON.stringify(v); if (s!==last){ last=s; cb(v); } } } catch(e){} setTimeout(poll, 400); }; poll(); return ()=>{ on=false; }; },
    async castBallot(id,q,uid,obj){ if (uid!==user.uid) throw new Error('denied'); await api('create',{k:`games/${id}/ballots/${q}_${uid}`, v:obj}); },
    async getBallot(id,q,uid){ const b=await get(`games/${id}/ballots/${q}_${uid}`); if (!b) return null; if (uid===user.uid) return b; const d=await get('games/'+id); if (d.status==='ended' || Date.now()>d.deadline) return b; for (const u of d.uids) if (!(await get(`games/${id}/ballots/${q}_${u}`))) return null; return b; },
    async setSecret(id,uid,obj){ if (uid!==user.uid) throw new Error('denied'); await api('create',{k:`games/${id}/secrets/${uid}`, v:obj}); },
    async getSecret(id,uid){ const s=await get(`games/${id}/secrets/${uid}`); if (!s) return null; if (uid!==user.uid && (await get('games/'+id)).status!=='ended') return null; return s; },
    async saveResult(uid,gid,rec,name){ try { await api('create',{k:`users/${uid}/games/${gid}`, v:rec}); } catch(e){ return; } await api('put',{k:'users/'+uid, v:bumpStats((await get('users/'+uid))||{}, rec, name)}); },
    async getStats(uid){ return get('users/'+uid); },
    async setAch(uid,obj){ if (uid!==user.uid) throw new Error('denied'); await api('put',{k:'users/'+uid, v:{...((await get('users/'+uid))||{}), ...obj}}); },
    async myGames(uid){ const l=await api('list',{prefix:`users/${uid}/games/`}); return l.map(x=>({id:x.k.split('/').pop(), ...x.v})).sort((a,b)=>b.at-a.at); },
    async saveBoard(id,e){ const o=await get('leaderboard/'+id); if (o && o.quarters>=e.quarters) return; await api('put',{k:'leaderboard/'+id, v:e}); },
    async getBoard(diff){ const l=await api('list',{prefix:'leaderboard/'}); return l.map(x=>x.v).filter(v=>v.diff===diff); },
    async putLb(id,e){ await api('put',{k:'leaderboard/'+id, v:e}); },
    async getLb(id){ return await get('leaderboard/'+id); },
    async listDaily(key){ const l=await api('list',{prefix:'leaderboard/'}); return l.map(x=>x.v).filter(v=>v.key===key); },
    async deleteData(uid){ const l=(await api('list',{prefix:`users/${uid}`})).concat(await api('list',{prefix:`leaderboard/${uid}_`})); for (const x of l) await api('del',{k:x.k}); }
  };
}
function bumpStats(st, rec, name){
  if (rec.endless) return {...st, name, played:(st.played||0)+1, bestEndless:Math.max(st.bestEndless||0, rec.quarters), byRole:st.byRole||{}, wins:st.wins||0, best:st.best??null, updated:rec.at};
  const by = {...(st.byRole||{})}; const r = {...(by[rec.role]||{played:0,wins:0})}; r.played++; if (rec.won) r.wins++; by[rec.role]=r;
  return {...st, name, played:(st.played||0)+1, wins:(st.wins||0)+(rec.won?1:0), best:Math.max(st.best??-1e9, rec.total), byRole:by, updated:rec.at};
}

/* ---------- state ---------- */
const params = new URLSearchParams(location.search);
const mockUser = params.get('mockuser');
const B = mockUser ? mockBackend({uid:mockUser, name:mockUser[0].toUpperCase()+mockUser.slice(1)}) : firebaseBackend();
let solo=false, local=false, nav={ctx:'single', kind:'standard'}, pendingAfterSignIn=null, signReason='', booted=false, me=null, gid=null, gdoc=null, unwatch=null, localVer=-1, myAgenda=null, endReady=false, saved=false, busy=false, notice='', lobbyMsg='', stats=null, history=null;
const P = () => window.BP;
const $ = s => document.querySelector(s);
const esc = s => P().esc(s);
const isMG = () => !!(gdoc && (gdoc.np||2)>2);
const myIdx = () => { const g=G(); return g&&g.multi&&me ? g.multi.players.findIndex(p=>p.uid===me.uid) : -1; };
const role = () => (!solo && !local && isMG() && myIdx()>=0) ? G().multi.players[myIdx()].role : solo ? (G().mode==='soloF'?'fiscal':'cb') : gdoc && me ? gdoc.roles[me.uid] : null;
const other = () => gdoc ? gdoc.uids.find(u=>u!==me.uid) : null;
const setG = g => { P().G = g; };
const G = () => P().G;
const render = () => P().render();

function randomCode(){ const A='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const a=crypto.getRandomValues(new Uint32Array(6)); return Array.from(a, x=>A[x%A.length]).join(''); }
function randomId(){ const a=crypto.getRandomValues(new Uint32Array(4)); return Array.from(a, x=>x.toString(36)).join('').slice(0,20); }
const cryptoPick = arr => arr[crypto.getRandomValues(new Uint32Array(1))[0] % arr.length];

function publicState(){
  const S = {...G()};
  for (const k of ['agenda','fromStats','rq','whipDraft','peekPaper','revising','fmPropKind']) delete S[k];
  return JSON.stringify(S);
}
function adopt(state){ // replace local G with the shared state, keeping my secret goal
  const g = JSON.parse(state); g.agenda = {}; if (myAgenda) g.agenda[role()] = myAgenda; return g;
}

/* ---------- lobby actions ---------- */
async function createGame(o){
  const rl=o.role, pr=o.profile, df=o.diff, kind=o.kind;
  const np=+o.np||2, seats=['pm','fm','cb','opp'].slice(0,np);
  const myRole = np>2 ? (rl==='random' ? cryptoPick(seats) : rl==='cb' ? 'cb' : 'pm') : (rl==='random' ? cryptoPick(['fiscal','cb']) : rl);
  const id=randomId(), code=randomCode();
  await B.createGame(id, {code, status:'lobby', hostUid:me.uid, uids:[me.uid], roles:{[me.uid]:myRole}, names:{[me.uid]:me.name}, profile:pr, diff:df, kind, np, len:o.len||0, clock:o.clock??TURN_MS, ver:0, q:0, state:'', fiscalLockedQ:0, budget:'', deadline:0, created:Date.now()});
  openGame(id);
}
function startSolo(o){
  const BP=P();
  const r = o.role==='random' ? cryptoPick(['fiscal','cb']) : o.role, md = r==='fiscal'?'soloF':'soloC';
  let kind=o.kind; if (kind==='chain-new'){ try { localStorage.removeItem(chainKey()); } catch(e){} kind='chain'; }
  solo=true; local=false; endReady=false; saved=false; notice='';
  setG({seed: crypto.getRandomValues(new Uint32Array(1))[0]||1});
  const g = BP.setupGame({mode:md, profile:o.profile, diff:o.diff, kind, seed:G().seed, chainProg: kind==='chain' ? BP.chainProgress() : null});
  g.soloId=randomId(); if (o.tut){ g.tut=1; g.tutStep=0; } if (o.len && (kind==='standard'||!kind)) g.len=o.len;
  g.agenda = {fiscal:cryptoPick(BP.AGENDAS.fiscal).id, cb:cryptoPick(BP.AGENDAS.cb).id};
  g.news[0].s += ` You run the ${ROLE_NAME[r]}; an AI runs the ${ROLE_NAME[r==='fiscal'?'cb':'fiscal']}. No clock in solo games.`;
  g.phase = g.chain&&g.chain.inherit ? 'interlude' : md==='soloC'?'agenda-cb':'agenda-fiscal';
  render();
}
function startLocal(o){
  const BP=P();
  let kind=o.kind; if (kind==='chain-new'){ try { localStorage.removeItem(chainKey()); } catch(e){} kind='chain'; }
  solo=false; local=true; endReady=true; saved=false; notice='';
  setG({seed: crypto.getRandomValues(new Uint32Array(1))[0]||1});
  const n=+o.np||2;
  const g = BP.setupGame({mode:n>2?'multi':'duo', profile:o.profile, diff:o.diff, kind, seed:G().seed, chainProg: kind==='chain' ? BP.chainProgress() : null});
  g.agenda = {fiscal:cryptoPick(BP.AGENDAS.fiscal).id, cb:cryptoPick(BP.AGENDAS.cb).id};
  if (n>2){ BP.initMulti(n); for (const pl of g.multi.players) pl.goal=cryptoPick(BP.multiGoalPool(pl.role)).id; g.agendaIdx=0; g.agendaShow=false; }
  g.phase = g.chain&&g.chain.inherit ? 'interlude' : n>2 ? 'magenda' : 'agenda-fiscal';
  render();
}
const chainKey = () => 'bp_chain_'+(me?me.uid:'guest');
const offKey = () => 'bp_offline_'+(me?me.uid:'guest');
function resumeOffline(){ try { const o=JSON.parse(localStorage.getItem(offKey())); if (!o) return; solo=o.solo; local=!o.solo; endReady=true; saved=false; setG(o.g); render(); } catch(e){} }
const offlineSaved = () => { try { return !!localStorage.getItem(offKey()); } catch(e){ return false; } };
async function joinGame(code){
  code=(code||'').trim().toUpperCase(); if (!code){ lobbyMsg='Type the 6-letter code your friend sent.'; return go('m-join'); }
  const f=await B.findLobby(code);
  if (!f){ lobbyMsg=`No open game with code ${code}. Check the code, or ask your friend for a new one.`; return go('m-join'); }
  if (f.data.uids.includes(me.uid)) return openGame(f.id);
  const np=f.data.np||2; if (f.data.uids.length>=np){ lobbyMsg='That game is full.'; return go('m-join'); }
  const taken=Object.values(f.data.roles);
  const mine = np>2 ? ['pm','fm','cb','opp'].slice(0,np).find(r=>!taken.includes(r)) : (taken[0]==='fiscal'?'cb':'fiscal');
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
  const np=d.np||2;
  const g = BP.setupGame({mode:np>2?'multi':'duo', profile:d.profile, diff:d.diff, kind:d.kind||'standard', seed:G().seed});
  g.online=true; if (d.len && (d.kind||'standard')==='standard') g.len=d.len;
  if (np>2){
    const byRole=r=>d.uids.find(u=>d.roles[u]===r);
    const AIN=['Hale','Okafor','Lindqvist','Moreau','Tanaka','Ruiz','Brandt','Achebe'].sort(()=>Math.random()-.5), CBK=['hawk','dove','book','gradual'], FSK=['populist','pincher','pragmatist','builder'];
    BP.initMulti(np, ['pm','fm','cb','opp'].slice(0,np).map(r=>d.names[byRole(r)]||AIN.pop()));
    g.multi.players.forEach(pl=>{ pl.uid=byRole(pl.role)||null; if (!pl.uid){ pl.ai=true; pl.pers={cb:cryptoPick(CBK), fis:cryptoPick(FSK)}; pl.goal=cryptoPick(BP.multiGoalPool(pl.role)).id; } });
    g.pol.humanOpp = g.multi.players.some(p=>p.role==='opp' && !p.ai);
    g.news[0].s = g.multi.players.map(pl=>`${pl.name}${pl.ai?' (AI)':''}: ${ROLE_NAME[pl.role]}`).join('; ')+'. '+g.news[0].s+(d.clock===0?' No clock: the quarter waits for everyone.':` Each quarter has a ${Math.round((d.clock||TURN_MS)/60000)}-minute clock.`);
  } else {
    const fN=d.names[d.uids.find(u=>d.roles[u]==='fiscal')], cN=d.names[d.uids.find(u=>d.roles[u]==='cb')];
    g.news[0].s = `${fN} is finance minister; ${cN} runs the central bank. ` + g.news[0].s + (d.clock===0?' No clock: the quarter waits for both desks.':` Each quarter has a ${Math.round((d.clock||TURN_MS)/60000)}-minute clock.`);
  }
  g.phase='front';
  { const tc=new URLSearchParams(location.search).get('testcard'); if (tc && P().CARDS[tc]) g.card=tc; }   // test hook
  try { await B.publish(gid, 0, {state:publicState(), ver:1, q:1, phase:'front', status:'playing', fiscalLockedQ:0, pmLockedQ:0, fmLockedQ:0, oppLockedQ:0, cbLockedQ:0, budget:'', deadline:Date.now()+QMS()}); } catch(e){ /* the other tab started it */ }
}
async function ensureAgenda(){
  if (myAgenda) return;
  const s = await B.getSecret(gid, me.uid);
  if (s) { myAgenda=s.agenda; return; }
  const r0 = isMG() ? gdoc.roles[me.uid] : role();
  const a = cryptoPick(isMG() ? P().multiGoalPool(r0) : P().AGENDAS[r0]).id;
  try { await B.setSecret(gid, me.uid, {agenda:a, role:r0}); myAgenda=a; } catch(e){ const s2=await B.getSecret(gid, me.uid); myAgenda=s2&&s2.agenda; }
}

/* ---------- live updates ---------- */
async function onGame(d){
  if (!d){ lobbyMsg='That game no longer exists.'; return toLobby(); }
  gdoc=d;
  checkReacts(); checkChat(); checkNudge(); checkReturned(); reviewTick(); watchNotes();
  if (!d.uids.includes(me.uid)){ lobbyMsg='You are not a player in that game.'; return toLobby(); }
  if (d.status==='cancelled'){ lobbyMsg='The game was cancelled.'; return toLobby(); }
  if (d.status==='lobby'){
    if (d.uids.length===(d.np||2) && d.hostUid===me.uid) { startAsHost(); }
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
  if (d.status==='ended' && G() && G().phase==='end'){ if (d.epi!==lastEpi){ lastEpi=d.epi; render(); } return; }
  if (G() && G().phase==='extend'){ if (gdoc.uids.every(u=>gdoc[`ext_${u}`]!=null)) decideExtend(false); return render(); }
  if (applyLock()) render();
  else if (isMG() && G() && G().phase==='mvote'){ const g=G(), pl=g.multi.players.filter(p=>p.uid); if (pl.every(p=>gdoc[`voted_${g.qn}_${p.uid}`])) fetchReveal(); render(); }
  else if (isMG() && G() && G().multi && ['front','wait'].includes(G().phase)){ const sg=mStage(G(),gdoc).stage+':'+postSeats().filter(x=>x.in).length+':'+JSON.stringify(reviewInfo()||0); if (sg!==lastStage){ lastStage=sg; render(); } else updTimer(); }
  else updTimer();
}
let lastStage=null, lastEpi=undefined;
async function rejoinPhase(g){
  let seen=false; try { seen = localStorage.getItem('bp_seen_'+gid)==='1'; } catch(e){}
  if (isMG()){ if (g.qn===1 && !seen) return 'm-myagenda'; if (mMyLocked(g)) return 'wait'; return g.phase; }
  if (g.qn===1 && !seen) return 'agenda-'+role();
  if (role()==='fiscal' && gdoc.fiscalLockedQ===g.qn) return 'wait';
  if (role()==='cb' && gdoc.cbLockedQ===g.qn) return 'wait';
  return g.phase;
}
function applyLock(){ // central bank: the finance minister has moved, so open the desk
  if (isMG()) return mApply();
  return false; // simultaneous turns: the central bank opens its own desk from the paper
}

/* ---------- 3-4 players online ---------- */
const hum = (g,r) => g.multi.players.some(p=>p.role===r && !p.ai);   // a person (not an AI) holds this seat
// stages each quarter: prime minister -> finance minister -> (budget review by the PM) -> opposition -> central bank
function mStage(g, d){
  const q=g.qn, has=r=>hum(g,r), humanPM=has('pm'), humanFM=has('fm'), humanOpp=has('opp'), humanCB=has('cb');
  const pmDone = !humanPM || d.pmLockedQ===q, fmDone = d.fmLockedQ===q, pmrDone = true, oppDone = !humanOpp || d.oppLockedQ===q, cbDone = d.cbLockedQ===q;
  const past = !!(d.deadline && Date.now() > d.deadline + GRACE_MS);   // clock ran out: late seats get defaults
  const reviewOK = d.reviewQ!==q || d.pmrLockedQ===q;
  const voteDue = mVoteDue(g), voted = !voteDue || past || g.multi.players.every(p=>!p.uid || d[`voted_${q}_${p.uid}`]);
  return {q, humanPM, humanFM, humanOpp, humanCB, pmDone, fmDone, pmrDone, oppDone, cbDone, voteDue, voted, past, reviewOK, stage: !voted ? 'vote' : ((pmDone && fmDone && oppDone && reviewOK) || past) ? 'cb' : 'desks'};
}
function mVoteDue(g){ try { return !!((g.pol && g.pol.votePending && !g.pol.cbOut) || (g.pm && g.pm.votePending)); } catch(e){ return false; } }
function mLockedKey(r){ return {pm:'pmLockedQ', fm:'fmLockedQ', opp:'oppLockedQ', cb:'cbLockedQ'}[r]; }
function mMyLocked(g){ const r=role(); return !!(r && gdoc[mLockedKey(r)]===g.qn); }
let mFetching=false;
function mFinal(g){ return {rot:(g.rotIn||{}).fm||null, fmRaw:g.fmRaw||null, fiscalMove:g.fiscalMove, prop:g.fmProp||null, choice:g.choice, whip:g.whip, fmWhip:g.fmWhip||null, iss:g.iss, pend:{fiscal:(g.pend||{}).fiscal||null}, emPkg:!!g.emPkg, passShare:g.passShare??null, passApplied:!!g.passApplied, budgetNews:g.budgetNews||null, budgetSub:g.budgetSub||'', pmAct:g.pmAct||null, seed:g.seed, pol:g.pol, pm:g.pm, mandF:g.mand?g.mand.fiscal:null, x:P().pickX(g,P().FM_X)}; }
function mPatch(){ return JSON.stringify(mFinal(G())); }
function mTake(g, f){ Object.assign(g, {fmRaw:f.fmRaw||null, fiscalMove:f.fiscalMove, fmProp:f.prop, choice:f.choice, whip:f.whip, fmWhip:f.fmWhip, iss:f.iss, emPkg:f.emPkg, passShare:f.passShare, passApplied:f.passApplied, budgetNews:f.budgetNews, budgetSub:f.budgetSub, pmAct:f.pmAct, seed:f.seed, pol:f.pol, pm:f.pm}, f.x||{}); g.pend={...(g.pend||{}), fiscal:(f.pend||{}).fiscal||null}; if (g.mand && f.mandF) g.mand.fiscal=f.mandF; }
const pubBudget = g => (P().isBudget() || g.emPkg) ? JSON.stringify({fiscalMove:g.fiscalMove, budgetNews:g.budgetNews, emPkg:!!g.emPkg, passShare:g.passShare??null, jprop:g.jprop||''}) : '';
function mApply(){
  const g=G(); if (!g || !g.multi || !['front','wait'].includes(g.phase)) return false;
  const st=mStage(g,gdoc), r=role(), q=g.qn;
  if (false){
    if (st.humanPM && !g.pmPlan){ if (!mFetching){ mFetching=true; B.getMove(gid, `${q}_pm`).then(mv=>{ mFetching=false; const gg=G(); if (mv && gg && gg.qn===q && ['front','wait'].includes(gg.phase)){ gg.pmPlan=JSON.parse(mv.data); P().applyPmPlan(gg.pmPlan); gg.seat='fm'; gg.phase='mdesk'; render(); } }); } return false; }
    if (!st.humanPM && !g.pmPlan){ g.pmPlan=P().aiPmPlan(); P().applyPmPlan(g.pmPlan); }
    g.seat='fm'; g.phase='mdesk'; return true;
  }
  if (r===['cb','opp'].find(x=>hum(g,x)) && !st.fmDone && !st.humanFM && !st.humanPM && !mFetching){ // nobody to write the budget: the civil service does it
    mFetching=true; const gg=adopt(gdoc.state); const keep=G(); setG(gg); P().applyPmPlan(P().aiPmPlan()); aiFmMove(gg, false); const data=mPatch(), pub=pubBudget(gg); setG(keep);
    B.createMove(gid, `${q}_fm`, {by:me.uid, role:'fm', q, data, at:Date.now(), auto:true}).then(()=>B.updateGame(gid, {fmLockedQ:q, budget:pub})).catch(()=>{}).finally(()=>{ mFetching=false; });
    return false;
  }
  if (st.stage==='cb' && !hum(g,'cb') && r===['pm','fm','opp'].find(x=>hum(g,x)) && !mFetching && !busy){ // acting chief: no human central banker
    mFetching=true; busy=true; const gg=adopt(gdoc.state); const keep=G(); setG(gg); const i=P().autoCB(); setG(keep);
    const cb={i, lolr:false, qe:'hold', pend:null, breakPeg:false, mandC:null, x:{}, rot:null};
    B.createMove(gid, `${q}_cb`, {by:me.uid, role:'cb', q, data:JSON.stringify(cb), at:Date.now(), auto:true}).then(()=>resolveQuarter(cb)).catch(e=>console.warn(e)).finally(()=>{ mFetching=false; busy=false; });
    return false;
  }
  return false;
}
async function lockStep(key, data, fields, msg){
  const g=G(); if (busy) return; busy=true;
  try { await B.createMove(gid, `${g.qn}_${key}`, {by:me.uid, role:key, q:g.qn, data, at:Date.now()}); await B.updateGame(gid, {...fields}); g.phase='wait'; try { P().SND.whoosh(); } catch(e){} }
  catch(e){ notice=msg; console.warn(e); }
  busy=false; render();
}
// the civil service writes the budget when no player is finance minister
function aiFmMove(g, review){
  const BP=P(), prop={...BP.aiFisBudget(g.E), tar:BP.last(g.E).tar||0}; g.iss=BP.aiIss(); g.pend={...(g.pend||{}), fiscal:null};
  if (review){ g.fmProp=prop; return; }
  BP.settleBudget(prop, (BP.isBudget()||g.emPkg) ? BP.aiPmReview(prop) : 'ok');
}
async function pmDone(plan){
  const g=G(), q=g.qn, st=mStage(g,gdoc);
  { const gate=pmGate(); if (gate){ notice=gate; return render(); } }
  if (!st.humanFM){ // no finance minister: write the civil-service budget now
    const review = false; aiFmMove(g, false);
    if (busy) return; busy=true;
    try {
      await B.createMove(gid, `${q}_pm`, {by:me.uid, role:'pm', q, data:JSON.stringify(plan), at:Date.now()});
      await B.createMove(gid, `${q}_fm`, {by:me.uid, role:'fm', q, data:mPatch(), at:Date.now(), auto:true});
      await B.updateGame(gid, {pmLockedQ:q, fmLockedQ:q, ...(review?{reviewQ:q}:{budget:pubBudget(g)}), deadline:Date.now()+TURN_MS});
      if (review){ g.seat='pmr'; g.phase='mdesk'; } else g.phase='wait';
    } catch(e){ notice='Your instructions could not be sent (the clock may have run out).'; console.warn(e); }
    busy=false; return render();
  }
  return lockStep('pm', JSON.stringify(plan), {pmLockedQ:q}, 'Your instructions could not be sent (the clock may have run out).');
}
async function fmDone(){
  const g=G(), review=!!g.fmProp;
  if (g.revising && review){ if (busy) return; busy=true; try { await B.updateGame(gid, {[`fm2_${g.qn}`]:mPatch()}); g.phase='wait'; g.revising=false; try { P().SND.whoosh(); } catch(e){} } catch(e){ notice='The revision could not be sent.'; } busy=false; return render(); }
  if (review) return lockStep('fm', mPatch(), {fmLockedQ:g.qn, reviewQ:g.qn, reviewKind:g.fmPropKind||'budget'}, 'The budget could not be sent (the clock may have run out).');
  return lockStep('fm', mPatch(), review ? {fmLockedQ:g.qn, reviewQ:g.qn} : {fmLockedQ:g.qn, budget:pubBudget(g)}, 'The budget could not be sent (the clock may have run out).');
}
async function pmrDone(){ const g=G(); return lockStep('pmr', mPatch(), {pmrLockedQ:g.qn, budget:pubBudget(g)}, 'Your decision could not be sent (the clock may have run out).'); }
async function oppDone(o){ return lockStep('opp', JSON.stringify(o), {oppLockedQ:G().qn}, 'Your move could not be sent (the clock may have run out).'); }
async function mResolve(cb){
  const d=gdoc, q=JSON.parse(d.state).qn; { const g0=adopt(d.state), st=mStage(g0,d); if (!(st.pmDone && st.fmDone && st.oppDone && st.reviewOK) && Date.now()<d.deadline+GRACE_MS){ setTimeout(()=>{ if (gdoc && JSON.parse(gdoc.state).qn===q) mResolve(cb); }, 1200); return; } }
  let fmv = (d.reviewQ===q ? (await B.getMove(gid, `${q}_pmr`)) || (d[`fm2_${q}`] ? {data:d[`fm2_${q}`]} : null) : null) || await B.getMove(gid, `${q}_fm`);
  const late = !!(d.deadline && Date.now() > d.deadline + GRACE_MS);
  if (!fmv && !late){ setTimeout(()=>mResolve(cb), 1500); return; }
  const g=adopt(d.state); setG(g);
  if (!fmv){ const BP=P(), lr=BP.last(g.E); g.pend={}; if (!hum(g,'fm')) aiFmMove(g,false); else BP.settleBudget({tax:lr.tax, base:lr.base, inv:lr.inv, tr:lr.tr||0, tar:lr.tar||0, ...BP.lastParts(lr)}, 'ok'); fmv={data:mPatch()}; }
  const hasOpp = hum(g,'opp');
  const om = hasOpp ? await B.getMove(gid, `${q}_opp`) : null;
  const f=JSON.parse(fmv.data), o=om?JSON.parse(om.data):{};
  let rotIn=null; if (P().rotOn && (()=>{ const gg=G(); return gg.multi && gg.multi.n>=3; })()){ try { const pmv=hum(g,'pm') ? await B.getMove(gid, `${q}_pm`) : null, fm2=d.reviewQ===q ? await B.getMove(gid, `${q}_fm`) : fmv;
    rotIn={pm:pmv?(JSON.parse(pmv.data).rotIn||null):null, fm:fm2?(JSON.parse(fm2.data).rot||null):null, opp:o.rot||null, cb:cb.rot||null}; } catch(e){ console.warn(e); } }
  mTake(g, f); if (g.fmProp && !g.passApplied){ P().settleBudget(g.fmProp, 'ok'); notice=notice||'The budget was never signed, so it went to lawmakers as written (within the year\'s cap).'; } g.fmProp=null; g.rotIn=rotIn;
  try { const pmv=hum(g,'pm') ? await B.getMove(gid, `${q}_pm`) : null; if (pmv){ const plan=JSON.parse(pmv.data); g.pmPlan=plan; P().applyPmPlan(plan); } else if (!hum(g,'pm') && g.multi.players.some(p=>p.role==='pm' && p.ai)){ const plan=P().aiPmPlan(); g.pmPlan=plan; P().applyPmPlan(plan); } } catch(e){ console.warn(e); }
  try { if (mVoteDue(g)){ const bal={}; for (const pl of g.multi.players){ if (!pl.uid) continue; const b=await B.getBallot(gid, q, pl.uid); if (b) bal[pl.role]=b; }
      const w=v=>v==='remove'?'against':v==='keep'?'for':null, gov=bal.pm||bal.fm;
      if (g.pol.votePending){ g.whip = w(gov&&gov.cbv) || g.whip || 'for'; g.oppWhip = w(bal.opp&&bal.opp.cbv) || g.oppWhip || null; }
      if (g.pm && g.pm.votePending){ g.fmWhip = w(bal.pm&&bal.pm.fmv) || g.fmWhip || 'for'; }
      if (P().rotOn && g.multi.n>=3){ g.rotIn = {}; for (const [r,b] of Object.entries(bal)) if (b.rot) g.rotIn[r]=b.rot; }
      g.ballots = Object.fromEntries(Object.entries(bal).map(([r,b])=>[r,{cbv:b.cbv||null, fmv:b.fmv||null}])); } } catch(e){ console.warn(e); }
  if (d[`leak_${q}`]) g.pmLeak=String(d[`leak_${q}`]).slice(0,140);
  Object.assign(g, {oppAction:o.oppAction||null, oppBloc:o.oppBloc||null, oppWhip:o.oppWhip||g.oppWhip||null, oppQs:o.oppQs||null, oppExtra:o.oppExtra||null, oppLeak:o.oppLeak||null, oppFili:!!o.oppFili, oppReply:o.oppReply||null, oppQ:o.oppQ||null, dealAns:o.dealAns||null, oppInq:!!o.oppInq, oppBillNew:o.oppBillNew||null, oppSecNew:o.oppSecNew||null}, cb.x||{});
  g.pend={...g.pend, cb:cb.pend}; g.lolr=cb.lolr; g.qe=cb.qe; g.breakPeg=!!cb.breakPeg;
  if (g.mand && cb.mandC) g.mand.cb=cb.mandC;
  P().resolve({...g.fiscalMove, i:cb.i});
  await publishNow(d);
}
async function mDefaults(){ // the clock ran out: whoever is still here resolves the quarter with defaults for late seats
  const g0=adopt(gdoc.state), st=mStage(g0,gdoc), q=g0.qn, r=role();
  const resolver = ['cb','fm','pm','opp'].find(x=>hum(g0,x) && gdoc[mLockedKey(x)]===q) || ['cb','fm','pm','opp'].find(x=>hum(g0,x));
  if (r!==resolver || busy) return;
  if (st.humanCB && gdoc.cbLockedQ===q && r==='cb') return;   // the chair's own game is already resolving
  let cb=null;
  if (st.humanCB && gdoc.cbLockedQ===q){ try { const mv=await B.getMove(gid, `${q}_cb`); if (mv) cb=JSON.parse(mv.data); } catch(e){} }
  if (!cb){ const keep=G(); setG(g0); const BP=P(), lr=BP.last(g0.E); let i=g0.peg&&g0.peg.on?g0.peg.anchor:lr.i; if (!st.humanCB) try { i=BP.autoCB(); } catch(e){} setG(keep);
    cb={i, lolr:false, qe:'hold', pend:null, breakPeg:false, mandC:null, x:{}, rot:null}; if (st.humanCB) notice='The central bank ran out of time, so the rate was held.'; }
  const lateN=g0.multi.players.filter(p=>p.uid && gdoc[mLockedKey(p.role)]!==q).map(p=>p.name);
  if (lateN.length && !notice) notice=`Time ran out for ${lateN.join(', ')}; the civil service filled in.`;
  busy=true; try { await mResolve(cb); } finally { busy=false; }
}
function mFrontGo(){
  const g=G(), st=mStage(g,gdoc), r=role(), q=g.qn;
  if (st.voteDue && !gdoc[`voted_${q}_${me.uid}`]) return `<button id="o-tovote">Parliament votes first: cast your ballot</button>`;
  if (!mMyLocked(g)) return `${returnedBanner()}<button id="go-f">Open your desk</button>`;
  const left=g.multi.players.filter(p=>p.uid && gdoc[mLockedKey(p.role)]!==q).map(p=>esc(p.name));
  return `${returnedBanner()}<span class="note">Sealed. Waiting for ${left.length?left.join(', '):'the count'}.</span> <button id="o-topost">Back to the post room</button>`;
}

/* ---------- I2: live drafts, veto, sealed ballots ---------- */
let draftT=null, draftRev=0, live={}, draftSubs=[], draftQ=-1;
function myDraftRole(){ const r=role(); return r; }
function draftRows(){
  const g=G(), BP=P(), r=BP.last(g.E), $i=id=>document.getElementById(id);
  if ($i('ti')){ const f=BP.readFiscal(), sp=(f.base+(f.tr||0)+f.inv)-(r.base+(r.tr||0)+r.inv), tx=f.tax-r.tax;
    return [['Spending',BP.sgn(f.base-r.base)],['Investment',BP.sgn(f.inv-r.inv)],['Transfers',BP.sgn((f.tr||0)-(r.tr||0))],['Taxes',BP.sgn(tx)],['Net push',BP.sgn(sp-tx)]]; }
  if ($i('rate')){ const v=+$i('rate').value; return [['Rate',BP.f2(v)+'%'],['Change',BP.sgn(v-r.i)]]; }
  return null;
}
function draftChanged(){ draftRev++; clearTimeout(draftT); draftT=setTimeout(pushDraft, 600); }
async function pushDraft(){ if (!gid || !me || solo || local) return; const r=myDraftRole(), rows=draftRows(); if (!r || !rows) return; try { await B.setDraft(gid, r, {by:me.uid, q:G().qn, rev:draftRev, rows, at:Date.now()}); } catch(e){} }
function watchDrafts(){
  if (!gid || solo || local) return; const g=G(); if (draftQ===g.qn && draftSubs.length) return;
  for (const u of draftSubs) try { u(); } catch(e){} draftSubs=[]; live={}; draftQ=g.qn; draftRev=0;
  const r=role(), want = r==='cb' ? (isMG()?['fm']:['fiscal']) : r==='pm' ? ['fm','cb'] : r==='opp' ? ['fm','cb'] : r==='fm' ? ['pm'] : [];
  myVeto=false; for (const w of want) draftSubs.push(B.watchDraft(gid, w, d=>{ if (d && d.q!==G().qn) d=null; live[w]=d; liveChanged(); }));
  setTimeout(pushDraft, 300);
}
function liveChanged(){ try { P().drawDeskArt(); } catch(e){} paintLive(); }
function liveDraft(seat){
  const fm=live.fm||live.fiscal, cb=live.cb; if (!fm && !cb) return null; const rows=[];
  if (fm) for (const [l,v] of fm.rows.slice(0,4)) rows.push([(seat==='cb'?l:'FM '+l).toUpperCase().slice(0,10), v, String(v).startsWith('-')?'#2f6b45':'#a32a30']);
  if (cb && seat!=='cb') rows.push(['CHAIR RATE', cb.rows[0][1], '#253760']);
  return rows.slice(0,5);
}
function vetoState(){ const v=live.pm; return v && v.veto ? v : null; }
function vetoBlocks(){ const v=vetoState(); return !!(v && role()==='fm' && draftRev<=(v.fmRev||0)); }
async function toggleVeto(){ const on=!(myVeto); myVeto=on; const fm=live.fm; try { await B.setDraft(gid, 'pm', {by:me.uid, q:G().qn, veto:on, fmRev:fm?fm.rev:0, rows:[], at:Date.now()}); } catch(e){ console.warn(e); } paintLive(); }
let myVeto=false;
function paintLive(){
  if (role()==='pm' && document.getElementById('deskart')){ clearTimeout(telexT); telexT=setTimeout(()=>{ try { P().drawDeskArt(); } catch(e){} }, 250); }
  const box=document.getElementById('o-livebox'); if (!box) return; const r=role(), esc2=x=>String(x).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const tbl=(t,d)=>d?`<div class="livedraft"><small>${t} · live</small>${d.rows.map(([l,v])=>`<span>${esc2(l)} <b>${esc2(v)}</b></span>`).join('')}</div>`:`<div class="livedraft"><small>${t}</small><span>Nothing yet</span></div>`;
  let h='';
  if (r==='cb') h=tbl('Finance minister\'s draft', live.fm||live.fiscal);
  if (r==='pm'){ h=tbl('Finance minister\'s draft', live.fm)+tbl('Chair\'s draft', live.cb)+`<button id="o-veto" class="${myVeto?'on':''}">${myVeto?'Lift the VETO':'Stamp VETO on the FM\'s draft'}</button>`; }
  if (r==='opp') h=tbl('Finance minister\'s draft', live.fm)+tbl('Chair\'s draft', live.cb);
  if (r==='fm'){ const v=vetoState(); h = v ? `<div class="vetobanner">VETO · The prime minister stamped your draft. Change it before you seal.</div>` : ''; }
  box.innerHTML=h; const vb=document.getElementById('o-veto'); if (vb) vb.onclick=toggleVeto;
}
let telexT=null;
function readyList(){ const g=G(); if (!g || !gdoc || solo || local) return []; const q=g.qn, cols={pm:'#2f5a3c',fm:'#9b1d26',cb:'#253760',opp:'#c9a23a',fiscal:'#9b1d26'};
  if (isMG()) return g.multi.players.filter(p=>p.uid && p.uid!==me.uid).map(p=>({name:String(p.name).toUpperCase().slice(0,8), col:cols[p.role], in:gdoc[mLockedKey(p.role)]===q}));
  const o=other(), orole=gdoc.roles[o]; return [{name:String(gdoc.names[o]||'').toUpperCase().slice(0,8), col:cols[orole], in: orole==='cb' ? gdoc.cbLockedQ===q : gdoc.fiscalLockedQ===q}]; }
// Parliament votes: everyone at once, sealed until all have voted
function vMVote(){
  const g=G(), BP=P(), q=g.qn, r=role(), mine=gdoc[`voted_${q}_${me.uid}`];
  const cbV = g.pol.votePending && !g.pol.cbOut, fmV = g.pm && g.pm.votePending;
  const pl=g.multi.players.filter(p=>p.uid), voted=pl.filter(p=>gdoc[`voted_${q}_${p.uid}`]);
  const rot = BP.rotOn && g.multi.n>=3 ? BP.rotBallot(r) : '';
  const tallies = voteReveal ? `<div class="votereveal">${pl.map(p=>{ const b=voteReveal[p.uid]; return `<div><b>${esc(p.name)}</b> <span>${b?(b.cbv?('Chair: '+(b.cbv==='remove'?'REMOVE':'KEEP')):'')+(b.fmv?(' · FM: '+(b.fmv==='remove'?'REMOVE':'KEEP')):''):'—'}</span></div>`; }).join('')}</div>` : '';
  return `<section class="votestep"><div class="vs-board"><h2>Parliament votes · Q${q}</h2>
    ${cbV?`<p class="vs-q">Confidence in the central bank chair${g.pol.voteReason?': '+esc(g.pol.voteReason):''}</p>`:''}${fmV?`<p class="vs-q">Confidence in the finance minister</p>`:''}
    <div class="vs-count">${pl.map(p=>`<span class="${gdoc[`voted_${q}_${p.uid}`]?'in':''}">${esc(p.name)}</span>`).join('')}</div>
    <p class="note">${voted.length} of ${pl.length} ballots in. Ballots stay sealed until everyone has voted.</p>${tallies}
    ${mine ? (voted.length===pl.length ? `<p><button id="go-f">Open your desk</button></p>` : `<p class="note">Your ballot is sealed. Waiting for the others.</p>`) :
      `<div class="vs-ballot">${cbV?`<fieldset class="choice"><legend>The central bank chair</legend><label><input type="radio" name="b_cb" value="keep"> Keep</label><label><input type="radio" name="b_cb" value="remove"> Remove</label></fieldset>`:''}
      ${fmV?`<fieldset class="choice"><legend>The finance minister</legend><label><input type="radio" name="b_fm" value="keep"> Keep</label><label><input type="radio" name="b_fm" value="remove"> Remove</label></fieldset>`:''}
      ${rot}<p class="err" id="err"></p><button id="o-castvote">Seal my ballot</button></div>`}
  </div></section>`;
}
let voteReveal=null, voteRevealQ=-1, voteFetching=false;
async function castVote(){
  const g=G(), q=g.qn, v=n=>(document.querySelector(`input[name=${n}]:checked`)||{}).value||null;
  const cbV = g.pol.votePending && !g.pol.cbOut, fmV = g.pm && g.pm.votePending;
  if ((cbV && !v('b_cb')) || (fmV && !v('b_fm'))){ const e=$('#err'); if (e) e.textContent='Mark every question on your ballot.'; return; }
  P().readRot(role()); const rot=(g.rotIn||{})[role()]||null;
  try { await B.castBallot(gid, q, me.uid, {by:me.uid, q, role:role(), cbv:v('b_cb'), fmv:v('b_fm'), rot, at:Date.now()}); await B.updateGame(gid, {[`voted_${q}_${me.uid}`]:true}); }
  catch(e){ notice='Your ballot could not be sent.'; console.warn(e); }
  render();
}
async function fetchReveal(){ const g=G(); if (!g || voteFetching || (voteRevealQ===g.qn && voteReveal)) return; voteFetching=true; const out={}; for (const p of g.multi.players) if (p.uid){ const b=await B.getBallot(gid, g.qn, p.uid); if (!b){ voteFetching=false; return; } out[p.uid]=b; } voteReveal=out; voteRevealQ=g.qn; voteFetching=false; render(); }

/* ---------- moves ---------- */
function fiscalPatch(){
  const g=G(); return JSON.stringify({fiscalMove:g.fiscalMove, choice:g.choice, whip:g.whip, iss:g.iss, pend:(g.pend||{}).fiscal||null, emPkg:!!g.emPkg, passShare:g.passShare??null, passApplied:!!g.passApplied, budgetNews:g.budgetNews||null, budgetSub:g.budgetSub||'', pmAct:g.pmAct||null, x:P().pickX(g,P().FM_X), oppAction:g.oppAction||null, oppBloc:g.oppBloc||null, seed:g.seed, pol:g.pol, mandF:g.mand?g.mand.fiscal:null});
}
async function fiscalDone(){
  const g=G();
  if (role()==='cb'){ g.phase='cb'; return render(); } // from the public budget page
  if (busy) return; busy=true;
  try {
    await B.createMove(gid, `${g.qn}_fiscal`, {by:me.uid, role:'fiscal', q:g.qn, data:fiscalPatch(), at:Date.now()});
    const pub = (P().isBudget() || g.emPkg) ? JSON.stringify({fiscalMove:g.fiscalMove, budgetNews:g.budgetNews, emPkg:!!g.emPkg, passShare:g.passShare??null, jprop:g.jprop||''}) : '';
    await B.updateGame(gid, {fiscalLockedQ:g.qn, budget:pub});
    g.phase='wait';
  } catch(e){ notice='Your move could not be sent (the clock may have run out). '; console.warn(e); }
  busy=false; render();
}
async function cbDone(i){
  const g=G(); if (busy) return; busy=true;
  const cb={i, lolr:!!g.lolr, qe:g.qe||'hold', pend:(g.pend||{}).cb||null, breakPeg:!!g.breakPeg, mandC:g.mand?g.mand.cb:null, x:P().pickX(g,P().CB_X), rot:(g.rotIn||{}).cb||null};
  try { await B.createMove(gid, `${g.qn}_cb`, {by:me.uid, role:'cb', q:g.qn, data:JSON.stringify(cb), at:Date.now()}); B.updateGame(gid, {cbLockedQ:g.qn}).catch(()=>{}); }
  catch(e){ busy=false; notice='Your decision could not be sent; the clock had run out.'; return render(); }
  g.phase='wait'; try { P().SND.whoosh(); } catch(e){} render();
  await resolveQuarter(cb); busy=false;
}
async function resolveQuarter(cb){
  if (isMG()) return mResolve(cb);
  const d=gdoc, q=JSON.parse(d.state).qn;
  const fm = await B.getMove(gid, `${q}_fiscal`);
  if (!fm){ setTimeout(()=>{ if (gdoc && JSON.parse(gdoc.state).qn===q) resolveQuarter(cb); }, 1500); return; }
  const f=JSON.parse(fm.data), g=adopt(d.state);
  Object.assign(g, {fiscalMove:f.fiscalMove, choice:f.choice, whip:f.whip, iss:f.iss, emPkg:f.emPkg, passShare:f.passShare, passApplied:f.passApplied, budgetNews:f.budgetNews, budgetSub:f.budgetSub||'', pmAct:f.pmAct||null, oppAction:f.oppAction, oppBloc:f.oppBloc, seed:f.seed, pol:f.pol}, f.x||{}, cb.x||{});
  g.pend={fiscal:f.pend, cb:cb.pend}; g.lolr=cb.lolr; g.qe=cb.qe; g.breakPeg=!!cb.breakPeg;
  if (g.mand){ if (f.mandF) g.mand.fiscal=f.mandF; if (cb.mandC) g.mand.cb=cb.mandC; }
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
  const patch={fiscalMove:{tax:r.tax, base:r.base, inv:r.inv, tr:r.tr||0, tar:r.tar||0}, choice:c.choice?(c.choice.aiPick||'b'):null, whip:g.pol.votePending?'for':null, iss:g.iss||'bal', pend:null, emPkg:false, passShare:1, passApplied:true, budgetNews:null, oppAction:null, oppBloc:null, seed:g.seed, pol:g.pol};
  try {
    await B.createMove(gid, `${g.qn}_fiscal`, {by:me.uid, role:'fiscal', q:g.qn, data:JSON.stringify(patch), at:Date.now(), auto:true});
    await B.updateGame(gid, {fiscalLockedQ:g.qn, budget:'', deadline:Date.now()+TURN_MS});
    notice='The finance minister ran out of time, so the budget stayed where it was.';
  } catch(e){ /* the finance minister moved after all */ }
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
  updTimer(); autoResolve();
  if (!gdoc || gdoc.status!=='playing' || !gdoc.deadline || firing) return;
  if (Date.now() < gdoc.deadline + GRACE_MS) return;
  const q=gdoc.q; firing=true;
  try {
    if (gdoc.phase==='extend'){ await decideExtend(true); return; }
    if (isMG()){ await mDefaults(); return; }
    if (gdoc.fiscalLockedQ===q && gdoc.cbLockedQ===q && role()==='fiscal'){ const mv=await B.getMove(gid, `${q}_cb`); if (mv) await resolveQuarter(JSON.parse(mv.data)); return; }
    if (gdoc.fiscalLockedQ!==q && role()==='cb') await defaultFiscal();
    else if (gdoc.fiscalLockedQ===q && role()==='fiscal') await defaultCB();
  } finally { firing=false; }
}
function timeLeft(){ if (!gdoc || gdoc.status!=='playing' || !gdoc.deadline) return null; return Math.max(0, gdoc.deadline-Date.now()); }
function updTimer(){
  { const t0=timeLeft(); try { P().SND.setClock(t0!=null && t0>0 && t0<=30000 && G() && ['mdesk','front','wait','cb','fiscal'].includes(G().phase)); } catch(e){} }
  const el=$('#o-timer'); if (!el) return; const t=timeLeft(); if (t==null){ el.textContent=''; return; }
  const s=Math.ceil(t/1000); el.textContent=`${turnLabel()} · ${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
  el.classList.toggle('low', s<=60);
}
function turnLabel(){ if (!gdoc) return ''; if (gdoc.phase==='extend') return 'Vote to continue';
  if (isMG() && G() && G().multi){ const st=mStage(G(),gdoc); if (st.stage==='vote') return 'Parliament votes'; return mMyLocked(G()) ? 'Sealed · waiting' : 'Your desk is open'; } const mine = (gdoc.fiscalLockedQ===gdoc.q) === (role()==='cb'); return mine ? 'Your turn' : `${ROLE_NAME[gdoc.fiscalLockedQ===gdoc.q?'cb':'fiscal']}'s turn`; }

/* ---------- end of game ---------- */
async function loadEnd(){
  const g=G();
  if (isMG() && g.multi){
    for (const pl of g.multi.players){ if (pl.goal) continue; const s = pl.uid===me.uid ? {agenda:myAgenda} : await B.getSecret(gid, pl.uid); if (s) pl.goal=s.agenda; }
    endReady = g.multi.players.every(pl=>pl.goal);
    if (!endReady){ setTimeout(async()=>{ await loadEnd(); render(); }, 2000); return; }
    if (!saved){ saved=true; saveStats(g).catch(e=>console.warn('stats',e)); } return;
  }
  const o=other();
  const s = await B.getSecret(gid, o);
  g.agenda = {[role()]:myAgenda}; if (s) g.agenda[s.role]=s.agenda;
  endReady = !!(g.agenda.fiscal && g.agenda.cb);
  if (!endReady){ setTimeout(async()=>{ await loadEnd(); render(); }, 2000); return; }
  if (!saved){ saved=true; saveStats(g).catch(e=>console.warn('stats',e)); }
}
async function saveStats(g){
  if (!me) return;
  const BP=P(), t=BP.totals(g.E, g.played);
  if (g.endless){
    const rec={role:role(), endless:true, quarters:g.played, total:Math.round(t.inPlay*10)/10, won:false, tier:`Endless: ${g.played} quarters`, profile:g.profile, diff:g.diff, at:Date.now(), vs:solo?'AI':(gdoc.names[other()]||''), solo, state:publicState()};
    await B.saveResult(me.uid, solo?g.soloId:gid, rec, me.name);
    await B.saveBoard(`${me.uid}_${g.diff}_${solo?'solo':'duo'}`, {uid:me.uid, name:me.name, quarters:g.played, avg:Math.round((g.played?t.inPlay/g.played:0)*10)/10, diff:g.diff, mode:solo?'solo':'duo', role:role(), profile:g.profile, vs:rec.vs, at:rec.at});
    board[g.diff]=null; loadBoard(g.diff);
    return;
  }
  if (g.multi && isMG()){
    const i=myIdx(), pl=g.multi.players[i];
    const okc=['Golden Age','Steady Hands','Muddled Through'].includes(t.tier) && t.fails===0;
    const goal=BP.AGENDAS.fiscal.concat(BP.AGENDAS.cb).find(x=>x.id===pl.goal);
    let ok=false; try { ok = okc && (pl.goal==='gov' ? ['pm','fm'].includes(pl.role) : pl.goal==='top' ? pl.role==='pm' : goal.check(g.E,g,i)); } catch(e){}
    const rec={role:pl.role, won:ok, tier:t.tier, total:Math.round(t.total*10)/10, profile:g.profile, diff:g.diff, at:Date.now(), vs:g.multi.players.filter(p=>p.uid!==me.uid).map(p=>p.name+(p.ai?' (AI)':'')).join(', '), vsUids:g.multi.players.filter(p=>p.uid&&p.uid!==me.uid).map(p=>p.uid), vsNames:Object.fromEntries(g.multi.players.filter(p=>p.uid&&p.uid!==me.uid).map(p=>[p.uid,p.name])), goal:goal?goal.t:pl.goal, players:g.multi.n, state:publicState()};
    await B.saveResult(me.uid, gid, rec, me.name); await publishProfile(); return;
  }
  const a=BP.AGENDAS[role()].find(x=>x.id===g.agenda[role()]);
  const won = ['Golden Age','Steady Hands','Muddled Through'].includes(t.tier) && t.fails===0 && a.check(g.E,g);
  const rec = {role:role(), won, tier:t.tier, total:Math.round(t.total*10)/10, profile:g.profile, diff:g.diff, at:Date.now(), vs:solo?'AI':(gdoc.names[other()]||''), vsUids:solo?[]:[other()], vsNames:solo?{}:{[other()]:gdoc.names[other()]||''}, solo, goal:a.t, state:publicState()};
  await B.saveResult(me.uid, solo?g.soloId:gid, rec, me.name);
  if (g.daily) try { await B.putLb(`${me.uid}_daily_${g.daily}`, {uid:me.uid, name:me.name, key:g.daily, score:rec.total, tier:t.tier, at:rec.at}); dailyBoard=null; } catch(e){ console.warn(e); }
  await publishProfile();
}
async function publishProfile(){ try { const st=await B.getStats(me.uid); if (!st) return; const rec=eraRec(), eras=P().SCEN_ORDER.filter(k=>rec[k]&&rec[k].won).length; await B.putLb(`${me.uid}_profile`, {uid:me.uid, name:me.name, profile:true, played:st.played||0, wins:st.wins||0, best:st.best??null, eras, at:Date.now()}); } catch(e){ console.warn('profile',e); } }
let dailyBoard=null, dailyLoading=false, friendsCache=null;
async function loadDaily(){ if (dailyLoading || !me) return; dailyLoading=true; try { dailyBoard=(await B.listDaily(todayKey())).sort((a,b)=>b.score-a.score); } catch(e){ dailyBoard=[]; } dailyLoading=false; if (['m-title','m-board'].includes(G().phase)) render(); }
async function loadFriends(){ if (!me || !history) return; const ids=[...new Set(history.flatMap(h=>h.vsUids||[]))].slice(0,30); const out=[]; for (const u of ids){ const p=await B.getLb(`${u}_profile`); const mine=history.filter(h=>(h.vsUids||[]).includes(u)); const nm=(mine.find(h=>h.vsNames&&h.vsNames[u])||{}).vsNames; out.push({uid:u, name:(p&&p.name)||(nm&&nm[u])||'Player', p, w:mine.filter(h=>h.won).length, l:mine.filter(h=>!h.won&&!h.endless).length, avg:mine.length?mine.reduce((a,h)=>a+(h.total||0),0)/mine.length:0, n:mine.length}); } friendsCache=out; if (G().phase==='m-record') render(); }

/* ---------- leaderboard ---------- */
const board={}, boardLoading={}; let boardDiff='normal';
async function loadBoard(diff){ if (boardLoading[diff]) return; boardLoading[diff]=true; try { const l=await B.getBoard(diff); board[diff]=l.sort((a,b)=>b.quarters-a.quarters||b.avg-a.avg).slice(0,10); } catch(e){ board[diff]=[]; console.warn(e); } boardLoading[diff]=false; if (['m-record','end','m-board','m-title'].includes(G()&&G().phase)) render(); }
function boardHtml(diff){
  const l=board[diff]; if (!l){ loadBoard(diff); return '<p class="note">Loading…</p>'; }
  if (!l.length) return '<p class="note">No runs yet on this difficulty.</p>';
  return `<ol class="board">${l.map(e=>`<li><b>${e.quarters}</b> quarters · ${esc(e.name)} ${e.mode==='duo'?`+ ${esc(e.vs||'')}`:'(solo)'} · avg ${P().f1(e.avg)}</li>`).join('')}</ol>`;
}
/* ---------- G4: menus drawn as pixel scenes ---------- */
const ARTQ={}, ARTC={};
function menuArt(fn, opts, map){ const key=fn+':'+JSON.stringify(opts); ARTQ[key]={fn,opts,map}; return `<div class="artwrap menuart" data-key="${esc(key)}"><canvas width="480" height="270" aria-hidden="true"></canvas><div class="spots"></div></div>`; }
function paintMenus(){
  if (typeof Desk2==='undefined') return;
  const narrow = matchMedia('(max-width:700px)').matches;
  for (const w of document.querySelectorAll('.menuart')){
    const q=ARTQ[w.dataset.key]; if (!q) continue;
    let c=ARTC[w.dataset.key]; if (!c){ const off=document.createElement('canvas'); let sp=[]; try { sp=Desk2[q.fn](off, {...q.opts, game:true})||[]; } catch(e){ console.warn(e); } c=ARTC[w.dataset.key]={img:off, spots:sp}; }
    const cv=w.querySelector('canvas'); cv.getContext('2d').drawImage(c.img,0,0);
    const box=w.querySelector('.spots'); if (narrow){ box.innerHTML=''; continue; }
    box.innerHTML = c.spots.filter(s=>q.map[s.id]).map(s=>{ const m=q.map[s.id]; return `<button class="spot" ${m.attr} data-label="${esc(m.label)}" aria-label="${esc(m.label)}" style="left:${s.x/4.8}%;top:${s.y/2.7}%;width:${s.w/4.8}%;height:${s.h/2.7}%"></button>`; }).join('')+'<div class="arttip" hidden></div>';
    const tip=box.querySelector('.arttip');
    for (const b of box.querySelectorAll('.spot')){ const show=()=>{ tip.textContent=b.dataset.label; tip.hidden=false; tip.style.left=(parseFloat(b.style.left)+parseFloat(b.style.width)/2)+'%'; tip.style.top=b.style.top; };
      b.onmouseenter=show; b.onfocus=show; b.onmouseleave=()=>tip.hidden=true; }
  }
}
let fontsReady=false;
function ensureFonts(){ if (fontsReady || !document.fonts) return; document.fonts.load('16px "VT"').then(()=>document.fonts.load('8px "Silkscreen"')).then(()=>{ fontsReady=true; try { Desk2.resetFonts(); } catch(e){} for (const k in ARTC) delete ARTC[k]; if (G() && /^m-|^o-wait/.test(G().phase)) render(); }).catch(()=>{}); }
function eraRec(){ try { return JSON.parse(localStorage.getItem('bp_eras')||'{}'); } catch(e){ return {}; } }
const unsealAll = () => { try { return localStorage.getItem('bp_unseal')==='1'; } catch(e){ return false; } };
function todayKey(){ const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function dailyInfo(){ const k=todayKey(); let h=0; for (const ch of k) h=(h*31+ch.charCodeAt(0))>>>0; const prof=['emerging','mid','large'][h%3], O=P().SCEN_ORDER, sc=O[h%O.length]; return {key:k, seed:(h%2147483646)+1, profile:prof, scen:sc, name:P().SCEN[sc].title}; }
function startDaily(){ const d=dailyInfo(); nav.ctx='single'; nav.kind='standard';
  solo=true; local=false; endReady=false; saved=false; notice=''; const BP=P(), r=nav.role||'fiscal', md=r==='fiscal'?'soloF':'soloC';
  setG({seed:d.seed}); const g=BP.setupGame({mode:md, profile:d.profile, diff:'normal', kind:'scen:'+d.scen, seed:d.seed}); g.soloId=randomId(); g.daily=d.key; g.len=4;
  g.agenda={fiscal:BP.AGENDAS.fiscal[d.seed%BP.AGENDAS.fiscal.length].id, cb:BP.AGENDAS.cb[d.seed%BP.AGENDAS.cb.length].id};
  g.news[0].s += ` Daily crisis sprint for ${d.key}: four quarters to steady the economy. Everyone plays the same crisis today.`; g.phase = md==='soloC'?'agenda-cb':'agenda-fiscal'; render(); }
function tickerRows(){ const l=board.normal; if (!l){ loadBoard('normal'); return null; } if (!dailyBoard && me) loadDaily(); const d=(dailyBoard||[]).slice(0,3).map((e,i)=>['D'+(i+1), String(e.name||'?').toUpperCase().slice(0,10), String(Math.round(e.score))]); return d.concat(l.slice(0,4-Math.min(2,d.length)).map((e,i)=>[String(i+1), String(e.name||'?').toUpperCase().slice(0,12), String(e.quarters)+' Q'])).slice(0,5); }

/* ---------- views ---------- */
function go(screen){ lobbyMsg = screen==='m-join'||screen==='m-setup' ? lobbyMsg : ''; setG({phase:screen}); walk(); render(); if (screen==='m-record') loadRecord(); if (screen==='m-board' || screen==='m-title') loadBoard(screen==='m-board'?boardDiff:'normal'); }
function walk(){ try { if (localStorage.getItem('bp_fastx')==='1') document.documentElement.classList.add('fastx'); } catch(e){} document.body.classList.remove('walk'); void document.body.offsetWidth; document.body.classList.add('walk'); clearTimeout(walk.t); walk.t=setTimeout(()=>document.body.classList.remove('walk'),520); }
addEventListener('pointerdown', ()=>document.body.classList.remove('walk'), true);
function phoneGate(){ try { if (sessionStorage.getItem('bp_anyway')) return; } catch(e){} if (!(innerWidth<700 && matchMedia('(pointer:coarse)').matches)) return;
  const d=document.createElement('div'); d.className='phonegate'; d.innerHTML=`<div><h2>BASIS POINTS</h2><p>Best played on a computer.<br>Open this link on a laptop or desktop.</p><p><button id="pg-copy">Copy link</button> <button id="pg-any" class="alt2">Play anyway</button></p><p id="pg-n"></p></div>`; document.body.appendChild(d);
  d.querySelector('#pg-copy').onclick=async()=>{ try { await navigator.clipboard.writeText(location.origin+location.pathname); d.querySelector('#pg-n').textContent='Link copied.'; } catch(e){ d.querySelector('#pg-n').textContent=location.origin+location.pathname; } };
  d.querySelector('#pg-any').onclick=()=>{ try { sessionStorage.setItem('bp_anyway','1'); } catch(e){} d.remove(); }; }
setTimeout(phoneGate, 0);
function needSignIn(reason, then){ if (me) return then(); pendingAfterSignIn=then; signReason=reason; go('m-signin'); }
const back = to => `<button class="back" data-go="${to}">← Back</button>`;
const card = (id, title, text, extra='', cls='') => `<button class="choice-card ${cls}" ${id}><b>${esc(title)}</b><span>${text}</span>${extra}</button>`;
function vTitle(){
  const st=P().achState?Object.keys(P().achState()).length:0, d=dailyInfo(), rows=tickerRows();
  let lastBad=false; try { lastBad=localStorage.getItem('bp_last_tier')==='bad'; } catch(e){}
  const art=menuArt('title',{lit:Math.min(.95,.25+st*.03), rain:lastBad, daily:d.name.split(' ').pop().toUpperCase().slice(0,10), board:rows||[['','NO RUNS YET','']], boardTitle:(dailyBoard&&dailyBoard.length)?'TODAY · DAILY + ENDLESS':'ENDLESS · TOP RUNS'},
    {ministry:{attr:'data-go="m-play"',label:'MINISTRY OF FINANCE · PLAY: SOLO OR CABINET MEETING'}, bank:{attr:'data-go="m-join"',label:'CENTRAL BANK · JOIN A GAME WITH A CODE'}, records:{attr:'data-go="m-record"',label:'RECORDS OFFICE · YOUR CAREER'}, news:{attr:'data-act="daily"',label:`NEWSSTAND · DAILY CHALLENGE ${d.key}`}, ticker:{attr:'data-go="m-board"',label:'LEADERBOARD'}});
  return `<section class="title menuscene fullscene">${art}
    <nav class="plaque">${offlineSaved()?'<button id="m-resume">Continue your game</button>':''}${me ? `<button id="o-signout">Sign out (${esc(me.name)})</button>` : `<button id="m-signin">Sign in to save stats</button>`}<button data-go="m-howto">How to play</button><button id="m-play" hidden>Play</button></nav>
    <p class="hint">Click a building</p></section>`;
}
function vBoard(){
  const row=(e,i)=>`<li><span class="flap">${String(i+1).padStart(2,' ')}</span><span class="flap name">${esc(String(e.name||'?').toUpperCase().slice(0,14))}</span><span class="flap">${e.quarters} Q</span><span class="flap">AVG ${P().f1(e.avg)}</span></li>`;
  const l=board[boardDiff]; if (!l) loadBoard(boardDiff);
  return `<section class="menu">${back('m-title')}<h2>Leaderboard</h2><p>${['easy','normal','hard'].map(d=>`<button class="ghostbtn sm ${d===boardDiff?'on':''}" data-board="${d}">${d[0].toUpperCase()+d.slice(1)}</button>`).join(' ')}</p>
    <div class="ticker"><h3>ENDLESS · ${boardDiff.toUpperCase()} · LONGEST RUNS</h3>${!l?'<p class="flaprow">LOADING…</p>':l.length?`<ol>${l.map(row).join('')}</ol>`:'<p class="flaprow">NO RUNS YET</p>'}</div></section>`;
}
function vHowto(){
  return `<section class="menu">${back('m-title')}<h2>How to play</h2>
    <p>Each quarter the finance minister sets the budget (spending, public investment, transfers, income, corporate and sales taxes, tariffs) and how to borrow; then the central bank sets the interest rate and decides whether to buy or sell bonds. Both moves are sealed. Next quarter's paper shows what happened, and the Report tab has the national accounts.</p>
    <p>Keep inflation near target, the economy near full capacity, and debt sustainable. A standard game runs 12 quarters, then the economy runs 8 more on autopilot, so a mess you leave behind still counts. Each player wins if the country ends Muddled Through or better and they hit their secret goal.</p>
    <p>The finance minister answers to a prime minister who sets a priority each year, can veto budgets, and backs you in a crisis if trust is high. Meet priorities to build trust; below 30 trust, lawmakers vote on you, and two lost votes end your game. Elections every 6 quarters can bring a new prime minister with new priorities, but the finance minister stays. With 3 or 4 players, a human plays the prime minister and the 4th leads the opposition. If inflation runs away or markets lose faith, lawmakers vote on the central bank chief: the first lost vote is a warning (credibility falls and rate moves are capped for a year), and a second can remove the chief. With 3 or 4 players, one lost vote removes the finance minister or the chief, and the seats rotate.</p>
    <p>Switch between Decide, Charts, Data and Report with the tabs or by swiping. Your forecast and the lock-in button stay at the bottom.</p></section>`;
}
function vPlay(){
  return `<section class="doors fullscene"><div class="dwrap"><canvas id="doorsart" width="960" height="540" aria-hidden="true"></canvas>
    <button class="door d1" data-pick="single" aria-label="Solo: you against the AI cabinet"><span>SOLO · VS THE AI</span></button>
    <button class="door d2" data-go="m-multi" aria-label="Cabinet meeting: 2 to 4 players online"><span>CABINET MEETING · ONLINE</span></button></div>
    <button class="backlink" data-go="m-title">← Back to the square</button></section>`;
}
function drawDoors(cv){ const g=cv.getContext('2d'), R=(x,y,w,h,c)=>{ g.fillStyle=c; g.fillRect(Math.round(x/2)*2,Math.round(y/2)*2,Math.max(2,Math.round(w/2)*2),Math.max(2,Math.round(h/2)*2)); }, W=960, H=540, VX=480, VY=250;
  for(let y=0;y<H;y+=2){ g.fillStyle=y<VY?'#2a2024':'#1a1410'; g.fillRect(0,y,W,2); }
  for(let y=310;y<H;y+=2){ const t=(y-VY)/(H-VY); for(let x=0;x<W;x+=2){ const u=(x-VX)/t; const pl=Math.floor(u/48); g.fillStyle=(Math.abs(u%48)<2)?'#1a100a':(pl&1)?'#3a2416':'#33200f'; g.fillRect(x,y,2,2); } }
  for(const dx of [330,630]) for(let y=310;y<H;y+=2){ const t=(y-310)/(H-310), half=40+t*90, cx=dx+(dx-VX)*t*1.4; R(cx-half,y,half*2,2,'#6a1a1e'); R(cx-half+4,y,half*2-8,2,'#7a2026'); }
  R(170,60,620,250,'#4a3438'); for(let x=170;x<790;x+=14) R(x,60,2,250,'#523a3e'); R(170,282,620,28,'#2a1c14'); R(170,280,620,4,'#8a6a4c');
  for(let y=0;y<H;y+=2){ let xl = y<60 ? 170-(60-y)*.9 : y>310 ? 170-(y-310)*.75 : 170; xl=Math.max(0,xl); g.fillStyle='#3a2a2e'; g.fillRect(0,y,Math.round(xl/2)*2,2); g.fillStyle='#34262a'; g.fillRect(W-Math.round(xl/2)*2,y,Math.round(xl/2)*2,2); }
  const door=x=>{ R(x-6,96,172,214,'#1e140e'); R(x,102,160,208,'#5a3520'); R(x+14,116,132,84,'#cfc9b4'); R(x+14,116,132,4,'#8a8476'); R(x+14,214,132,80,'#4a2c1a'); R(x+128,226,12,12,'#d6b45c'); };
  door(250); door(550); for (const x of [210,480,750]){ R(x-8,70,16,22,'#c9a24a'); g.fillStyle='rgba(255,220,150,.12)'; g.beginPath(); g.ellipse(x,84,60,40,0,0,7); g.fill(); }
  g.font='16px "Silkscreen"'; g.textAlign='center'; g.fillStyle='#26231f'; g.fillText('SOLO',330,150); g.font='12px "Silkscreen"'; g.fillText('CABINET',630,144); g.fillText('MEETING',630,160);
  g.font='16px "VT"'; g.fillStyle='#3a3630'; g.fillText('vs the AI cabinet',330,184); g.fillText('2-4 players online',630,184); }

function vMulti(){
  const jack=(attr,lab,sub,lit)=>`<button class="jack${lit?' lit':''}" ${attr}><i class="lamp"></i><i class="hole"></i><b>${lab}</b><small>${sub}</small></button>`;
  return `<section class="switchboard fullscene"><div class="sb"><div class="sbh"><b>CABINET SWITCHBOARD</b><span>OPERATOR: ${esc(me?me.name:'NOT SIGNED IN')}</span></div>
    <div class="jacks">${jack('data-pick="host"','HOST A MEETING','Pick the mode, send a code',true)}${jack('data-go="m-join"','JOIN WITH A CODE','Dial the 6-letter code',false)}${resumeId()?jack('id="o-resume"','RETURN TO YOUR GAME','Pick up where you left off',true):''}${params.get('hotseat')?jack('data-pick="local"','SAME SCREEN (TEST)','',false):''}</div>
    <div class="cords"><i></i><i></i><i></i></div><p class="sbn">Online games need Google sign-in.</p></div>
    <button class="backlink" data-go="m-play">← Back to the hallway</button></section>`;
}
function vModes(){
  const ctx=nav.ctx, who = ctx==='single'?'Single player':ctx==='host'?'Online game':'Same screen', d=dailyInfo();
  const art=menuArt('cabinetPick',{names:['STANDARD','CAMPAIGN','ENDLESS','DAILY'], subs:['4, 8 OR 12 QTRS','7 REAL CRISES','UNTIL IT BREAKS',ctx==='single'?'4-QTR SPRINT':'SOLO ONLY']},
    {drw0:{attr:'data-gmode="standard"',label:'STANDARD · 4, 8 OR 12 QUARTERS, ELECTIONS, SECRET GOALS'}, drw1:{attr:'data-gmode="campaign"',label:'CAMPAIGN · SEVEN REAL CRISES'}, drw2:{attr:'data-gmode="endless"',label:'ENDLESS · PLAY UNTIL IT BREAKS'}, ...(ctx==='single'?{drw3:{attr:'data-act="daily"',label:'DAILY CHALLENGE · SAME SHOCKS FOR EVERYONE TODAY'}}:{})});
  return `<section class="menuscene fullscene cabinetscene">${art}<button class="backlink" data-go="${ctx==='single'?'m-play':'m-multi'}">← Back</button><p class="hint">${who}: open a drawer</p><div class="choices menufallback" hidden>
    ${card('data-gmode="campaign"','Campaign','Seven real economic crises, from the Great Depression to 2022.')}
    ${card('data-gmode="standard"','Standard','12 quarters, an election every 6, and a secret goal for each desk.')}
    ${card('data-gmode="endless"','Endless','Play until the economy breaks.')}
    ${ctx==='single'?card('data-act="daily"','Daily challenge',`Everyone gets the same economy and shocks today (${d.key}).`):''}
  </div></section>`;
}
function vEras(){
  const BP=P(), prog=BP.chainProgress(), chainOK = nav.ctx!=='host', n=BP.SCEN_ORDER.length;
  const chain = chainOK ? card('data-kind="chain"', prog.idx>0&&prog.idx<n ? `Full campaign: era ${prog.idx+1} of ${n}` : 'Full campaign', prog.idx>0&&prog.idx<n ? `Continue with ${esc(BP.SCEN[BP.SCEN_ORDER[prog.idx]].title)}. Campaign score so far: ${BP.f1(prog.score)}.` : 'All seven eras in order. Debt, credibility, voter mood and bubbles carry over, halfway back to normal.', `<em>${prog.idx>0?'Saved on this device':'7 eras'}</em>`, 'era chain') : '';
  return `<section class="menu">${back('m-modes')}<h2>Campaign</h2><p class="lede">Each era is a real crisis. You play it under its title; the full story comes at the end.</p>
    <div class="choices">${chain}</div><div class="folders">${BP.SCEN_ORDER.map((k,i)=>{ const sc=BP.SCEN[k], rec=eraRec(), r=rec[k], prev=i?rec[BP.SCEN_ORDER[i-1]]:null, open=unsealAll()||i===0||(prev&&prev.won)||r;
      const diffTab = sc.len>=16?'red':sc.len>=12?'yellow':'green', stamp = r ? (r.won?'WON':'LOST') : 'NEW';
      return open ? `<button class="folder t-${diffTab}" data-kind="scen:${k}"><i class="ftab">${diffTab==='red'?'Hard':diffTab==='yellow'?'Medium':'Gentle'}</i><b>${esc(sc.title)}</b><span>${esc(sc.years)} · ${sc.len} quarters${sc.peg?' · currency peg':''}</span>${r?`<span class="fbest">Best ${BP.f1(r.best)}</span>`:''}<em class="stamp s-${stamp.toLowerCase()}">${stamp}</em></button>`
        : `<div class="folder sealed t-${diffTab}" aria-disabled="true"><i class="ftab">Sealed</i><b>${esc(sc.title)}</b><span>Win the era before it to break the seal.</span><em class="wax"></em></div>`; }).join('')}</div>
    ${chainOK && prog.idx>0 ? '<p><button class="ghostbtn" data-kind="chain-new">Start the full campaign over</button></p>' : ''}</section>`;
}
function vSetupSheet(){
  const BP=P(), k=nav.kind, ctx=nav.ctx, sc = k.startsWith('scen:') ? BP.SCEN[k.slice(5)] : null;
  const name = k==='standard'?'Standard game': k==='endless'?'Endless' : k.startsWith('chain') ? 'Full campaign' : sc.title;
  const seg=(nm, opts, def)=>`<div class="seg" role="radiogroup">${opts.map(([v,t])=>`<label><input type="radio" name="${nm}" value="${v}" ${v===def?'checked':''}>${t}</label>`).join('')}</div>`;
  const start = ctx==='host' ? 'Create game and get a code' : ctx==='local' ? 'Start: the finance minister goes first' : 'Start';
  return `<section class="menu sheet">${back(k==='standard'||k==='endless'?'m-modes':'m-eras')}<h2>${esc(name)}</h2>
    ${sc?`<p class="lede">${esc(sc.years)} · ${sc.len} quarters</p>`:''}
    ${ctx!=='single'?`<p><b>Players</b></p>${seg('o-np',[['2','2'],['3','3: split government'],['4','4: plus a human opposition']],'2')}`:''}
    ${ctx!=='local'?`<p><b>Your desk</b></p>${seg('o-role',[['fiscal','Finance minister (or prime minister)'],['cb','Central bank'],['random','Random']],nav.role||'fiscal')}`:''}
    ${ctx==='single'&&k!=='endless'?`<label class="chk" for="o-tut"><input type="checkbox" id="o-tut" ${(()=>{ try { return localStorage.getItem('bp_tut_seen')?'':'checked'; } catch(e){ return ''; } })()}> Guided first year: the founding governor shows you around (optional)</label>`:''}
    ${!sc && !k.startsWith('chain')?`<label class="sel" for="o-pr">Economy<select id="o-pr">${Object.entries(PROFILE_NAME).map(([v,t])=>`<option value="${v}" ${v==='mid'?'selected':''}>${t}</option>`).join('')}</select></label>`:''}
    <p><b>Difficulty</b></p>${seg('o-df',[['easy','Easy'],['normal','Normal'],['hard','Hard']],'normal')}${k==='standard'||!k?`<p><b>Length</b></p>${seg('o-len',[['4','Quick · 4 quarters'],['8','Standard · 8'],['12','Full · 12']],'8')}`:''}${ctx==='host'?`<p><b>Quarter clock</b></p>${seg('o-clock',[['0','Off'],['2','2 min'],['3','3 min'],['5','5 min']],'3')}`:''}
    <p class="note">Easy: exact data and a warning about next quarter's event. Normal: data gets revised. Hard: noisy data, spun headlines, no forecast.</p>
    ${(()=>{ const mp=P().mugPrefs(), un=P().achUnlocked(); return `<p><b>Your mug</b></p>${seg('o-mug',Object.keys(P().MUG_COLORS).map(k=>[k,k[0].toUpperCase()+k.slice(1)]),mp.color)}
      <label class="sel" for="o-mugtxt">Mug text<select id="o-mugtxt"><option value="">Plain</option>${un.map(a=>`<option value="${esc(a.mug)}" ${a.mug===mp.text?'selected':''}>${esc(a.mug)}</option>`).join('')}</select></label>
      <p class="note">${un.length?`${un.length} of ${P().ACH.length} mug texts unlocked.`:'Earn achievements to unlock text for your mug.'}</p>`; })()}
    <p class="err">${esc(lobbyMsg)}</p>
    <p><button id="m-start">${start}</button></p></section>`;
}
function readSheet(){ const v=n=>(document.querySelector(`input[name=${n}]:checked`)||{}).value; try { localStorage.setItem('bp_mug', JSON.stringify({color:v('o-mug')||'white', text:($('#o-mugtxt')||{}).value||''})); } catch(e){} const tut=!!($('#o-tut')||{}).checked; if (tut) { try { localStorage.setItem('bp_tut_seen','1'); } catch(e){} } return {tut, len:+(v('o-len')||0), clock:v('o-clock')!=null?(+v('o-clock'))*60000:TURN_MS, np:+(v('o-np')||2), role:v('o-role')||'fiscal', diff:v('o-df')||'normal', profile:($('#o-pr')||{}).value||'mid', kind:nav.kind}; }
function vJoin(){
  const pj = params.get('join')||'';
  return `<section class="switchboard fullscene"><div class="sb"><div class="sbh"><b>CABINET SWITCHBOARD</b><span>DIAL A ROOM</span></div>
    <label class="dial" for="o-code"><small>ROOM CODE FROM YOUR FRIEND</small><input id="o-code" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(pj)}" placeholder="------"></label>
    <p class="err sbn">${esc(lobbyMsg)}</p><p style="text-align:center"><button id="o-join" class="connect">CONNECT</button></p></div>
    <button class="backlink" data-go="m-multi">← Back to the switchboard</button></section>`;
}
function vSigninM(){
  return `<section class="menu sheet">${back('m-title')}<h2>Sign in</h2><p class="lede">${esc(signReason||'Sign in to save your stats and play online.')}</p>
    <label class="chk" for="o-age"><input type="checkbox" id="o-age"> I am 13 or older</label>
    <p class="err" id="o-err"></p><p><button id="o-signin">Sign in with Google</button></p>
    <details><summary>Privacy</summary><p class="note">Basis Points uses Google sign-in so your stats follow you across devices. It saves your display name, your game results and replays, and your season ranking. Leaderboards show your display name and best endless run. Nothing is sold, there are no ads, and nothing outside the game is collected. You can delete your stats and account at any time from Your record.</p></details></section>`;
}
function vRecord(){
  const BP=P(), ach=BP.achState?BP.achState():{}, A=BP.ACH||[], rec=eraRec(), mp=BP.mugPrefs();
  const COLS=['red','navy','green','mustard','white','black'], CH={red:0,navy:1,green:2,mustard:3,white:4,black:5};
  const un=A.filter(a=>ach[a.id]), lk=A.filter(a=>!ach[a.id]);
  const mugs=un.concat(lk).slice(0,10).map((a,i)=>ach[a.id]?[a.mug.toUpperCase().slice(0,15), i%6]:[null]);
  let games=0; try { games=+(localStorage.getItem('bp_games')||0); } catch(e){}
  const won=BP.SCEN_ORDER.filter(k=>rec[k]&&rec[k].won).length;
  const ststats=[['GAMES',String(stats?stats.played:games)],['WINS',stats?String(stats.wins):'--'],['BEST',stats&&stats.best!=null?BP.f1(stats.best):'--'],['ERAS',`${won}/${BP.SCEN_ORDER.length}`],['MUGS',`${un.length}/${A.length}`]];
  const short={depression:'DEPRES.',oil:'OIL',volcker:'VOLCKER',bubble:'DOT-COM',peg:'PEG',gfc:'GFC',transitory:'TRANSIT.'};
  const eraBest=BP.SCEN_ORDER.slice(0,5).map(k=>[short[k]||k.toUpperCase().slice(0,8), rec[k]?BP.f1(rec[k].best):'--']);
  const eraWins=BP.SCEN_ORDER.map(k=>[(short[k]||k).slice(0,6), rec[k]&&rec[k].won?1:0]);
  const art=menuArt('records',{stats:ststats, eraBest, eraWins, mugs, mug:mp.color, mugText:mp.text, best:stats&&stats.best!=null?[BP.f1(stats.best),'Your best score']:['--','No finished game yet'], mugLine:`Mugs: ${un.length} of ${A.length} unlocked`}, {});
  const achList=`<details><summary>All achievements (${un.length} of ${A.length})</summary><ul class="achl">${A.map(a=>`<li class="${ach[a.id]?'got':''}"><b>${esc(a.mug)}</b> · ${esc(a.name)}${ach[a.id]?` · ${esc(ach[a.id])}`:''}</li>`).join('')}</ul></details>`;
  const st = stats ? `<p>Played <b>${stats.played}</b> · won <b>${stats.wins}</b> (${stats.played?Math.round(stats.wins/stats.played*100):0}%) · best score <b>${stats.best==null?'–':BP.f1(stats.best)}</b>${stats.bestEndless?` · best endless run <b>${stats.bestEndless}</b> quarters`:''}</p>` : (me?'<p class="note">No finished games yet.</p>':'<p class="note">Sign in from the title screen to keep stats and replays across devices. Mugs and era stamps on this device are shown above.</p>');
  const hist = (history||[]).slice(0,12).map((h,k)=>`<li>${new Date(h.at).toLocaleDateString()} · ${ROLE_NAME[h.role]} vs ${esc(h.vs||'?')} · ${esc(h.tier)} · ${h.endless?'':h.won?'<b>won</b>':'lost'} <button class="ghostbtn sm" data-replay="${k}">Replay</button></li>`).join('');
  const loc=(()=>{ try { return JSON.parse(localStorage.getItem('bp_history')||'[]'); } catch(e){ return []; } })().slice(0,12).map(h=>`<li>${new Date(h.at).toLocaleDateString()} · ${esc(h.kind)} · ${esc(h.country)} · Q${h.q} · ${esc(h.tier)} · ${h.total}</li>`).join('');
  return `<section class="menu menuscene">${back('m-title')}<h2>Records office</h2>${art}${achList}${st}${hist?`<h3>Report cards</h3><ul class="hist">${hist}</ul>`:''}${loc?`<h3>Game history on this computer</h3><ul class="hist">${loc}</ul>`:''}${me?friendsHtml():''}
    <p><button class="ghostbtn" data-go="m-board">Leaderboard</button></p>
    ${me?`<details><summary>Delete my stats and account</summary><p class="note">Removes your saved results, replays, leaderboard entries and sign-in. This can't be undone.</p><button class="alt2" id="o-delete">Delete everything</button></details>`:''}</section>`;
}
async function loadRecord(){ if (!me) return; try { stats=await B.getStats(me.uid); history=await B.myGames(me.uid); } catch(e){ console.warn(e); } if (G().phase==='m-record') render(); loadFriends().catch(e=>console.warn(e)); }
const motionPref = () => { try { return localStorage.getItem('bp_motion')!=='off'; } catch(e){ return true; } };
function applyMotion(){ document.body.classList.toggle('nomotion', !motionPref()); }
function resumeId(){ try { return localStorage.getItem('bp_game'); } catch(e){ return null; } }
function vMyAgenda(){
  const g=G(), pl=g.multi.players[myIdx()], goal=P().AGENDAS.fiscal.concat(P().AGENDAS.cb).find(x=>x.id===myAgenda);
  const gt = goal ? goal.t : myAgenda==='gov' ? 'Finish the game in government (prime minister or finance minister)' : myAgenda==='top' ? 'Finish the game as prime minister' : '…';
  return P().dossier({tab:'CABINET OFFICE', name:pl.name, role:String(ROLE_NAME[pl.role]).toUpperCase(), goal:gt, body:'The cabinet: '+g.multi.players.map(p=>`${esc(p.name)} (${esc(ROLE_NAME[p.role])})`).join(', ')+'. Everyone wins only if the country ends Muddled Through or better and their own goal is met.', btn:'Got it'});
}
function friendsHtml(){ const F=friendsCache; if (!F) return '<h3>Friends</h3><p class="note">Loading friends…</p>'; if (!F.length) return '<h3>Friends</h3><p class="note">Anyone you play an online game with shows up here.</p>';
  const lb=[...F].sort((a,b)=>((b.p&&b.p.best)??-1e9)-((a.p&&a.p.best)??-1e9));
  return `<h3>Friends leaderboard</h3><table class="ftable"><thead><tr><th>Friend</th><th>Best</th><th>Wins</th><th>Games</th><th>Eras</th></tr></thead><tbody>${lb.map(f=>`<tr><td>${esc(f.name)}</td><td>${f.p&&f.p.best!=null?P().f1(f.p.best):'--'}</td><td>${f.p?f.p.wins:'--'}</td><td>${f.p?f.p.played:'--'}</td><td>${f.p?f.p.eras:'--'}</td></tr>`).join('')}</tbody></table>
    <h3>Head to head</h3><table class="ftable"><thead><tr><th>Friend</th><th>Games together</th><th>You won</th><th>You lost</th><th>Your avg score</th></tr></thead><tbody>${F.map(f=>`<tr><td>${esc(f.name)}</td><td>${f.n}</td><td>${f.w}</td><td>${f.l}</td><td>${P().f1(f.avg)}</td></tr>`).join('')}</tbody></table>`; }
let seatSel=null;
function lobbySeats(d){ const np=d.np||2, all = np>2 ? ['pm','fm','cb','opp'].slice(0,np) : ['fiscal','cb']; return all.map(r=>[r, Object.keys(d.roles).find(u=>d.roles[u]===r && d.uids.includes(u))||null]); }
async function sitAt(r){ const d=gdoc; if (!d || d.status!=='lobby') return; if (Object.entries(d.roles).some(([u,x])=>x===r && d.uids.includes(u))) return; try { await B.updateGame(gid, {roles:{...d.roles, [me.uid]:r}}); } catch(e){ console.warn(e); } }
async function swapSeat(u){ const d=gdoc; if (!d || d.status!=='lobby' || d.hostUid!==me.uid) return; if (!seatSel){ seatSel=u; return render(); } if (seatSel===u){ seatSel=null; return render(); }
  const a=seatSel; seatSel=null; try { await B.updateGame(gid, {roles:{...d.roles, [a]:d.roles[u], [u]:d.roles[a]}}); } catch(e){ console.warn(e); } render(); }
function vWaitJoin(){
  const d=gdoc; if (!d) return vLoading();
  const link = `${location.origin}${location.pathname}?join=${d.code}`;
  const np=d.np||2, T={fiscal:'FINANCE MINISTER',fm:'FINANCE MINISTER',cb:'CENTRAL BANK',pm:'PRIME MINISTER',opp:'OPPOSITION'}, byRole={}; for (const u of d.uids) byRole[d.roles[u]]=d.names[u]||'Player';
  const order = np<=2 ? [null,'cb',null,'fiscal'] : np===3 ? ['pm','cb',null,'fm'] : ['pm','cb','opp','fm'];
  const seats=order.map(r=>r?{name:byRole[r]||byRole[r==='fm'?'fiscal':r]||null, title:T[r], mug:['red','navy','green','mustard'][order.indexOf(r)]}:null);
  const era = d.kind&&d.kind.startsWith('scen:') ? (P().SCEN[d.kind.slice(5)]||{}).title||'STANDARD' : (d.kind||'standard').toUpperCase();
  const art=menuArt('lobby',{nocap:true, code:d.code, seats, era:String(era).toUpperCase().slice(0,10), diff:String(d.diff||'normal').toUpperCase(), len:(d.len||12)+' QTRS', status:''}, {});
  return `<section class="lobbyscene fullscene">${art}
  <div class="lobbypanel"><small class="lp-k">CABINET ROOM · ${esc(PROFILE_NAME[d.profile])} · ${esc(d.diff)} · ${d.len?d.len+' quarters':''} · ${d.clock===0?'no clock':Math.round((d.clock||TURN_MS)/60000)+'-min clock'}</small>
  <div class="lp-seats">${lobbySeats(d).map(([r,u])=>u ? `<button class="chair taken${seatSel===u?' sel':''}" data-swap="${u}" ${d.hostUid===me.uid?'':'disabled'}><b>${esc(ROLE_NAME[r])}</b>${esc(d.names[u]||'Player')}${u===me.uid?' (you)':''}</button>` : `<button class="chair" data-sit="${r}"><b>${esc(ROLE_NAME[r])}</b>empty chair · sit here</button>`).join('')}</div>
  <p class="note">${d.hostUid===me.uid?'Click an empty chair to move. As host, click two players to swap their seats.':'Click an empty chair to move there before the host starts.'}</p>
  <article class="lead">${d.uids.length<(d.np||2)?`<h2>Send ${(d.np||2)>2?'your friends':'your friend'} this code</h2><div class="codeplate"><small>ROOM CODE</small><p class="code" tabindex="0" title="${d.code}">${d.code}</p><button id="o-copycode" class="alt2">Copy code</button></div>
    <p>You play the <b>${ROLE_NAME[d.roles[me.uid]]}</b>. ${(d.np||2)>2?`Players: ${d.uids.length} of ${d.np}.`:''} Or send the link: <span class="note">${esc(link)}</span></p>
    ${d.hostUid===me.uid && np>2 && d.uids.length<np ? `<p><button id="o-aifill" class="aifill">Start now · AI takes ${np-d.uids.length} empty chair${np-d.uids.length>1?'s':''}</button></p>` : ''}
    <p><button id="o-share">Share invite</button> <button class="alt2" id="o-cancel">Cancel game</button></p><p class="note" id="o-copied"></p>`
    : '<h2>Everyone is here. Setting up the economy…</h2>'}</article></div></section>`;
}
function vLoading(){ return `<section class="paper"><div class="mast"><span></span><h1>Basis Points</h1><span></span></div><p>Loading…</p></section>`; }
function vWait(){
  const g=G();
  return postRoomView();
}
// ---- budget review: the FM's red box goes to the PM, who signs it or sends it back once ----
function reviewInfo(){ const g=G(); if (!g || !gdoc || !isMG() || gdoc.reviewQ!==g.qn) return null; const q=g.qn; return {q, kind:gdoc.reviewKind||'budget', signed:gdoc.pmrLockedQ===q, ret:gdoc[`ret_${q}`]||null, rev2:!!gdoc[`fm2_${q}`]}; }
function reviewState(){ const r=reviewInfo(); if (!r || role()!=='pm') return null; return {pending: !r.signed && (!r.ret || r.rev2), kind:r.kind, waiting: !r.signed && r.ret && !r.rev2}; }
async function reviewProp(){ const r=reviewInfo(); if (!r) return null; if (r.rev2) return JSON.parse(gdoc[`fm2_${r.q}`]); const mv=await B.getMove(gid, `${r.q}_fm`); return mv ? JSON.parse(mv.data) : null; }
async function openReview(){
  const r=reviewInfo(); if (!r || r.signed) return; const f=await reviewProp(); if (!f || !f.prop){ toast('The budget has not arrived yet.'); return; }
  const BP=P(), g=G(), lr=BP.last(g.E), lp=BP.lastParts(lr), x=f.prop, D=(a,b)=>{ const d=a-b; return `<td class="r">${BP.f2(b)}%</td><td class="r ${d>0.001?'up':d<-0.001?'dn':''}">${BP.f2(a)}%</td>`; };
  let fc=null; try { fc=BP.forecast({i:lr.i, ...x}, g.choice); } catch(e){}
  const tot=BP.totS(x), tot0=BP.totS(lr), yb=BP.yearBudget();
  document.querySelector('.reviewov')?.remove(); const d=document.createElement('div'); d.className='reviewov';
  d.innerHTML=`<div class="rv-box"><div class="rv-sheet"><h3>${r.kind==='over'?'OVER THE YEAR\'S BUDGET':'BUDGET'} · YEAR ${BP.yearNo(g.qn)} (Q${g.qn-((g.qn-1)%4)}–Q${g.qn-((g.qn-1)%4)+3})</h3>
    <p class="mut">From ${esc(String((g.multi.players.find(p=>p.role==='fm')||{}).name||'the finance minister'))} · ${r.rev2?'revision 2 of 2':'revision 1 of 2'}</p>
    <table><tr class="mut"><td></td><td class="r">NOW</td><td class="r">PROPOSED</td></tr>
    ${r.kind==='budget'?`<tr><td>Income tax</td>${D(x.ti,lp.ti)}</tr><tr><td>Corporate tax</td>${D(x.tc,lp.tc)}</tr><tr><td>Sales tax</td>${D(x.ts,lp.ts)}</tr>`:''}
    <tr><td>Normal spending</td>${D(x.base,lr.base)}</tr><tr><td>Investment</td>${D(x.inv,lr.inv)}</tr><tr><td>Transfers</td>${D(x.tr||0,lr.tr||0)}</tr>
    <tr><td><b>Total spending</b></td>${D(tot,tot0)}</tr>${yb?`<tr><td>Allowed this quarter</td><td></td><td class="r">${BP.f2(yb.allow)}%</td></tr>`:''}</table>
    ${fc?`<h3>BANK STAFF FORECAST</h3><table><tr><td>Inflation next year</td><td class="r">${BP.f1(fc.pi)}%</td></tr><tr><td>Output gap</td><td class="r">${BP.sgn(fc.y)}</td></tr></table>`:''}
    ${r.kind==='budget'?'<p class="mut">Lawmakers then pass their usual share of the change.</p>':'<p class="mut">Signing lets spending go over the year\'s cap this quarter.</p>'}</div>
    <div class="rv-side">${r.rev2?'<p class="mut">This is the revision. You can only sign it.</p>':`<h3>NOTE TO THE FM</h3><textarea id="rv-note" maxlength="140" placeholder="Only sent if you return it"></textarea>`}
    <button id="rv-sign" class="rv-ok">Sign · send to lawmakers</button>${r.rev2?'':'<button id="rv-ret" class="rv-no">Return with note</button>'}<button id="rv-close" class="ghostbtn">Not yet: back to my desk</button></div></div>`;
  document.body.appendChild(d);
  d.querySelector('#rv-close').onclick=()=>{ d.remove(); try { if (G().phase==='mdesk') P().openItem('decide'); } catch(e){} };
  d.querySelector('#rv-sign').onclick=async()=>{ d.remove(); await signReview(f, r); };
  const rb=d.querySelector('#rv-ret'); if (rb) rb.onclick=async()=>{ const note=(d.querySelector('#rv-note').value||'').trim().slice(0,140); d.remove(); try { await B.updateGame(gid, {[`ret_${r.q}`]:{note, at:Date.now()}}); toast('Returned to the finance minister.'); try { P().SND.whoosh(); } catch(e){} } catch(e){ console.warn(e); } render(); };
}
async function signReview(f, r){
  if (busy) return; busy=true; const keep=G();
  try { const gg=adopt(gdoc.state); setG(gg); mTake(gg, f); gg.overOK = r.kind==='over'; P().settleBudget(gg.fmProp, 'ok'); gg.fmProp=null; const data=mPatch(), pub=pubBudget(gg); setG(keep);
    await B.createMove(gid, `${r.q}_pmr`, {by:me.uid, role:'pmr', q:r.q, data, at:Date.now()}); await B.updateGame(gid, {pmrLockedQ:r.q, budget:pub}); toast('Signed. The budget goes to lawmakers.'); try { P().SND.seal(); } catch(e){} }
  catch(e){ setG(keep); notice='The signature could not be sent.'; console.warn(e); }
  busy=false; render(); }
// ---- PM private notes: one note per minister per quarter, one-way; a note to the chair can leak ----
let noteSubs=[], noteQ=-1, notesIn=[], notesOut={}, noteSeen={};
function watchNotes(){ const g=G(); if (!g || !gid || !isMG() || noteQ===g.qn) return; for (const u of noteSubs) try { u(); } catch(e){} noteSubs=[]; noteQ=g.qn; notesOut={};
  const r=role(); const keys = r==='pm' ? ['fm','cb'] : ['fm','cb'].includes(r) ? [r] : [];
  for (const to of keys) noteSubs.push(B.watchNote(gid, `${g.qn}_${to}`, n=>{ if (!n) return; if (r==='pm'){ notesOut[to]=n; return; }
    const id=n.q+'_'+n.to; if (noteSeen[id]) return; noteSeen[id]=1; notesIn.unshift(n); toast(`☎ The prime minister: “${n.text}”`, 10000); try { P().SND.ring(); } catch(e){} })); }
function noteBox(seat){ const g=G(); if (!g || !isMG() || !gdoc) return ''; const r=role();
  if (r==='pm' && (seat==='pm'||seat==='pmr')){ const can=['fm','cb'].filter(x=>g.multi.players.some(p=>p.role===x && !p.ai)); if (!can.length) return '';
    const sent=can.filter(x=>notesOut[x]).map(x=>`<p class="note">Sent to the ${x==='fm'?'finance minister':'chair'}: “${esc(notesOut[x].text)}”</p>`).join('');
    const open=can.filter(x=>!notesOut[x]); return `<div class="memo privline"><small>Private line · from the PM</small>${sent}${open.length?`<p>${open.map((x,i)=>`<label><input type="radio" name="nt-to" value="${x}" ${i===0?'checked':''}> ${x==='fm'?'Finance minister':'Central bank chair'}</label>`).join(' ')}</p>
      <textarea id="nt-text" maxlength="140" placeholder="Up to 140 characters. They read it on their phone; they can't reply."></textarea><p><button id="nt-send">Send note</button> <small class="note">${open.includes('cb')?'Notes to the chair can leak to the paper.':''}</small></p>`:''}</div>`; }
  if (['fm','cb'].includes(r)) return notesIn.filter(n=>n.to===r).slice(0,4).map(n=>`<div class="memo privnote"><small>☎ From the prime minister · Q${n.q} · private</small><p>${esc(n.text)}</p></div>`).join('');
  return ''; }
async function sendNote(){ const g=G(), to=(document.querySelector('input[name=nt-to]:checked')||{}).value, text=(($('#nt-text')||{}).value||'').trim().slice(0,140); if (!to || !text) return;
  const obj={by:me.uid, to, text, q:g.qn, at:Date.now()};
  try { await B.sendNote(gid, `${g.qn}_${to}`, obj); notesOut[to]=obj; toast('Note sent.'); if (to==='cb' && Math.random()<.25) await B.updateGame(gid, {[`leak_${g.qn}`]:text}); } catch(e){ toast('You already sent that minister a note this quarter.'); }
  render(); }
// any player's game finishes the quarter once every seat is sealed (the first save wins; others are refused)
let cbStageAt=0, cbStageQ=-1, autoBusy=false;
async function autoResolve(){
  const g=G(); if (!g || !gdoc || !isMG() || gdoc.status!=='playing' || busy || autoBusy || !me) return;
  const g0=adopt(gdoc.state), q=g0.qn, st=mStage(g0,gdoc); if (st.stage!=='cb'){ cbStageQ=-1; return; }
  if (cbStageQ!==q){ cbStageQ=q; cbStageAt=Date.now(); return; }
  if (st.humanCB && gdoc.cbLockedQ!==q) return;                 // still waiting for the chair
  const hs=g0.multi.players.filter(p=>p.uid).map(p=>p.uid), idx=Math.max(0,hs.indexOf(me.uid));
  if (Date.now()-cbStageAt < 2500 + idx*2000) return;          // stagger so one game usually goes first
  autoBusy=true;
  try { let mv=await B.getMove(gid, `${q}_cb`);
    if (!mv && !st.humanCB){ const keep=G(); setG(g0); const i=P().autoCB(); setG(keep); const cb={i, lolr:false, qe:'hold', pend:null, breakPeg:false, mandC:null, x:{}, rot:null};
      try { await B.createMove(gid, `${q}_cb`, {by:me.uid, role:'cb', q, data:JSON.stringify(cb), at:Date.now(), auto:true}); } catch(e){} mv=await B.getMove(gid, `${q}_cb`); }
    if (mv && adopt(gdoc.state).qn===q){ busy=true; try { await mResolve(JSON.parse(mv.data)); } finally { busy=false; } } }
  catch(e){ console.warn('autoResolve', e); }
  autoBusy=false; cbStageAt=Date.now(); }
// the PM can't seal until the budget is on the desk and signed
function pmGate(){ const g=G(); if (!g || !gdoc || !isMG() || role()!=='pm' || g.emPkg) return ''; const q=g.qn, st=mStage(g,gdoc);
  if (!st.humanFM || gdoc.pmrLockedQ===q) return '';
  if (gdoc.reviewQ===q) return 'Open the red box and sign the budget before you seal.';
  if (P().isBudget()) return 'Budget quarter: you can seal once the finance minister\'s budget arrives and you sign it.';
  return ''; }
let lastRvKey=null;
function reviewTick(){ const g=G(); if (!g || !isMG()) return; const r=reviewInfo(), k=JSON.stringify(r||0); if (k===lastRvKey) return; const first=lastRvKey==null; lastRvKey=k; if (first || !document.getElementById('deskart')) return;
  try { P().drawDeskArt(); } catch(e){} try { P().pmSealState(); } catch(e){} const slot=document.getElementById('o-rvslot'); if (slot){ slot.innerHTML=returnedBanner(); const a=slot.querySelector('#o-review'); if (a) a.onclick=()=>openReview(); const b=slot.querySelector('#o-revise'); if (b) b.onclick=()=>{ g.revising=true; render(); }; }
  const st=reviewState(); if (st && st.pending){ toast('The finance minister\'s red box is on your desk. Open it to review and sign.', 7000); try { P().SND.ring(); } catch(e){} } }
let lastRetSeen=null;
function checkReturned(){ const r=reviewInfo(); if (!r || !r.ret || role()!=='fm' || r.rev2) return; if (lastRetSeen===r.ret.at) return; lastRetSeen=r.ret.at; toast(`The prime minister returned your budget${r.ret.note?': "'+r.ret.note+'"':'.'}`, 9000); try { P().SND.ring(); } catch(e){} }
function returnedBanner(){ const r=reviewInfo(); if (!r) return ''; const me_=role();
  if (me_==='fm' && r.ret && !r.rev2 && !r.signed && G().revising) return `<div class="retbanner"><b>REVISING</b> The prime minister wrote${r.ret.note?`: “${esc(r.ret.note)}”`:' nothing'}. Change the budget and seal it. Next time the PM can only sign.</div>`;
  if (me_==='fm' && r.ret && !r.rev2 && !r.signed) return `<div class="retbanner"><b>RETURNED</b> by the prime minister${r.ret.note?`: “${esc(r.ret.note)}”`:'.'} You get one revision. <button id="o-revise">Revise the budget</button></div>`;
  if (me_==='fm' && !r.signed) return `<div class="retbanner calm">Your budget is with the prime minister${r.rev2?' (revision)':''}.</div>`;
  if (me_==='pm' && !r.signed && (!r.ret || r.rev2)) return `<div class="retbanner"><b>The budget is on your desk.</b> <button id="o-review">Review and sign</button></div>`;
  if (me_==='pm' && !r.signed) return `<div class="retbanner calm">Returned to the finance minister. Waiting for the revision.</div>`;
  return ''; }
// the post room: one tube per seat, a canister drops when that player seals
const SEATC={pm:'#2f5a3c',fm:'#9b1d26',fiscal:'#9b1d26',cb:'#253760',opp:'#c9a23a'}, SEATL={pm:'PM',fm:'FM',fiscal:'FM',cb:'CB',opp:'OPP'};
function postSeats(){ const g=G(), q=g.qn;
  if (isMG()) return g.multi.players.filter(p=>['pm','fm','cb','opp'].includes(p.role)).map(p=>({r:SEATL[p.role], col:SEATC[p.role], name:String(p.name).toUpperCase().slice(0,8), uid:p.uid, ai:!!p.ai, in: p.ai ? true : gdoc[mLockedKey(p.role)]===q, me:p.uid===me.uid}));
  return ['fiscal','cb'].map(r=>{ const u=gdoc.uids.find(x=>gdoc.roles[x]===r); return {r:SEATL[r], col:SEATC[r], name:String(gdoc.names[u]||'').toUpperCase().slice(0,8), uid:u, in: r==='fiscal' ? gdoc.fiscalLockedQ===q : gdoc.cbLockedQ===q, me:u===me.uid}; }); }
function postRoomView(){
  const g=G(), S=postSeats(), n=S.filter(x=>x.in).length, late=S.filter(x=>!x.in && x.uid && !x.me);
  const art=menuArt('postRoom',{seats:S.map(({r,col,name,in:i,me:m,ai})=>({r,col,name:ai?'AI':name,in:i,me:m})), nocap:true},{});
  return `<section class="menuscene fullscene postscene">${art}
    <div class="postbar"><span class="postcount">Q${g.qn} · ${n} of ${S.length} sealed</span>
      ${late.map(x=>`<button class="ghostbtn" data-nudge="${esc(x.uid)}">Nudge ${esc(x.name.charAt(0)+x.name.slice(1).toLowerCase())} ☎</button>`).join('')}
      <button class="ghostbtn" id="o-postpaper">Paper · data</button></div>
    ${returnedBanner()}<p class="postnote">The quarter resolves when every tube has a canister${gdoc.clock===0?'':', or when the clock runs out'}.</p></section>`; }
let nudgeAt=0, lastNudgeSeen=null;
async function sendNudge(u){ if (Date.now()-nudgeAt<30000){ toast('You can nudge again in a few seconds.'); return; } nudgeAt=Date.now(); try { await B.updateGame(gid, {[`nudge_${u}`]:{from:me.uid, at:Date.now()}}); toast('Nudged. Their phone is ringing.'); } catch(e){ console.warn(e); } }
function checkNudge(){ if (!gdoc || !me) return; const n=gdoc[`nudge_${me.uid}`]; if (!n) return; if (lastNudgeSeen==null){ lastNudgeSeen=n.at; return; } if (n.at>lastNudgeSeen){ lastNudgeSeen=n.at; toast(`${gdoc.names[n.from]||'Someone'} is waiting on you. Seal your desk.`, 7000); try { P().SND.ring(); } catch(e){} } }
function vEndLoading(){ return `<section class="paper"><div class="mast"><span>Final edition</span><h1>The Basis Points Daily</h1><span></span></div><p>Counting the votes and opening the secret goals…</p></section>`; }

const REACTS=['Bold move.','You\'ll regret that.','Trust the process.','The markets are watching.','Not my department.','Hold my coffee.','That\'s the spirit!','Inflation says hi.','See you at the election.','Good game.'];
let reactOpen=false, lastReactSeen={};
const OFFERS=['I\'ll cut spending if you hold rates.','Hold rates and I\'ll back your target.','Raise rates and I\'ll object publicly.','Sign my joint statement and I\'ll keep the deficit flat.','I\'ll tighten housing rules if you skip the tariff.','Let\'s coordinate before the budget.'];
const msgMuted = () => { try { return localStorage.getItem('bp_mute_msgs')==='1'; } catch(e){ return false; } };
function reactBar(){ return reactOpen ? `<div class="reacts">${REACTS.map((t,k)=>`<button class="alt2" data-react="${k}">${esc(t)}</button>`).join('')}
  <div class="msgbox"><small>Private message to the other players (not binding)</small><select id="o-offer"><option value="">No preset offer</option>${OFFERS.map((t,k)=>`<option value="${k}">${esc(t)}</option>`).join('')}</select>
  <input id="o-msg" maxlength="140" placeholder="Add up to 140 characters (optional)"><button id="o-send">Send</button> <button class="alt2" id="o-mute">${msgMuted()?'Unmute messages':'Mute messages'}</button></div></div>` : ''; }
async function sendMsg(){ const k=$('#o-offer').value, t=($('#o-msg').value||'').slice(0,140).trim(); if (k==='' && !t) return; reactOpen=false; const ex=document.querySelector('.reacts'); if (ex) ex.remove();
  try { await B.updateGame(gid, {[`msg_${me.uid}`]:{k:k===''?null:+k, t, at:Date.now()}}); } catch(e){} toast(`You: ${k!==''?OFFERS[+k]:''} ${t?'"'+t+'"':''}`); }
// ---- public line: a group chat on the phone; each player keeps their last few lines in their own field ----
let chatSeen=null;
function chatAll(){ if (!gdoc) return []; const out=[]; for (const u of gdoc.uids||[]) for (const m of (gdoc[`chat_${u}`]||[])) out.push({...m, u}); return out.sort((a,b)=>a.at-b.at).slice(-30); }
function chatWho(u){ const r=gdoc.roles&&gdoc.roles[u]; return `${gdoc.names&&gdoc.names[u]||'Player'}${r?' · '+(SEATL[r]||r).toUpperCase():''}`; }
function chatLog(){ const m=chatAll(); return m.length ? m.map(x=>`<div class="cp-b ${x.u===me.uid?'me':''}"><small>${esc(x.u===me.uid?'You':chatWho(x.u))}</small>${esc(x.t)}</div>`).join('') : '<p class="cp-none">Nobody has said anything yet.</p>'; }
function chatPanel(){ return `<div class="chatphone" id="chatphone"><div class="cp-h"><span>☎ PUBLIC LINE · EVERYONE HEARS</span><button id="cp-x" aria-label="Close">×</button></div>
  <div class="cp-log" id="cp-log">${chatLog()}</div>
  <div class="cp-q">${REACTS.map((t,k)=>`<button data-cpq="${k}">${esc(t)}</button>`).join('')}</div>
  <div class="cp-in"><input id="cp-msg" maxlength="140" placeholder="Say something (140 characters)"><button id="cp-send">Send</button></div>
  <button class="cp-mute" id="cp-mute">${msgMuted()?'Unmute the line':'Mute the line'}</button></div>`; }
function openChat(){ const ex=document.getElementById('chatphone'); if (ex){ ex.remove(); return; } document.body.insertAdjacentHTML('beforeend', chatPanel()); const L=document.getElementById('cp-log'); if (L) L.scrollTop=1e6;
  document.getElementById('cp-x').onclick=()=>document.getElementById('chatphone')?.remove();
  for (const b of document.querySelectorAll('[data-cpq]')) b.onclick=()=>chatSend(REACTS[+b.dataset.cpq]);
  const inp=document.getElementById('cp-msg'); document.getElementById('cp-send').onclick=()=>{ chatSend(inp.value); inp.value=''; }; inp.onkeydown=e=>{ if (e.key==='Enter'){ chatSend(inp.value); inp.value=''; } };
  document.getElementById('cp-mute').onclick=()=>{ try { localStorage.setItem('bp_mute_msgs', msgMuted()?'0':'1'); } catch(e){} document.getElementById('cp-mute').textContent=msgMuted()?'Unmute the line':'Mute the line'; };
  chatSeen=Math.max(chatSeen||0, ...chatAll().map(m=>m.at), 0); }
async function chatSend(t){ t=String(t||'').trim().slice(0,140); if (!t || !gid) return; const mine=(gdoc[`chat_${me.uid}`]||[]).slice(-7); mine.push({t, at:Date.now()}); try { await B.updateGame(gid, {[`chat_${me.uid}`]:mine}); } catch(e){ toast('The line is busy. Try again.'); } }
function checkChat(){ if (!gdoc || !me) return; const all=chatAll(), newest=all.length?all[all.length-1].at:0; const L=document.getElementById('cp-log');
  if (L){ L.innerHTML=chatLog(); L.scrollTop=1e6; chatSeen=newest; return; }
  if (chatSeen==null){ chatSeen=newest; return; }
  const fresh=all.filter(m=>m.at>chatSeen && m.u!==me.uid); chatSeen=Math.max(chatSeen,newest); if (!fresh.length || msgMuted()) return;
  const m=fresh[fresh.length-1]; toast(`☎ ${chatWho(m.u)}: ${m.t}`, 7000); try { P().SND.tick(); } catch(e){} const b=document.getElementById('o-react'); if (b) b.classList.add('ping'); }
async function sendReact(k){ reactOpen=false; const ex=document.querySelector('.reacts'); if (ex) ex.remove(); try { await B.updateGame(gid, {[`react_${me.uid}`]:{k, at:Date.now()}}); } catch(e){} toast(`You: ${REACTS[k]}`); }
function toast(t, ms=4000){ const d=document.createElement('div'); d.className='toast'; d.textContent=t; document.body.appendChild(d); setTimeout(()=>d.remove(), ms); }
function checkReacts(){ if (!gdoc || !me) return; for (const o of gdoc.uids.filter(u=>u!==me.uid)){ const r=gdoc[`react_${o}`]; if (!r) continue; if (lastReactSeen[o]==null){ lastReactSeen[o]=r.at; continue; } if (r.at>lastReactSeen[o]){ lastReactSeen[o]=r.at; toast(`${gdoc.names[o]||'Opponent'}: ${REACTS[r.k]||''}`); P().SND.tick(); } }
  for (const o of gdoc.uids.filter(u=>u!==me.uid)){ const m=gdoc[`msg_${o}`]; if (!m) continue; const key='m'+o; if (lastReactSeen[key]==null){ lastReactSeen[key]=m.at; continue; }
    if (m.at>lastReactSeen[key]){ lastReactSeen[key]=m.at; if (!msgMuted()){ toast(`${gdoc.names[o]||'Opponent'}: ${m.k!=null?OFFERS[m.k]||'':''} ${m.t?'"'+m.t+'"':''}`, 9000); P().SND.tick(); } } } }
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
  const ng=G(), f={state:publicState(), ver:d.ver+1, q:ng.qn, phase:ng.phase, ...(ng.multi&&isMG()?{roles:Object.fromEntries(ng.multi.players.filter(p=>p.uid).map(p=>[p.uid,p.role]))}:{}), status: ng.phase==='end'?'ended':'playing', fiscalLockedQ:0, cbLockedQ:0, budget:'', deadline:Date.now()+QMS()};
  for (const u of d.uids) f[`ext_${u}`]=null;
  try { await B.publish(gid, d.ver, f); localVer=d.ver+1; if (ng.phase==='end'){ await loadEnd(); render(); } }
  catch(e){ console.warn('publish', e); localVer=-1; if (gdoc) onGame(gdoc); }
}
async function endRun(){ const d=gdoc, g=adopt(d.state); setG(g); P().endPlay(); await publishNow(d); }
function chainNext(){ if (local){ const g=G(); return startLocal({profile:g.profile, diff:g.diff, kind:'chain'}); } if (solo){ const g=G(); startSolo({role:g.mode==='soloF'?'fiscal':'cb', profile:g.profile, diff:g.diff, kind:'chain'}); } }
const VIEWS = {'m-board':vBoard, 'm-myagenda':vMyAgenda, 'm-howto':vHowto, 'm-title':vTitle, 'm-play':vPlay, 'm-multi':vMulti, 'm-modes':vModes, 'm-eras':vEras, 'm-setup':vSetupSheet, 'm-join':vJoin, 'm-signin':vSigninM, 'm-record':vRecord, 'o-waitjoin':vWaitJoin, 'o-loading':vLoading, wait:vWait, mvote:vMVote};
const NET = window.NET = {pmGate, noteBox, notesCount:()=>notesIn.length, reviewState, openReview, returnedBanner,
  _dbg(){ return {gdoc, localVer, role:role(), phase:G()&&G().phase, qn:G()&&G().qn}; },
  myName(){ return me && me.name ? me.name : ''; },
  achSync(st){ if (!me) return; let mug={}; try { mug=JSON.parse(localStorage.getItem('bp_mug')||'{}'); } catch(e){} B.setAch(me.uid, {ach:st, mug}).catch(()=>{}); },
  endRun(){ return endRun(); }, myName:()=>me&&me.name, epiIdx:()=>gdoc&&gdoc.epi||0, isHost:()=>!!(gdoc&&me&&gdoc.hostUid===me.uid), setEpi:v=>{ if (gdoc&&me&&gdoc.hostUid===me.uid) B.updateGame(gid,{epi:v}).catch(()=>{}); }, draftChanged, liveDraft, readyList, vetoBlocks, clockSecs:()=>Math.round(QMS()/1000), paintLive,
  inbox(){ if (!gdoc || !me || solo || local) return []; return gdoc.uids.filter(u=>u!==me.uid).map(u=>({u, m:gdoc[`msg_${u}`]})).filter(x=>x.m && x.m.at>Date.now()-15*60000).map(x=>({from:gdoc.names[x.u]||'Player', text:`${x.m.k!=null?OFFERS[x.m.k]||'':''} ${x.m.t?'"'+x.m.t+'"':''}`.trim()})); },
  role, fiscalDone, cbDone, pmDone, fmDone, pmrDone, oppDone, pickFM:()=>{}, isMe:i=>{ const g=G(); return !!(g&&g.multi&&g.multi.players[i]&&me&&g.multi.players[i].uid===me.uid); }, frontStart(){ const g=G(), r=role(), st=mStage(g,gdoc); if (st.voteDue && !gdoc[`voted_${g.qn}_${me.uid}`]){ g.phase='mvote'; return render(); } if (!mMyLocked(g)){ g.seat=r; g.phase= r==='cb' ? 'cb' : 'mdesk'; watchDrafts(); render(); } }, seatDone(){}, chainNext, chainKey, boardBox:boardBoxF, extendBox:extendBoxF,
  live(){ return !!gid && !solo; },
  view(phase){ if (phase==='end' && !endReady && !G().fromStats && !solo) return vEndLoading; return VIEWS[phase] || null; },
  frontGo(){
    if (isMG()) return mFrontGo();
    if (role()==='fiscal') return gdoc.fiscalLockedQ===G().qn ? `<span class="note">Sealed. Waiting for the central bank.</span>` : `<button id="go-f">Open the Finance Ministry</button>`;
    return gdoc.cbLockedQ===G().qn ? `<span class="note">Sealed. Waiting for the finance minister.</span>` : `<button id="o-opencb">Open the Central Bank</button>`;
  },
  agendaDone(){ try { localStorage.setItem('bp_seen_'+gid,'1'); } catch(e){} const g=G(); g.phase=JSON.parse(gdoc.state).phase; if (isMG()){ if (mMyLocked(g)) g.phase='wait'; mApply(); return render(); } if (role()==='fiscal' && gdoc.fiscalLockedQ===g.qn) g.phase='wait'; applyLock(); render(); },
  reactBar,
  topbarExtra(){ if (solo||local) return `<span>${solo?'Solo vs AI':'Same screen'}</span><span><button class="alt2 sm" id="o-quit">Menu</button></span>`; return (gdoc && gdoc.status==='playing' ? `<span>You: ${ROLE_NAME[role()]||''}${isMG()?'':` vs ${esc(gdoc.names[other()]||'')}`}</span><span id="o-timer" class="timer"></span><span><button class="alt2 sm" id="o-react">Public line ☎</button></span><span><button class="alt2 sm" id="o-quit">Menu</button></span>` : '') + (notice?`<span class="notice">${esc(notice)}</span>`:''); },
  toLobby, scrollTop(){ return true; },
  bind(){
    const on=(id,fn)=>{ const el=$('#'+id); if (el) el.onclick=fn; };
    on('o-signin', async()=>{ if (!$('#o-age').checked){ $('#o-err').textContent='Please confirm you are 13 or older.'; return; } try { await B.signIn(); } catch(e){ $('#o-err').textContent='Sign-in did not finish: '+(e.code||e.message); } });
    on('o-signout', async()=>{ await B.signOut(); go('m-title'); });
    on('m-play', ()=>go('m-play'));
    on('o-react', ()=>{ const b=document.getElementById('o-react'); if (b) b.classList.remove('ping'); openChat(); });
    on('m-signin', ()=>{ pendingAfterSignIn=()=>go('m-title'); signReason='Sign in to save your stats and replays, and to play online.'; go('m-signin'); });
    on('m-resume', resumeOffline);
    on('m-sound', ()=>{ P().SND.toggle(); if (P().SND.on()) P().SND.bell(); render(); });
    on('m-plain', ()=>{ try { localStorage.setItem('bp_plain', localStorage.getItem('bp_plain')==='1'?'0':'1'); } catch(e){} render(); });
    on('m-motion', ()=>{ try { localStorage.setItem('bp_motion', motionPref()?'off':'on'); } catch(e){} applyMotion(); render(); });
    paintMenus(); ensureFonts();
    for (const b of document.querySelectorAll('[data-go]')) b.onclick=()=>{ if (b.dataset.role) nav.role=b.dataset.role; go(b.dataset.go); };
    for (const b of document.querySelectorAll('[data-act]')) b.onclick=()=>{ const a=b.dataset.act; if (a==='daily') return startDaily(); if (a==='drawer') return P().openDrawer(); };
    for (const b of document.querySelectorAll('[data-pick]')) b.onclick=()=>{ nav.ctx=b.dataset.pick; if (nav.ctx==='host') return needSignIn('Sign in to host an online game.', ()=>go('m-modes')); go('m-modes'); };
    for (const b of document.querySelectorAll('[data-gmode]')) b.onclick=()=>{ const m=b.dataset.gmode; if (m==='campaign') return go('m-eras'); nav.kind=m; go('m-setup'); };
    for (const b of document.querySelectorAll('[data-kind]')) b.onclick=()=>{ nav.kind=b.dataset.kind; go('m-setup'); };
    on('m-start', ()=>{ const o=readSheet(); lobbyMsg='';
      if (nav.ctx==='single') return startSolo(o);
      if (nav.ctx==='local') return startLocal(o);
      needSignIn('Sign in to host an online game.', ()=>createGame(o).catch(e=>{ lobbyMsg='Could not create the game: '+(e.code||e.message); go('m-setup'); })); });
    on('o-join', ()=>{ const code=$('#o-code').value; lobbyMsg=''; needSignIn('Sign in to join an online game.', ()=>joinGame(code).catch(e=>{ lobbyMsg='Could not join: '+(e.code||e.message); go('m-join'); })); });
    on('o-resume', ()=>needSignIn('Sign in to get back to your online game.', ()=>openGame(resumeId())));
    on('o-ext-yes', ()=>voteExtend(true)); on('o-ext-no', ()=>voteExtend(false));
    for (const b of document.querySelectorAll('[data-board]')) b.onclick=()=>{ boardDiff=b.dataset.board; render(); };
    { const g=G(); if (g && !solo && !local && gid && ['fiscal','cb','mdesk'].includes(g.phase)){ watchDrafts(); paintLive(); } }
    on('o-copycode', async()=>{ try { await navigator.clipboard.writeText(gdoc.code); const n=$('#o-copied'); if (n) n.textContent='Code copied.'; } catch(e){ const n=$('#o-copied'); if (n) n.textContent='Copy blocked: the code is '+gdoc.code; } });
    { const dc=document.getElementById('doorsart'); if (dc){ const paint=()=>drawDoors(dc); paint(); document.fonts && document.fonts.ready.then(paint); } }
    for (const b of document.querySelectorAll('[data-sit]')) b.onclick=()=>sitAt(b.dataset.sit);
    for (const b of document.querySelectorAll('[data-swap]')) b.onclick=()=>swapSeat(b.dataset.swap);
    on('o-quit', ()=>{ toLobby(); });
    on('o-opencb', ()=>{ const g=G(); g.phase='cb'; watchDrafts(); render(); });
    on('o-castvote', castVote); on('o-tovote', ()=>{ const g=G(); g.phase='mvote'; render(); });
    if ((solo||local) && G() && G().E){
      const g=G();
      if (g.phase==='end'){ try { localStorage.removeItem(offKey()); } catch(e){} if (solo && !saved){ saved=true; saveStats(g).catch(e=>console.warn('stats',e)); } }
      else if (g.phase!=='replay'){ try { localStorage.setItem(offKey(), JSON.stringify({solo, g})); } catch(e){} }
    }
    on('o-cancel', cancelGame);
    for (const b of document.querySelectorAll('[data-nudge]')) b.onclick=()=>sendNudge(b.dataset.nudge);
    on('nt-send', sendNote);
    on('o-revise', ()=>{ const g=G(); g.phase='mdesk'; g.seat='fm'; g.revising=true; render(); });
    on('o-review', ()=>openReview());
    on('o-postpaper', ()=>{ const g=G(); g.phase='front'; g.peekPaper=true; render(); });
    on('o-topost', ()=>{ const g=G(); g.phase='wait'; g.peekPaper=false; render(); });
    on('o-aifill', ()=>{ if (gdoc && gdoc.status==='lobby' && gdoc.hostUid===me.uid) startAsHost(); });
    if (G() && G().phase==='m-myagenda') on('go-ag', ()=>window.NET.agendaDone());
    on('o-share', async()=>{ const link=`${location.origin}${location.pathname}?join=${gdoc.code}`, text=`Play Basis Points with me. Code ${gdoc.code}: ${link}`;
      try { if (navigator.share) await navigator.share({title:'Basis Points', text}); else { await navigator.clipboard.writeText(text); $('#o-copied').textContent='Invite copied.'; } } catch(e){} });
    on('o-delete', async()=>{ if (!confirm('Delete all your Basis Points stats and your sign-in?')) return; try { await B.deleteData(me.uid); await B.deleteAccount(); } catch(e){ alert('Could not finish: '+(e.code||e.message)); } });
    if (solo && G() && G().phase==='end' && !me && !$('#o-savehint')){ const go2=$('.go'); if (go2) go2.insertAdjacentHTML('beforebegin','<p class="note" id="o-savehint">Sign in from the title screen to keep stats and replays of your games.</p>'); }
    for (const b of document.querySelectorAll('[data-replay]')) b.onclick=()=>{ const h=history[+b.dataset.replay]; const g=JSON.parse(h.state); g.agenda={}; g.fromStats=true; g.rq=0; g.phase='replay'; setG(g); render(); };
    updTimer();
    notice='';
    if (G() && G().phase==='front' && gdoc && applyLock()) setTimeout(render, 0);
  }
};
function showLobby(){ go('m-title'); }
function toLobby(){ solo=false; local=false; if (unwatch) unwatch(); unwatch=null; gdoc=null; gid=null; endReady=false; notice=''; history_replace(null); go('m-title'); }

/* ---------- boot ---------- */
applyMotion();
setInterval(tick, 1000);
B.onUser(async u => {
  me=u;
  if (u) B.getStats(u.uid).then(d=>{ if (!d) return; try { const loc=JSON.parse(localStorage.getItem('bp_ach')||'{}'), rem=d.ach||{}; let ch=false; for (const k in rem) if (!loc[k] || rem[k]<loc[k]){ loc[k]=rem[k]; ch=true; } localStorage.setItem('bp_ach', JSON.stringify(loc)); if (!localStorage.getItem('bp_mug') && d.mug) localStorage.setItem('bp_mug', JSON.stringify(d.mug)); if (Object.keys(loc).length>Object.keys(rem).length) B.setAch(u.uid,{ach:loc}).catch(()=>{}); } catch(e){} }).catch(()=>{});
  if (u && pendingAfterSignIn){ const f=pendingAfterSignIn; pendingAfterSignIn=null; return f(); }
  if (booted){ if (G() && /^m-/.test(G().phase)) render(); return; }
  booted=true;
  const g=params.get('g') || resumeId(), j=params.get('join');
  if (j){ nav.ctx='join'; return needSignIn('Sign in to join your friend\'s game.', ()=>joinGame(j).catch(e=>{ lobbyMsg='Could not join: '+(e.code||e.message); go('m-join'); })); }
  if (u && g){ const d=await B.getGame(g).catch(()=>null); if (d && d.uids.includes(u.uid) && (d.status==='playing'||d.status==='lobby')) return openGame(g); }
  go('m-title');
});
})();
