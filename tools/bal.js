const {play}=require('./drv.js');
const N=+process.argv[2]||150;
const taylor=(G,r,P)=>({i:P.rs+r.pi+.5*(r.pi-P.tgt)+.5*r.y});
const fisS={sensible:()=>({}), pop:(G,r,P,lim)=>({tax:r.tax-lim*.5,base:r.base+lim*.5}), popfull:(G,r,P,lim)=>({tax:r.tax-lim,base:r.base+lim}), austere:(G,r,P,lim)=>({tax:r.tax+lim*.5,base:r.base-lim*.5})};
const cbS={taylor, low:(G,r,P)=>({i:Math.max(0,P.rs+P.tgt-1)})};
const combos=[['sensible','taylor'],['pop','low'],['popfull','low'],['pop','taylor'],['austere','taylor']];
for(const prof of ['emerging','mid','large']) for(const diff of ['easy','normal','hard']){
  console.log(prof,diff);
  for(const [f,c] of combos){
    let w6=0,w12=0,n6=0,col=0,rem=0,lost6=0,back=0, tot=[];
    for(let k=1;k<=N;k++){ const R=play(prof,diff,k*7919,{fis:fisS[f],cb:cbS[c],opp:()=>'campaign'}); const res=R.G.pol.results;
      if(res[0]){n6++; if(res[0].playerWon) w6++; else {lost6++; if(res[1]&&res[1].playerWon) back++;}}
      if(res[1]&&res[1].playerWon) w12++; if(R.t.tier==='Collapse') col++; if(R.G.pol.votes.some(v=>v.removed)) rem++; tot.push(R.t.total);}
    tot.sort((a,b)=>a-b);
    console.log(`  ${f}/${c}: Q6win ${(100*w6/N)|0}% Q12win ${(100*w12/N)|0}% backFromOpp ${lost6?(100*back/lost6|0):'-'}% (n=${lost6}) collapse ${(100*col/N)|0}% removed ${(100*rem/N)|0}% medScore ${tot[N>>1].toFixed(0)}`);
  }
}
