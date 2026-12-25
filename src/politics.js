// Basis Points politics: voter blocs, elections, budget passage, confidence votes
const BLOCS = [{k:'workers',n:'Workers'},{k:'retirees',n:'Retirees'},{k:'young',n:'Young voters'},{k:'business',n:'Business'}];
const BLOC_SIZES = {mid:{workers:35,retirees:25,young:25,business:15}, emerging:{workers:35,retirees:15,young:35,business:15}, large:{workers:30,retirees:35,young:20,business:15}};
const OPPOSITION = {
  populist:{n:'Populist', d:'Wants more spending and lower rates. Runs "Rates Too High!" campaigns.'},
  technocrat:{n:'Technocrat', d:'Hammers the government on debt and competence.'},
  hardliner:{n:'Hardliner', d:'Blocks everything. Budgets pass smaller.'},
  centrist:{n:'Centrist', d:'Attacks whatever the government gets wrong.'}
};
const POL = {speed:.35, ruling:.1, honeymoon:4, seatsStart:56, elections:[6,12], amp:3, noise:3, attack:1.5, perf:1.2, curve:.35};
const clampN = (v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function newPolitics(profileKey, pickFn){
  const ap={}; for (const b of BLOCS) ap[b.k]=52;
  return {ap, sizes:BLOC_SIZES[profileKey], seats:POL.seatsStart, inOffice:true, qInOffice:0, honey:2,
    opp:pickFn(['populist','technocrat','hardliner']), missStreak:0, lastVote:-99, votePending:false, voteReason:'',
    cbOut:null, emergency:{fiscal:1, cb:1}, results:[], votes:[], usedLolr:false};
}
function blocTargets(E, pol){
  const P=E.P, r=E.h[E.h.length-1], n=P.rs+P.tgt, du=r.u-P.nairu;
  // voters react to recent tax and spending changes (last 4 quarters), then get used to them
  const ref=E.h[Math.max(1,E.h.length-5)], dt=r.tax-ref.tax, ds=r.base-ref.base;
  const yr=E.h.slice(-4), avgPi=yr.reduce((a,x)=>a+x.pi,0)/yr.length, hang=3*Math.max(0,avgPi-P.tgt-1); // a year of high prices sticks with voters
  const t = {
    workers: 57 - 8*du - 4*Math.abs(r.pi-P.tgt) - 2*dt + 1.5*ds,
    retirees: 57 - 6*Math.max(0,r.pi-P.tgt) + 1*(r.i-n) + 1.5*ds - 1*dt,
    young: 57 - 10*du - 1*(r.i-n) + 3*r.inv - 1*Math.abs(r.pi-P.tgt),
    business: 57 + 4*r.y - 3*dt - 1*(r.i-n) - 2*r.fg
  };
  // voters reward a well-run economy: average quarterly score over the past year (10 is perfect)
  // in a campaign era voters grade on a curve: crisis damage counts for less, and the score is judged against the era's difficulty
  const era = P.scoreAdj!=null && P.scoreAdj!==0, eraAdj = era ? P.scoreAdj/20 : 0;
  if (era) for (const k in t) t[k] = 57 + POL.curve*(t[k]-57) + (P.apAdj||0);
  const sc=yr.map(x=>x.score).filter(x=>x!=null), perf = sc.length ? POL.perf*(sc.reduce((a,x)=>a+x,0)/sc.length + eraAdj - 5) : 0;
  for (const k in t) t[k] += perf;
  const drag = POL.ruling*pol.qInOffice - (pol.honey>0?POL.honeymoon:0) + hang*(era?POL.curve:1);
  for (const k in t) t[k] = clampN(t[k]-drag, 5, 95);
  return t;
}
function approvalOverall(pol){ let s=0, w=0; for (const b of BLOCS){ s+=pol.ap[b.k]*pol.sizes[b.k]; w+=pol.sizes[b.k]; } return s/w; }
// mods: {all: number, bloc: {k: number}}
function updateApproval(E, pol, mods={}){
  const t=blocTargets(E,pol);
  for (const b of BLOCS){
    let a = pol.ap[b.k] + POL.speed*(t[b.k]-pol.ap[b.k]) + (mods.all||0) + ((mods.bloc||{})[b.k]||0);
    pol.ap[b.k] = clampN(a, 2, 98);
  }
  if (!pol.inOffice || pol.humanOpp){ pol.qInOffice++; if (pol.honey>0) pol.honey--; return null; } // the human player is the opposition: no AI attack ads
  // opposition attack ads hit the least happy large bloc
  const big = BLOCS.filter(b=>pol.sizes[b.k]>=20).sort((x,y)=>pol.ap[x.k]-pol.ap[y.k])[0];
  pol.ap[big.k] = clampN(pol.ap[big.k]-POL.attack, 2, 98);
  if (pol.opp==='technocrat' && E.h[E.h.length-1].fg>.5) for (const b of BLOCS) pol.ap[b.k]=clampN(pol.ap[b.k]-1,2,98);
  pol.qInOffice++; if (pol.honey>0) pol.honey--;
  return big.k;
}
// government's vote share and seats; noise is a standard normal draw
function runElection(pol, noise){
  const gov = approvalOverall(pol) + POL.noise*noise;
  const seats = Math.round(clampN(50 + POL.amp*(gov-50), 5, 95));
  return {gov, seats, govWins: seats>50};
}
function budgetShare(pol, bipartisan){
  if (bipartisan) return 1;
  let s = pol.seats>=60 ? 1 : pol.seats>50 ? .75 : .5;
  if (pol.opp==='hardliner' && pol.inOffice) s -= .15;
  return clampN(s, .25, 1);
}
// confidence-vote trigger check after a quarter resolves
function checkConfidence(E, pol, qn, cardTrigger, o={}){
  const P=E.P, r=E.h[E.h.length-1];
  // o.pegged: rates are set by the peg, so misses don't count. o.scenario: judge the chief against the crisis it inherited.
  const yearAgo=E.h[Math.max(0,E.h.length-5)], improving = Math.abs(r.pi-P.tgt) < Math.abs(yearAgo.pi-P.tgt)-.5;
  pol.missStreak = (!o.pegged && Math.abs(r.pi-P.tgt)>1.5 && !(o.scenario && improving)) ? pol.missStreak+1 : 0;
  if (pol.cbOut || pol.votePending || qn-pol.lastVote<4) return false;
  if (o.scenario && qn<=4) return false; // a new chief gets a year in a crisis they inherited
  const faith = o.scenario ? Math.min(.25, P.C0-.15) : .25;
  let reason='';
  if (pol.missStreak>=4) reason='Inflation has missed target by more than 1.5 points for a year';
  else if (r.C<faith) reason='Markets have lost faith in the central bank';
  else if (cardTrigger) reason='The opposition\'s "Rates Too High!" campaign forced a vote';
  if (reason){ pol.votePending=true; pol.voteReason=reason; return true; }
  return false;
}
// govWhip/oppWhip: 'for' | 'against'. Opposition seats default to voting against in proportion to lost credibility.
function holdConfidenceVote(E, pol, qn, govWhip, oppWhip, o={}){
  const C=E.h[E.h.length-1].C, govSeats=pol.seats, oppSeats=100-govSeats; // pol.seats is always the government's
  const against = (govWhip==='against'?govSeats:0) + (oppWhip==='against'?oppSeats: oppWhip==='for'?0 : oppSeats*(1-C));
  // two strikes: the first lost vote puts the chief on notice (credibility hit, rate moves capped); the second can remove
  const lost = against>50, struck = lost && ((pol.strikes||0)===0 || o.noRemove), removed = lost && !struck;
  if (struck){ pol.strikes=(pol.strikes||0)+1; pol.rateCap=qn+4; }
  pol.votePending=false; pol.lastVote=qn;
  const v={q:qn, against:Math.round(against), forV:100-Math.round(against), removed, struck, govWhip, oppWhip, reason:pol.voteReason};
  pol.votes.push(v);
  if (removed) pol.cbOut={since:qn};
  return v;
}
function dovishRate(E){ const P=E.P, r=E.h[E.h.length-1]; return Math.max(0, P.rs+P.tgt+.25*(r.pi-P.tgt)+.5*r.y - .25); }
function aiBudget(E){ // AI government: leans against the cycle, closes half the fiscal gap
  const r=E.h[E.h.length-1];
  return {tax:r.tax+Math.min(.5,r.fg/2), base:r.base+clampN(-.5*r.y,-.5,.5), inv:r.inv};
}
if (typeof module!=='undefined') module.exports={BLOCS,BLOC_SIZES,OPPOSITION,POL,newPolitics,blocTargets,approvalOverall,updateApproval,runElection,budgetShare,checkConfidence,holdConfidenceVote,dovishRate,aiBudget};
