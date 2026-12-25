const {newEconomy,step,autopilotMove,totals}=require('./engine.js');
const demo={2:{dem:1},5:{sup:1.5},9:{dem:-1.5}};
// v4 engine (credibility rebuild + reaction penalty, score floor). The v2 sheet values were mid 106.4, emerging 109.8, large 139.7.
const expect={mid:167.64,emerging:145.88,large:185.03}; // engine v4 (spending parts + exchange rate). v3: mid 164.71, emerging 147.75, large 183.28
let ok=true;
for (const k of ['mid','emerging','large']){
  const E=newEconomy(k,'easy'); const P=E.P;
  for(let q=1;q<=12;q++) step(E,{i:P.rs+P.tgt,tax:P.tax0,base:P.sp0,inv:0},demo[q]||{});
  for(let g=0;g<8;g++) step(E,autopilotMove(E),{});
  const t=totals(E); const pass=Math.abs(t.total-expect[k])<0.1;
  ok=ok&&pass; console.log(k, t.total.toFixed(2), 'expected', expect[k], pass?'PASS':'FAIL', t.tier);
}
process.exit(ok?0:1);
