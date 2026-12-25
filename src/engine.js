// Basis Points engine v4: v3 dynamics, plus GDP split into spending parts and a real exchange rate
// Basis Points engine v3 (ports tuning model3; matches Engine Prototype sheet when dp=0 and no investment)
const PROFILES = {
  emerging: {name:'Small emerging', tgt:3,rs:2,nairu:6,gp:4,a1:.8,a2:.2,a3:.5,tm:.5,b1:.2,ok:.5,st:.3,tp0:1.5,tpd:.006,thr:40,tpc:2,adj:.2,cg:.01,cl:.1,lam:.5,base:10,dcrit:90,picrit:15,ucrit:14,gold:188,steady:170,muddled:150,rho:.65,ap:.5,ay:.5,b2:.05,band:.5,ik:.3,idec:.85,ithr:3,bm:.8,ftp:.4,mu:.25,cr:.03,cb:.08,d0:45,C0:.5,tax0:25,sp0:25},
  mid: {name:'Mid-size advanced', tgt:2,rs:1,nairu:5,gp:2,a1:.85,a2:.25,a3:.6,tm:.5,b1:.2,ok:.5,st:.4,tp0:.5,tpd:.002,thr:60,tpc:1.5,adj:.1,cg:.015,cl:.1,lam:.5,base:10,dcrit:150,picrit:15,ucrit:12,gold:188,steady:170,muddled:150,rho:.7,ap:.5,ay:.5,b2:.05,band:.5,ik:.3,idec:.85,ithr:3,bm:.8,ftp:.3,mu:.25,cr:.03,cb:.08,d0:60,C0:.6,tax0:35,sp0:35},
  large: {name:'Large reserve currency', tgt:2,rs:.5,nairu:4.5,gp:1.8,a1:.85,a2:.25,a3:.7,tm:.5,b1:.15,ok:.5,st:.45,tp0:.3,tpd:.0008,thr:90,tpc:1,adj:.07,cg:.015,cl:.1,lam:.5,base:10,dcrit:200,picrit:15,ucrit:12,gold:188,steady:170,muddled:150,rho:.65,ap:.5,ay:.5,b2:.05,band:.5,ik:.3,idec:.85,ithr:3,bm:.8,ftp:.2,mu:.25,cr:.03,cb:.08,d0:100,C0:.6,tax0:32,sp0:33}
};
// GDP spending parts. Each part carries its own piece of the output gap; the pieces always add up to y.
// c consumption, ib business investment, ih housing, ip public investment, g government, nx net exports
const PARTS = ['c','ib','ih','ip','g','nx'];
const PART_NAME = {c:'Consumer spending', ib:'Business investment', ih:'Housing', ip:'Public investment', g:'Government spending', nx:'Net exports'};
// shares of GDP by country (for growth contributions); net exports are the trade balance
const SHARES = {emerging:{c:.62,ib:.14,ih:.04,ip:.03,g:.15,nx:.02}, mid:{c:.56,ib:.13,ih:.05,ip:.03,g:.21,nx:.02}, large:{c:.68,ib:.13,ih:.04,ip:.03,g:.15,nx:-.03}};
// how open each economy is: currency effect on trade and on prices
const OPEN = {emerging:{kx:.035, pt:.07, ke:1.1}, mid:{kx:.02, pt:.04, ke:1}, large:{kx:.01, pt:.02, ke:.8}};
const ZERO = () => ({c:0,ib:0,ih:0,ip:0,g:0,nx:0});
const DIFFICULTY = {
  easy:{dp:0, noise:0, est:0, headlines:'exact', forecast:'exact', warn:'ahead'},
  normal:{dp:.3, noise:.15, est:.3, headlines:'exact', forecast:'noisy', warn:'indicators'},
  hard:{dp:.45, noise:.35, est:.6, headlines:'spun', forecast:'none', warn:'none'}
};
function newEconomy(profileKey, diffKey){
  const P = PROFILES[profileKey], T=P.tgt;
  const i0=P.rs+T, tpStart=P.tp0+P.tpd*Math.max(0,P.d0-P.thr)**2+P.tpc*(1-P.C0);
  const q0 = {i:i0,tax:P.tax0,base:P.sp0,inv:0,sp:P.sp0,G:0,D:0,imp:0,pie:T,rg:0,y:0,pi:T,u:P.nairu,gr:P.gp,ng:P.gp+T,
    pb:P.tax0-P.sp0,tp:tpStart,yp:ZERO(),Dp:ZERO(),e:0,tar:0,tr:0,ly:i0+tpStart,rd:i0+tpStart,rl:i0+tpStart,sh:.3,fa:0,b:0,d:P.d0,C:P.C0,imb:0,bust:0,gain:0,fg:0,loss:0,score:null,status:'Start'};
  return {profile:profileKey, diff:diffKey, P, dp:DIFFICULTY[diffKey].dp, tpStart, h:[{...q0},{...q0}]};
}
// one quarter. m = {i, tax, base, inv}; shock = {dem, sup, imbAdd, gainAdd}
function step(E, m, shock={}){
  const P=E.P, T=P.tgt, h=E.h, p=h[h.length-1], pp=h[h.length-2];
  const lagInv = h.length>=4 ? h[h.length-4].inv : 0; // investment from 4 quarters before this one
  const r = {};
  r.i=Math.max(0,m.i); r.tax=m.tax; r.base=m.base; r.inv=Math.max(0,m.inv||0); r.sp=r.base+r.inv;
  r.gain=Math.min(.5, p.gain + .0125*lagInv + (shock.gainAdd||0));
  const gp=P.gp+r.gain;
  r.G=P.rho*p.G+(shock.sup||0);
  r.D=E.dp*p.D+(shock.dem||0);
  // which parts a demand shock hits (default: households first)
  const to = shock.demTo || {c:.6, ib:.25, ih:.15};
  const pD = p.Dp||ZERO(); r.Dp = ZERO(); for (const k of PARTS) r.Dp[k] = E.dp*pD[k] + (shock.dem||0)*(to[k]||0);
  // tariffs (% on imports) and transfers (% of GDP) are new fiscal tools; both default to last quarter
  r.tar = m.tar!=null ? Math.max(0,Math.min(25,m.tar)) : (p.tar||0);
  r.tr = m.tr!=null ? Math.max(0,m.tr) : (p.tr||0);
  const mix = m.mix || p.mix || {inc:.5, corp:.2, sales:.3}; r.mix = mix;
  // fiscal impulse by part: government buys, public investment, and taxes/transfers on households and firms
  const dTr=r.tr-(p.tr||0), pm=p.mix||{inc:.5,corp:.2,sales:.3}, sh=(x)=>((x.inc||0)+(x.corp||0)+(x.sales||0))||1;
  const piece=(x,t,k)=>t*(x[k]||0)/sh(x), dI=piece(mix,r.tax,'inc')-piece(pm,p.tax,'inc'), dC=piece(mix,r.tax,'corp')-piece(pm,p.tax,'corp'), dS=piece(mix,r.tax,'sales')-piece(pm,p.tax,'sales');
  const impP = {g:r.base-p.base, ip:r.inv-p.inv, c:-P.tm*(dI+dS)*1.1 + .8*dTr, ib:-P.tm*dC*.6};
  r.stx = .2*dS; // a sales tax rise nudges prices up once
  r.imp=(r.sp-p.sp)-P.tm*(r.tax-p.tax) + .8*dTr;
  r.impP=impP;
  r.pie=p.C*T+(1-p.C)*Math.max(p.pi,-1); // wages rarely fall fast, so expectations of deflation bottom out near -1%
  r.rg=r.i-r.pie-P.rs;
  const trig = p.imb>P.ithr;
  r.bust = trig ? -P.bm*p.imb : 0;
  r.imb = trig ? 0 : P.idec*p.imb + P.ik*(Math.max(0,p.y)+Math.max(0,-p.rg)) + (shock.imbAdd||0);
  if (!trig && m.qe==='buy') r.imb += .15; // buying bonds feeds asset prices
  if (!trig && shock.ltv) r.imb = Math.max(0, r.imb - .12*shock.ltv); // loan limits slow the build-up
  if (shock.imbReset){ r.imb=0; }
  if (shock.lolr) r.bust *= .5; // emergency lending halves a bust
  // exchange rate (% above normal; higher = stronger). Real rate gap pulls money in; debt risk pushes it out.
  const O = OPEN[E.profile] || OPEN.mid;
  if (shock.pegged) r.e = (p.e||0)*.5 + (shock.deval||0); else r.e = .7*(p.e||0) + O.ke*r.rg*.35 - .3*(p.tp-E.tpStart) + (shock.fx||0);
  r.e = Math.max(-25, Math.min(25, r.e));
  // trade: strong currency and tariff retaliation cut exports; a boom pulls in imports; partner slumps via demand shocks
  const nxImp = -O.kx*(p.e||0) - .03*Math.max(0,p.y) - .02*Math.max(0,(r.tar||0)-(p.tar||0))*4 + (shock.world||0);
  const yp = p.yp || ZERO(), pIP = p.impP || {}, pDp = pD;
  const rate = -P.a2*pp.rg, borrow = -P.ftp*(p.tp-E.tpStart), bust = r.bust;
  r.yp = {
    c:  P.a1*yp.c  + .25*rate + .2*borrow + P.a3*(pIP.c||0)  + r.Dp.c  + .2*bust,
    ib: P.a1*yp.ib + .4*rate  + .5*borrow + P.a3*(pIP.ib||0) + r.Dp.ib + .3*bust,
    ih: P.a1*yp.ih + .35*rate + .3*borrow - .3*(shock.ltvD||0)  + r.Dp.ih + .5*bust,
    ip: P.a1*yp.ip + P.a3*(pIP.ip||0) + r.Dp.ip,
    g:  P.a1*yp.g  + P.a3*(pIP.g||0)  + r.Dp.g,
    nx: P.a1*yp.nx + nxImp + r.Dp.nx
  };
  // if the previous quarter came from an older save without parts, put its whole gap in consumption
  if (!p.yp) r.yp.c += P.a1*p.y;
  r.y = PARTS.reduce((a,k)=>a+r.yp[k],0);
  // import prices: a weaker currency and tariffs push prices up
  r.ipx = -O.pt*((r.e)-(p.e||0)) + .08*((r.tar||0)-(p.tar||0));
  r.pi = r.pie + P.b1*p.y + P.b2*Math.max(0,p.y)**2 + r.G + r.ipx + (r.stx||0);
  // what drove this quarter (for the central bank's staff charts)
  r.cy = {mom:P.a1*p.y, rate:-P.a2*pp.rg, fis:P.a3*p.imp, shock:r.D, bust:r.bust, borrow:-P.ftp*(p.tp-E.tpStart)};
  r.cp = {exp:r.pie-T, dem:P.b1*p.y+P.b2*Math.max(0,p.y)**2, sup:r.G+(r.stx||0), imp:r.ipx};
  r.u = P.nairu - P.ok*r.y;
  r.gr = gp + 4*(r.y-p.y);
  r.ng = r.gr + r.pi;
  r.pb = r.tax - r.sp - r.tr + .1*(r.tar||0) + P.st*r.y; // tariffs raise some revenue (imports ~15% of GDP, shrinking as tariffs rise)
  r.tp = P.tp0 + P.tpd*Math.max(0,p.d-P.thr)**2 + P.tpc*(1-p.C);
  // debt issuance: short-term share drifts 5 points a quarter toward the Treasury's choice
  const tgtSh = {short:.6, bal:.3, long:.1}[m.iss];
  r.iss = m.iss || p.iss || 'bal';
  r.sh = tgtSh===undefined ? p.sh : p.sh + Math.max(-.05, Math.min(.05, tgtSh-p.sh));
  r.fa = shock.auction ? 2 : Math.max(0, (p.fa||0)-1); // failed auction: +0.75 term premium for two quarters
  if (r.fa>0) r.tp += .75;
  // bond buying: the central bank's holdings (% of GDP) push the term premium down 0.04 per point
  r.qe = m.qe || 'hold';
  r.b = Math.max(0, Math.min(30, (p.b||0) + (r.qe==='buy'?3:r.qe==='sell'?-3:0)));
  r.tp = Math.max(-.3, r.tp - .05*r.b);
  r.ly = (pp.i+p.i+r.i)/3 + r.tp;
  r.rl = (1-P.adj)*p.rl + P.adj*r.ly;   // long debt reprices slowly toward the 10-year yield
  r.rd = r.sh*r.i + (1-r.sh)*r.rl;      // short debt pays the policy rate right away
  r.d = p.d*(1+(r.rd-r.ng)/400) - r.pb/4;
  r.fg = Math.max(0, r.d*(r.rd-r.ng)/100 - r.pb);
  // shock.credTgt: in an inherited crisis, markets judge progress (inflation a point below a year ago), not the final target
  const lean = shock.credTgt!=null && r.rg>0; // the bank is leaning against inflation (positive real rate)
  const supX = lean ? r.G : (shock.sup||0); // in scenarios markets look through the whole supply shock, if the bank is leaning against it
  let dev = r.pi-supX-T;
  if (lean && dev>0) dev = Math.max(0, r.pi-supX-Math.max(T, shock.credTgt));
  const miss = Math.abs(dev);
  // markets also judge the reaction: inflation off target while the real rate leans the wrong way costs extra credibility
  const gap = dev, behind = (gap>P.band && r.rg<=0) || (gap<-P.band && r.rg>=0 && r.i>.05); // no blame for failing to cut below zero
  r.C = Math.min(1,Math.max(0, p.C + P.cg + (shock.pegged ? 0 : (miss<=P.band ? P.cr : -P.cl*(miss-P.band)*(r.i<=.05 && gap<0 ? .5 : 1)) - (behind ? P.cb : 0)) - (shock.lolr ? .1 : 0) - (shock.credHit||0) - (m.qe==='buy' && gap>P.band ? .03 : 0)));
  r.loss = (r.pi-T)**2 + P.lam*r.y**2 + P.mu*r.fg;
  r.score = Math.max(P.base - r.loss, -P.base); // floor each quarter at -10 so totals stay readable
  r.status = r.d>P.dcrit ? 'Debt crisis' : r.pi>P.picrit ? 'Inflation crisis' : r.u>P.ucrit ? 'Depression' : 'OK';
  h.push(r); return r;
}
function autopilotMove(E){
  const P=E.P, p=E.h[E.h.length-1];
  // autopilot government closes half of any fiscal gap each quarter (max 0.5 points of GDP)
  return {i:Math.max(0,P.rs+p.pi+P.ap*(p.pi-P.tgt)+P.ay*p.y), tax:p.tax+Math.min(.5,(p.fg||0)/2), base:p.base, inv:p.inv, iss:p.C<.4?'long':'bal'};
}
function totals(E, played=12){
  const q=E.h.slice(2), P=E.P;
  const inPlay=q.slice(0,played).reduce((a,r)=>a+r.score,0), ghost=q.slice(played).reduce((a,r)=>a+r.score,0);
  const bonus=20*(q.length?q[q.length-1].gain:0);
  const fails=q.filter(r=>r.status!=='OK').length;
  // scale to the standard 20 quarters (12 in play + 8 ghost) so longer or shorter games compare fairly
  const total=(q.length && q.length!==20 ? (inPlay+ghost)*20/q.length : inPlay+ghost)+bonus+(P.scoreAdj||0);
  const tier = fails>0?'Collapse': total>=P.gold?'Golden Age': total>=P.steady?'Steady Hands': total>=P.muddled?'Muddled Through':'Lost Decade';
  return {inPlay,ghost,bonus,total,fails,tier};
}
function clone(E){ return {...E, h:E.h.map(r=>({...r}))}; }
if (typeof module!=='undefined') module.exports={PARTS,PART_NAME,SHARES,OPEN,PROFILES,DIFFICULTY,newEconomy,step,autopilotMove,totals,clone};
