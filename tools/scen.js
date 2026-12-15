const fs=require('fs'), vm=require('vm');
const src=fs.readFileSync('/home/claude/game/engine.js','utf8')+'\n'+fs.readFileSync('/home/claude/game/politics.js','utf8')+'\n'+fs.readFileSync('/home/claude/game/ui.js','utf8');
function make(){
  const el={value:'',innerHTML:'',textContent:'',dataset:{},clientWidth:600,querySelector:()=>null,querySelectorAll:()=>[]};
  const ctx={console,Math,JSON,Object,Array,String,Number,Uint32Array,crypto:require('crypto').webcrypto, localStorage:{getItem:()=>null,setItem(){},removeItem(){}},
    document:{querySelector:s=>s==='#app'?el:null,querySelectorAll:()=>[],body:{dataset:{},classList:{contains:()=>true,toggle(){}}}}, ResizeObserver:class{observe(){}}, scrollTo(){}, BP_ONLINE:true, confirm:()=>true};
  ctx.window=ctx; ctx.globalThis=ctx; vm.createContext(ctx); vm.runInContext(src,ctx); return ctx;
}
const q4=v=>Math.round(v*4)/4, clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function run(kind, seed, strat){
  const ctx=make(), BP=ctx.BP; BP.G={seed};
  const G=BP.setupGame({mode:'duo', profile:'mid', diff:'normal', kind, seed}); G.agenda={fiscal:'debt',cb:'cred'};
  for (let k=0;k<40;k++){
    const g=BP.G; if (g.phase==='end') break;
    if (g.phase==='extend'){ BP.extendDecision(false); continue; }
    const E=g.E, r=BP.last(E), P=E.P, b=g.qn%4===1, lim=b?3:.5, c=BP.CARDS[g.card];
    g.choice=c.choice?'b':null; g.whip=g.pol.votePending?'for':null;
    if (strat.aiWhip && g.pol.votePending){ const faith=g.scen?Math.min(.25,P.C0-.15):.25; g.whip=(r.C<faith&&(r.pi>P.tgt+1.5||r.i>P.rs+P.tgt))?'against':'for'; }
    let m={tax:r.tax,base:r.base,inv:r.inv};
    if (strat.fis==='counter'){ const target=r.base - 1.0*r.y + (r.fg>0.5? -0.5:0); m.base=clamp(q4(target), r.base-lim, r.base+lim); }
    g.passApplied=false; if (!g.pol.inOffice){ g.oppAction='shadow'; }
    const noise = strat.sloppy ? (Math.random()-.5)*1.5 : 0;
    let i = strat.dove ? Math.max(0,P.rs+P.tgt-1) : clamp(q4(P.rs+r.pi+(strat.hawk||.5)*(r.pi-P.tgt)+.5*r.y)+noise,0,20);
    if (g.peg&&g.peg.on && strat.breakPeg && r.u>P.nairu+strat.breakPeg) g.breakPeg=true;
    g.lolr = c===BP.CARDS.bankrun && g.pol.emergency.cb>0 && strat.lolr;
    BP.resolve({...m, i});
    if (g.phase==='election') g.phase='front';
  }
  if(strat.trace) console.log(BP.G.E.h.slice(2).map((x,j)=>`Q${j+1} y${x.y.toFixed(1)} u${x.u.toFixed(1)} pi${x.pi.toFixed(1)} i${x.i.toFixed(1)} C${x.C.toFixed(2)} d${x.d.toFixed(0)} bust${x.bust.toFixed(1)} imb${x.imb.toFixed(1)} ${x.status}`).join('\n'));
  const g=BP.G, t=BP.totals(g.E,g.played), fail=g.E.h.slice(2).find(x=>x.status!=='OK');
  return {elect:g.pol.results.length, won:g.pol.results.filter(r=>r.playerWon).length, lostAny:g.pol.results.some(r=>!r.playerWon), q6:(g.pol.results.find(r=>r.q===6)||{}).playerWon, gov6:(g.pol.results.find(r=>r.q===6)||{}).gov, votes:g.pol.votes.length, removed:g.pol.votes.filter(v=>v.removed).length, reasons:g.pol.votes.map(v=>v.reason.slice(0,12)+(v.removed?'*':'')), tier:t.tier, total:t.total, fail:fail?fail.status:'', played:g.played, peakU:Math.max(...g.E.h.slice(2,2+g.played).map(x=>x.u)), maxD:Math.max(...g.E.h.slice(2,2+g.played).map(x=>x.d)), peakPi:Math.max(...g.E.h.slice(2,2+g.played).map(x=>x.pi))};
}
if (process.argv[4]) { run('scen:'+process.argv[3], +process.argv[4], {fis:'counter',breakPeg:2,lolr:true,trace:1}); process.exit(0); }
const strats={smart:{fis:'counter', breakPeg:2, lolr:true}, hawk:{fis:'counter', breakPeg:2, lolr:true, hawk:1.5}, sloppy:{fis:'counter', breakPeg:3, sloppy:1}, soloCB:{fis:'counter', breakPeg:3, sloppy:1, aiWhip:1}, dove:{fis:'counter', dove:1, aiWhip:1}};
for (const k of (process.argv[3]||'depression,oil,volcker,bubble,peg,gfc,transitory').split(',')) for (const [sn,st] of Object.entries(strats)){
  const N=+process.argv[2]||60; const R=[]; for (let s=1;s<=N;s++) R.push(run('scen:'+k, s*7919, st));
  const col=R.filter(x=>x.tier==='Collapse'), fails={}; col.forEach(x=>fails[x.fail]=(fails[x.fail]||0)+1);
  const tiers={}; R.forEach(x=>tiers[x.tier]=(tiers[x.tier]||0)+1);
  const med=a=>a.sort((x,y)=>x-y)[a.length>>1];
  const tt=R.filter(x=>x.tier!=='Collapse').map(x=>x.total).sort((a,b)=>a-b); console.log(k.padEnd(11), sn.padEnd(7), 'p25/50/75', [.25,.5,.75].map(f=>tt.length?Math.round(tt[Math.floor(f*(tt.length-1))]):'-').join('/'), JSON.stringify(tiers), 'fails', JSON.stringify(fails), 'medU', med(R.map(x=>x.peakU)).toFixed(1), 'medPi', med(R.map(x=>x.peakPi)).toFixed(1), 'medMaxD', med(R.map(x=>x.maxD)).toFixed(0)); const rm=R.filter(x=>x.removed>0).length, vt=R.reduce((a,x)=>a+x.votes,0); const rs={}; R.forEach(x=>x.reasons.forEach(r=>rs[r]=(rs[r]||0)+1)); console.log('   CB removed in', rm, 'of', R.length, '| Treasury lost an election in', R.filter(x=>x.lostAny).length, '| elections won', R.reduce((a,x)=>a+x.won,0)+'/'+R.reduce((a,x)=>a+x.elect,0), '| Q6 won', R.filter(x=>x.q6).length, '| gov6 p35', (()=>{const a=R.map(x=>x.gov6).filter(x=>x!=null).sort((a,b)=>a-b); return a.length?a[Math.floor(.35*a.length)].toFixed(1):'-';})());
}

