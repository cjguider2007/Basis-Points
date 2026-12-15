const fs=require('fs'), vm=require('vm');
const src=fs.readFileSync('/home/claude/game/engine.js','utf8')+'\n'+fs.readFileSync('/home/claude/game/politics.js','utf8')+'\n'+fs.readFileSync('/home/claude/game/ui.js','utf8');
const el={value:'',innerHTML:'',textContent:'',dataset:{},clientWidth:600,querySelector:()=>null,querySelectorAll:()=>[]};
const ctx={console,Math,JSON,Object,Array,String,Number,Uint32Array,performance:{now:()=>0},requestAnimationFrame(){}, localStorage:{getItem:()=>'off',setItem(){},removeItem(){}},document:{querySelector:s=>s==='#app'?el:null,querySelectorAll:()=>[],getElementById:()=>null,body:{dataset:{},classList:{contains:()=>true,toggle(){}}}},ResizeObserver:class{observe(){}},scrollTo(){},BP_ONLINE:true,confirm:()=>true};
ctx.window=ctx; vm.createContext(ctx); vm.runInContext(src,ctx); const BP=ctx.BP;
BP.G={seed:5}; const g=BP.setupGame({mode:'soloF',profile:'mid',diff:'normal',kind:'endless',seed:5});
console.log('aiP', JSON.stringify(g.aiP), 'mandOpts', JSON.stringify(g.mandOpts), 'mand', JSON.stringify(g.mand));
for (let k=0;k<5;k++){ const r=BP.last(BP.G.E); BP.G.fiscalMove={tax:r.tax,base:r.base,inv:r.inv}; BP.G.choice=BP.CARDS[BP.G.card].choice?'b':null; BP.G.whip='for'; BP.G.passApplied=true; BP.resolve({tax:r.tax,base:r.base,inv:r.inv,i:r.i}); if (BP.G.phase==='election') BP.G.phase='front'; }
console.log(BP.G.log.flatMap(x=>x.news).filter(h=>/Profile/.test(h)));
console.log('mand now', JSON.stringify(BP.G.mand), JSON.stringify(BP.G.mandHits));
