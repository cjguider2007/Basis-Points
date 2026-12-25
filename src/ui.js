{
/* ---------- helpers ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const f1 = x => (Math.round(x*10)/10).toFixed(1);
const f2 = x => (Math.round(x*100)/100).toFixed(2);
const sgn = x => (x>0?'+':'') + f1(x);
function rng(){ let t = (G.seed += 0x6D2B79F5); t = Math.imul(t ^ t>>>15, t|1); t ^= t + Math.imul(t ^ t>>>7, t|61); return ((t ^ t>>>14)>>>0)/4294967296; }
function gauss(){ let u=0,v=0; while(!u) u=rng(); while(!v) v=rng(); return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v); }
const pick = a => a[Math.floor(rng()*a.length)];

/* ---------- content ---------- */
const CARDS = {
  quiet:{name:'Quiet Quarter', sev:'Quiet', w:4, desc:'Nothing happens. Enjoy it.', head:['Nothing Happens; Economists Unsure How to Feel','Nothing Happens']},
  oil:{name:'Oil Shock', sev:'Major', w:2, desc:'Prices jump while output stalls. Inflation pressure lingers for about a year.', fx:{sup:1.5},
       head:['Oil Up 40%; Prices Expected to Rise 1.5 Points; Bicycle Stocks Soar','Gas Station Signs Need More Digits']},
  harvest:{name:'Bumper Harvest', sev:'Minor', w:2, good:true, desc:'Food prices fall. A little free disinflation.', fx:{sup:-0.6},
       head:['Record Harvest Cuts Food Prices 8%; Nation Eats Its Feelings Cheaply','Groceries Briefly Affordable']},
  housing:{name:'Housing Boom', sev:'Minor', w:2, good:true, trap:true, desc:'Demand rises for three quarters and financial imbalances build. Ride it too long and it busts.', fx:{demTo:{ih:.6,c:.4}, dem:.4, imbAdd:.6}, later:[{dem:.4},{dem:.4}],
       head:["House Prices Up 15% in a Year; Everyone's Cousin Now a Landlord",'Nation Learns Word "Flip"']},
  tech:{name:'Tech Boom', sev:'Minor', w:1, good:true, trap:true, desc:'A real productivity gain, plus a burst of demand and some froth.', fx:{demTo:{ib:.7,c:.3}, dem:.3, gainAdd:.1, imbAdd:.4},
       head:['Productivity Jumps as Robots Learn Spreadsheets; Stocks Up 30%','Everyone Is a Genius Again']},
  partner:{name:'Trading Partner Recession', sev:'Major', w:2, desc:'Exports fall and demand drops.', fx:{demTo:{nx:.6,ib:.25,c:.15}, dem:-1},
       head:['Exports Down 12% as Neighbor Slumps; Neighbor Blames Us','Trouble Next Door Comes Over for Dinner']},
  confidence:{name:'Confidence Slump', sev:'Minor', w:1, desc:'Households get nervous and stop spending.', fx:{demTo:{c:.8,ib:.2}, dem:-.6},
       head:['Consumer Confidence Falls to 3-Year Low; Malls Echo','Nation Hides Its Wallet']},
  bankrun:{name:'Bank Run', sev:'Crisis', w:3, eligible:E=>last(E).imb>1.5, desc:'Built-up financial imbalances snap. Credit freezes and demand drops hard.', fx:{demTo:{ib:.4,ih:.3,c:.3}, dem:-1.5, imbReset:true},
       head:['Depositors Pull $40 Billion From Banks; Mattress Sales Surge','Lines Form Outside Banks, Not for Free Lollipops']},
  strike:{name:'General Strike', sev:'Major', w:1, choice:{q:'Unions demand a big raise. The government decides.', a:{label:'Concede the raise', fx:{sup:.8}, note:'Wage-price spiral risk'}, b:{label:'Refuse', fx:{dem:-.8}, note:'Output falls this quarter'}},
       desc:'Unions walk out. The government chooses how to respond.', head:['Unions Demand 9% Raise; Nation Learns Who Actually Does the Work','Everybody Stops']},
  pandemic:{name:'Pandemic', sev:'Crisis', w:1, once:true, choice:{q:'A new virus is spreading. The government decides.', a:{label:'Lock down', fx:{dem:-2, demTo:{c:.8,ib:.2}}, note:'Deep drop now, over faster'}, b:{label:'Stay open', fx:{dem:-.8, sup:.5}, later:[{sup:.5}], note:'Smaller drop, labor shortages push prices up'}},
       desc:'A virus spreads. The government chooses lockdown or not.', head:['Outbreak Declared; Government Must Choose Lockdown or Not','Country Holds Its Breath, Literally']},
  ratesHigh:{name:'"Rates Too High!" Campaign', sev:'Major', w:()=>G.pol.opp==='populist'?2:1, eligible:E=>!G.pol.cbOut && last(E).i > E.P.rs+E.P.tgt, desc:'The opposition blames the central bank for hard times. Credibility dips and lawmakers vote on the central bank chief next quarter.', fx:{credHit:.03},
       head:['Opposition Launches Campaign Against Central Bank; Has Never Heard of Inflation','Opposition Discovers the Central Bank Exists']},
  bipartisan:{name:'Bipartisan Moment', sev:'Minor', w:1, good:true, desc:"The next budget passes exactly as proposed, whatever the seat count.", pol:'bipartisan',
       head:['Rival Parties Agree to Pass Budget; Experts Check for Gas Leak','Unprecedented Peace Breaks Out in Capital']},
  scandal:{name:'Government Scandal', sev:'Major', w:1, desc:'A minister is caught with a hand in the till. Government approval falls 6 points in every bloc.', pol:'scandal',
       head:['Minister Caught Expensing Yacht as "Fiscal Stimulus"; Approval Sinks','Government Finds New Way to Embarrass Itself']}
};
const AGENDAS = {
  fiscal:[
    {id:'debt', t:'Finish with debt/GDP below where you started', check:E=>q(E,PL()).d < E.P.d0},
    {id:'notax', t:'Never raise taxes', check:E=>E.h.slice(2,2+PL()).every((r,i,a)=>r.tax <= (i?a[i-1].tax:E.P.tax0)+1e-9)},
    {id:'legacy', t:'Raise potential growth by at least 0.2 points', check:E=>q(E,PL()).gain>=0.2-1e-9},
    {id:'gap', t:'Never take the fiscal gap penalty 4 quarters in a row', check:E=>{let run=0;for(const r of E.h.slice(2,2+PL())){run=r.fg>.05?run+1:0; if(run>=4) return false;} return true;}},
    {id:'trust', t:"Finish with the prime minister's trust at 60 or more", check:(E,G)=>(G.pm?G.pm.trust:60)>=60},
    {id:'keepjob', t:'Never lose a confidence vote as finance minister', check:(E,G)=>!G.pm || G.pm.lastLoss<0},
    {id:'retirees', t:'Keep retirees above 45% approval all game', check:(E,G)=>(G.pol.minRetirees??100)>45},
    {id:'invest', t:'Finish with business and public investment both above normal', check:E=>{const y=q(E,PL()).yp||{}; return (y.ib||0)>0 && (y.ip||0)>0;}},
    {id:'trade', t:'Never let net exports cut more than 1 point from growth in a quarter', check:E=>{for(let n=1;n<=PL();n++){ if (contribTrue(E,n).nx < -1) return false; } return true;}},
    {id:'jobs', t:'Keep unemployment within 1 point of its natural rate every quarter', check:E=>E.h.slice(2,2+PL()).every(r=>Math.abs(r.u-E.P.nairu)<=1)}
  ],
  cb:[
    {id:'avg', t:'Average inflation within 0.5 points of target', check:E=>Math.abs(E.h.slice(2,2+PL()).reduce((a,r)=>a+r.pi,0)/PL()-E.P.tgt)<=.5},
    {id:'cred', t:'Finish with credibility above 0.8', check:E=>q(E,PL()).C>.8},
    {id:'neutral', t:'Finish with the policy rate above neutral', check:E=>q(E,PL()).i>E.P.rs+E.P.tgt},
    {id:'nocuts', t:'Never cut rates two quarters in a row', check:E=>{const a=E.h.slice(1,2+PL());for(let k=2;k<a.length;k++){if(a[k].i<a[k-1].i-1e-9&&a[k-1].i<a[k-2].i-1e-9)return false;}return true;}},
    {id:'survive', t:'Never be removed, and never use emergency lending', check:(E,G)=>!G.pol.votes.some(v=>v.removed) && !G.pol.usedLolr},
    {id:'fx', t:'Keep the currency within 5% of normal every quarter', check:E=>E.h.slice(2,2+PL()).every(r=>Math.abs(r.e||0)<=5)},
    {id:'homes', t:'Never let housing cut more than 1 point from growth in a quarter', check:E=>{for(let n=1;n<=PL();n++){ if (contribTrue(E,n).ih < -1) return false; } return true;}},
    {id:'nobust', t:'No financial bust while the game is in play', check:E=>E.h.slice(2,2+PL()).every(r=>r.bust===0)}
  ]
};
const last = E => E.h[E.h.length-1];
const q = (E,n) => E.h[n+1]; // quarter n (1-based) lives at index n+1

/* ---------- game kinds: scenarios, campaign chain, endless ---------- */
const COUNTRIES = {
  emerging:{name:'Republic of Volatilia', short:'Volatilia', cur:'the Swing', capital:'Port Margin', paper:'The Volatilia Ticker', party:'Forward Volatilia',
    opp:{populist:"People's Promise Party", technocrat:'Spreadsheet Alliance', hardliner:'Iron Purse Front'}, crest:'zig', col:['#c8102e','#f2a900'], kind:'small emerging economy'},
  mid:{name:'Grand Duchy of Basispointe', short:'Basispointe', cur:'the Point', capital:'Quarter Hall', paper:'The Basispointe Bulletin', party:'Steady Hands Coalition',
    opp:{populist:'Free Lunch Party', technocrat:'Sensible Graphs League', hardliner:'Balanced Books Brigade'}, crest:'pct', col:['#1f4e79','#d4af37'], kind:'mid-size advanced economy'},
  large:{name:'Federation of Printmoria', short:'Printmoria', cur:'the Printmark', capital:'Pressworks', paper:'The Printmoria Press', party:'Union of Prudent Provinces',
    opp:{populist:'Bread & Circuses Party', technocrat:'Technocratic Centre', hardliner:'Hard Money Caucus'}, crest:'press', col:['#2e6b3a','#e8e3d3'], kind:'large reserve-currency economy'}
};
const country = () => COUNTRIES[G.profile] || COUNTRIES.mid;
function crest(c=country(), size=34){
  const [a,b]=c.col, icon = c.crest==='zig' ? `<polyline points="7,25 12,14 17,22 22,10 27,18" fill="none" stroke="${b}" stroke-width="3" stroke-linejoin="round"/>`
    : c.crest==='pct' ? `<text x="17" y="27" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="20" fill="${b}">%</text>`
    : `<circle cx="17" cy="19" r="8.5" fill="${b}"/><text x="17" y="24" text-anchor="middle" font-family="Georgia,serif" font-weight="700" font-size="13" fill="${a}">P</text>`;
  return `<svg class="crest" width="${size}" height="${size*40/34}" viewBox="0 0 34 40" aria-hidden="true"><path d="M2 2H32V20Q32 34 17 38Q2 34 2 20Z" fill="${a}" stroke="currentColor" stroke-width="1.5"/>${icon}</svg>`;
}
const paperTitle = () => `${crest()}<em class="pname">${esc(country().paper)}</em>`;
const LEN = () => G.endless ? 1e9 : (G.len||12);
const PL = () => (G && G.played) || (G && G.len) || 12;
const endlessMult = () => 1 + .15*Math.floor(((G.qn||1)-1)/4);
Object.assign(CARDS, {
  sc_crash:{name:'Market Crash', sev:'Crisis', w:0, desc:'Share prices collapse over two days. The financial bubble bursts, and spending falls hard.', fx:{demTo:{c:.5,ib:.5}, imbAdd:4, dem:-1.5}, later:[{dem:-1}],
    head:['Stocks Lose a Quarter of Their Value in Two Days; Brokers Seen Staring Out Windows','The Party Is Over']},
  sc_tariff:{name:'Tariff War', sev:'Major', w:0, desc:'Lawmakers raise tariffs sharply. Trading partners retaliate and exports shrink for a year.', fx:{demTo:{nx:.8,ib:.2}, dem:-.8}, later:[{dem:-.6},{dem:-.4}],
    head:['Congress Slaps Tariffs on 20,000 Goods; Neighbors Return the Favor','Everybody Builds a Wall']},
  sc_goldrun:{name:'Panic and Gold Drain', sev:'Crisis', w:0, pegUp:2, desc:'Banks fail by the thousand while money flees abroad. Defending the peg forces the anchor rate up 2 points.', fx:{demTo:{c:.4,ib:.4,nx:.2}, dem:-1.5, imbReset:true, credHit:.05},
    head:['Thousands of Banks Suspended; Central Bank Raises Rates to Keep Gold From Leaving','Money Leaves; Rates Go Up Anyway']},
  sc_holiday:{name:'Bank Holiday', sev:'Crisis', w:0, desc:'Every bank in the country is ordered shut while officials sort the sound from the sunk.', fx:{demTo:{c:.5,ib:.5}, dem:-1, credHit:.03},
    head:['All Banks Closed by Order; Nation Pays in IOUs and Chickens','Banks Take a Day Off. Then Another.']},
  sc_controls:{name:'Wage and Price Freeze', sev:'Major', w:0, desc:'Prices and wages are frozen by law. Inflation looks tame for now, but the pressure comes back when controls end.', fx:{sup:-1}, later:[{sup:-.6},{},{},{sup:.9},{sup:.6}],
    head:['Government Freezes Wages and Prices for 90 Days; Economists Mutter','Inflation Banned by Law']},
  sc_embargo:{name:'Oil Embargo', sev:'Crisis', w:0, desc:'Oil producers cut off supply. Fuel prices quadruple within months; prices jump and output stalls.', fx:{demTo:{c:.6,ib:.2,nx:.2}, sup:2, dem:-.6}, later:[{sup:1}],
    head:['Oil Embargo Declared; Price Per Barrel Quadruples; Odd-Even Gas Days Begin','Lines Around the Block, at the Pump']},
  sc_slump:{name:'Recession Begins', sev:'Major', w:0, desc:'Spending and hiring stall across the economy.', fx:{dem:-1.2},
    head:['Economy Shrinks; Factories Cut Shifts','Recession Arrives Right on Schedule']},
  sc_slump2:{name:'Deep Recession', sev:'Crisis', w:0, desc:'A second, deeper downturn. Layoffs spread for more than a year.', fx:{demTo:{c:.5,ib:.35,ih:.15}, dem:-1.6}, later:[{dem:-.8}],
    head:['Second Recession in Two Years; Unemployment Heads for Double Digits','It Gets Worse']},
  sc_froth:{name:'Everything Is Up', sev:'Minor', w:0, good:true, trap:true, desc:'Stocks and land prices hit records. Spending booms and the bubble grows.', fx:{demTo:{ih:.4,c:.4,ib:.2}, dem:.4, imbAdd:1},
    head:['Stock Index Closes at All-Time High; Palace Grounds Said to Be Worth More Than a State','Line Only Goes Up']},
  sc_burst:{name:'The Bubble Bursts', sev:'Crisis', w:0, desc:'The stock market halves from its peak and land prices start a long slide.', fx:{demTo:{ih:.4,ib:.4,c:.2}, imbAdd:3, dem:-.8},
    head:['Stocks Fall by Half From Peak; Golf Memberships Hit the Market','Down Is the New Up']},
  sc_attack:{name:'Currency Attack', sev:'Major', w:0, pegUp:1.5, desc:'Depositors and investors pull money out. Defending the peg forces the anchor rate up 1.5 points.', fx:{demTo:{ib:.6,c:.4}, dem:-.5, credHit:.05},
    head:['Deposits Flee as Political Crisis Deepens; Peg Defended at Any Cost','Money Votes With Its Feet']},
  sc_freeze:{name:'Deposit Freeze', sev:'Crisis', w:0, desc:'A bank run forces a cap on withdrawals. Aid is suspended, the government falls, and the country defaults.', fx:{dem:-2, imbReset:true, credHit:.1},
    head:['Withdrawals Capped at 250 a Week; President Resigns; Country Defaults','Banks Shut the Door']},
  sc_float:{name:'Forced Float', sev:'Crisis', w:0, pegBreak:true, desc:'The peg is abandoned by law. If it still stands, it breaks now: the currency falls and import prices jump.', fx:{},
    head:['Peg Law Repealed; Currency Plunges; Savings Converted at a Loss','The Peg Is Dead']},
  sc_subprime:{name:'Mortgage Defaults Spread', sev:'Major', w:0, desc:'Risky home loans go bad and the losses spread through the banks. The bubble is about to burst.', fx:{demTo:{ih:.8,c:.2}, imbAdd:1.5, dem:-.3},
    head:['Mortgage Lenders Fold One by One; Banks Insist Exposure "Contained"','Contained, They Said']},
  sc_lehman:{name:'Investment Bank Fails', sev:'Crisis', w:0, desc:'A giant investment bank goes bankrupt. Credit markets freeze, an insurer needs a rescue, and lawmakers reject the first bailout.', fx:{demTo:{ib:.5,ih:.3,c:.2}, dem:-2.5, imbReset:true, credHit:.05}, later:[{dem:-1}],
    head:['Investment Bank Files for Bankruptcy; Insurer Rescued; House Says No to Bailout','The Week Wall Street Broke']},
  sc_svb:{name:'Regional Bank Fails', sev:'Crisis', w:0, desc:'A fast-growing bank collapses after a run on its deposits. Officials guarantee all deposits to stop the panic spreading.', fx:{demTo:{ib:.6,c:.4}, dem:-.8, imbReset:true},
    head:['Regional Bank Fails in 48 Hours; All Deposits Guaranteed','Bank Run, Now With Apps']}
});
const SCEN = {
  depression:{title:'The Long Slide', era:'The Great Depression, United States', years:'1929–1933', profile:'mid', len:16,
    tierAdj:-112, apAdj:8, start:{i:5, pi:0, C:.6, d:16, imb:2.8, y:1}, peg:{anchor:5, name:'gold standard'}, crit:{ucrit:20},
    script:{2:'sc_crash', 4:'sc_tariff', 6:'bankrun', 10:'sc_goldrun', 15:'sc_holiday'},
    intro:'A decade of boom has share prices at records, and the currency is tied to gold. Bankers say the good times are permanent.',
    reveal:['This was the start of the Great Depression in the United States. Stocks crashed on Black Thursday and Black Tuesday in October 1929, falling 25% in two days.','The Smoot-Hawley Tariff was signed in June 1930 and trading partners retaliated. A banking crisis began in November 1930, with over 800 banks closed by January 1931. In late 1931 the Fed raised rates to defend the currency while over 2,100 banks were suspended.','By the inauguration on March 4, 1933, unemployment had reached 25%, and a national bank holiday began on March 6.']},
  oil:{title:'Black Gold', era:'The first oil shock, United States', years:'1971–1975', profile:'mid', len:16,
    tierAdj:-51, apAdj:-10, start:{i:5, pi:4.5, C:.6, d:35, y:.5}, crit:{picrit:18},
    script:{1:'sc_controls', 10:'sc_embargo'},
    intro:'Inflation is creeping up and the government has just frozen wages and prices. The fuel that runs the economy comes from abroad.',
    reveal:['This was the United States from 1971 to 1975. On August 15, 1971, the government froze wages and prices and ended the dollar\'s convertibility into gold; exchange rates went from fixed to floating over 1972 and 1973.','War began on October 6, 1973, and Arab oil producers announced an embargo on October 19. Oil reached $11.65 a barrel in January 1974, up from $2.90 before the embargo. Inflation hit 11% in 1974.','A recession ran from November 1973 to March 1975, and unemployment peaked at 9% in May 1975.']},
  volcker:{title:'Breaking the Fever', era:'The Great Disinflation, United States', years:'1979–1982', profile:'mid', len:14,
    tierAdj:-154, apAdj:17, start:{i:10, pi:10, C:.25, d:30, y:.5}, crit:{picrit:18},
    script:{1:'oil', 3:'sc_slump', 6:'oil', 9:'sc_slump2'},
    intro:'Inflation has been high for a decade and nobody believes it will come down. A new central bank chief has just taken the job.',
    reveal:['This was the United States under Fed chair Paul Volcker, who took office in August 1979. Iran\'s revolution had set off a second oil shock: oil went from about $13 a barrel in mid-1979 to $34 by mid-1980.','On October 6, 1979, the Fed switched to controlling bank reserves and money growth. A recession ran from January to July 1980, the funds rate hit a record 20% late that year, and a deeper recession followed from July 1981 to November 1982.','Unemployment peaked at 10.8% in November and December 1982, and CPI inflation was below 4% by the end of the year.']},
  bubble:{title:'Bubble Trouble', era:'Japan\'s asset bubble', years:'1989–1992', profile:'large', len:16,
    apAdj:-3, start:{i:2.5, pi:1, C:.75, d:60, imb:2.4, y:1},
    script:{3:'sc_froth', 6:'sc_burst', 10:'bankrun'},
    intro:'Share and land prices have tripled in a few years. Everyone is rich on paper, and the central bank has kept rates low.',
    reveal:['This was Japan\'s bubble. The Bank of Japan began raising rates from 2.5% in May 1989, and the Nikkei closed at its all-time high of 38,915.87 on December 29, 1989.','Rate hikes ended at 6% in August 1990; on October 1 the Nikkei fell below 20,000, about half its peak. In July 1991 a bank failed and needed deposit-insurance help for the first time.','What followed became the "lost decade": a tax rise in 1997, public money for 21 major banks in 1998, falling prices from mid-1998, zero interest rates from February 1999, and quantitative easing from March 2001.']},
  peg:{title:'One to One', era:'Argentina\'s convertibility crisis', years:'1998–2002', profile:'emerging', len:16,
    tierAdj:-174, apAdj:-11, start:{i:6, pi:1, C:.45, d:40, y:-.5}, peg:{anchor:6, name:'one-to-one dollar peg'}, crit:{ucrit:22, dcrit:200},
    script:{1:'sc_slump', 10:'sc_attack', 14:'sc_freeze', 15:'sc_float'},
    intro:'The currency has been worth exactly one dollar for years, and that promise ended hyperinflation. Now the economy is sliding and the peg ties the central bank\'s hands.',
    reveal:['This was Argentina. The peso had been convertible one-to-one with the dollar since 1991, and a depression began in mid-1998. Deposit flight began during a political crisis in October 2000.','A bank run accelerated on November 28, 2001. Withdrawals were capped at 250 pesos or dollars a week from December 1, the IMF suspended $1.3 billion in aid, the president resigned on December 20, and the country defaulted in the last week of December, one of the largest sovereign defaults in history.','The convertibility law was repealed on January 6, 2002, the peso was devalued, and dollar deposits were forcibly converted at 1.4 pesos per dollar in February.']},
  gfc:{title:'Too Big to Fail', era:'The global financial crisis, United States', years:'2007–2009', profile:'large', len:10,
    tierAdj:-57, apAdj:5, start:{i:5.25, pi:2.5, C:.8, d:62, imb:2.9, y:.5},
    script:{1:'sc_subprime', 3:'bankrun', 5:'sc_lehman', 7:'bipartisan'},
    intro:'A housing boom built on easy mortgages is starting to crack. The banks say the losses are contained.',
    reveal:['This was the United States financial crisis. Subprime failures spread in 2007, and the Fed began cutting from 5.25% in September; the rate was 3% by January 30, 2008. Bear Stearns was sold to JPMorgan in a Fed-backed rescue in March.','In September 2008 Fannie Mae and Freddie Mac were taken over, Lehman Brothers filed for bankruptcy, AIG got an $85 billion rescue, and the House rejected the first bailout bill. The $700 billion TARP was signed on October 3, quantitative easing began in November, and the rate was cut to 0 to 0.25% on December 16.','A $787 billion stimulus passed in February 2009, and unemployment peaked at 10.0%.']},
  transitory:{title:'Transitory', era:'The post-pandemic inflation, United States', years:'2022–2023', profile:'large', len:8,
    tierAdj:-21, apAdj:1, start:{i:.25, pi:6, C:.7, d:95, y:1},
    script:{1:'oil', 5:'sc_svb'},
    intro:'Rates are near zero and prices are rising faster than in decades. Officials have been calling it temporary.',
    reveal:['This was the United States in 2022 and 2023. Russia invaded Ukraine in February 2022, adding an energy shock, and the Fed made its first hike, 0.25 points, on March 16.','A 0.75-point hike on June 15 was the largest since 1994, and CPI inflation peaked at 9.1% that June. Silicon Valley Bank failed on March 10, 2023; deposits were guaranteed beyond the insured limit two days later, and the Fed still raised rates on March 22.','By July 2023 the rate was 5.25 to 5.5% after 11 hikes, and inflation was 3% in June.']}
};
const SCEN_ORDER = ['depression','oil','volcker','bubble','peg','gfc','transitory'];
const KIND_OPTS = () => [['standard','Standard game (12 quarters)'],['endless','Endless: survive as long as you can'],['chain','Campaign: play the eras in order'],...SCEN_ORDER.map(k=>['scen:'+k,`Scenario: ${SCEN[k].title} (${SCEN[k].len} quarters)`])];
function applyStart(E, s, carry){
  const P = E.P = {...E.P}, st = {...s.start};
  if (carry){ if (carry.C!=null) st.C=carry.C; if (carry.d!=null) st.d=carry.d; if (carry.imb!=null) st.imb=carry.imb; }
  const y=st.y||0, C=st.C, d=st.d, tp = P.tp0 + P.tpd*Math.max(0,d-P.thr)**2 + P.tpc*(1-C);
  P.d0=d; P.C0=C; Object.assign(P, s.crit||{});
  P.scoreAdj = -(s.tierAdj||0); P.apAdj = s.apAdj||0; // apAdj: tuned so sensible play wins the Q6 election about 65% of the time // harder eras get points back so every era is judged on the same 150/170/188 lines
  for (const r of E.h){ Object.assign(r, {i:st.i, pi:st.pi, pie:st.pi, C, d, imb:st.imb||0, y, u:P.nairu-P.ok*y, tp, ly:st.i+tp, rd:st.i+tp, rl:st.i+tp, rg:st.i-st.pi-P.rs}); }
  E.tpStart = tp;
}
function drawFor(qq){ const s=G.scen&&SCEN[G.scen]; G.nextAlt=null; G.nextP=1; if (s && s.script[qq]){ const k=s.script[qq]; if (CARDS[k].once) G.used[k]=1; return k; }
  if (DIFFICULTY[G.diff].warn==='ahead') return draw();
  // readable risk: two independent draws from the same deck, with stated odds; the next quarter honours them (so card frequencies are unchanged)
  const pool=cardPool(), a=pick(pool), b=pick(pool);
  if (a!==b){ G.nextAlt=b; G.nextP=Math.round((.4+.35*rng())*20)/20; }
  G.pendDraw=true; return a; }
function commitCard(k){ if (CARDS[k].once) G.used[k]=1; G.drawQ=(G.drawQ||0)+1; G.lastDrawn=k; if (k==='oil') G.lastOil=G.drawQ; }
function nextCard(){ let k=G.next; if (G.nextAlt && rng()>G.nextP) k=G.nextAlt; if (G.pendDraw){ commitCard(k); G.pendDraw=false; } return k; }
const MANDATES = {
  fiscal:[
    {id:'pb', t:'Keep the primary balance above −1% of GDP every quarter', check:(rows)=>rows.every(r=>r.pb>-1)},
    {id:'jobs', t:'Keep unemployment within 1 point of its natural rate every quarter', check:(rows,prev,P)=>rows.every(r=>Math.abs(r.u-P.nairu)<=1)},
    {id:'debt', t:'Finish the stretch with less debt than you started it with', check:(rows,prev)=>rows[3].d<prev.d},
    {id:'notax', t:'No tax rises', check:(rows,prev)=>rows.every((r,i)=>r.tax<=(i?rows[i-1]:prev).tax+1e-9)},
    {id:'growth', t:'Average real growth at or above the economy\'s potential rate', check:(rows,prev,P)=>rows.reduce((a,r)=>a+r.gr,0)/4>=P.gp}
  ],
  cb:[
    {id:'band', t:'Inflation within 1 point of target every quarter', check:(rows,prev,P)=>rows.every(r=>Math.abs(r.pi-P.tgt)<=1)},
    {id:'cred', t:'End the stretch with higher credibility (or above 0.9)', check:(rows,prev)=>rows[3].C>prev.C||rows[3].C>.9},
    {id:'steady', t:'Never move the rate more than 1 point in a quarter', check:(rows,prev)=>rows.every((r,i)=>Math.abs(r.i-(i?rows[i-1]:prev).i)<=1+1e-9)},
    {id:'nobust', t:'No financial bust', check:rows=>rows.every(r=>r.bust===0)},
    {id:'avg', t:'Average inflation within 0.5 points of target', check:(rows,prev,P)=>Math.abs(rows.reduce((a,r)=>a+r.pi,0)/4-P.tgt)<=.5}
  ]
};
function newMandates(from){
  const two = who => { const a=pick(MANDATES[who]); let b=pick(MANDATES[who]); for (let k=0;k<6 && b===a;k++) b=pick(MANDATES[who]); return [a.id,b.id]; };
  const f=two('fiscal'), c=two('cb');
  G.mandOpts = {fiscal:f, cb:c}; G.mand = {from, fiscal:pick(f), cb:pick(c)}; // a random one stands unless the player picks
}
function mandBox(who){
  if (!G.endless || !G.mandOpts || G.qn!==G.mand.from) return '';
  return `<fieldset class="choice"><legend>Choose your mandate for Q${G.mand.from}–Q${G.mand.from+3}</legend>${G.mandOpts[who].map(id=>{ const m=MANDATES[who].find(x=>x.id===id); return `<label><input type="radio" name="mand" value="${id}" ${G.mand[who]===id?'checked':''}> ${esc(m.t)}</label>`; }).join('')}<small>If you don't choose, the checked one stands. Hitting it earns ${who==='cb'?'+0.03 credibility':'+2 approval in every bloc'}.</small></fieldset>`;
}
function readMand(who){ const v=document.querySelector('input[name=mand]:checked')?.value; if (v && G.mand) G.mand[who]=v; }
function checkMandates(qn, news){
  const E=G.E, P=E.P, rows=[]; for (let k=qn-3;k<=qn;k++) rows.push(q(E,k)); const prev=q(E,qn-4);
  G.mandHits = G.mandHits || {fiscal:0, cb:0, n:0}; G.mandHits.n++;
  for (const who of ['fiscal','cb']){
    const m=MANDATES[who].find(x=>x.id===G.mand[who]), ok=m.check(rows,prev,P);
    if (ok){ G.mandHits[who]++;
      if (who==='fiscal' && G.pol.inOffice) for (const b of BLOCS) G.pol.ap[b.k]=Math.min(100,G.pol.ap[b.k]+2);
      if (who==='cb' && !G.pol.cbOut){ const r=last(E); r.C=Math.min(1,r.C+.03); }
    }
    news.push({h:`${who==='fiscal'?'Finance ministry':'Central bank'} ${ok?'delivers':'misses'} its mandate: ${m.t.toLowerCase()}`, s: ok ? (who==='fiscal'?'Voters notice: +2 approval in every bloc.':'Markets notice: +0.03 credibility.') : ''});
  }
}
function goalLine(who){
  if (G.endless && G.mand){ const m=MANDATES[who].find(x=>x.id===G.mand[who]); return `Mandate for Q${G.mand.from}–Q${G.mand.from+3}: <b>${esc(m.t)}</b>`; }
  const a=AGENDAS[who].find(x=>x.id===(G.agenda||{})[who]); return a ? `Secret goal: <b>${esc(a.t)}</b>` : '';
}
function chiefStatus(){
  const pol=G.pol; if (!pol) return ''; const s=pol.strikes||0;
  const pm=G.pm, tr = pm ? `<span class="${pm.trust<30?'strike':''}">PM trust ${Math.round(pm.trust)}${pm.strikes?` · FM strike ${pm.strikes} of 2`:''}</span>` : '';
  return (s ? `<span class="strike">Central bank chief: strike ${s}${G.endless?'':' of 2'}${capOn()?` · rate cap to Q${pol.rateCap}`:''}</span>` : '') + tr;
}
function voteRisk(){ // will a confidence vote probably be called next quarter?
  const pol=G.pol, E=G.E, P=E.P, r=last(E); if (!pol || pol.cbOut || pol.votePending || G.qn-pol.lastVote<3) return '';
  const faith = G.scen ? Math.min(.25, P.C0-.15) : .25;
  if (pol.missStreak>=3 && Math.abs(r.pi-P.tgt)>1.5) return 'Inflation has missed target for three quarters. One more and lawmakers will likely vote on the chief.';
  if (r.C < faith+.07) return `Credibility (${f2(r.C)}) is close to the level where lawmakers call a confidence vote (${f2(faith)}).`;
  return '';
}
const capOn = () => !!(G.pol && G.pol.rateCap && G.qn<=G.pol.rateCap);
function pegBox(){
  const p=G.peg;
  return `<div class="ctl"><span>Policy rate: tied to the ${esc(p.name)}</span><span></span><input type="hidden" id="rate" value="${p.anchor}"><output>${f2(p.anchor)}%</output>
    <small>While the ${esc(p.name)} holds, the rate is set to defend it, not by you.</small>
    <label class="chk" for="breakpeg"><input type="checkbox" id="breakpeg"> Break the ${esc(p.name)} this quarter. You set the rate from next quarter; credibility falls 0.15 and import prices jump 2 points.</label></div>`;
}
function chainKey(){ return window.NET && NET.chainKey ? NET.chainKey() : 'bp_chain'; }
function chainProgress(){ try { return JSON.parse(localStorage.getItem(chainKey())) || {idx:0, score:0}; } catch(e){ return {idx:0, score:0}; } }
function saveChain(){
  if (!G.chain || G.chainSaved) return; G.chainSaved=true;
  const t=totals(G.E, G.played), lp=q(G.E, G.played);
  const ap=G.pol.ap, avgAp=BLOCS.reduce((a,b)=>a+ap[b.k],0)/BLOCS.length;
  const prog={idx:G.chain.idx+1, score:G.chain.score+t.total, C:lp.C, d:lp.d, left:{C:lp.C, d:lp.d, imb:lp.imb, ap:{...ap}, avgAp}, from:G.scen, done:(G.chain.done||[]).concat([{scen:G.scen, total:t.total, tier:t.tier}])};
  G.chain.after=prog; try { localStorage.setItem(chainKey(), JSON.stringify(prog)); } catch(e){}
}
// build a new game state (no secret goals); used by the one-screen version and online play
function setupGame(o){
  let kind=o.kind||'standard', sc=null, chain=null, carry=null;
  let inherit=null;
  if (kind==='chain'){ const pg=o.chainProg||{idx:0,score:0}; const idx=Math.min(pg.idx, SCEN_ORDER.length-1); sc=SCEN[SCEN_ORDER[idx]]; chain={idx, score:pg.score||0, done:pg.done||[]};
    if (idx>0){ // the years in between: everything drifts halfway back to the new era's normal start
      const L=pg.left||{C:pg.C, d:pg.d, imb:0, avgAp:52}, st=sc.start, half=(a,b)=>a+.5*(b-a);
      carry={C:half(st.C, L.C), d:half(st.d, L.d), imb:Math.min(2.5, Math.max(0, half(st.imb||0, L.imb||0)))};
      inherit={from:pg.from, left:L, start:{C:st.C, d:st.d, imb:st.imb||0, avgAp:52}, now:{...carry, avgAp:half(52, L.avgAp??52)}, apLeft:L.ap};
    } }
  else if (kind.startsWith('scen:')) sc=SCEN[kind.slice(5)];
  const scid = sc ? Object.keys(SCEN).find(k=>SCEN[k]===sc) : null;
  const pr = sc ? sc.profile : o.profile;
  G = {phase:'front', mode:o.mode, profile:pr, diff:o.diff, seed:o.seed, qn:1, len: sc?sc.len:12, endless: kind==='endless', kind, scen:scid, chain,
       E:newEconomy(pr,o.diff), later:{}, used:{}, log:[], moves:[], iss:'bal', qe:'hold', read:{}, news:[], budgetNews:null};
  if (sc) applyStart(G.E, sc, carry);
  G.peg = sc && sc.peg ? {on:true, anchor:sc.peg.anchor, name:sc.peg.name} : null;
  G.pol = newPolitics(pr, pick); G.pol.pmType='centrist';
  if (inherit){ chain.inherit=inherit; if (inherit.apLeft) for (const b of BLOCS) G.pol.ap[b.k]=52+.5*((inherit.apLeft[b.k]??52)-52); }
  G.est = {rs:G.E.P.rs + DIFFICULTY[o.diff].est*gauss(), nairu:G.E.P.nairu + DIFFICULTY[o.diff].est*gauss()};
  if (G.endless){ newMandates(1); G.mandHits={fiscal:0,cb:0,n:0}; }
  if (o.mode==='soloF') G.aiP={cb:pick(Object.keys(AI_CB))}; else if (o.mode==='soloC') G.aiP={fis:pick(Object.keys(AI_FIS))};
  { const sc=G.scen&&SCEN[G.scen]; G.card = (sc && sc.script[1]) ? (()=>{ const k=sc.script[1]; if (CARDS[k].once) G.used[k]=1; return k; })() : draw(); } G.next = drawFor(2); if (CARDS[G.card].pol==='bipartisan') G.pol.bipartisan=true;
  const lead = sc ? {h:sc.title.toUpperCase()+': '+(chain?`Era ${chain.idx+1} of ${SCEN_ORDER.length}`:'A scenario'), s:sc.intro+(chain&&chain.idx>0?' You inherit the debt and credibility the last era left behind.':'')+` ${sc.len} quarters. Elections every 6 quarters.`}
    : G.endless ? {h:`${country().paper.replace(/^The /,'')} Launches; Nobody Knows When It Ends`, s:'Endless mode: play until the economy collapses. Shocks grow every 4 quarters. Each desk gets a new public mandate every 4 quarters. Elections every 6 quarters.'}
    : {h:`${country().paper.replace(/^The /,'')} Launches; Economy Assumes It Is Fine`, s:'Both of you have just taken office. The finance minister moves first each quarter and answers to the prime minister. Elections come after Q6 and Q12.'};
  const cn=country(); lead.s += ` Setting: the ${cn.name}, a ${cn.kind}. Capital: ${cn.capital}. Currency: ${cn.cur}.`;
  G.news=[lead];
  pmState(); jointState(); if (o.mode!=='multi') pmTick();
  return G;
}
// called after Q12 when players vote to extend (true) or stop (false)
function extendDecision(yes){
  if (yes){ G.len=(G.len||12)+4; G.news.unshift({h:`Both Desks Agree to Four More Quarters; Game Now Runs to Q${G.len}`, s:''}); return advance(); }
  endPlay();
}
function advance(){
  const elect=G.pendElect; G.pendElect=null;
  G.qn++; G.card=nextCard(); G.next=drawFor(G.qn+1); G.choice=null; if (CARDS[G.card].pol==='bipartisan') G.pol.bipartisan=true; G.phase = elect ? 'election' : 'front';
  pmTick();
  { const j=jointState(); if (testimonyQ() && !j.qs) j.qs = G.oppQs || pickQs(); G.oppQs=null; }
  render();
}
function vInterlude(){
  const I=G.chain.inherit, s=SCEN[G.scen], prev=I.from&&SCEN[I.from];
  const row=(lab,a,b,c,fmt)=>`<tr><th>${lab}</th><td>${fmt(a)}</td><td>${fmt(b)}</td><td><b>${fmt(c)}</b></td></tr>`;
  return `<section class="paper interlude"><div class="mast"><span>Campaign · era ${G.chain.idx+1} of ${SCEN_ORDER.length}</span><h1>The Years in Between</h1><span>Score so far ${f1(G.chain.score)}</span></div>
    <div class="front one"><article class="lead"><h2>${prev?esc(prev.title)+' is history. ':''}Time passes, and some things heal.</h2>
    <p>Between eras, everything drifts halfway back toward what's normal for ${esc(s.title)}. A mess recovers half the damage; a great run keeps half its edge.</p>
    <table class="carry"><tr><th></th><th>You left</th><th>Normal for this era</th><th>You inherit</th></tr>
      ${row('Debt (% of GDP)', I.left.d, I.start.d, I.now.d, v=>f1(v))}
      ${row('Credibility', I.left.C, I.start.C, I.now.C, v=>f2(v))}
      ${row('Financial imbalance', I.left.imb||0, I.start.imb, I.now.imb, v=>f1(v))}
      ${row('Voter mood (average approval)', I.left.avgAp??52, I.start.avgAp, I.now.avgAp, v=>Math.round(v)+'%')}</table>
    <p class="go"><button id="go-int">On to ${esc(s.title)}</button></p></article></div></section>`;
}
function vExtend(){
  const online=NETON();
  return `<section class="paper"><div class="mast"><span>Special edition</span><h1>${paperTitle()}</h1><span>After Q${G.qn}</span></div>
    <div class="front one"><article class="lead"><h2>Q${G.qn} is in the books. Four more quarters?</h2>
    <p>${G.mode==='duo'?'Both players have to agree. If either says no, the game ends here and the economy runs its 8 ghost quarters.':'Play four more quarters, or end here and let the economy run its 8 ghost quarters.'} Scores are scaled to the game's length, so a longer game doesn't inflate your total. Secret goals are judged over the whole game.</p>
    ${online ? NET.extendBox() : `<p><button id="ext-yes">${G.mode==='duo'?'We both agree: 4 more':'Play 4 more'}</button> <button class="alt2" id="ext-no">End the game</button></p>`}</article></div></section>`;
}
/* ---------- report card ---------- */
function grade(v, cuts){ const L=['A','B','C','D']; for (let k=0;k<cuts.length;k++) if (v<=cuts[k]) return L[k]; return 'F'; }
function report(){
  const E=G.E, P=E.P, n=G.played||0, rows=[]; for (let k=1;k<=n;k++) rows.push({k, ...q(E,k)});
  if (!rows.length) return null;
  const avg=f=>rows.reduce((a,r)=>a+f(r),0)/rows.length, start=E.h[1], end=rows[rows.length-1];
  const grades=[['Inflation', grade(avg(r=>Math.abs(r.pi-P.tgt)),[.5,1,2,3.5]), `off target by ${f1(avg(r=>Math.abs(r.pi-P.tgt)))} points on average`],
    ['Jobs', grade(avg(r=>Math.abs(r.u-P.nairu)),[.5,1,2,3.5]), `unemployment ${f1(avg(r=>Math.abs(r.u-P.nairu)))} points from normal on average`],
    ['Debt', grade(end.d-start.d,[-2,3,8,15]), `${end.d>=start.d?'up':'down'} ${f1(Math.abs(end.d-start.d))} points of GDP`],
    ['Credibility', grade(-end.C,[-.85,-.7,-.55,-.4]), `ended at ${f2(end.C)}`]];
  const byScore=[...rows].sort((a,b)=>a.score-b.score), worst=byScore[0], best=byScore[byScore.length-1];
  const L=G.log||[], cardOf=k=>{ const x=L.find(y=>y.q===k); return x?CARDS[x.card].name:''; }, headOf=k=>{ const x=L.find(y=>y.q===k); return x&&x.news&&x.news[0]?x.news[0]:''; };
  const turning=[{tag:'Best quarter', r:best}, {tag:'Worst quarter', r:worst}].filter((x,i,a)=>i===0||x.r.k!==a[0].r.k).map(x=>({tag:x.tag, k:x.r.k, score:x.r.score, card:cardOf(x.r.k), head:headOf(x.r.k)}));
  const after=(k)=>{ const a=q(E,k), b=q(E,Math.min(k+4, E.h.length-2)); const sc=[]; for (let j=k+1;j<=Math.min(k+4,E.h.length-2);j++) sc.push(q(E,j).score); return {dpi:b.pi-a.pi, du:b.u-a.u, avg:sc.length?sc.reduce((s,x)=>s+x,0)/sc.length:null}; };
  const moves=[];
  for (const x of L){ if (!x.m||!x.prev) continue;
    const di=x.m.i-x.prev.i, df=(x.m.base+x.m.inv-x.prev.base-x.prev.inv)-(x.m.tax-x.prev.tax);
    if (Math.abs(di)>=.5) moves.push({who:'cb', q:x.q, size:Math.abs(di), t:`the central bank ${di>0?'raised':'cut'} rates by ${f2(Math.abs(di))} points`});
    if (Math.abs(df)>=.5) moves.push({who:'fiscal', q:x.q, size:Math.abs(df)*1.5, t:`the finance minister ${df>0?'loosened':'tightened'} the budget by ${f1(Math.abs(df))} points of GDP`}); }
  const top=moves.sort((a,b)=>b.size-a.size).slice(0,3).sort((a,b)=>a.q-b.q).map(mv=>{ const o=after(mv.q); return {...mv, ...o}; });
  const S=shares(), drv={}; for (const [k] of PARTS_UI) drv[k]=0;
  for (let k=1;k<=n;k++){ const ct=contribTrue(E,k), gp=P.gp+(q(E,k).gain||0); for (const [p2] of PARTS_UI) drv[p2]+=ct[p2]-S[p2]*gp; }
  const dr=PARTS_UI.map(([k,nm])=>({k,nm,v:drv[k]/n})).sort((a,b)=>b.v-a.v);
  let slump=null; for (let k=1;k<=n;k++){ const ct=contribTrue(E,k), gp=P.gp+(q(E,k).gain||0); for (const k2 of ['ih','ib','nx','c']){ const v=ct[k2]-S[k2]*gp; if (!slump || v<slump.v) slump={k, part:k2, v, cause:why(k2, q(E,k), q(E,k-1))}; } }
  const drivers={up:dr[0], dn:dr[dr.length-1], slump: slump && slump.v<-.5 ? slump : null};
  return {grades, turning, top, drivers};
}
function reportBox(){
  const R=report(); if (!R) return '';
  return `<div class="fig report"><small>Report card</small>
    <div class="grades">${R.grades.map(([l,g,d])=>`<div><span>${l}</span><b class="g g${g}">${g}</b><small>${esc(d)}</small></div>`).join('')}</div>
    <h4>Turning points</h4>${R.turning.map(t=>`<p><b>${t.tag}: Q${t.k}</b> (score ${f1(t.score)})${t.card?` · ${esc(t.card)}`:''}${t.head?`. <i>${esc(t.head)}</i>`:''}</p>`).join('')}
    ${R.drivers?`<h4>What drove growth</h4><p>${R.drivers.up.v>.05?`<b>${esc(R.drivers.up.nm)}</b> added the most, ${f2(R.drivers.up.v)} points a quarter above normal on average. `:''}${R.drivers.dn.v<-.05?`<b>${esc(R.drivers.dn.nm)}</b> held growth back most, ${f2(-R.drivers.dn.v)} points a quarter below normal.`:''}${R.drivers.up.v<=.05&&R.drivers.dn.v>=-.05?'Growth stayed close to normal in every part of the economy.':''}</p>${R.drivers.slump?`<p><b>Q${R.drivers.slump.k}:</b> ${esc(PARTS_UI.find(x=>x[0]===R.drivers.slump.part)[1].toLowerCase())} fell ${f1(-R.drivers.slump.v)} points below normal${R.drivers.slump.cause?` after ${esc(R.drivers.slump.cause)}`:''}.</p>`:''}`:''}
    ${R.top.length?`<h4>Decisions that mattered</h4>${R.top.map(m=>`<p><b>Q${m.q}:</b> ${esc(m.t)}. A year later inflation was ${f1(Math.abs(m.dpi))} points ${m.dpi<=0?'lower':'higher'} and unemployment ${f1(Math.abs(m.du))} points ${m.du<=0?'lower':'higher'}${m.avg!=null?`; the next four quarters averaged a score of ${f1(m.avg)}`:''}.</p>`).join('')}<p class="note">What followed each move, not proof the move caused it: shocks and the other desk mattered too.</p>`:''}
    <p><button id="share-card" class="alt2">Share this result as an image</button></p></div>`;
}
function shareCard(){
  const R=report(), E=G.E, t=totals(E,G.played), cn=country(), W=1080, H=1350, cv=document.createElement('canvas'); cv.width=W; cv.height=H; const x=cv.getContext('2d');
  x.fillStyle='#f4efe4'; x.fillRect(0,0,W,H); x.fillStyle='#161412'; x.textAlign='center';
  x.font='700 30px Georgia, serif'; x.fillText('FINAL EDITION', W/2, 90);
  x.font='400 72px Georgia, serif'; x.fillText(cn.paper, W/2, 175);
  x.fillRect(80,205,W-160,6); x.fillRect(80,217,W-160,2);
  x.font='700 64px Georgia, serif'; x.fillText(G.endless?`${G.played} quarters survived`:t.tier, W/2, 330);
  x.font='400 36px Georgia, serif'; x.fillText(`${G.scen?SCEN[G.scen].title+' · ':''}${cn.name}`, W/2, 395);
  x.fillText(`Score ${f1(t.total)} · ${G.diff} difficulty`, W/2, 445);
  if (R){ const w=(W-160)/4; R.grades.forEach(([l,g],k)=>{ const cx=80+w*k+w/2; x.font='700 120px Georgia, serif'; x.fillText(g, cx, 640); x.font='400 30px Georgia, serif'; x.fillText(l, cx, 690); });
    x.textAlign='left'; x.font='400 32px Georgia, serif'; let y=800;
    for (const tp of R.turning){ x.fillText(`${tp.tag}: Q${tp.k}${tp.card?' · '+tp.card:''}`, 80, y); y+=56; }
    for (const m of R.top.slice(0,2)){ const s=`Q${m.q}: ${m.t}`; x.fillText(s.length>58?s.slice(0,57)+'…':s, 80, y); y+=56; } }
  x.textAlign='center'; x.font='400 28px Georgia, serif'; x.fillText('Basis Points · cjguider2007.github.io/Basis-Points', W/2, H-60);
  cv.toBlob(async b=>{ const f=new File([b],'basis-points-result.png',{type:'image/png'});
    try { if (navigator.canShare && navigator.canShare({files:[f]})) return await navigator.share({files:[f], title:'Basis Points'}); } catch(e){ return; }
    const a=document.createElement('a'); a.href=URL.createObjectURL(b); a.download='basis-points-result.png'; a.click(); });
}
function vEndEndless(){
  const E=G.E, t=totals(E, G.played), n=G.played, h=G.mandHits||{fiscal:0,cb:0,n:0}, lastR=q(E,n);
  const cause = lastR && lastR.status!=='OK' ? lastR.status : 'You called it';
  return `<section class="paper"><div class="mast"><span>Final edition</span><h1>${paperTitle()}</h1><span>${esc(country().name)} · endless</span></div>
    <div class="front"><article class="lead"><small>The run is over</small><h2 class="tier">${n} quarters</h2><p>That's ${f1(n/4)} years in charge. Ended by: <b>${esc(cause)}</b>.</p>
      <div class="bars"><div><span>Quarters survived</span><b>${n}</b></div><div><span>Average score per quarter</span><b>${f1(n?t.inPlay/n:0)}</b></div><div><span>Shocks at the end</span><b>×${f2(endlessMult())}</b></div></div></article>
    <article class="event"><small>Mandates</small><p>Finance ministry hit ${h.fiscal} of ${h.n}. Central bank hit ${h.cb} of ${h.n}.</p>
      <small>Politics</small>${G.pol.results.map(x=>`<p>After Q${x.q}: the ${esc(x.govParty||'government')} ${x.govWon?'held on':'lost to the '+esc(x.oppParty||'opposition')}.</p>`).join('')}
      ${window.NET && NET.boardBox ? NET.boardBox() : ''}</article></div>
    <div class="fig"><h4>The whole run</h4><div data-chart="main" class="chart"></div></div>${reportBox()}
    <p class="go"><button id="replay" class="alt2">Replay every quarter</button> <button id="again">${window.NET?"Back to the menu":"Play again"}</button></p></section>`;
}
function revealBox(){
  const s=G.scen && SCEN[G.scen]; if (!s) return '';
  const ch=G.chain, after=ch&&ch.after, next=after && after.idx<SCEN_ORDER.length ? SCEN[SCEN_ORDER[after.idx]] : null;
  return `<div class="fig reveal"><small>What really happened</small><h3>${esc(s.title)} was ${esc(s.era)}, ${esc(s.years)}</h3>${s.reveal.map(p=>`<p>${esc(p)}</p>`).join('')}
    ${ch ? `<p><b>Campaign score so far: ${f1(after?after.score:ch.score)}</b> after ${after?after.idx:ch.idx} of ${SCEN_ORDER.length} eras.</p>${next?`<p><button id="chain-next">Next era: ${esc(next.title)}</button> <span class="note">You inherit this era's debt and credibility.</span></p>`:'<p><b>Campaign complete.</b></p>'}` : ''}</div>`;
}

/* ---------- 3-4 players: split government ---------- */
const SEAT_NAME = {pm:'Prime Minister', fm:'Finance Minister', cb:'Central Bank', opp:'Opposition Leader'};
const MULTI_GOALS = [
  {id:'top', t:'Finish the game as prime minister', check:(E,G,pi)=>G.multi.players[pi].role==='pm'}
];
const isMulti = () => G.mode==='multi';
const seatOf = r => G.multi ? G.multi.players.findIndex(p=>p.role===r) : -1;
const pName = i => G.multi.players[i].name;
function multiGoalPool(role){ return role==='cb' ? AGENDAS.cb : role==='fm' ? AGENDAS.fiscal : AGENDAS.fiscal.filter(a=>!['trust','keepjob'].includes(a.id)).concat(MULTI_GOALS); }
function goalById(id){ return AGENDAS.fiscal.concat(AGENDAS.cb, MULTI_GOALS).find(x=>x.id===id); }
function initMulti(n, names){
  const roles = ['pm','fm','cb','opp'].slice(0,n);
  G.multi = {n, players: roles.map((r,i)=>({name:(names&&names[i])||`Player ${i+1}`, role:r, loose:0, broke:0}))};
  if (n===4) G.pol.humanOpp = true;
  pmTick();
}
// whose turn, in order: prime minister, finance minister, opposition (if human), then the central bank
function seatOrder(){ return ['pm','fm','pmr','opp'].filter(r=> r==='pmr' ? (seatOf('pm')>=0 && (isBudget()||G.emPkg) && (!!G.fmProp || !!G.pmAct)) : seatOf(r)>=0).concat(['cb']); }
function nextSeat(after){
  if ((after==='pm' || (after===null && seatOf('pm')<0)) && seatOf('fm')<0 && !G.passApplied){ // no human finance minister: the civil service writes the budget
    if (after===null) applyPmPlan(aiPmPlan());
    const prop={...aiFisBudget(G.E), tar:last(G.E).tar||0}; G.iss=aiIss();
    if ((isBudget()||G.emPkg) && seatOf('pm')>=0) G.fmProp=prop; else settleBudget(prop, (isBudget()||G.emPkg)?aiPmReview(prop):'ok'); }
  if (after===null && seatOf('pm')<0 && seatOf('fm')>=0 && !G.pmPlan) applyPmPlan(aiPmPlan());
  const o=seatOrder(), k = after ? o.indexOf(after)+1 : 0, r=o[k];
  if (r==='cb' && (isBudget()||G.emPkg) && !G.budgetShown){ G.budgetShown=true; G.phase='budget'; return render(); }
  if (NETON()) return NET.seatDone(after);
  G.seat=r; G.phase='mpass'; render();
}
function vMPass(){
  const i=seatOf(G.seat==='pmr'?'pm':G.seat);
  return `<section class="pass"><h2>Hand the device to ${esc(pName(i))}</h2><p>${esc(G.seat==='pmr'?'Prime Minister: budget review':SEAT_NAME[G.seat])}. Everyone else, look away: decisions are sealed until next quarter's paper.</p><button id="go-seat">I'm ${esc(pName(i))}: show my desk</button></section>`;
}
function vMAgenda(){
  const i=G.agendaIdx, p=G.multi.players[i], g=goalById(p.goal);
  if (G.agendaShow) return `<section class="pass"><h2>${esc(p.name)}: ${esc(SEAT_NAME[p.role])}</h2>
    <p>${p.role==='pm'?'You set the finance minister\'s priorities, answer event cards, whip confidence votes and review (or veto) budgets. Lose an election and you lead the opposition.':p.role==='fm'?'You run the whole budget: spending, transfers, taxes, tariffs and borrowing. You keep the job through elections, but lawmakers can vote you out if the prime minister loses trust in you.':p.role==='opp'?'You lead the opposition: block budgets, campaign, attack the central bank. Win an election and you become prime minister.':'You set interest rates and bond buying. The others can vote you out.'}</p>
    <p class="secret">Secret goal: <b>${esc(g.t)}</b></p><p>Everyone wins only if the country ends Muddled Through or better and their own goal is met.</p>
    <button id="go-mag">Got it. ${i+1<G.multi.n?'Pass it on':'Start the game'}</button></section>`;
  return `<section class="pass"><h2>Hand the device to ${esc(p.name)}</h2><p>Your role and secret goal are next. Everyone else, look away.</p><button id="go-magshow">I'm ${esc(p.name)}</button></section>`;
}
function deskTitle(role){ return `${SEAT_NAME[role]} · ${esc(pName(seatOf(role)))} · Q${G.qn}`; }
function vPM(){
  const E=G.E, c=CARDS[G.card], pm=pmState();
  const choice = c.choice ? `<fieldset class="choice"><legend>${esc(c.choice.q)}</legend>
    <label><input type="radio" name="ch" value="a"> ${esc(c.choice.a.label)} <small>${esc(c.choice.a.note)}</small></label>
    <label><input type="radio" name="ch" value="b"> ${esc(c.choice.b.label)} <small>${esc(c.choice.b.note)}</small></label></fieldset>` : '';
  const fmName = seatOf('fm')>=0 ? pName(seatOf('fm')) : 'the AI finance minister';
  const prio = !pm.prio ? `<fieldset class="choice"><legend>Set the finance minister's priority (through Q${Math.min(G.qn+3, G.endless?1e9:LEN())})</legend>
    ${Object.entries(PRIOS).filter(([k])=>k!=='notax'||G.qn%6===5).map(([k,v])=>`<label><input type="radio" name="prio" value="${k}"> ${esc(v.t)}</label>`).join('')}
    <p class="note">If ${esc(fmName)} delivers, their trust in your office rises 12; if not, it falls 15. Below 30, lawmakers vote on them.</p></fieldset>`
    : `<p>Current priority through Q${pm.prio.due}: <b>${esc(PRIOS[pm.prio.id].t)}</b></p>`;
  const fmVote = pm.votePending ? `<fieldset class="choice"><legend>Confidence vote on the finance minister: how does your party vote?</legend>
    <label><input type="radio" name="fmwhip" value="for"> Back ${esc(fmName)}</label><label><input type="radio" name="fmwhip" value="against"> Vote them out <small>A second lost vote removes them</small></label></fieldset>` : '';
  return `<section class="desk"><h2>${deskTitle('pm')} ${isBudget()?'<em>Budget quarter</em>':''}</h2>
    <p class="sub">You lead the ${esc(typeParty(pmType()))} government. ${esc(fmName)} runs the budget; you set priorities, answer event cards, whip votes${isBudget()?', and review the budget before lawmakers see it':''}.</p>
  `+deskShell('fiscal', `${pmBox()}${mandBox('fiscal')}${cardBox()}${choice}${prio}${whipBox()}${fmVote}`,
    '', `<button id="lock-pm">Send instructions to the finance minister</button>`, true);
}
function aiPmPlan(){ const c=CARDS[G.card], r=last(G.E), P=G.E.P, faith=G.scen?Math.min(.25,P.C0-.15):.25; return {choice: c.choice ? (c.choice.aiPick||'b') : null, whip: G.pol.votePending ? ((r.C<faith && (r.pi>P.tgt+1.5 || r.i>P.rs+P.tgt)) ? 'against' : 'for') : null, fmWhip:null, prio:null, ai:true}; }
function vFM(){ return vFiscal(); }
function lockPM(){
  const c=CARDS[G.card]; let choice=null;
  if (c.choice){ const ch=document.querySelector('input[name=ch]:checked'); if(!ch){ $('#err').textContent='Choose how to respond to the '+c.name+' first.'; return; } choice=ch.value; }
  let whip=null; if (G.pol.votePending){ whip=readWhip(); if(!whip){ $('#err').textContent='Decide how your party votes on the central bank chief.'; return; } }
  let fmWhip=null; if (pmState().votePending){ const w=document.querySelector('input[name=fmwhip]:checked'); if(!w){ $('#err').textContent='Decide how your party votes on the finance minister.'; return; } fmWhip=w.value; }
  let prio=null; if (!pmState().prio){ const p=document.querySelector('input[name=prio]:checked'); if(!p){ $('#err').textContent='Set a priority for the finance minister.'; return; } prio=p.value; }
  readMand('fiscal');
  G.pmPlan = {choice, whip, fmWhip, prio, mandF:G.mand?G.mand.fiscal:null};
  applyPmPlan(G.pmPlan);
  if (NETON()) return NET.pmDone(G.pmPlan);
  nextSeat('pm');
}
function applyPmPlan(plan){
  if (!plan) plan=aiPmPlan();
  G.choice=plan.choice; G.whip=plan.whip; G.fmWhip=plan.fmWhip; if (plan.mandF && G.mand) G.mand.fiscal=plan.mandF;
  if (plan.prio && !pmState().prio) setPrio(plan.prio, G.qn);
}
// the finance minister's proposal becomes the budget (after any review); shared by every mode
function settleBudget(prop, dec){
  const budget = isBudget() || G.emPkg;
  if (!budget){ G.fiscalMove=prop; G.pmAct='ok'; G.passApplied=true; return; }
  const p2 = applyReview(prop, dec);
  G.fiscalMove = {...passBudget(p2), tar:prop.tar}; G.passApplied=true;
  const pmLine = G.pmAct==='veto' ? ' The prime minister vetoed it and only half went to lawmakers.' : G.pmAct==='back' ? ' The prime minister spent political capital to pass it whole.' : '';
  if (G.emPkg){ G.pol.emergency.fiscal--; G.budgetNews = (spun()? 'Somebody Panicked Last Night' : `3 A.M. EMERGENCY: ${parties().gov} Rushes Out Package; Spending Now ${f1(G.fiscalMove.base+G.fiscalMove.inv+(G.fiscalMove.tr||0))}% of GDP`); }
  else G.budgetNews = partyize(budgetHead(G.fiscalMove, G.passShare));
  G.budgetSub = pmLine;
}
function vPMR(){
  const p=last(G.E), x=G.fmProp, d=(k,b)=>sgn((x[k]??b)-b);
  const crisis = CARDS[G.card].sev==='Crisis' || G.emPkg;
  return `<section class="desk"><h2>${deskTitle('pm')} · budget review</h2>
    <p class="sub">${esc(pName(seatOf('fm')>=0?seatOf('fm'):seatOf('pm')))}'s ${G.emPkg?'emergency package':'budget'} is on your desk before it goes to lawmakers.</p>
  `+deskShell('fiscal', `${pmBox()}<div class="memo"><small>Proposed changes (points of GDP)</small>
      <p>Spending ${d('base',p.base)} · public investment ${d('inv',p.inv)} · transfers ${d('tr',p.tr||0)} · taxes ${d('tax',p.tax)} · tariff ${sgn((x.tar||0)-(p.tar||0))} points</p></div>
    <fieldset class="choice"><legend>Your decision</legend>
      <label><input type="radio" name="rev" value="ok"> Approve <small>Lawmakers pass their usual share</small></label>
      <label><input type="radio" name="rev" value="veto"> Veto <small>Only half of the change goes forward</small></label>
      ${crisis?'<label><input type="radio" name="rev" value="back"> Back it fully <small>Passes whole; costs your government 3 points of approval in every bloc</small></label>':''}</fieldset>`,
    '', `<button id="lock-pmr">Send the decision to lawmakers</button>`, true);
}
function lockPMR(){
  const r=document.querySelector('input[name=rev]:checked'); if(!r){ $('#err').textContent='Approve, veto or back the budget.'; return; }
  settleBudget(G.fmProp, r.value);
  if (NETON()) return NET.pmrDone();
  G.fmProp=null; nextSeat('pmr');
}
function lockOppMulti(){
  const a=document.querySelector('input[name=opp]:checked'); if(!a){ $('#err').textContent='Pick an opposition action.'; return; }
  let w=null; if (G.pol.votePending){ w=readWhip(); if(!w){ $('#err').textContent='Decide how your party votes on the central bank chief.'; return; } }
  G.oppAction=a.value; G.oppBloc=$('#oppbloc')?.value||'workers'; G.oppWhip=w;
  if (G.qn%4===0){ const sel=n=>[...document.querySelectorAll(`input[name=${n}]:checked`)].map(e=>e.value).slice(0,3); const auto=pickQs(), fill=(a,b)=>a.concat(b.filter(x=>!a.includes(x))).slice(0,3); G.oppQs={fm:fill(sel('oq_fm'),auto.fm), cb:fill(sel('oq_cb'),auto.cb)}; }
  if (NETON()) return NET.oppDone({oppAction:G.oppAction, oppBloc:G.oppBloc, oppWhip:w, oppQs:G.oppQs||null});
  nextSeat('opp');
}
// after an election the government changes hands; the finance minister stays. Returns text for the paper.
function multiReshuffle(govWon){
  const M=G.multi, pm=seatOf('pm'), opp=seatOf('opp');
  if (govWon) return null;
  let note;
  if (pm>=0 && opp>=0){ M.players[opp].role='pm'; M.players[pm].role='opp'; note=`${pName(opp)} becomes prime minister; ${pName(pm)} leads the opposition. The finance minister stays.`; }
  else if (pm>=0){ M.players[pm].role='opp'; note=`The ${typeParty(pmType())} takes power with an AI prime minister. ${pName(pm)} now leads the opposition; the finance minister stays.`; }
  else if (opp>=0){ M.players[opp].role='pm'; note=`${pName(opp)} becomes prime minister. The finance minister stays.`; }
  G.pol.humanOpp = seatOf('opp')>=0;
  return note;
}
function aiPickFM(c){
  const P=G.multi.players, t=G.pol.opp;
  const by = t==='populist' ? (a,b)=>P[b].loose-P[a].loose : t==='hardliner' ? (a,b)=>P[a].loose-P[b].loose : (a,b)=>(P[a].broke-P[b].broke)||(P[a].loose-P[b].loose);
  return [...c].sort(by)[0];
}
function applyReshuffle(pick){
  const R=G.reshuffle; if (!R) return; const other = R.cands.find(x=>x!==pick);
  G.multi.players[pick].role='fm'; G.multi.players[other].role='opp'; G.reshuffle=null;
  G.news.unshift({h:`New Prime Minister ${pName(R.pm)} Names ${pName(pick)} Finance Minister`, s:`${pName(other)} now leads the opposition.`});
}
function vReshuffle(){
  const R=G.reshuffle;
  return `<section class="paper"><div class="mast"><span>Cabinet day</span><h1>${paperTitle()}</h1><span>After Q${G.qn-1}</span></div>
    <div class="front one"><article class="lead"><h2>${esc(pName(R.pm))}, pick your finance minister</h2><p>The other becomes leader of the opposition.</p>
    ${NETON() && !NET.isMe(R.pm) ? `<p class="note">Waiting for ${esc(pName(R.pm))} to choose.</p>` : `<p>${R.cands.map(c=>`<button data-pickfm="${c}">${esc(pName(c))}</button>`).join(' ')}</p>`}</article></div></section>`;
}
function vEndMulti(){
  const E=G.E, t=totals(E,G.played), country_ok=['Golden Age','Steady Hands','Muddled Through'].includes(t.tier) && !t.fails;
  const rows=G.multi.players.map((p,i)=>{ const g=goalById(p.goal); const ok=g && country_ok && g.check(E,G,i); return {p, g, ok}; });
  const winners=rows.filter(r=>r.ok).map(r=>r.p.name);
  return `<section class="paper"><div class="mast"><span>Final edition</span><h1>${paperTitle()}</h1><span>${esc(country().name)}</span></div>
    <div class="front"><article class="lead"><small>National verdict</small><h2 class="tier">${esc(t.tier)}</h2>
      <p>${t.fails?'The country collapsed. Nobody wins.':!country_ok?'A lost decade. Nobody wins.':winners.length?`Winners: ${esc(winners.join(', '))}.`:'Nobody hit their goal.'}</p></article>
    <article class="event"><small>Secret goals revealed</small>${rows.map(r=>`<p><b>${esc(r.p.name)}</b> (finished as ${esc(SEAT_NAME[r.p.role]||r.p.role)}): ${esc(r.g?r.g.t:'?')} <em class="${r.ok?'yes':'no'}">${r.ok?'Achieved':'Missed'}</em></p>`).join('')}
      <small>Politics</small>${G.pol.results.map(x=>`<p>After Q${x.q}: the government ${x.govWon?'held on':'fell'}.${x.note?' '+esc(x.note):''}</p>`).join('')}</article></div>
    <div class="fig"><h4>The whole term, including the ghost quarters</h4><div data-chart="main" class="chart"></div></div>
    ${revealBox()}${reportBox()}
    <p class="go"><button id="replay" class="alt2">Replay every quarter</button> <button id="again">${window.NET?"Back to the menu":"Play again"}</button></p></section>`;
}
function seatsLine(){ return isMulti() ? `<span>${G.multi.players.map(p=>`${SEAT_NAME[p.role]?SEAT_NAME[p.role].split(' ').map(w=>w[0]).join(''):'?'}: ${esc(p.name)}`).join(' · ')}</span>` : ''; }

/* ---------- state ---------- */
let G;
function fresh(){ let sd=(Date.now()%100000)+1; try{ sd=crypto.getRandomValues(new Uint32Array(1))[0]||sd; }catch(e){} return {phase:'setup', profile:'mid', diff:'normal', seed:sd}; }
function start(saved){
  G = saved && saved.phase ? saved : fresh();
  window.claude?.hot?.snapshot?.(() => G);
  render();
}

function newGame(opts){
  const o = opts || {profile:$('#pr').value, diff:$('#df').value, mode:$('#md')?.value||'duo', kind:$('#kind')?.value||'standard'};
  const md=o.mode;
  if (o.kind==='chain-new'){ try { localStorage.removeItem(chainKey()); } catch(e){} o.kind='chain'; }
  if (o.kind==='chain') o.chainProg=chainProgress();
  setupGame({...o, seed:G.seed});
  G.agenda = {fiscal:pick(AGENDAS.fiscal).id, cb:pick(AGENDAS.cb).id};
  G.phase = G.chain&&G.chain.inherit ? 'interlude' : md==='soloC'?'agenda-cb':'agenda-fiscal';
  render();
}
function cardPool(){
  const E=G.E, pool=[];
  for (const [k,c] of Object.entries(CARDS)){
    if (c.once && G.used[k]) continue;
    if (c.eligible && !c.eligible(E)) continue;
    if (c.pol==='bipartisan' && G.pol.bipartisan) continue;
    if (k!=='quiet' && k===G.lastDrawn) continue;
    if (k==='oil' && G.lastOil && (G.drawQ||0)-G.lastOil<4) continue;
    let w = typeof c.w==='function' ? c.w() : c.w;
    if (G.endless && w>0){ const m=endlessMult(); if (k==='quiet') w=Math.max(1,Math.round(w/m)); else if (!c.good) w=Math.round(w*m); }
    for (let n=0;n<w;n++) pool.push(k);
  }
  return pool;
}
function draw(){
  const k=pick(cardPool()); if (CARDS[k].once) G.used[k]=1;
  G.drawQ=(G.drawQ||0)+1; G.lastDrawn=k; if (k==='oil') G.lastOil=G.drawQ; return k;
}

/* ---------- headlines ---------- */
const spun = () => DIFFICULTY[G.diff].headlines==='spun';
function rateHead(prev, i){
  const bp=Math.round((i-prev)*100), r=f2(i);
  if (bp>=75) return spun()? 'Central Bank Chooses Violence' : `Biggest Hike in Years: Rate Up ${bp} Basis Points to ${r}%; Mortgage Brokers Seen Weeping`;
  if (bp>0) return spun()? 'Central Bank Discovers New Way to Ruin Brunch' : `Central Bank Raises Rate ${bp} Basis Points to ${r}%, Apologizes to Nobody`;
  if (bp<0 && i<=0.001) return spun()? 'Central Bank Out of Bullets, Reaches for Slingshot' : `Rates Hit 0%: Money Now Officially Free, Somehow Still Hard to Get`;
  if (bp<0) return spun()? 'Central Bank Blinks' : `Central Bank Cuts Rate ${-bp} Basis Points to ${r}%; Savers Told to Get a Hobby`;
  return spun()? 'Central Bank Does Nothing, Very Carefully' : `Central Bank Holds at ${r}%, Cites Need to "Monitor Things"`;
}
function fiscalHead(p, m, budget){
  const dt=m.tax-p.tax, ds=m.base-p.base, di=m.inv-p.inv, dtr=(m.tr??p.tr??0)-(p.tr||0);
  if (budget) return spun()? 'Government Gets Everything It Wanted, Grows Suspicious' : `Budget Passes: Spending ${f1(m.base+m.inv)}% of GDP, Taxes ${f1(m.tax)}%; Opposition Asleep`;
  if (di>0.05) return spun()? 'Ribbon-Cutting Scissors Sold Out' : `Government Lifts Infrastructure Spending ${f1(di)} Points of GDP; Ribbon-Cutting Scissors Sold Out`;
  if (ds>0.05) return spun()? 'Government Opens Every Tap in the Building' : `Government Opens the Taps: Spending Up ${f1(ds)} Points of GDP`;
  if (ds<-0.05) return spun()? 'Austerity Arrives, Brings Own Lunch' : `Government Cuts Spending ${f1(-ds)} Points of GDP; Ministers Share Single Stapler`;
  if (dt<-0.05) return spun()? 'Government Hands Out Tax Relief, Bill to Follow' : `Government Cuts Taxes ${f1(-dt)} Points of GDP; Economists Begin Counting on Fingers`;
  if (dt>0.05) return spun()? 'Government Checks Your Pockets' : `Government Raises Taxes ${f1(dt)} Points of GDP; Nation Discovers Couch Cushion Savings`;
  if (dtr>0.05) return spun()? 'Checks in the Mail, Says Government' : `Government Boosts Transfers ${f1(dtr)} Points of GDP; Checks in the Mail`;
  if (dtr<-0.05) return `Government Trims Transfers ${f1(-dtr)} Points of GDP`;
  if (m.ti!=null){ const lp=lastParts(p); if (Math.abs(m.ti-lp.ti)+Math.abs(m.tc-lp.tc)+Math.abs(m.ts-lp.ts)>.1) return `Government Reshuffles Taxes: Income ${f1(m.ti)}%, Corporate ${f1(m.tc)}%, Sales ${f1(m.ts)}% of GDP`; }
  return spun()? 'Treasury Takes a Nap' : 'Treasury Changes Nothing, Calls It "Discipline"';
}

/* ---------- forecasting ---------- */
function forecast(m, choice, quarters=4){
  const mode=DIFFICULTY[G.diff].forecast; if (mode==='none') return null;
  const E=clone(G.E); const c=CARDS[G.card];
  const extra={}; const put=(qq,fx)=>{const t=extra[qq]||(extra[qq]={}); for(const k in fx) t[k]=(t[k]||0)+fx[k];};
  (c.later||[]).forEach((l,k)=>put(G.qn+1+k,l));
  if (c.choice && choice && c.choice[choice].later) c.choice[choice].later.forEach((l,k)=>put(G.qn+1+k,l));
  for (let k=0;k<quarters;k++){
    let sh = k===0 ? cardFx(c, choice) : {...(G.later[G.qn+k]||{})};
    for (const kk in (extra[G.qn+k]||{})) sh[kk]=(sh[kk]||0)+extra[G.qn+k][kk];
    step(E, m, sh);
  }
  const r=last(E); let pi=r.pi, y=r.y;
  let off={pi:0,y:0}; if (mode==='noisy'){ const s=G.qn*7.13; off={pi:.4*Math.sin(s), y:.4*Math.cos(s*1.7)}; }
  // range: rerun the same year with random surprises (a private generator, so the game's own dice aren't touched)
  let a=(G.qn*2654435761)>>>0; const rnd=()=>{ a=(a+0x6D2B79F5)|0; let t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; };
  const nrm=()=>Math.sqrt(-2*Math.log(rnd()+1e-12))*Math.cos(2*Math.PI*rnd());
  const pis=[], ys=[];
  for (let s=0;s<40;s++){
    const E2=clone(G.E);
    for (let k=0;k<quarters;k++){
      let sh = k===0 ? cardFx(c, choice) : {...(G.later[G.qn+k]||{})};
      for (const kk in (extra[G.qn+k]||{})) sh[kk]=(sh[kk]||0)+extra[G.qn+k][kk];
      sh={...sh, dem:(sh.dem||0)+.45*nrm(), sup:(sh.sup||0)+.3*nrm()};
      step(E2, m, sh);
    }
    const r2=last(E2); pis.push(r2.pi); ys.push(r2.y);
  }
  pis.sort((x,z)=>x-z); ys.sort((x,z)=>x-z);
  const q=(arr,f)=>arr[Math.floor(f*(arr.length-1))];
  return {pi:pi+off.pi, y:y+off.y, piLo:q(pis,.1)+off.pi, piHi:q(pis,.9)+off.pi, yLo:q(ys,.1)+off.y, yHi:q(ys,.9)+off.y};
}
function cardFx(c, choice){
  let fx = {...(c.fx||{})};
  if (c.choice && choice) fx = {...fx, ...c.choice[choice].fx};
  const add = G.later[G.qn]||{};
  for (const k of ['dem','sup','imbAdd','gainAdd']) if (add[k]) fx[k]=(fx[k]||0)+add[k];
  if (!fx.demTo && add.demTo) fx.demTo=add.demTo;
  if (G.endless){ const m=endlessMult(); for (const k of ['dem','sup','imbAdd']) if (fx[k]) fx[k]*=m; }
  return fx;
}

/* ---------- pledges ---------- */
const PLEDGES = {
  nohike:{by:'cb', t:'Rates will not rise', test:(m,p)=>m.i>p.i+1e-9},
  nocut:{by:'cb', t:'Rates will not fall', test:(m,p)=>m.i<p.i-1e-9},
  up1:{by:'cb', t:'Rates will rise no more than 1 point in total', test:(m,p,x)=>m.i>(x.base??p.i)+1+1e-9},
  down1:{by:'cb', t:'Rates will fall no more than 1 point in total', test:(m,p,x)=>m.i<(x.base??p.i)-1-1e-9},
  notax:{by:'fiscal', t:'Taxes will not rise', test:(m,p)=>m.tax>p.tax+1e-9},
  nospend:{by:'fiscal', t:'Spending will not rise', test:(m,p)=>m.base+m.inv+(m.tr??p.tr??0)>p.base+p.inv+(p.tr||0)+1e-9}
};
const activePledges = () => (G.pledges||[]).filter(x=>x.status==='active');
function pledgeList(){
  const a=activePledges(); if(!a.length) return '';
  return `<div class="polls"><small>On the record</small>${a.map(x=>`<p>${x.by==='cb'?'Central bank':'Finance minister'}: ${esc(PLEDGES[x.type].t)} through Q${x.to}.</p>`).join('')}</div>`;
}
function pledgeCtl(by, only){
  const kind = by==='fm' ? 'fiscal' : by;
  const opts=Object.entries(PLEDGES).filter(([k,v])=>v.by===kind && (!only || k===only));
  return `<div class="ctl"><span>${kind==='cb'?'Forward guidance (optional)':'Public pledge (optional)'}</span><span></span>
    <select id="pledge" aria-label="Pledge"><option value="">No pledge this quarter</option>${opts.map(([k,v])=>`<option value="${k}">${v.t}</option>`).join('')}</select>
    <select id="plen" aria-label="Pledge length"><option value="1">for 1 quarter</option><option value="2">for 2 quarters</option><option value="4">for 4 quarters</option></select>
    <small>Announced in next quarter's paper. Keeping it earns a little ${kind==='cb'?'credibility':'approval'}; breaking it costs ${kind==='cb'?'0.2 credibility':'4 points of approval in every bloc'}.</small></div>`;
}
function readPledge(by){ const t=$('#pledge')?.value; G.pend=G.pend||{}; G.pend[by]= t ? {type:t, len:+$('#plen').value} : null; }
const humanF = () => G.mode!=='soloC';
const humanC = () => G.mode!=='soloF';
const NETON = () => !!(window.NET && NET.live());
function toCB(){ if (NETON()) return NET.fiscalDone(); if (humanC()) G.phase = G.mode==='duo'?'pass-cb':'cb'; else return aiCB(); render(); }
function aiCB(){
  const E=G.E, P=E.P, d=G.read[G.qn-1]||last(E);
  const pp=AI_CB[(G.aiP||{}).cb||'book'], prev=last(E).i;
  let want = P.rs+d.pi+pp.a*(d.pi-P.tgt)+pp.b*d.y;
  const lr=last(E), hy=(lr.yp||{}).ih||0;
  if (hy>.3 && lr.imb>1) want += .25;           // lean against a housing boom
  if (hy<-.5) want -= .25;                       // cushion a housing slump
  if ((lr.e||0) < -6 && G.profile==='emerging') want += .25; // defend a sliding currency
  if (pp.slowHike && want>prev) want = prev+(want-prev)/2;
  want = Math.max(prev-pp.step, Math.min(prev+pp.step, want));
  let i = G.pol.cbOut ? dovishRate(E) : Math.max(0, Math.min(20, Math.round(want*4)/4));
  G.lolr = !G.pol.cbOut && finCrisis() && G.pol.emergency.cb>0;
  if (G.peg && G.peg.on){ G.breakPeg = d.u > P.nairu+3; }
  const hb=last(E).b||0; G.qe = G.pol.cbOut ? 'hold' : (d.y<-1.5 && i<=.5 && hb<30) ? 'buy' : (d.pi>P.tgt+1 && hb>0) ? 'sell' : 'hold';
  if (G.jprop){ const S=STMTS[G.jprop]; G.jsign = !G.pol.cbOut && !S.cb({i},{i:prev}) && (G.jprop!=='pair' || d.pi<=P.tgt+.5) && (G.jprop!=='fx' || true); }
  { const j=jointState(); G.ltvNew = lr.imb>1.5 ? Math.min(2, j.ltv+1) : (lr.imb<.5 && j.ltv>0 && hy<0) ? j.ltv-1 : j.ltv; G.ster = !!G.iv && pp.a>=.6; G.testC=null; G.tgtNew=null; }
  resolve({...G.fiscalMove, i});
}
const AI_CB = {
  hawk:{n:'an inflation hawk', a:1.0, b:.3, step:2},
  dove:{n:'a growth-first dove', a:.3, b:.9, step:2, slowHike:true},
  book:{n:'a by-the-book rule follower', a:.5, b:.5, step:2},
  gradual:{n:'a cautious gradualist', a:.6, b:.5, step:.5}
};
const AI_FIS = {
  populist:{n:'a crowd-pleasing populist'}, pincher:{n:'a penny-pincher'}, pragmatist:{n:'a pragmatist'}, builder:{n:'an infrastructure builder'}
};
function aiFisBudget(E){ // the solo AI Treasury, by personality
  const r=last(E), k=(G.aiP||{}).fis||'pragmatist', base=aiBudget(E), preElect = G.qn%6>=4;
  if (k==='populist') return preElect ? {tax:r.tax-.5, base:r.base+.5, inv:r.inv} : {...base, tax:r.tax+Math.min(.25,r.fg/3)};
  if (k==='pincher') return {tax:r.tax+Math.min(1,Math.max(0,r.fg)+.25), base:r.base-.25, inv:r.inv};
  if (k==='builder') return {...base, inv:Math.min(3, r.inv+.25), tax:base.tax+.1};
  return base;
}
function aiFiscalTurn(){
  const E=G.E, c=CARDS[G.card];
  G.iss = aiIss();
  G.choice = c.choice ? 'b' : null;
  G.backstop = finCrisis(); G.jprop = (isBudget() && last(E).pb<0) ? 'pair' : ''; G.testF=null;
  if (G.pol.votePending){ const r=last(E), P=E.P, faith = G.scen ? Math.min(.25, P.C0-.15) : .25; G.whip = (r.C<faith && (r.pi>P.tgt+1.5 || r.i>P.rs+P.tgt)) ? 'against' : 'for'; } // same test as the AI government
  const prop={...aiFisBudget(E), tar:last(E).tar||0};
  settleBudget(prop, isBudget() ? aiPmReview(prop) : 'ok');
  if (isBudget()){ G.phase='budget'; render(); }
  else toCB();
}

/* ---------- the finance minister: prime minister, trust, fiscal tools ---------- */
const PM_TYPES = {
  centrist:{n:'a centrist', prios:['infra','jobs','debt','spend']},
  populist:{n:'a populist', prios:['spend','taxcut','jobs']},
  technocrat:{n:'a technocrat', prios:['jobs','prices','debt','infra']},
  hardliner:{n:'a hardliner', prios:['debt','hold']}
};
const PRIOS = {
  taxcut:{t:'Cut taxes by at least 0.5 points of GDP', test:(s,r)=>r.tax<=s.tax-.5+1e-9},
  spend:{t:'Raise spending and transfers by at least 0.5 points of GDP', test:(s,r)=>(r.base+(r.tr||0))-(s.base+(s.tr||0))>=.5-1e-9},
  infra:{t:'Raise public investment by at least 0.5 points of GDP', test:(s,r)=>r.inv-s.inv>=.5-1e-9},
  debt:{t:'Improve the primary balance by at least 0.5 points of GDP', test:(s,r)=>r.pb-s.pb>=.5-1e-9},
  hold:{t:'Keep total spending from rising', test:(s,r)=>(r.base+r.inv+(r.tr||0))<=(s.base+s.inv+(s.tr||0))+1e-9},
  jobs:{t:'Get unemployment within 0.5 points of its natural rate', test:(s,r,E)=>Math.abs(r.u-E.P.nairu)<=.5},
  prices:{t:'Get inflation within 1 point of target', test:(s,r,E)=>Math.abs(r.pi-E.P.tgt)<=1},
  notax:{t:'No tax rises before the election', test:(s,r)=>r.tax<=s.tax+1e-9}
};
const FKEYS = ['tax','base','inv','tr','ti','tc','ts']; // lines that go through lawmakers (tariffs do not)
function typeParty(t){ const c=country(); return t==='centrist' ? c.party : c.opp[t]; }
const pmType = () => (G.pol && G.pol.pmType) || 'centrist';
function pmState(){ if (!G.pm) G.pm={trust:60, prio:null, eprio:null, strikes:0, lastLoss:-99, lastVote:-99, votePending:false}; return G.pm; }
const humanPM = () => isMulti() && seatOf('pm')>=0;
function snap(r){ return {tax:r.tax, base:r.base, inv:r.inv, tr:r.tr||0, pb:r.pb}; }
function lastParts(r){ const mx=r.mix||{inc:.5,corp:.2,sales:.3}, s=(mx.inc||0)+(mx.corp||0)+(mx.sales||0)||1; return {ti:r.tax*mx.inc/s, tc:r.tax*mx.corp/s, ts:r.tax*mx.sales/s}; }
function setPrio(id, qn){ const pm=pmState(); pm.prio = id ? {id, set:qn, due:Math.min(qn+3, G.endless?1e9:LEN()), s:snap(last(G.E))} : null; }
function pmTick(){ // start of a quarter: an AI prime minister sets priorities
  const pm=pmState(), qn=G.qn, E=G.E, r=last(E), P=E.P;
  if (humanPM()) return;
  if (!pm.prio){
    const want = PM_TYPES[pmType()].prios.filter(id => id==='jobs' ? Math.abs(r.u-P.nairu)>.5 : id==='prices' ? Math.abs(r.pi-P.tgt)>1 : id==='debt' ? (r.d>P.d0 || r.pb<0) : true);
    const list = want.length ? want : ['hold'];
    setPrio(list[Math.floor(rng()*list.length)], qn);
  }
  if (!pm.eprio && qn%6===5 && qn<LEN() && ['populist','centrist','hardliner'].includes(pmType()))
    pm.eprio = {id: pmType()==='hardliner'?'hold':'notax', set:qn, due:qn+1, s:snap(r)};
}
// one confidence vote at a time, and a quarter of grace after any vote or election
function voteGrace(qn){ const pol=G.pol, pm=pmState(), lastEl=(pol.results||[]).length ? pol.results[pol.results.length-1].q : -9;
  return pol.votePending || pm.votePending || pol.lastVote===qn || pm.lastVote===qn || lastEl===qn; }
function trustAdd(v){ const pm=pmState(); pm.trust=Math.max(0, Math.min(100, pm.trust+v)); }
// AI prime minister's view of a budget: 'ok', 'veto' (half passes) or 'back' (passes in full, in a crisis)
function aiPmReview(prop){
  const r=last(G.E), t=pmType(), tr=pmState().trust, c=CARDS[G.card], ov=approvalOverall(G.pol);
  const stim=(prop.base-r.base)+(prop.inv-r.inv)+((prop.tr??r.tr??0)-(r.tr||0))-(prop.tax-r.tax);
  if ((c.sev==='Crisis' || G.emPkg) && tr>=60 && stim>0) return 'back';
  if (tr>=60) return 'ok';
  if (t==='populist' && -stim>1 && ov<50) return 'veto';
  if (t==='hardliner' && stim>1 && r.d>G.E.P.d0) return 'veto';
  if (t==='centrist' && -stim>1.5 && ov<42) return 'veto';
  if (t==='technocrat' && ((r.y>1 && stim>1) || (r.y<-1 && -stim>1))) return 'veto';
  return 'ok';
}
function applyReview(prop, dec){
  G.pmAct = dec||'ok';
  if (dec!=='veto') return prop;
  const p=last(G.E), lp=lastParts(p), base={...lp, tax:p.tax, base:p.base, inv:p.inv, tr:p.tr||0}, out={...prop};
  for (const k of FKEYS) if (prop[k]!=null) out[k]=base[k]+(prop[k]-base[k])/2;
  return out;
}
function pmBox(){
  const pm=pmState(), E=G.E, t=pmType(), hp=humanPM();
  const who = hp ? `${esc(pName(seatOf('pm')))}, the prime minister (${esc(typeParty(t))})` : `The prime minister (${esc(typeParty(t))}, ${PM_TYPES[t].n})`;
  const pr = x => x ? `<p>${hp?'Priority':'Priority'} through Q${x.due}: <b>${esc(PRIOS[x.id].t)}</b></p>` : '';
  const col = pm.trust>=60?'var(--ok,#3c9d5d)':pm.trust>=30?'#e8a33d':'#ff5a5f';
  return `<div class="memo"><small>Memo from the prime minister's office</small><p>${who}.</p>${pr(pm.prio)}${pr(pm.eprio)}${!pm.prio&&!pm.eprio?'<p>No priority set this quarter.</p>':''}
    <div class="trust"><span>Trust in you</span><i><b style="width:${pm.trust}%;background:${col}"></b></i><em>${Math.round(pm.trust)}</em></div>
    <p class="note">Meeting a priority: +12 trust. Missing one: −15. ${hp?'The prime minister can veto budgets.':'Below 60 the prime minister may veto a budget; at 60 or more they back you in a crisis.'} Below 30, lawmakers vote on you; lose two votes and you are out.${pm.strikes?` <b>Strike ${pm.strikes} of 2.</b>`:''}${pm.votePending?' <b>A vote on you is held this quarter.</b>':''}</p></div>`;
}
// after a quarter resolves: priorities, trust, and the vote on the finance minister
function pmAfter(r, news, brokenFiscal){
  const pm=pmState(), E=G.E, qn=G.qn, ov=approvalOverall(G.pol);
  for (const key of ['prio','eprio']){
    const x=pm[key]; if (!x || qn<x.due) continue;
    const met=PRIOS[x.id].test(x.s, r, E), w=key==='eprio'?8:1;
    trustAdd(met ? (key==='eprio'?8:12) : (key==='eprio'?-8:-15));
    news.push({h: met ? `Prime Minister Praises Finance Minister: "${PRIOS[x.id].t}" Done` : `Prime Minister Fumes as Finance Minister Misses Priority: ${PRIOS[x.id].t}`, s:`Trust in the finance minister is now ${Math.round(pm.trust)}.`});
    pm[key]=null;
  }
  if (ov>52) trustAdd(2); else if (ov<42) trustAdd(-3);
  if (brokenFiscal) trustAdd(-5*brokenFiscal);
  if (G.pmAct==='back') trustAdd(-15);
  if (qn-pm.lastLoss>=6) pm.strikes=0;
  if (pm.votePending){
    pm.votePending=false; pm.lastVote=qn;
    const whip = humanPM() ? (G.fmWhip||'for') : (pm.trust<25 ? 'against' : 'for');
    const lost = whip==='against' || (pm.trust<30 && ov<45);
    if (lost){ pm.strikes++; pm.lastLoss=qn; }
    const out = lost && pm.strikes>=2 && !G.endless;
    news.push({h: out ? 'Lawmakers Remove the Finance Minister' : lost ? 'Finance Minister Loses Confidence Vote; One More and Out' : 'Finance Minister Survives Confidence Vote',
      s: `${humanPM()?'The prime minister':'The prime minister'} ${whip==='against'?'told the party to vote against':'backed'} the finance minister. Trust: ${Math.round(pm.trust)}.`});
    if (out) fmRemoved(news);
  } else if (pm.trust<30 && qn-pm.lastVote>=3 && qn<LEN() && !voteGrace(qn)){
    pm.votePending=true;
    news.push({h:'Lawmakers to Vote on the Finance Minister', s:`Trust between the prime minister and the finance minister has fallen to ${Math.round(pm.trust)}. The vote is held next quarter.`});
  }
}
function fmRemoved(news){
  const pm=pmState();
  if (isMulti()){ const i=seatOf('fm'); if (i>=0){ G.multi.players[i].role='fmout'; news.push({h:`${pName(i)} Out as Finance Minister; Civil Servants Run the Budget`, s:'An AI finance minister sets fiscal policy for the rest of the game.'}); } }
  else if (humanF()){ G.fmOut=G.qn; }
  else news.push({h:'New Finance Minister Sworn In', s:'The AI finance minister was replaced.'});
  pm.trust=55; pm.strikes=0; pm.prio=null; pm.eprio=null;
}
function pmChange(news){ // the government changed hands: a new prime minister
  const pm=pmState(); pm.trust=50+(pm.trust-50)/2; pm.prio=null; pm.eprio=null;
  if (!humanPM()) news.push({h:`New Prime Minister From the ${typeParty(pmType())} Keeps the Finance Minister`, s:`The new prime minister is ${PM_TYPES[pmType()].n} and will set new priorities. Trust starts at ${Math.round(pm.trust)}.`});
}

/* ---------- joint decisions: target, mandate, rescues, currency, housing, statements, testimony ---------- */
const MANDATE0 = {emerging:'band', mid:'single', large:'dual'};
const MANDATE_T = {single:'Inflation only', dual:'Inflation and jobs (dual mandate)', band:'Inflation, with the currency within 8% of normal'};
function jointState(){ if (!G.joint) G.joint={mandate:MANDATE0[G.profile]||'single', ltv:0, ivLeft:3, uMiss:0, fxMiss:0, testi:[], stmts:[], ltvReq:null, tgtQ:-9, qs:null}; return G.joint; }
const finCrisis = () => ['bankrun','sc_lehman','sc_svb','sc_subprime','sc_goldrun'].includes(G.card);
const reviewQ = () => G.qn%4===1;
const testimonyQ = () => G.qn%4===1 && G.qn>1;
const LTV = ['No limits','Moderate loan limits','Strict loan limits'];
const STMTS = {
  pair:{t:'Deficit-for-rates pact: the finance minister keeps the deficit from growing; the central bank does not raise rates', fm:(m,p,r)=>r.pb<p.pb-.25, cb:(m,p)=>m.i>p.i+1e-9, sign:.05},
  wit:{t:'"Whatever it takes": the finance minister will not tighten the budget; the central bank will not raise rates', fm:(m,p)=>m.tax>p.tax+.01 || (m.base+m.inv+(m.tr??p.tr??0))<(p.base+p.inv+(p.tr||0))-.01, cb:(m,p)=>m.i>p.i+1e-9, sign:.1, crisisOnly:true},
  fx:{t:'Stable currency: no currency intervention or tariff rises; no rate cut bigger than 0.5 points', fm:(m,p)=>!!G.iv || (m.tar??p.tar??0)>(p.tar||0), cb:(m,p)=>m.i<p.i-.5-1e-9, sign:.05},
  tgt:{t:'Target pact: the finance minister backs the inflation target and skips emergency packages; the central bank keeps the target unchanged', fm:()=>!!G.objTgt || !!G.emPkg, cb:()=>G.tgtNew!=null && Math.abs(G.tgtNew-G.E.P.tgt)>1e-9, sign:.05}
};
const TQ = {
  fm:{
    deficit:{q:'Will you bring the deficit down over the next year?', a:{hawk:['Yes, by at least half a point',{check:4, test:(s,r)=>r.pb>=s.pb+.5, keep:{ap:1,trust:5}, miss:{ap:-3}}], dove:['No: growth comes first',{now:{ap:1}}], vague:['We will keep all options open',{now:{ap:-.5}}]}},
    taxes:{q:'Can you rule out tax rises?', a:{hawk:['Yes, no tax rises this year',{check:4, test:(s,r)=>r.tax<=s.tax+1e-9, keep:{ap:1}, miss:{ap:-4}}], dove:['Taxes may have to rise',{now:{ap:-1,trust:2}}], vague:['I will not speculate',{now:{ap:-.5}}]}},
    tariffs:{q:'Will you raise tariffs to protect jobs?', a:{hawk:['No tariff rises',{check:4, test:(s,r)=>(r.tar||0)<=(s.tar||0), keep:{ap:.5}, miss:{ap:-3}}], dove:['If partners cheat, yes',{now:{ap:1}}], vague:['Everything is on the table',{now:{ap:-.5}}]}},
    jobs:{q:'What will you do about unemployment?', a:{hawk:['Spend to bring it down',{check:4, test:(s,r,E)=>Math.abs(r.u-E.P.nairu)<=.5 || (r.base+r.inv+(r.tr||0))>=(s.base+s.inv+(s.tr||0))+.5, keep:{ap:2}, miss:{ap:-2}}], dove:['That is the central bank\'s job',{now:{ap:-1}}], vague:['We are watching closely',{now:{ap:-.5}}]}}
  },
  cb:{
    inflation:{q:'Will you raise rates if inflation stays above target?', a:{hawk:['Yes, without hesitation',{check:2, test:(s,r,E)=>r.pi<=E.P.tgt+.5 || r.i>s.i, keep:{cred:.03}, miss:{cred:-.06}}], dove:['Growth matters more right now',{now:{cred:-.03}}], vague:['We are data dependent',{now:{cred:-.01}}]}},
    cuts:{q:'Will you cut rates to help jobs?', a:{hawk:['Only if inflation allows',{now:{cred:.01}}], dove:['Yes, soon',{check:2, test:(s,r,E)=>r.u<=E.P.nairu+.5 || r.i<s.i, keep:{cred:.01}, miss:{cred:-.04}}], vague:['We are data dependent',{now:{cred:-.01}}]}},
    pressure:{q:'Will you bow to political pressure?', a:{hawk:['Never',{now:{cred:.02}}], dove:['We listen to everyone',{now:{cred:-.03}}], vague:['No comment',{now:{cred:-.01}}]}},
    bubble:{q:'Are asset prices a worry?', a:{hawk:['Yes, and we will lean against them',{check:4, test:(s,r)=>jointState().ltv>0 || r.i>s.i, keep:{cred:.02}, miss:{cred:-.03}}], dove:['Not our job',{now:{}}], vague:['We monitor many indicators',{now:{cred:-.01}}]}},
    currency:{q:'Will you defend the currency?', a:{hawk:['Yes, it stays within its band',{check:2, test:(s,r)=>Math.abs(r.e||0)<=8, keep:{cred:.03}, miss:{cred:-.05}}], dove:['The market sets the rate',{now:{cred:-.02}}], vague:['We will act if needed',{now:{cred:-.01}}]}}
  }
};
function pickQs(){ // the opposition's questions for the coming budget quarter
  const E=G.E, r=last(E), P=E.P, sc=(id)=>({deficit:r.pb<0?2:0, taxes:1, tariffs:(r.tar||0)>0||(r.yp&&r.yp.nx<0)?1.5:.5, jobs:Math.abs(r.u-P.nairu)>.5?2:.5,
    inflation:Math.abs(r.pi-P.tgt)>.5?2:.5, cuts:r.u>P.nairu+.5?1.5:.5, pressure:1, bubble:r.imb>1?2:.3, currency:Math.abs(r.e||0)>4||jointState().mandate==='band'?1.5:.2}[id]||0)+((((G.qn+7)*2654435761 + id.length*40503 + id.charCodeAt(0)*977)>>>0)%1000)/2000; // no game dice used
  const top=(w)=>Object.keys(TQ[w]).sort((a,b)=>sc(b)-sc(a)).slice(0,3);
  return {fm:top('fm'), cb:top('cb')};
}
function testimonyBox(who){
  if (!testimonyQ()) return '';
  const j=jointState(), qs=(j.qs||pickQs())[who==='cb'?'cb':'fm'];
  return `<fieldset class="choice testimony"><legend>Testimony to lawmakers: the opposition asks</legend>${qs.map(id=>{ const x=TQ[who==='cb'?'cb':'fm'][id];
    return `<p><b>${esc(x.q)}</b></p>${Object.entries(x.a).map(([k,v])=>`<label><input type="radio" name="tq_${id}" value="${k}"> ${esc(v[0])}</label>`).join('')}`; }).join('')}
    <p class="note">Promises are checked later: keep them and you gain; break them and you pay. Dodging costs a little.</p></fieldset>`;
}
function readTestimony(who){
  if (!testimonyQ()) return false;
  const j=jointState(), qs=(j.qs||pickQs())[who==='cb'?'cb':'fm'], out={};
  for (const id of qs){ const el=document.querySelector(`input[name=tq_${id}]:checked`); if (!el) return null; out[id]=el.value; }
  return out;
}
function fmJointBox(){
  const j=jointState(), r=last(G.E), out=[];
  if (finCrisis()) out.push(`<label class="chk" for="backstop"><input type="checkbox" id="backstop"> Back the banks' losses alongside the central bank. With its emergency lending, the rescue is full; alone, it costs up to 2% of GDP in debt.</label>`);
  if (j.ivLeft>0) out.push(`<div class="ctl"><span>Currency intervention (${j.ivLeft} left)</span><span></span><select id="iv"><option value="">None</option><option value="up">Buy ${esc(country().cur.replace(/^the /,''))}s (push it up)</option><option value="down">Sell ${esc(country().cur.replace(/^the /,''))}s (push it down)</option></select><small>Moves the exchange rate about 3%. The central bank can offset it, which halves the effect.</small></div>`);
  out.push(`<div class="ctl"><span>Housing rules</span><span></span><select id="ltvreq"><option value="">No request</option>${j.ltv<2?'<option value="up">Ask the central bank to tighten loan limits</option>':''}${j.ltv>0?'<option value="down">Ask the central bank to loosen loan limits</option>':''}</select><small>The central bank decides; refusing a public request costs it a little credibility.</small></div>`);
  if (j.tgtQ===G.qn-1) out.push(`<label class="chk" for="objtgt"><input type="checkbox" id="objtgt"> Object publicly to the central bank's new inflation target (${f1(G.E.P.tgt)}%). Costs the bank 0.03 credibility and the government 1 point of approval.</label>`);
  if (isBudget() || G.emPkg) out.push(`<div class="ctl"><span>Propose a joint statement</span><span></span><select id="jprop"><option value="">None</option>${Object.entries(STMTS).filter(([k,v])=>!v.crisisOnly || CARDS[G.card].sev==='Crisis' || G.emPkg).map(([k,v])=>`<option value="${k}">${esc(v.t)}</option>`).join('')}</select><small>The central bank sees it with the budget and can sign. Kept by both for 4 quarters: credibility and approval rise. Broken by either: both pay.</small></div>`);
  return `<div class="fgrp"><h4>With the central bank</h4>${out.join('')}</div>${testimonyBox('fm')}`;
}
function readFmJoint(){
  const t=readTestimony('fm'); if (t===null) return 'Answer each testimony question.';
  G.testF=t||null; G.backstop=!!$('#backstop')?.checked; G.iv=$('#iv')?.value||''; G.ltvReq=$('#ltvreq')?.value||''; G.objTgt=!!$('#objtgt')?.checked; G.jprop=$('#jprop')?.value||'';
  return '';
}
function cbJointBox(){
  const j=jointState(), P=G.E.P, out=[], pub=isBudget()||G.emPkg;
  out.push(`<p class="note">Mandate: <b>${esc(MANDATE_T[j.mandate])}</b>. Lawmakers judge you on it.</p>`);
  if (reviewQ()){ const T=P.tgt, opts=[T-1,T-.5,T,T+.5,T+1].filter(v=>v>=1&&v<=5);
    out.push(`<div class="ctl"><span>Inflation target (yearly review)</span><span></span><select id="tgtnew">${opts.map(v=>`<option value="${v}" ${v===T?'selected':''}>${f1(v)}%${v===T?' (keep)':''}</option>`).join('')}</select><small>You set your own target, as the Fed does. Raising it looks like moving the goalposts: 0.05 credibility per half point. The finance minister can object next quarter.</small></div>`); }
  out.push(`<div class="ctl"><span>Housing rules</span><span></span><select id="ltv">${LTV.map((t,k)=>`<option value="${k}" ${k===j.ltv?'selected':''}>${t}</option>`).join('')}</select><small>Tighter limits cool housing and slow the bubble meter without touching rates.</small></div>`);
  if (j.ltvReq && j.ltvReq.q===G.qn-1) out.push(`<p class="warn">The finance minister has asked you to ${j.ltvReq.dir==='up'?'tighten':'loosen'} housing rules.</p>`);
  out.push(`<label class="chk" for="ster"><input type="checkbox" id="ster"> Offset any currency intervention this quarter (keeps your rate in charge; halves its effect).</label>`);
  if (pub && G.jprop) out.push(`<label class="chk" for="jsign"><input type="checkbox" id="jsign"> Sign the finance minister's joint statement: ${esc(STMTS[G.jprop].t)}.</label>`);
  return `<div class="fgrp"><h4>With the finance minister</h4>${out.join('')}</div>${testimonyBox('cb')}`;
}
function readCbJoint(){
  const t=readTestimony('cb'); if (t===null) return 'Answer each testimony question.';
  G.testC=t||null; G.ltvNew=$('#ltv')?+$('#ltv').value:jointState().ltv; G.ster=!!$('#ster')?.checked; G.jsign=!!$('#jsign')?.checked; G.tgtNew=$('#tgtnew')?+$('#tgtnew').value:null;
  return '';
}
const FM_X = ['testF','backstop','iv','ltvReq','objTgt','jprop'], CB_X = ['testC','ltvNew','ster','jsign','tgtNew'];
const pickX = (g, keys) => Object.fromEntries(keys.map(k=>[k, g[k]??null]));
function applyEff(e, news, fx, mods){ if (!e) return; if (e.ap) mods.all+=e.ap; if (e.cred) fx.credHit=(fx.credHit||0)-e.cred; if (e.trust) trustAdd(e.trust); }
// before the engine runs: shocks from joint decisions
function jointBefore(m, p, fx, news, mods){
  const j=jointState(), qn=G.qn;
  if (finCrisis()){
    const cb=!!G.lolr, fm=!!G.backstop;
    if (cb && fm){ fx.dem=(fx.dem||0)*.6; fx.debtAdd=1; news.push({h:'Central Bank and Finance Ministry Rescue the Banks Together', s:'Emergency lending plus a government backstop: the full rescue. It adds about 1% of GDP to debt.'}); }
    else if (cb){ fx.credHit=(fx.credHit||0)+.05; news.push({h:'Central Bank Goes It Alone as Finance Ministry Refuses to Back Losses', s:'A smaller rescue. The central bank takes the losses: 0.05 more credibility gone.'}); mods.all-=1; }
    else if (fm){ fx.dem=(fx.dem||0)*.6; fx.debtAdd=2; news.push({h:'Finance Ministry Bails Out Banks Alone; Central Bank Stays on the Sidelines', s:'A smaller rescue, paid by taxpayers: about 2% of GDP in new debt.'}); fx.credHit=(fx.credHit||0)+.03; }
  }
  if (G.iv && j.ivLeft>0){ j.ivLeft--; const d=G.iv==='up'?1:-1; fx.fx=(fx.fx||0)+d*(G.ster?1.5:3); if (!G.ster) fx.dem=(fx.dem||0)-d*.15;
    news.push({h:`Finance Ministry ${d>0?'Buys':'Sells'} the ${country().cur.replace(/^the /,'')}${G.ster?'; Central Bank Offsets the Move':''}`, s:`The currency moves about ${G.ster?1.5:3}%${G.ster?'':'; the extra money '+(d>0?'tightens':'loosens')+' conditions a little'}.`}); }
  const ltv = G.ltvNew!=null ? G.ltvNew : j.ltv; fx.ltv=ltv; fx.ltvD=ltv-j.ltv;
  if (ltv!==j.ltv) news.push({h: ltv>j.ltv ? 'Central Bank Tightens Mortgage Rules; Open Houses Go Quiet' : 'Central Bank Eases Mortgage Rules', s:`Housing rules: ${LTV[ltv].toLowerCase()}.`});
  if (j.ltvReq && j.ltvReq.q===qn-1){ const moved = j.ltvReq.dir==='up' ? ltv>j.ltv : ltv<j.ltv; if (!moved){ fx.credHit=(fx.credHit||0)+.02; news.push({h:'Central Bank Rebuffs Finance Minister on Housing Rules', s:'A public refusal costs the bank 0.02 credibility.'}); } j.ltvReq=null; }
  j.ltv=ltv;
  if (G.ltvReq) j.ltvReq={dir:G.ltvReq, q:qn};
  if (G.objTgt){ fx.credHit=(fx.credHit||0)+.03; mods.all-=1; news.push({h:'Finance Minister Attacks Central Bank\'s New Inflation Target', s:'The bank loses 0.03 credibility; voters dislike the feud.'}); }
  if (G.tgtNew!=null && Math.abs(G.tgtNew-G.E.P.tgt)>1e-9){ const up=G.tgtNew>G.E.P.tgt; if (up) fx.credHit=(fx.credHit||0)+.1*(G.tgtNew-G.E.P.tgt);
    news.push({h: up ? `Central Bank Raises Its Inflation Target to ${f1(G.tgtNew)}%; Critics Cry "Moving the Goalposts"` : `Central Bank Lowers Its Inflation Target to ${f1(G.tgtNew)}%`, s:'The new target applies from next quarter.'}); }
  // testimony answers: immediate effects and promises to check later
  for (const [who, ans] of [['fm',G.testF],['cb',G.testC]]) if (ans) for (const [id,k] of Object.entries(ans)){ const e=TQ[who][id].a[k][1]; applyEff(e.now, news, fx, mods); if (e.check) j.testi.push({who, id, k, due:qn+e.check, s:{...snap(p), i:m.i, tar:p.tar||0}}); }
  if (G.testF || G.testC) news.push({h:'Finance Minister and Central Bank Chief Face Lawmakers', s:[G.testF&&Object.entries(G.testF).map(([id,k])=>`FM on "${TQ.fm[id].q}" ${TQ.fm[id].a[k][0].toLowerCase()}.`).join(' '), G.testC&&Object.entries(G.testC).map(([id,k])=>`Chief on "${TQ.cb[id].q}" ${TQ.cb[id].a[k][0].toLowerCase()}.`).join(' ')].filter(Boolean).join(' ')});
  // joint statements in force: check both sides
  for (const st of j.stmts) if (st.status==='active' && qn>st.from-1){ const S=STMTS[st.type];
    const fmB=S.fm(m,p,{pb:NaN}), cbB=S.cb(m,p);
    st.pend={fmB, cbB}; }
  if (G.jprop){ if (G.jsign){ const S=STMTS[G.jprop]; j.stmts.push({type:G.jprop, from:qn+1, to:qn+4, status:'active'}); fx.credHit=(fx.credHit||0)-S.sign; mods.all+=G.jprop==='wit'?2:1; news.push({h:'Finance Minister and Central Bank Sign Joint Statement', s:S.t+'. Through Q'+(qn+4)+'.'}); }
    else news.push({h:'Central Bank Declines to Sign Finance Minister\'s Joint Statement', s:STMTS[G.jprop].t+'.'}); }
}
// after the engine runs: promises come due, mandates are judged
function jointAfter(r, p, m, news, mods, fx){
  const j=jointState(), E=G.E, P=E.P, qn=G.qn;
  if (fx.debtAdd) r.d += fx.debtAdd;
  for (const st of j.stmts){ if (st.status!=='active' || qn<st.from) continue; const S=STMTS[st.type];
    const fmB = st.type==='pair' ? r.pb<p.pb-.25 : (st.pend&&st.pend.fmB), cbB = st.pend&&st.pend.cbB;
    if (fmB || cbB){ st.status='broken'; r.C=Math.max(0,r.C-.15); for (const b of BLOCS) G.pol.ap[b.k]=Math.max(2,G.pol.ap[b.k]-4);
      news.push({h:`Joint Statement Collapses; ${fmB&&cbB?'Both Sides':fmB?'Finance Minister':'Central Bank'} Broke It`, s:'Both pay: credibility falls 0.15 and approval 4 points in every bloc.'}); }
    else if (qn>=st.to){ st.status='kept'; r.C=Math.min(1,r.C+.03); for (const b of BLOCS) G.pol.ap[b.k]=Math.min(98,G.pol.ap[b.k]+1); news.push({h:'Joint Statement Honored in Full', s:'Credibility up 0.03; approval up a point.'}); }
  }
  j.testi = j.testi.filter(x=>{ if (qn<x.due) return true; const e=TQ[x.who][x.id].a[x.k][1], ok=e.test(x.s, r, E), eff=ok?e.keep:e.miss;
    if (eff){ if (eff.cred) r.C=Math.max(0,Math.min(1,r.C+eff.cred)); if (eff.ap) for (const b of BLOCS) G.pol.ap[b.k]=Math.max(2,Math.min(98,G.pol.ap[b.k]+eff.ap)); if (eff.trust) trustAdd(eff.trust); }
    news.push({h: `${x.who==='fm'?'Finance Minister':'Central Bank'} ${ok?'Keeps':'Breaks'} Testimony Promise: "${TQ[x.who][x.id].a[x.k][0]}"`, s:''}); return false; });
  if (G.tgtNew!=null && Math.abs(G.tgtNew-P.tgt)>1e-9){ P.tgt=G.tgtNew; j.tgtQ=qn; }
  // mandates
  const neutral=P.rs+P.tgt; // lawmakers blame the bank only when its rate leans the wrong way
  j.uMiss = ((r.u>P.nairu+2 && r.i>neutral) || (r.u<P.nairu-2 && r.i<neutral)) ? j.uMiss+1 : 0;
  j.fxMiss = (((r.e||0)<-8 && r.i<neutral) || ((r.e||0)>8 && r.i>neutral)) ? j.fxMiss+1 : 0;
  const pol=G.pol;
  if (j.mandate==='single' && r.u>P.nairu+3 && !j.changed){ j.mandate='dual'; j.changed=qn; news.push({h:'Lawmakers Add Jobs to the Central Bank\'s Mandate', s:'After a jobs crisis, the bank now answers for unemployment as well as inflation.'}); }
  if (!pol.cbOut && !voteGrace(qn) && qn-pol.lastVote>=4 && !(G.scen && qn<=4)){
    let why=''; if (j.mandate==='dual' && j.uMiss>=3) why='Unemployment has been more than 2 points from normal for three quarters while rates leaned the wrong way, and the bank has a dual mandate';
    else if (j.mandate==='band' && j.fxMiss>=2) why='The currency has been outside its band for two quarters while rates leaned the wrong way';
    if (why){ pol.votePending=true; pol.voteReason=why; news.push({h:'Lawmakers to Vote on Central Bank Chief Over Its Mandate', s:why+'. The vote is held next quarter.'}); }
  }
}

/* ---------- turn flow ---------- */
const isBudget = () => G.qn % 4 === 1;
// party names for headlines: who governs and who opposes right now
function parties(){ const pol=G.pol; return {gov:typeParty(pol.pmType||'centrist'), opp:typeParty(pol.opp)}; }
function partyize(h, P){ P=P||parties(); return String(h).replace(/\bAI Government\b/g, P.gov).replace(/\bTreasury(?= [A-Z]|\?)/g, P.gov).replace(/\bGovernment\b/g, P.gov).replace(/\bOpposition\b/g, P.opp); }
const govName = () => `The government (${typeParty(pmType())})`;
function passBudget(m){
  // the legislature passes a share of the proposed change, depending on seats
  const p=last(G.E), share = (G.emPkg || G.pmAct==='back') ? 1 : budgetShare(G.pol, G.pol.bipartisan);
  if (!G.emPkg) G.pol.bipartisan=false; G.passShare=share;
  const lp=lastParts(p), b0={...lp, tax:p.tax, base:p.base, inv:p.inv, tr:p.tr||0}, out={...m};
  for (const k of FKEYS) if (m[k]!=null) out[k]=b0[k]+share*(m[k]-b0[k]);
  return out;
}
function halfMove(m,p){ const lp=lastParts(p), b0={...lp, tax:p.tax, base:p.base, inv:p.inv, tr:p.tr||0}, out={...m}; for (const k of FKEYS) if (m[k]!=null) out[k]=b0[k]+(m[k]-b0[k])/2; return out; }
function readWhip(){ const w=document.querySelector('input[name=whip]:checked'); return w?w.value:null; }
function lockFiscal(){
  const c=CARDS[G.card], hp=humanPM();
  if (c.choice && !hp){ const ch=document.querySelector('input[name=ch]:checked'); if(!ch){ $('#err').textContent='Choose how to respond to the '+c.name+' first.'; return; } G.choice=ch.value; } else if (!hp) G.choice=null;
  if (G.pol.votePending && !hp){ G.whip=readWhip(); if(!G.whip){ $('#err').textContent='Advise the prime minister on the vote on the central bank chief.'; return; } }
  G.iss = document.querySelector('input[name=iss]:checked')?.value || G.iss || 'bal';
  readPledge('fiscal'); readMand('fiscal');
  { const je=readFmJoint(); if (je){ $('#err').textContent=je; return; } }
  const prop = readFiscal(), budget = isBudget() || G.emPkg;
  if (budget && hp){ G.fmProp=prop; if (NETON()) return NET.fmDone(); return nextSeat('fm'); }
  settleBudget(prop, budget ? aiPmReview(prop) : 'ok');
  if (isMulti()){ if (NETON()) return NET.fmDone(); return nextSeat('fm'); }
  if (budget){ G.phase='budget'; render(); } else toCB();
}
function lockOpp(){
  if (isMulti()) return lockOppMulti();
  const a=document.querySelector('input[name=opp]:checked'); if(!a){ $('#err').textContent='Pick an opposition action.'; return; }
  if (G.pol.votePending){ G.whip=readWhip(); if(!G.whip){ $('#err').textContent='Decide how your party votes on the central bank chief.'; return; } }
  G.oppAction=a.value; G.oppBloc=$('#oppbloc')?.value||'workers';
  const c=CARDS[G.card]; G.choice = c.choice ? 'b' : null; // the AI government refuses strikes and stays open
  if (c.choice && c.choice.aiPick) G.choice=c.choice.aiPick;
  G.passApplied=false;
  G.fiscalMove = aiMove();
  if (isBudget()){ G.budgetNews = partyize(budgetHead(G.fiscalMove, G.passShare)); G.phase='budget'; render(); }
  else toCB();
}
const aiIss = () => last(G.E).C<.4 ? 'long' : 'bal';
function aiMove(){
  G.iss = aiIss();
  const p=last(G.E), ai=aiBudget(G.E);
  let m = isBudget()? passBudget(ai) : ai;
  if (G.oppAction==='block'){ m = halfMove(m,p); G.passShare=(G.passShare??1)*.5; }
  G.passApplied=true; return m;
}
function budgetHead(m, share){
  const p=last(G.E), moved=Math.abs(m.tax-p.tax)+Math.abs(m.base-p.base)+Math.abs(m.inv-p.inv)+Math.abs((m.tr??p.tr??0)-(p.tr||0))>.05;
  if (!moved) return spun()? 'Treasury Takes a Nap' : 'Budget Changes Nothing; Treasury Calls It "Discipline"';
  if (share>=.999) return fiscalHead(p, m, true);
  return spun()? 'Lawmakers Take Budget for a Long Walk' : `Government's Budget Passes With ${Math.round(share*100)}% of Plan Left; Opposition Feeds Rest to Shredder`;
}
function lockCB(){
  if (!G.pol.cbOut){ const je=readCbJoint(); if (je){ $('#err').textContent=je; return; } } else { G.testC=null; G.ltvNew=null; G.ster=false; G.jsign=false; G.tgtNew=null; }
  const i = G.pol.cbOut ? dovishRate(G.E) : +$('#rate').value;
  G.lolr = !G.pol.cbOut && !!$('#lolr')?.checked;
  G.breakPeg = !G.pol.cbOut && !!$('#breakpeg')?.checked;
  G.qe = G.pol.cbOut ? 'hold' : (document.querySelector('input[name=qe]:checked')?.value || 'hold');
  if (!G.pol.cbOut) readPledge('cb');
  readMand('cb');
  if (NETON()) return NET.cbDone(i);
  resolve({...G.fiscalMove, i});
}
function resolve(m){
  const E=G.E, p=last(E), c=CARDS[G.card], pol=G.pol, qn=G.qn, wasIn=pol.inOffice, acting=!!pol.cbOut;
  const oppHuman = isMulti() && seatOf('opp')>=0;
  if (isMulti() && G.oppAction==='block' && oppHuman){ m=halfMove(m,p); G.passShare=(G.passShare??1)*.5; }
  if (isMulti()){ const fm=seatOf('fm'); if (fm>=0) G.multi.players[fm].loose+=(m.base+m.inv+(m.tr??p.tr??0)-p.base-p.inv-(p.tr||0))+(p.tax-m.tax); }
  if (isBudget() && !G.passApplied) m = {...m, ...passBudget(m)};
  const fx = cardFx(c, G.choice);
  const pegNews=[];
  if (G.scen){ const ya=q(E, Math.max(0, qn-4)); fx.credTgt = ya.pi-1; }
  if (G.peg && G.peg.on){
    if (c.pegUp){ G.peg.anchor += c.pegUp; }
    m = {...m, i:G.peg.anchor}; fx.pegged=true;
    if (G.breakPeg || c.pegBreak){ G.peg.on=false; fx.credHit=(fx.credHit||0)+.15; fx.sup=(fx.sup||0)+1.4; fx.deval=-10;
      pegNews.push({h:`${G.peg.name[0].toUpperCase()+G.peg.name.slice(1)} Abandoned; Currency Falls, Import Prices Jump`, s:'The central bank sets rates freely from next quarter. Credibility falls 0.15.'}); }
  }
  G.breakPeg=false;
  if (pol.rateCap && qn<=pol.rateCap && !pol.cbOut && !(G.peg&&G.peg.on)) m = {...m, i:Math.max(p.i-.5, Math.min(p.i+.5, m.i))};
  // pledges: check the ones in force this quarter, then record new ones
  G.pledges=G.pledges||[]; const pmods={all:0,bloc:{}}, pnews=[], made=[], broken=[];
  for (const x of activePledges()){
    if (x.from>qn) continue;
    const void_ = (x.by==='cb' && acting);
    if (void_){ x.status='void'; continue; }
    if (PLEDGES[x.type].test(m,p,x)){
      x.status='broken'; broken.push(x);
      if (x.by==='cb'){ fx.credHit=(fx.credHit||0)+.2; pnews.push({h: spun()?'Central Bank Lied, Says Central Bank':`Central Bank Abandons Its Forward Guidance That ${PLEDGES[x.type].t}`, s:'Credibility takes a 0.2 hit.'}); }
      else { pmods.all-=4; pnews.push({h: spun()?'Finance Minister Discovers Fine Print':`Finance Minister Breaks Pledge That ${PLEDGES[x.type].t}; Voters Remember`, s:'Government approval falls 4 points in every bloc, and the prime minister\'s trust falls 5.'}); }
    } else if (qn>=x.to){ x.status='kept'; if (x.by==='cb') fx.credHit=(fx.credHit||0)-.03; else pmods.bloc.business=(pmods.bloc.business||0)+1; }
  }
  for (const key of ['fiscal','fm','cb']){
    const pd=(G.pend||{})[key]; if (!pd) continue; const by = key==='cb'?'cb':'fiscal';
    const x={by, type:pd.type, made:qn, from:qn+1, to:qn+pd.len, status:'active', base:m.i}; G.pledges.push(x); made.push(x);
    pnews.push({h: by==='cb' ? (spun()?'Central Bank Makes a Promise. Markets Write It Down.':`Forward Guidance: ${PLEDGES[pd.type].t} Through Q${x.to}`) : (spun()?'Finance Minister Makes a Promise, Crosses Fingers':`Finance Minister Pledges: ${PLEDGES[pd.type].t} Through Q${x.to}; Lips Read Carefully`), s:''});
  }
  G.pend={};
  if (G.lolr){ fx.lolr=true; if (G.card==='bankrun') fx.dem=(fx.dem||0)*.5; pol.emergency.cb--; pol.usedLolr=true; }
  if (p.sh>.4 && (p.C<.4 || p.d>.6*E.P.dcrit) && rng()<.15){ fx.auction=true; pnews.push({h: spun()?'Bond Buyers Stay Home':`Debt Auction Fails; Bills Go Unsold; Finance Ministry Checks Couch Cushions`, s:'Too much short-term debt to roll over. Borrowing costs jump 0.75 points for two quarters.'}); }
  if (G.oppAction==='attack' && oppHuman) fx.credHit=(fx.credHit||0)+.03;
  const jnews=[], jmods={all:0,bloc:{}};
  if (G.lolr && finCrisis() && G.card!=='bankrun') fx.dem=(fx.dem||0)*.5;
  jointBefore(m, p, fx, jnews, jmods);
  if (c.later) c.later.forEach((l,k)=>addLater(qn+1+k, l, (c.fx||{}).demTo));
  if (c.choice && G.choice && c.choice[G.choice].later) c.choice[G.choice].later.forEach((l,k)=>addLater(qn+1+k, l));
  const stepM = {i:m.i, tax:m.tax, base:m.base, inv:m.inv, iss:G.iss||'bal', qe:G.qe||'hold'};
  if (m.tr!=null) stepM.tr=m.tr; if (m.tar!=null) stepM.tar=m.tar;
  if (m.ti!=null && m.tax>0) stepM.mix={inc:m.ti/m.tax, corp:m.tc/m.tax, sales:m.ts/m.tax};
  const r = step(E, stepM, fx);
  G.moves.push({q:qn, ...m, card:G.card, choice:G.choice, opp:oppHuman?G.oppAction:null, lolr:!!G.lolr, emPkg:!!G.emPkg});
  const sd = DIFFICULTY[G.diff].noise;
  G.read[qn] = {pi:r.pi+sd*gauss(), y:r.y+sd*gauss(), gr:r.gr+2*sd*gauss(), u:r.u+sd*.5*gauss()};
  const news=[];
  news.push({h: isBudget() ? budgetHead(m, G.passShare??1) : fiscalHead(p, m, false), s:(G.choice? `On the ${c.name.toLowerCase()}, the government chose: ${c.choice[G.choice].label.toLowerCase()}.` : '')+(G.budgetSub||'')});
  if (G.pmAct==='veto') news.push({h: spun()?'Prime Minister Takes Red Pen to Budget':'Prime Minister Vetoes Finance Minister\'s Budget; Half Survives', s:''});
  if (G.pmAct==='back') news.push({h: spun()?'Prime Minister Bets the House':'Prime Minister Throws Full Weight Behind Crisis Budget', s:'Lawmakers passed it whole.'});
  { const dta=(m.tar??p.tar??0)-(p.tar||0), dtr=(m.tr??p.tr??0)-(p.tr||0);
    if (Math.abs(dta)>=.5) news.push({h: dta>0 ? `Government Raises Tariffs to ${(m.tar).toFixed(0)}%; Trading Partners Draft Retaliation` : `Government Cuts Tariffs to ${(m.tar).toFixed(0)}%; Importers Exhale`, s:''});
    if (Math.abs(dtr)>.05 && !isBudget()) news.push({h: dtr>0 ? `Government Boosts Transfers ${f1(dtr)} Points of GDP; Checks in the Mail` : `Government Trims Transfers ${f1(-dtr)} Points of GDP`, s:''}); }
  news.push({h: pol.cbOut ? (spun()?'Acting Central Bank Chief Says Yes Again':`Acting Chief Sets Rate at ${f2(m.i)}%; "Loves Low Rates," Confirms Friend`) : rateHead(p.i, m.i), s: G.lolr ? 'The central bank also opened an emergency credit line to the banks.' : ''});
  news.push(...jnews); jointAfter(r, p, m, news, jmods, fx);
  if (r.bust<0) news.push({h: spun()? 'The Party Is Over and Someone Has to Clean Up' : `Asset Bubble Bursts; Output Takes a ${f1(-r.bust)}-Point Hit; Cousin No Longer a Landlord`, s:''});
  // politics
  const mods={all:pmods.all+jmods.all, bloc:{...pmods.bloc}};
  if (G.emPkg) mods.all-=5;
  if (G.pmAct==='back' && humanPM()) mods.all-=3;
  if (G.card==='scandal') mods.all-=6;
  if (oppHuman){
    if (G.oppAction==='campaign') mods.bloc[G.oppBloc]=(mods.bloc[G.oppBloc]||0)-2;
    if (G.oppAction==='attack') mods.all-=1;
    if (G.oppAction==='shadow' && (r.fg>.5 || Math.abs(r.y)>1)) mods.all-=2;
  }
  updateApproval(E, pol, mods);
  pol.minRetirees = Math.min(pol.minRetirees??100, pol.ap.retirees);
  if (pol.votePending){
    const faith = G.scen ? Math.min(.25, E.P.C0-.15) : .25;
    const aiGov = (r.C<faith && (r.pi>E.P.tgt+1.5 || r.i>E.P.rs+E.P.tgt)) ? 'against' : 'for'; // the AI blames the bank for inflation or tight money, not for a slump it can't fix
    const followed = !humanPM() && !!G.whip && pmState().trust>=50;
    const govWhip = humanPM() ? (G.whip||'for') : (followed ? G.whip : aiGov);
    const v = holdConfidenceVote(E, pol, qn, govWhip, isMulti() ? (oppHuman?G.oppWhip:undefined) : undefined, {noRemove:!!G.endless});
    if (v.struck){ r.C=Math.max(0, r.C-.1); }
    news.push({h: v.struck ? (spun()?'Central Bank Chief Put on Notice':`Lawmakers Rebuke Central Bank Chief, ${v.against} to ${v.forV}; Chief Kept on a Short Leash`) : v.removed ? (spun()?'Central Bank Gets a New Boss Who Says Yes':`Central Bank Chief Ousted, ${v.against} to ${v.forV}; Replacement "Loves Low Rates"`) : (spun()?'Central Bank Chief Clings On':`Central Bank Chief Survives, ${v.forV} to ${v.against}; Thank-You Notes Notably Short`),
      s:`${v.struck?`Strike one: credibility falls 0.1 and rate moves are capped at 0.5 points a quarter through Q${pol.rateCap}.${G.endless?'':' A second lost vote can remove the chief.'} `:''}${v.reason}. The governing party voted ${govWhip==='against'?'to remove the chief':'to keep the chief'}${humanPM()?' on the prime minister\'s orders':G.whip?(followed?', following the finance minister\'s advice':', ignoring the finance minister\'s advice'):''}.`});
    if (govWhip==='against') news.push({h: spun()?'Et Tu, Government?':'Government Orders Party to Oust Its Own Central Banker; Friendship Status Unclear', s:''});
  }
  if (pol.cbOut && qn-pol.cbOut.since>=4 && Math.abs(r.pi-E.P.tgt)<=1){ pol.cbOut=null; news.push({h:'Old Central Bank Chief Returns as Inflation Settles; Acting Chief Takes Long Vacation', s:'The central bank player is back at the desk.'}); }
  if (!voteGrace(qn) && checkConfidence(E, pol, qn, G.card==='ratesHigh', {pegged:!!(G.peg&&G.peg.on), scenario:!!G.scen})) news.push({h:'Lawmakers to Vote on Central Bank Chief; Chief Updates Resume', s:pol.voteReason+'. The vote is held next quarter.'});
  news.push(...pnews, ...pegNews);
  if (qn===2 && G.aiP){ const cb=G.aiP.cb, fs=G.aiP.fis; news.push(cb ? {h:`Profile: The Central Bank Chief Is ${AI_CB[cb].n.replace(/^an? /,'').replace(/\b\w/g,x=>x.toUpperCase())}`, s:`Two quarters in, the pattern is clear: your AI counterpart is ${AI_CB[cb].n}.`} : {h:`Profile: The Finance Minister Is ${AI_FIS[fs].n.replace(/^an? /,'').replace(/\b\w/g,x=>x.toUpperCase())}`, s:`Two quarters in, the pattern is clear: your AI counterpart is ${AI_FIS[fs].n}.`}); }
  if (r.status!=='OK') news.push({h:`${r.status.toUpperCase()}: Country in Trouble`, s:'A hard fail. The game will end in Collapse.'});
  let elect=null;
  const P0 = parties();
  if (qn%6===0 && qn<=LEN() && r.status==='OK'){
    const res = runElection(pol, gauss()), wasIn=true, playerWon=res.govWins;
    pol.results.push({q:qn, gov:res.gov, seats:res.seats, wasIn, playerWon, govWon:res.govWins, govParty:P0.gov, oppParty:P0.opp, blocs:{...pol.ap}});
    if (res.govWins) pol.seats=res.seats; else { pol.seats=100-res.seats; const t=pmType(); pol.pmType=pol.opp; pol.opp=t; pol.qInOffice=0; pol.honey=2; for (const b of BLOCS) pol.ap[b.k]=52; pmChange(news); }
    if (isMulti()){ const note=multiReshuffle(res.govWins); pol.results[pol.results.length-1].note=note; if (note) news.push({h:'Cabinet Shake-Up', s:note}); }
    elect = {res, wasIn, playerWon};
    news.unshift({h: res.govWins ? (spun() ? `${P0.gov} Hangs On With ${res.seats} Seats; ${P0.opp} Demands Recount of Its Feelings` : `${P0.gov} Re-elected With ${res.seats} Seats; Promises Kept Count Remains Classified`) : (spun() ? `${P0.opp} Storms to Power With ${100-res.seats} Seats; Finds Keys Under Mat` : `${P0.gov} Falls: ${P0.opp} Wins ${100-res.seats} Seats, Inherits Every Problem`), s:''});
  }
  if (G.pmAct==='back' && humanPM()) G.pmAct='backH';
  { const T=E.P.tgt, bad = Math.abs(p.y)>1 || Math.abs(p.pi-T)>1, d = (Math.abs(p.y)-Math.abs(r.y)) + .5*(Math.abs(p.pi-T)-Math.abs(r.pi-T));
    if (bad && d>.3){ const b=Math.min(2.5, 2.5*d); for (const k of BLOCS) pol.ap[k.k]=Math.min(98, pol.ap[k.k]+b); trustAdd(2); G.momentum=qn; } }
  pmAfter(r, news, broken.filter(x=>x.by==='fiscal').length);
  { const ct=contribTrue(E, qn), S=shares(), gp=E.P.gp+(r.gain||0), dv=k=>ct[k]-S[k]*gp, cur=country().cur.replace(/^the /,'');
    const aiOpp = !G.multi || !G.pol.humanOpp, blame = aiOpp ? ' Opposition Blames Government' : '';
    let h=null, hk=null; const ph=G.partHead||{}, fresh=(k,v)=>!(ph.k===k && ph.q===qn-1 && Math.abs(v)<Math.abs(ph.v)+.5);
    const pick=()=>{ for (const [k,lim] of [['ih',-.8],['nx',-.8],['ib',-.8],['c',-1]]) if (dv(k)<lim && fresh(k,dv(k))) return k; for (const k of ['ih','nx']) if (dv(k)>.6 && fresh(k,dv(k))) return k; return null; };
    hk=pick(); const any=['ih','nx','ib','c'].find(k=>dv(k)<-.8||(k!=='ib'&&k!=='c'&&dv(k)>.6)); if (any) G.partHead={k:any, q:qn, v:dv(any)};
    if (hk==null){}
    else if (hk==='ih' && dv('ih')<0) h = spun()?'For Sale Signs Outnumber Buyers':`Home Building Slumps, Cutting ${f1(-dv('ih'))} Points From Growth;${blame||' Builders Idle'}`;
    else if (hk==='nx' && dv('nx')<0) h = spun()?`Exporters Discover Nobody Wants a ${cur}`:`Exports Sink${(r.e||0)>2?` as the ${cur} Climbs`:''}; Trade Cuts ${f1(-dv('nx'))} Points From Growth`;
    else if (hk==='ib') h = spun()?'Boardrooms Shelve Everything':`Firms Shelve Investment Plans; Business Spending Cuts ${f1(-dv('ib'))} Points${blame?';'+blame:''}`;
    else if (hk==='c') h = spun()?'Shoppers Stay Home, Malls Echo':`Consumer Spending Falls, Cutting ${f1(-dv('c'))} Points From Growth${blame?';'+blame:''}`;
    else if (hk==='ih') h = `Housing Booms, Adding ${f1(dv('ih'))} Points to Growth; Bidding Wars Return`;
    else if (hk==='nx') h = `Exports Surge${(r.e||0)<-2?` on a Cheap ${cur}`:''}, Adding ${f1(dv('nx'))} Points to Growth`;
    if (h && (G.diff!=='hard' || qn>1)) news.push({h, s:`From the national accounts release: real GDP ${r.gr>=0?'grew':'shrank'} ${f1(Math.abs(r.gr))}% at an annual rate.`}); }
  for (const n of news) n.h = partyize(n.h, P0);
  (G.log=G.log||[]).push({q:qn, qe:G.qe||'hold', iss:G.iss||'bal', auction:!!fx.auction, card:G.card, choice:G.choice, prev:{tax:p.tax,base:p.base,inv:p.inv,i:p.i}, m:{tax:m.tax,base:m.base,inv:m.inv,i:m.i},
    emPkg:!!G.emPkg, lolr:!!G.lolr, acting, aiGov:!wasIn, opp:oppHuman?G.oppAction:null, oppBloc:G.oppBloc, whip:G.whip, made:made.map(x=>({...x})), broken:broken.map(x=>({...x})),
    out:{pi:r.pi,y:r.y,u:r.u,C:r.C,d:r.d}, approval:approvalOverall(pol), seats:pol.seats, news:news.map(n=>n.h)});
  G.news = news; G.qe='hold'; G.budgetNews=null; G.emPkg=false; G.lolr=false; G.whip=null; G.whipDraft=null; G.oppAction=null; G.oppWhip=null; G.pmPlan=null; G.budgetShown=false; G.seat=null; G.passApplied=false; G.passShare=null; G.fmProp=null; G.pmAct=null; G.fmWhip=null; G.budgetSub=''; for (const k of FM_X.concat(CB_X)) G[k]=null; if (testimonyQ()) jointState().qs=null;
  if (elect) G.lastElection=elect;
  if (r.status!=='OK' || G.fmOut){ endPlay(); return; }
  if (G.endless && qn%4===0){ checkMandates(qn, G.news); newMandates(qn+1); }
  G.pendElect = !!elect;
  if (!G.endless && qn>=LEN()){
    if (!G.scen){ G.phase='extend'; render(); return; }
    endPlay(); return;
  }
  advance();
}
function addLater(qq, fx, to){ const t=G.later[qq]||(G.later[qq]={}); for (const k in fx) t[k]=(t[k]||0)+fx[k]; if (to && !t.demTo) t.demTo=to; }
function endPlay(){
  const E=G.E, played=E.h.length-2;
  if (last(E).status==='OK' && !G.endless) for (let g=0; g<8; g++){ const r=step(E, autopilotMove(E), {}); if (r.status!=='OK') break; }
  G.played=played; G.phase='end'; if (G.chain) saveChain(); render();
}

/* ---------- charts ---------- */
function lineChart(el, series, n, opts={}){
  const w = el.clientWidth || 600, h = opts.h || 220, pad={l:34,r:104,t:12,b:24};
  if (n<2){ el.innerHTML='<p class="note">The chart fills in after the first quarter.</p>'; return; }
  const all = series.flatMap(s=>s.v.filter(v=>v!=null));
  let lo=Math.min(...all, opts.lo??0), hi=Math.max(...all, opts.hi??1); if (hi-lo<2){hi+=1;lo-=1;}
  lo=Math.floor(lo); hi=Math.ceil(hi);
  const X=i=>pad.l+(w-pad.l-pad.r)*(n<=1?0:i/(n-1)), Y=v=>pad.t+(h-pad.t-pad.b)*(1-(v-lo)/(hi-lo));
  let s=`<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(opts.label||'chart')}">`;
  const step=Math.max(1,Math.ceil((hi-lo)/5));
  for (let v=lo; v<=hi; v+=step) s+=`<line x1="${pad.l}" x2="${w-pad.r}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${pad.l-6}" y="${Y(v)+4}" text-anchor="end" class="ax">${v}</text>`;
  if (opts.ghostFrom!=null && opts.ghostFrom<n) s+=`<rect x="${X(opts.ghostFrom-.5)}" y="${pad.t}" width="${X(n-1)-X(opts.ghostFrom-.5)}" height="${h-pad.t-pad.b}" class="ghost"/><text x="${X(opts.ghostFrom-.5)+6}" y="${pad.t+14}" class="ax">ghost quarters</text>`;
  (opts.labels||[]).forEach((t,i)=>{ if(i%Math.ceil(n/8)===0) s+=`<text x="${X(i)}" y="${h-6}" text-anchor="middle" class="ax">${esc(t)}</text>`; });
  const labs=[];
  for (const se of series){
    const pts=se.v.map((v,i)=>v==null?null:`${X(i)},${Y(v)}`).filter(Boolean).join(' ');
    s+=`<polyline points="${pts}" fill="none" stroke="${se.c}" stroke-width="${se.w||2.5}" ${se.dash?'stroke-dasharray="5 5" class="ln-fade"':'pathLength="1" class="ln"'} stroke-linejoin="round"/>`;
    const lv=se.v.length-1; if (se.name && se.v[lv]!=null) labs.push({y:Y(se.v[lv])+4, t:se.name, c:se.c});
  }
  labs.sort((a,b)=>a.y-b.y);
  for (let k=1;k<labs.length;k++) if (labs[k].y-labs[k-1].y<15) labs[k].y=labs[k-1].y+15;
  for (const l of labs) s+=`<text x="${X(n-1)+6}" y="${l.y}" fill="${l.c}" class="lab">${esc(l.t)}</text>`;
  el.innerHTML = s + '</svg>';
}
function drawCharts(){
  if(!G||!G.E) return;
  const E=G.E, P=E.P;
  for (const el of document.querySelectorAll('[data-chart]')){
    const kind=el.dataset.chart;
    if (kind==='contrib'){
      const last=G.qn-1, rows=[], labs=[];
      for (let n=1; n<=last; n++){ rows.push(release(E,n,n===last).c); labs.push('Q'+n); }
      barChart(el, PARTS_UI.map(([k,nm])=>[k,nm,PART_COL[k]]), rows.slice(-12), labs.slice(-12));
      continue;
    }
    if (kind==='fx'){
      const all=E.h.slice(1); lineChart(el,[{name:'Currency',c:'var(--blu)',v:all.map(r=>100+(r.e||0))},{name:'Normal',c:'var(--dmut)',v:all.map(()=>100),dash:true,w:1.5}], all.length, {h:150, label:`${country().cur.replace(/^the /,'')} exchange rate index`});
      continue;
    }
    if (kind==='polls'){
      const L=G.log||[]; const v=L.map(x=>x.approval);
      lineChart(el,[{name:'Approval',c:'var(--cool)',v},{name:'50%',c:'var(--dmut)',v:v.map(()=>50),dash:true,w:1.5}], v.length, {h:150, labels:L.map(x=>'Q'+x.q), label:'Government approval by quarter'});
      continue;
    }
    if (kind==='cp'||kind==='cy'||kind==='br'){
      let qs=E.h.slice(2); if (G.diff!=='easy') qs=qs.slice(0,-1);
      qs=qs.slice(-8); const off=E.h.slice(2).indexOf(qs[0]);
      const labs=qs.map((r,i)=>'Q'+(off+i+1));
      if (kind==='cp') barChart(el, CP, qs.map(r=>r.cp||{}), labs);
      else if (kind==='cy') barChart(el, CY, qs.map(r=>r.cy||{}), labs);
      else { const all=E.h.slice(1); lineChart(el,[{name:'Policy rate',c:'var(--blu)',v:all.map(r=>r.i)},{name:'10-yr yield',c:'#e8a33d',v:all.map(r=>r.ly)},{name:'Debt cost',c:'var(--cool)',v:all.map(r=>r.rd)}], all.length, {h:170, labels:['Start',...all.slice(1).map((r,i)=>'Q'+(i+1))], label:'Policy rate, 10-year yield and average cost of debt'}); }
      continue;
    }
    if (kind==='main'){
      const qs=E.h.slice(2), n=qs.length+1;
      const lab=['Start',...qs.map((r,i)=> i<(G.played||99) ? 'Q'+(i+1) : 'G'+(i+1-(G.played||0)))];
      const readQ=G.phase==='end'?null:(G.qn-1);
      const v=key=>[q0(E)[key],...qs.map((r,i)=>(readQ&&i+1===readQ&&G.read[readQ])?G.read[readQ][key]:r[key])];
      lineChart(el,[{name:'Target',c:'var(--mut)',w:1.5,dash:1,v:Array(n).fill(P.tgt)},{name:'Inflation',c:'var(--hot)',v:v('pi')},{name:'Output gap',c:'var(--cool)',v:v('y')},{name:'Unemployment',c:'var(--blu)',v:v('u')}], n, {labels:lab, ghostFrom:G.phase==='end'?G.played+1:null, label:'Inflation, output gap and unemployment'});
    }
  }
}
const q0 = E => E.h[1];

/* ---------- views ---------- */
function topbar(){
  if (!G.E) return '';
  const E=G.E, r=last(E), t=totals(E, G.played ?? Math.min(12,E.h.length-2));
  const qLabel = G.phase==='end' ? 'Final' : G.endless ? `Q${G.qn} · endless, shocks ×${f2(endlessMult())}` : `Q${G.qn} of ${LEN()}`;
  return `<header class="bar"><b>Basis Points</b><span>${qLabel}</span>${chiefStatus()}${seatsLine()}<span>${esc(country().short)}</span><span>${G.diff[0].toUpperCase()+G.diff.slice(1)}</span>${G.mode&&G.mode!=='duo'&&G.mode!=='multi'?`<span>${G.mode==='soloF'?'Solo: finance minister':'Solo: central bank'}</span>`:''}<span><button id="snd" class="alt2 sm" aria-pressed="${SND.on()}">${SND.on()?'Sound on':'Sound off'}</button></span>${window.NET?NET.topbarExtra():''}<span>${G.diff==='hard'&&G.phase!=='end'?'Score hidden until the end':`Score <b>${f1(t.inPlay)}</b>`}</span></header>`;
}
function dataTiles(){
  const E=G.E, P=E.P, r=last(E), prev=E.h[E.h.length-2], rq=G.read[G.qn-1];
  const exact = !DIFFICULTY[G.diff].noise;
  const pr = !rq ? 'These are the starting figures' : exact ? 'Easy mode: figures are final, with no revisions' : 'Latest figures are preliminary';
  const v = k => rq ? rq[k] : r[k];
  const tiles = [
    ['Inflation', f1(v('pi'))+'%', `target ${P.tgt}%`],
    ['Output gap', sgn(v('y')), 'zero is full capacity'],
    ['Unemployment', f1(v('u'))+'%', `staff estimate of natural rate ${f1(G.est.nairu)}%`],
    ['Real growth', f1(v('gr'))+'%', 'annualized'],
    ['Policy rate', f2(r.i)+'%', `staff estimate of neutral ${f1(G.est.rs+P.tgt)}%`],
    ['10-yr yield', f2(r.ly)+'%', `term premium ${f2(r.tp)} · bank holds ${f1(r.b||0)}% GDP`],
    ['Debt', f1(r.d)+'% GDP', `primary balance ${sgn(r.pb)} · ${Math.round(r.sh*100)}% short-term`],
    ['Credibility', f2(r.C), r.C<.3?'markets doubt you':'0 to 1']
  ];
  const rev = G.read[G.qn-2] && !exact ? `<p class="note">Q${G.qn-2} revised: inflation ${f1(q(E,G.qn-2).pi)}%, output gap ${sgn(q(E,G.qn-2).y)}, growth ${f1(q(E,G.qn-2).gr)}% (first reported ${f1(G.read[G.qn-2].pi)}%, ${sgn(G.read[G.qn-2].y)}, ${f1(G.read[G.qn-2].gr)}%).</p>` : '';
  return `<div class="tiles">${tiles.map(t=>`<div class="tile"><span>${t[0]}</span><b>${t[1]}</b><small>${esc(t[2])}</small></div>`).join('')}</div>
  <p class="note">${pr}${rq&&DIFFICULTY[G.diff].noise?' and may be revised':''}.</p>${rev}`;
}
function warnLine(){
  const w=DIFFICULTY[G.diff].warn, r=last(G.E);
  if (w==='ahead' && G.qn<LEN()) return `<p class="wire"><b>On the wire for next quarter:</b> ${esc(CARDS[G.next].name)}.</p>`;
  if (G.qn<LEN() && G.next){ const odds = G.nextAlt ? [[G.next,G.nextP],[G.nextAlt,1-G.nextP]].sort((a,b)=>CARDS[a[0]].name<CARDS[b[0]].name?-1:1) : [[G.next,1]];
    const line = `<p class="wire"><b>Analysts' odds for next quarter:</b> ${odds.map(([k,pr])=>`${esc(CARDS[k].name)} <b>${Math.round(pr*100)}%</b>`).join(' · ')}.</p>`;
    if (w==='none') return line;
    var oddsLine=line; }
  if (w==='indicators'){
    const s=[]; if (r.imb>1.5) s.push('credit growth is running hot'); if (r.G>.5) s.push('cost pressures are still working through prices');
    return (typeof oddsLine!=='undefined'?oddsLine:'') + (s.length?`<p class="wire"><b>Leading indicators:</b> ${s.join('; ')}.</p>`:'');
  }
  return '';
}
function cardBox(){
  const c=CARDS[G.card];
  return `<aside class="card ${c.sev.toLowerCase()} ${c.good?'good':''}"><small>${c.sev}${c.trap?' · trap':''}${c.choice?(G.pol&&humanPM()?' · prime minister decides':' · finance minister decides'):''}</small><h3>${esc(c.name)}</h3><p>${esc(c.desc)}</p></aside>`;
}
function pollBox(full){
  const pol=G.pol, ov=approvalOverall(pol), nextE=(Math.ceil(G.qn/6)*6<=LEN())?Math.ceil(G.qn/6)*6:null;
  const bars = full ? `<div class="blocs">${BLOCS.map(b=>`<div><span>${b.n} <small>${pol.sizes[b.k]}% of voters</small></span><i style="width:${pol.ap[b.k].toFixed(0)}%"></i><b>${pol.ap[b.k].toFixed(0)}%</b></div>`).join('')}</div>` : '';
  const proj = Math.round(Math.max(5,Math.min(95, 50+POL.amp*(ov-50)))), lo=Math.max(5,Math.round(proj-POL.amp*POL.noise)), hi=Math.min(95,Math.round(proj+POL.amp*POL.noise));
  const projLine = nextE ? `<p class="note">If the election were today: <b>${proj} seats</b> for the ${pol.inOffice?'government':'AI government'} (likely range ${lo}–${hi}; 51 to govern).</p>` : '';
  const trend = full!=='mini' && (G.log||[]).length>=2 ? `<div data-chart="polls" class="chart sm"></div>` : '';
  return `<div class="polls"><small>Polls</small>${trend}${projLine}<p><b>${govName()}: ${ov.toFixed(0)}% approval</b> · ${pol.seats} of 100 seats · ${nextE?`election after Q${nextE}`:'no more elections'}${pol.inOffice?'':' · <b>Treasury player in opposition</b>'}</p>${bars}
  <p class="note">${pol.humanOpp?`Opposition: ${esc(typeParty(pol.opp))}, led by ${esc(pName(seatOf('opp')))}.`:`Opposition: ${esc(typeParty(pol.opp))} (${esc(OPPOSITION[pol.opp].n.toLowerCase())}). ${esc(OPPOSITION[pol.opp].d)}`}</p></div>`;
}
function whipBox(){
  if (!G.pol.votePending) return '';
  const adv = !isMulti() || (G.seat==='fm');
  return `<fieldset class="choice"><legend>Confidence vote on the central bank chief: ${adv&&!humanPM()?'your advice to the prime minister':'how does your party vote?'}</legend>${adv&&!humanPM()?`<p class="note">The prime minister follows your advice if their trust in you is 50 or more (now ${Math.round(pmState().trust)}).</p>`:''}
    <p class="note">${esc(G.pol.voteReason)}. Sealed until next quarter's paper.</p>
    <label><input type="radio" name="whip" value="for"> Keep the chief</label>
    <label><input type="radio" name="whip" value="against"> Remove the chief <small>An acting chief who loves low rates takes over</small></label></fieldset>`;
}
function vFront(){
  const c=CARDS[G.card];
  const lead = G.news[0], rest=G.news.slice(1);
  return `<section class="paper">
    <div class="mast"><span>Quarter ${G.qn}</span><h1>${paperTitle()}</h1><span>${esc(country().capital)} edition · price 2 ${esc(country().cur.replace('the ',''))}s</span></div>
    <div class="front">
      ${G.qn>1?`<div class="stripwrap"><small>Last quarter's numbers</small>${resultStrip()}</div>`:''}
      ${whatHappened()}<article class="lead"><h2>${esc(lead.h)}</h2>${lead.s?`<p>${esc(lead.s)}</p>`:''}${rest.map(n=>`<h4>${esc(n.h)}</h4>${n.s?`<p>${esc(n.s)}</p>`:''}`).join('')}</article>
      <article class="event"><small>This quarter</small><h2>${esc(c.head[spun()?1:0])}</h2>${cardBox()}${warnLine()}${pledgeList()}${pollBox(false)}</article>
    </div>
    <div class="fig"><h4>The economy so far</h4><div data-chart="main" class="chart"></div></div>
    ${G.endless?'<p class="go"><button class="alt2" id="end-run">End the run here</button></p>':''}
    <p class="go">${NETON() ? NET.frontGo() : `<button id="go-f">${humanF()?'Finance minister\'s turn':'Central bank\'s turn'}</button>`}</p>
  </section>`;
}
function vPass(who){
  const other = who==='fiscal'?'central bank':'finance minister';
  return `<section class="pass"><h2>Hand the device to the ${who==='fiscal'?'Finance Minister':'Central Bank'}</h2><p>${other[0].toUpperCase()+other.slice(1)}, look away. Decisions are sealed until next quarter's paper.</p><button id="go-${who==='fiscal'?'fd':'cd'}">I'm the ${who==='fiscal'?'Finance Minister':'Central Bank'}: show my desk</button></section>`;
}
function rangeRow(id,label,min,max,val,stepv,unit,hint){
  return `<label class="ctl" for="${id}"><span>${label}</span><input type="range" id="${id}" min="${min}" max="${max}" step="${stepv}" value="${val}"><output id="${id}-o">${f2(val)}${unit}</output><small>${hint}</small></label>`;
}
const ISS={short:['Short (bills)','Cheapest now; the rate resets every quarter, so a hike hits the budget at once. Aims for 60% short-term.'],bal:['Balanced','Aims for 30% short-term.'],long:['Long (bonds)','Costs more now but locks in rates. Aims for 10% short-term.']};
function issBox(){
  const r=last(G.E), cur=G.iss||'bal';
  return `<fieldset class="choice"><legend>How to borrow new debt</legend><p class="hint">Now ${Math.round(r.sh*100)}% short-term; the mix moves 5 points a quarter. Above 40% short-term with shaky credibility or high debt, auctions can fail.</p>
    ${Object.entries(ISS).map(([k,[t,n]])=>`<label><input type="radio" name="iss" value="${k}" ${k===cur?'checked':''}> ${t} <small>${n}</small></label>`).join('')}</fieldset>`;
}
let deskTab='decide', deskKey='';
/* ---------- national accounts release (the economic report) ---------- */
const PART_COL = {c:'#5b8cff', ib:'#e8a33d', ih:'#b48ead', ip:'#22b5a6', g:'#9aa5a8', nx:'#ff5a5f'};
const PARTS_UI = [['c','Consumer spending'],['ib','Business investment'],['ih','Housing'],['ip','Public investment'],['g','Government spending'],['nx','Net exports']];
const AGENCY = {emerging:'Volatilia Statistics Bureau', mid:'Ducal Office of National Accounts', large:'Federal Bureau of National Accounts'};
const SAVE0 = {emerging:8, mid:9, large:5};
const shares = () => (typeof SHARES!=='undefined' ? SHARES : {})[G.profile] || {c:.6,ib:.13,ih:.04,ip:.03,g:.18,nx:.02};
// true growth contributions (percentage points, annualized) for quarter n
function contribTrue(E, n){
  const r=q(E,n), p=q(E,n-1)||r, S=shares(), gp=E.P.gp+(r.gain||0), ry=r.yp||{c:r.y}, py=p.yp||{c:p.y};
  const o={}; for (const [k] of PARTS_UI) o[k]=S[k]*gp + 4*((ry[k]||0)-(py[k]||0)); return o;
}
// what the agency publishes for quarter n: exact on Easy; the latest quarter is an advance estimate on Normal and Hard
function release(E, n, latest){
  const r=q(E,n), t=contribTrue(E,n), rd=G.read&&G.read[n];
  const adv = latest && rd && DIFFICULTY[G.diff].noise;
  const gr = adv ? rd.gr : r.gr, pi = adv ? rd.pi : r.pi, err = gr - r.gr;
  const c = {...t}; if (adv){ c.c += .6*err; c.ib += .4*err; }
  return {n, gr, pi, c, adv:!!adv, r};
}
function why(k, r, p){
  const cy=r.cy||{};
  if (k==='ih'||k==='ib'){ if (Math.abs(cy.rate||0)>.15) return (cy.rate<0?'higher':'lower')+' interest rates'; if (Math.abs(cy.borrow||0)>.15) return 'long-term borrowing costs'; if ((r.bust||0)<-.1) return 'the bust'; }
  if (k==='nx'){ if ((p.e||0)>1.5) return `a strong ${country().cur.replace(/^the /,'')}`; if ((p.e||0)<-1.5) return `a cheap ${country().cur.replace(/^the /,'')}`; if ((r.tar||0)>(p.tar||0)) return 'tariff retaliation'; }
  if (k==='g'||k==='ip') return 'the budget';
  if (k==='c'){ if (r.tax!==p.tax) return r.tax>p.tax?'higher taxes':'tax cuts'; if ((r.tr||0)!==(p.tr||0)) return 'transfers'; }
  const dp=(r.Dp||{})[k]; if (dp && Math.abs(dp)>.1) return dp<0?'the shock':'the boom';
  return '';
}
function releaseSummary(rel){
  const r=rel.r, p=q(G.E, rel.n-1)||r, S=shares(), gp=G.E.P.gp+(r.gain||0);
  const dev=PARTS_UI.map(([k,n])=>({k,n,v:rel.c[k]-S[k]*gp})).sort((a,b)=>b.v-a.v);
  const up=dev[0], dn=dev[dev.length-1];
  const lead = `Real GDP ${rel.gr>=0?'grew':'shrank'} ${f1(Math.abs(rel.gr))}% at an annual rate in Q${rel.n}${rel.adv?' (advance estimate)':''}.`;
  const bits=[];
  if (up.v>.1){ const w=why(up.k,r,p); bits.push(`${up.n} led${w?`, helped by ${w}`:''}`); }
  if (dn.v<-.1){ const w=why(dn.k,r,p); bits.push(`${dn.n.toLowerCase()} held growth back${w?` as ${w} bit`:''}`); }
  const px = `Prices rose ${f1(rel.pi)}%${Math.abs(r.ipx||0)>.05?`; import prices ${r.ipx>0?'added':'took off'} ${f1(Math.abs(r.ipx))} point${Math.abs(r.ipx)>=1.05?'s':''}`:''}.`;
  return `${lead} ${bits.length?bits.join(', and ').replace(/^./,c=>c.toUpperCase())+'.':'Growth was spread evenly.'} ${px}`;
}
function reportTab(){
  const E=G.E, last=G.qn-1, C=country(), P=E.P;
  if (last<1) return `<div class="rel"><p class="rel-ag">${esc(AGENCY[G.profile]||AGENCY.mid)}</p><h3>National accounts</h3><p class="note">The first release comes out after Q1.</p></div>`;
  const qs=[]; for (let n=Math.max(1,last-3); n<=last; n++) qs.push(release(E,n,n===last));
  const L=qs[qs.length-1], rL=L.r;
  const prevRev = last>=2 && DIFFICULTY[G.diff].noise && G.read[last-1] ? (()=>{ const was=G.read[last-1].gr, now=q(E,last-1).gr; return Math.abs(was-now)>=.05 ? `<p class="note">Revision: Q${last-1} growth is now ${f1(now)}%, first reported as ${f1(was)}%.</p>` : ''; })() : '';
  const th = `<tr><th></th>${qs.map(x=>`<th>Q${x.n}${x.adv?'<sup>a</sup>':''}</th>`).join('')}</tr>`;
  const row = (lab, f, cls='') => `<tr class="${cls}"><td>${lab}</td>${qs.map(x=>`<td>${f(x)}</td>`).join('')}</tr>`;
  const pp = v => (v>=0?'+':'−')+Math.abs(v).toFixed(2);
  const core = x => x.r.pi - (x.r.G||0) - (x.r.ipx||0);
  const sav = x => SAVE0[G.profile] + .4*(x.r.rg||0) - .5*((x.r.yp||{}).c||0) + .3*((x.r.tr||0));
  const intr = x => x.r.d*(x.r.rd)/100;
  return `<div class="rel">
    <p class="rel-ag">${esc(AGENCY[G.profile]||AGENCY.mid)} · ${esc(C.capital)}</p>
    <h3>Gross Domestic Product and Prices, Q${last}${L.adv?' (Advance Estimate)':''}</h3>
    <p class="rel-meta">Release ${last} · published before Q${G.qn} decisions · seasonally adjusted, annual rates</p>
    <p class="rel-sum">${esc(releaseSummary(L))}</p>${prevRev}
    <h4>Table 1. Real GDP growth and contributions (percentage points)</h4>
    <table class="rt">${th}${row('<b>Real GDP, % change</b>',x=>`<b>${f1(x.gr)}</b>`,'tot')}${PARTS_UI.map(([k,n])=>row(n,x=>pp(x.c[k]))).join('')}</table>
    <div data-chart="contrib" class="chart"></div>
    <p class="key">${PARTS_UI.map(([k,n])=>`<span><i style="background:${PART_COL[k]}"></i>${n}</span>`).join('')}</p>
    <h4>Table 2. Prices (% change, annual rate)</h4>
    <table class="rt">${th}${row('<b>Consumer prices</b>',x=>`<b>${f1(x.pi)}</b>`,'tot')}${row('Core (excluding energy, food and imports)',x=>f1(core(x)))}${row('Energy and supply shocks',x=>pp(x.r.G||0))}${row('Import prices (currency and tariffs)',x=>pp(x.r.ipx||0))}${row(`Exchange rate, ${esc(C.cur.replace(/^the /,''))} index (100 = normal)`,x=>(100+(x.r.e||0)).toFixed(1))}</table>
    <h4>Table 3. Income and saving</h4>
    <table class="rt">${th}${row('Nominal GDP, % change',x=>f1(x.r.ng))}${row('Taxes, % of GDP',x=>f1(x.r.tax))}${row('Transfers to households, % of GDP',x=>f1(x.r.tr||0))}${row('Household saving rate, % of income',x=>f1(sav(x)))}${row('Unemployment rate, %',x=>f1(x.r.u))}</table>
    <h4>Table 4. Government accounts (% of GDP)</h4>
    <table class="rt">${th}${row('Government spending',x=>f1(x.r.base))}${row('Public investment',x=>f1(x.r.inv))}${row('Tariff rate on imports, %',x=>f1(x.r.tar||0))}${row('Primary balance',x=>pp(x.r.pb))}${row('Interest cost',x=>f2(intr(x)))}${row('<b>Overall balance</b>',x=>`<b>${pp(x.r.pb-intr(x))}</b>`,'tot')}${row('Debt',x=>f1(x.r.d))}</table>
    ${L.adv?'<p class="note"><sup>a</sup> Advance estimate, based on incomplete data. Revised in the next release.</p>':''}
  </div>`;
}

/* ---------- pressure gauge, what happened, staff advice ---------- */
const clamp100 = v => Math.max(0, Math.min(100, v));
function pressure(seat){
  const pol=G.pol, E=G.E, P=E.P, r=last(E), pm=pmState(), j=jointState(), ov=approvalOverall(pol), faith=G.scen?Math.min(.25,P.C0-.15):.25, parts=[];
  if (seat==='cb'){
    parts.push([clamp100((faith+.3-r.C)/.3*100), `credibility ${f2(r.C)}`, Math.abs(r.pi-P.tgt)>1 ? `Bring inflation back toward ${f1(P.tgt)}%` : 'Keep your guidance; avoid surprises']);
    parts.push([clamp100((pol.missStreak||0)/3*100), `${pol.missStreak||0} quarter${pol.missStreak===1?'':'s'} of missed inflation`, `Get inflation within 1.5 points of ${f1(P.tgt)}%`]);
    if (j.mandate==='dual') parts.push([clamp100(j.uMiss/3*100), 'unemployment under the dual mandate', 'Ease if unemployment is high, tighten if it is very low']);
    if (j.mandate==='band') parts.push([clamp100(j.fxMiss/2*100), 'the currency band', 'Lean rates against big currency moves']);
    if (pol.strikes) parts.push([pol.strikes*40, `${pol.strikes} strike${pol.strikes>1?'s':''} against the chief`, 'Avoid another lost vote']);
    if (pol.votePending) parts.push([100, 'a vote on the chief this quarter', 'Credibility and inflation decide it']);
  } else {
    parts.push([clamp100((60-pm.trust)/40*100), `PM trust ${Math.round(pm.trust)}`, pm.prio ? `deliver the priority (${PRIOS[pm.prio.id].t})` : 'Meet the next priority']);
    parts.push([clamp100((50-ov)/12*100), `approval ${Math.round(ov)}%`, r.u>P.nairu+.5 ? 'Bring unemployment down' : r.pi>P.tgt+1 ? 'Help bring prices down' : 'Keep your pledges; avoid tax rises']);
    if (pm.strikes) parts.push([pm.strikes*40, `${pm.strikes} lost vote${pm.strikes>1?'s':''} as finance minister`, 'Rebuild trust before the next vote']);
    if (pm.votePending) parts.push([100, 'a vote on you this quarter', 'The prime minister\'s whip decides it']);
  }
  parts.sort((a,b)=>b[0]-a[0]);
  const score = Math.round(Math.min(100, parts[0][0] + .25*parts.slice(1).reduce((a,x)=>a+x[0],0)));
  return {score, top:parts.filter(x=>x[0]>=20).slice(0,2), relief:parts[0][2]};
}
function pressureBox(){
  const k=seatKey(); if (!k || k==='opp') return '';
  const p=pressure(k==='cb'?'cb':'fm'), col = p.score>=70?'#ff5a5f':p.score>=40?'#e8a33d':'#3c9d5d';
  return `<div class="gauge"><i style="background:conic-gradient(${col} ${p.score*3.6}deg, rgba(255,255,255,.15) 0)"><b>${p.score}</b></i>
    <span><small>Political pressure</small>${p.top.length?`Pushing it: ${p.top.map(x=>esc(x[1])).join(', ')}.`:'Calm for now.'} <em>Biggest relief: ${esc(p.relief)}.</em></span></div>`;
}
function whatHappened(){
  if (G.qn<2) return '';
  const E=G.E, n=G.qn-1, r=q(E,n), rel=release(E,n,true), cp=r.cp||{};
  const drivers={exp:'expectations (people expect prices to keep rising at about the same pace)', dem:r.y>=0?'a hot economy':'a weak economy', sup:'energy and supply costs', imp:'import prices (the currency and tariffs)'};
  const top=Object.entries(drivers).filter(([k])=>cp[k]!=null).sort((a,b)=>Math.abs(cp[b[0]])-Math.abs(cp[a[0]]))[0];
  const pi=q(E,n-1)||r, piMove = r.pi>pi.pi+.2 ? 'rose' : r.pi<pi.pi-.2 ? 'fell' : 'held';
  let lag=''; for (let k=2;k<=4;k++){ const a=q(E,n-k), b=q(E,n-k-1); if (a&&b&&Math.abs(a.i-b.i)>=.5){ lag=` The ${a.i>b.i?'rate hike':'rate cut'} in Q${n-k} is still working through: rates take 2 to 4 quarters to bite.`; break; } }
  return `<div class="happened"><small>What happened in Q${n}, in plain words</small><p>${esc(releaseSummary(rel))} Inflation ${piMove}${top?`, driven mostly by ${top[1]}`:''}.${lag}</p></div>`;
}
function staffAdvice(seat){
  if (G.diff!=='easy') return '';
  const E=G.E, P=E.P, r=last(E);
  if (seat==='cb'){ const rec=Math.max(0, Math.round((P.rs+r.pi+.5*(r.pi-P.tgt)+.5*r.y)*4)/4);
    return `<p class="advice"><b>Staff suggestion:</b> a rate near ${f2(rec)}%. Inflation is ${f1(r.pi)}% against a ${f1(P.tgt)}% target and the economy is running ${r.y>=0?'hot':'cold'} (${sgn(r.y)}). Higher rates cool both; they take 2 to 4 quarters.</p>`; }
  let t = r.y<-1 ? 'loosen: raise spending, transfers or public investment, or cut taxes, by about 0.5 points' : (r.y>1 && r.pi>P.tgt+.5) ? 'tighten: trim spending or raise taxes by about 0.5 points to cool things down' : r.pb<-3 ? 'trim the deficit a little; borrowing costs rise as debt grows' : 'hold steady; the economy is near balance';
  const pr=pmState().prio;
  return `<p class="advice"><b>Staff suggestion:</b> ${t}.${pr?` The prime minister wants you to ${esc(PRIOS[pr.id].t.toLowerCase())}.`:''}</p>`;
}

/* ---------- the desk: papers and folders you pick up ---------- */
let deskView='desk';
const plainPref = () => { try { return localStorage.getItem('bp_plain')==='1'; } catch(e){ return false; } };
const lampPref = () => { try { return localStorage.getItem('bp_lamp')||''; } catch(e){ return ''; } };
function applyLamp(){ try { const v=lampPref(); if (v) document.documentElement.dataset.theme=v; else delete document.documentElement.dataset.theme; } catch(e){} }
function seatKey(){ return G.phase==='mdesk' ? (G.seat==='pmr'?'pm':G.seat) : G.phase==='fiscal' ? 'fm' : G.phase==='cb' ? 'cb' : G.phase==='opp' ? 'opp' : ''; }
const FORM_NAME = {fm:['Red budget box','The budget'], cb:['Rate decision','Green ledger'], pm:['Instructions','To the finance minister'], opp:['Strategy memo','Opposition'], pmr:['Budget for review','From the finance minister']};
function inboxItems(who){
  const out=[], j=jointState(), seat = G.phase==='mdesk' ? G.seat : (who==='cb'?'cb':'fm');
  if (seat==='fm' || seat==='pm' || seat==='pmr') out.push(pmBox());
  const vr = typeof voteRisk==='function' ? voteRisk() : ''; if (vr) out.push(`<div class="memo"><small>Lawmakers</small>${vr}</div>`);
  if (G.pol.votePending) out.push(`<div class="memo"><small>Lawmakers</small><p>A confidence vote on the central bank chief is held this quarter.${G.pol.voteReason?' '+esc(G.pol.voteReason)+'.':''}</p></div>`);
  if (pmState().votePending && seat!=='cb') out.push(`<div class="memo"><small>Lawmakers</small><p>A confidence vote on the finance minister is held this quarter.</p></div>`);
  if (testimonyQ() && (seat==='fm'||seat==='cb')) out.push(`<div class="memo"><small>Summons</small><p>You testify to lawmakers this quarter. The opposition's questions are in your ${seat==='cb'?'rate decision':'budget box'}.</p></div>`);
  if (seat==='cb' && j.ltvReq && j.ltvReq.q===G.qn-1) out.push(`<div class="memo"><small>From the finance minister</small><p>Please ${j.ltvReq.dir==='up'?'tighten':'loosen'} housing rules.</p></div>`);
  if (seat==='cb' && G.jprop && (isBudget()||G.emPkg)) out.push(`<div class="memo"><small>From the finance minister</small><p>Proposed joint statement: ${esc(STMTS[G.jprop].t)}. Sign it in your rate decision.</p></div>`);
  if (seat==='fm' && j.tgtQ===G.qn-1) out.push(`<div class="memo"><small>From the central bank</small><p>The inflation target is now ${f1(G.E.P.tgt)}%. You can object in your budget box.</p></div>`);
  for (const st of (j.stmts||[]).filter(x=>x.status==='active')) out.push(`<div class="memo"><small>Joint statement in force to Q${st.to}</small><p>${esc(STMTS[st.type].t)}.</p></div>`);
  const msgs = window.NET && NET.inbox ? NET.inbox() : [];
  for (const m of msgs) out.push(`<div class="memo"><small>Message from ${esc(m.from)}</small><p>${esc(m.text)}</p></div>`);
  return out;
}
function stickyNotes(who){
  const notes=[], g=goalLine(who); if (g) notes.push(g);
  for (const x of (G.pledges||[])) if ((x.by===who || (who==='fiscal' && x.by==='fiscal')) && G.qn<=x.to) notes.push(`${x.by==='cb'?'Guidance':'Pledge'} to Q${x.to}: ${esc(PLEDGES[x.type].t)}`);
  if (who==='cb') notes.push(`Mandate: ${esc(MANDATE_T[jointState().mandate])}`);
  return notes.slice(0,4).map((n,k)=>`<div class="sticky s${k}">${n}</div>`).join('');
}
function deskSurface(who, decideTitle){
  const seat = G.phase==='mdesk' ? G.seat : (who==='cb'?'cb':'fm'), fn=FORM_NAME[seat]||FORM_NAME.fm;
  const lead=(G.news||[])[0], last=G.qn-1, rel = last>=1 ? release(G.E,last,true) : null, inbox=inboxItems(who), r=lastE();
  const item=(open, cls, kicker, title, sub) => `<button class="deskitem ${cls}" data-open="${open}"><small>${kicker}</small><b>${title}</b>${sub?`<span>${sub}</span>`:''}</button>`;
  return `<div class="surface">
    <div class="deskhead">${pressureBox()}<div class="clock"><small>Q${G.qn}${G.endless?'':` of ${LEN()}`}</small><b id="deskclock">${isBudget()?'Budget quarter':'Quarter '+G.qn}</b></div>
      <div class="stickies">${stickyNotes(who)}</div>
      <button class="lamp" id="lamp" aria-label="Desk lamp">${(document.documentElement.dataset.theme||'')==='light'?'Lamp off':'Lamp on'}</button></div>
    <div class="items">
      ${item('decide', 'form f-'+seat, fn[1], fn[0], decideTitle||'')}
      ${item('inbox', 'inbox', 'Inbox', inbox.length?`${inbox.length} item${inbox.length>1?'s':''}`:'Empty', inbox.length?'Memos, votes and messages':'')}
      ${item('paper', 'news', esc(country().paper), lead?esc(lead.h):'Front page', '')}
      ${item('report', 'folder rep', 'National accounts', rel?`GDP ${rel.gr>=0?'+':'−'}${f1(Math.abs(rel.gr))}%`:'First release after Q1', rel?`Q${last}${rel.adv?' advance estimate':''}`:'')}
      ${item('charts', 'folder brief', 'Staff briefing', 'Charts', 'The economy, forecasts, the currency')}
      ${item('data', 'clip', 'Data sheet', `Inflation ${f1(r.pi)}% · Jobless ${f1(r.u)}%`, 'Polls, pledges and more')}
      <div class="outbox" aria-hidden="true"><small>Outbox</small></div>
    </div></div>`;
}
const lastE = () => last(G.E);
function paperPane(){
  const news=(G.news||[]).slice(0,6);
  return `<div class="minipaper"><div class="mpmast">${esc(country().paper)} · Q${G.qn}</div>${news.map((n,k)=>`<article class="${k?'':'lead'}"><h3>${esc(n.h)}</h3>${n.s?`<p>${esc(n.s)}</p>`:''}</article>`).join('')}</div>`;
}
function openItem(t){
  const w=document.querySelector('.deskwrap'); if (!w) return;
  w.dataset.view='pane'; deskView=t;
  const panes=w.querySelector('.panes'); deskTab=t; panes.dataset.tab=t;
  panes.classList.remove('lift'); void panes.offsetWidth; panes.classList.add('lift');
  window.scrollTo(0, w.offsetTop-10); drawCharts(); SND.rustle && SND.rustle();
}
function closeItem(){ const w=document.querySelector('.deskwrap'); if (!w) return; w.dataset.view='desk'; deskView='desk'; window.scrollTo(0,0); SND.tick(); }
// sealing: a stamp lands on the form, then it slides into the outbox
function sealFx(){
  if (plainPref() || !motionOK()) return;
  const form=document.querySelector('.deskwrap .p-decide'); if (!form) return;
  const box=form.getBoundingClientRect(), ov=document.createElement('div');
  ov.className='sealfx'; ov.style.cssText=`left:${Math.max(8,box.left)}px;top:${Math.max(60,box.top)}px;width:${Math.min(box.width,700)}px;height:${Math.min(Math.max(box.height,200),window.innerHeight-90)}px`;
  ov.innerHTML='<div class="sealstamp">Sealed</div>';
  document.body.appendChild(ov);
  setTimeout(()=>{ if ((document.getElementById('err')||{}).textContent) ov.remove(); }, 40);
  setTimeout(()=>ov.classList.add('go'), 420); setTimeout(()=>ov.remove(), 1100);
}
function bindDesk(){
  for (const b of document.querySelectorAll('[data-open]')) b.onclick=()=>openItem(b.dataset.open);
  for (const b of document.querySelectorAll('.backdesk')) b.onclick=closeItem;
  const l=document.getElementById('lamp'); if (l) l.onclick=()=>{ const cur=document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'); try { localStorage.setItem('bp_lamp', cur==='dark'?'light':'dark'); } catch(e){} applyLamp(); l.textContent = lampPref()==='light'?'Lamp off':'Lamp on'; SND.tick(); };
  const pv=document.getElementById('plainv'); if (pv) pv.onclick=()=>{ try { localStorage.setItem('bp_plain', plainPref()?'0':'1'); } catch(e){} render(); };
  for (const id of ['lock-f','lock-c','lock-o','lock-pm','lock-pmr']){ const el=document.getElementById(id); if (el) el.addEventListener('click', sealFx, true); }
  const ck=document.getElementById('deskclock'), tm=document.getElementById('o-timer');
  if (ck && tm && window.NET && NET.live && NET.live()){ const sync=()=>{ const t=document.getElementById('o-timer'); const c=document.getElementById('deskclock'); if (!t||!c) return clearInterval(iv); c.textContent=t.textContent; }; const iv=setInterval(sync, 1000); sync(); }
}

function deskShell(who, decide, charts, action, fiscalPolls){
  const key=`${G.qn}-${G.phase}-${G.seat||''}`; if (key!==deskKey){ deskKey=key; deskTab='decide'; deskView='desk'; }
  const tab=(t,l)=>`<button role="tab" data-t="${t}" aria-selected="${deskTab===t}">${l}</button>`;
  const news=(G.news||[]).slice(0,4).map(n=>`<h4>${esc(n.h)}</h4>${n.s?`<p class="note">${esc(n.s)}</p>`:''}`).join('');
  const plain=plainPref(), pmb=pmBox();
  if (plain && !['decide','charts','data','report'].includes(deskTab)) deskTab='decide';
  if (!plain) decide = decide.replace(pmb, '');
  const panes = `<div class="panes" data-tab="${deskTab}">
      <div class="pane p-data">${dataTiles()}</div>
      <div class="pane p-report">${reportTab()}</div>
      <div class="pane p-decide">${staffAdvice(seatKey())}${decide}</div>
      <div class="pane p-charts"><h4>The economy so far</h4><div data-chart="main" class="chart"></div>${charts}<h4>Exchange rate: ${esc(country().cur.replace(/^the /,''))} (100 = normal)</h4><div data-chart="fx" class="chart"></div></div>
      <div class="pane p-more">${pledgeList()}${pollBox(fiscalPolls)}${news?`<div class="papernote"><small>In the paper</small>${news}</div>`:''}</div>
      ${plain?'':`<div class="pane p-inbox">${inboxItems(who).join('')||'<p class="note">Nothing in your inbox this quarter.</p>'}</div><div class="pane p-paper">${paperPane()}</div>`}
    </div>`;
  const act = `<div class="actbar"><p class="fc" id="fc"></p><p class="err" id="err"></p>${action}</div>`;
  if (plain) return `${pressureBox()}<div class="deskbar"><p class="goal">${goalLine(who)}</p><nav class="tabs" role="tablist">${tab('decide','Decide')}${tab('charts','Charts')}${tab('data','Data')}${tab('report','Report')}</nav><button class="alt2 sm" id="plainv">Desk view</button></div>
    ${panes}${act}</section>`;
  const sub = isBudget() ? 'Budget quarter' : G.emPkg ? 'Emergency package' : (G.pol.votePending ? 'Confidence vote this quarter' : 'Adjust and seal');
  return `<div class="deskwrap" data-seat="${seatKey()}" data-view="${deskView}">
    <div class="deskbar"><p class="goal">${seatKey()?'Pick up a paper or folder. Seal the decision form to end your turn.':goalLine(who)}</p><button class="alt2 sm" id="plainv">Plain view</button></div>
    ${deskSurface(who, sub)}
    <div class="paperwrap"><button class="backdesk alt2">← Back to the desk</button>${panes}</div>
    ${act}</div></section>`;
}
function setTab(t, dir){
  const panes=document.querySelector('.panes'); if (!panes || deskTab===t) return;
  const order=['decide','charts','data','report'], d = dir || (order.indexOf(t)>order.indexOf(deskTab)?'l':'r');
  deskTab=t; panes.dataset.tab=t; panes.dataset.dir=d;
  panes.classList.remove('swap'); void panes.offsetWidth; panes.classList.add('swap');
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', b.dataset.t===t);
  drawCharts();
}
function bindSound(){
  for (const id of ['lock-f','lock-c','lock-o','end-run']){ const el=document.getElementById(id); if (el) el.addEventListener('click', ()=>SND.stamp()); }
  for (const el of document.querySelectorAll('.tabs button, .choice-card, [data-go], .back')) el.addEventListener('click', ()=>SND.tick());
  const sb=document.getElementById('snd'); if (sb) sb.onclick=()=>{ SND.toggle(); sb.textContent=SND.on()?'Sound on':'Sound off'; sb.setAttribute('aria-pressed', SND.on()); if (SND.on()) SND.tick(); };
}
function bindTabs(){
  for (const b of document.querySelectorAll('.tabs button')) b.onclick=()=>setTab(b.dataset.t);
  const panes=document.querySelector('.panes'); if (!panes) return;
  let x0=null, y0=null;
  panes.addEventListener('touchstart', e=>{ x0=e.touches[0].clientX; y0=e.touches[0].clientY; }, {passive:true});
  panes.addEventListener('touchend', e=>{ if (x0==null) return; const dx=e.changedTouches[0].clientX-x0, dy=e.changedTouches[0].clientY-y0; x0=null;
    if (Math.abs(dx)<60 || Math.abs(dy)>Math.abs(dx)) return; if (e.target.closest('input[type=range]')) return;
    const order=['decide','charts','data'], k=order.indexOf(deskTab)+(dx<0?1:-1); if (k>=0 && k<order.length) setTab(order[k], dx<0?'l':'r'); }, {passive:true});
}
// numbers on the front page: last quarter vs the one before, counting up, green when better
function resultStrip(){
  const E=G.E, n=E.h.length; if (n<3) return '';
  const r=E.h[n-1], p=E.h[n-2], P=E.P;
  const items=[['Inflation', r.pi, p.pi, 1, '%', Math.abs(r.pi-P.tgt)<Math.abs(p.pi-P.tgt)],
    ['Unemployment', r.u, p.u, 1, '%', r.u<p.u], ['Real growth', r.gr, p.gr, 1, '%', r.gr>p.gr],
    ['Policy rate', r.i, p.i, 2, '%', null], ['Debt', r.d, p.d, 1, '%', r.d<p.d], ['Credibility', r.C, p.C, 2, '', r.C>p.C]];
  return `<div class="strip">${items.map(([l,v,pv,dp,u,good])=>{ const ch=Math.abs(v-pv)<Math.pow(10,-dp)/2?'':good==null?'':good?'up':'down';
    return `<div class="${ch}"><span>${l}</span><b data-count="${v}" data-from="${pv}" data-dp="${dp}" data-u="${u}">${v.toFixed(dp)}${u}</b><small>${v>=pv?'+':''}${(v-pv).toFixed(dp)}</small></div>`; }).join('')}</div>`;
}
/* ---------- sound: newsroom effects, synthesized in the browser ---------- */
const SND = (()=>{
  let ac=null, master=null, noiseBuf=null;
  const on = () => { try { return localStorage.getItem('bp_sound')!=='off'; } catch(e){ return true; } };
  const init = () => { if (ac || !on()) return ac; const A=window.AudioContext||window.webkitAudioContext; if (!A) return null;
    ac=new A(); master=ac.createGain(); master.gain.value=.35; master.connect(ac.destination);
    noiseBuf=ac.createBuffer(1, ac.sampleRate*1.5, ac.sampleRate); const d=noiseBuf.getChannelData(0); for (let i=0;i<d.length;i++) d[i]=Math.random()*2-1; return ac; };
  const env = (g, t, a, peak, dec) => { g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(peak,t+a); g.gain.exponentialRampToValueAtTime(0.0001,t+a+dec); };
  const noise = (t, dur, f, q, peak, type='bandpass') => { const s=ac.createBufferSource(); s.buffer=noiseBuf; const fl=ac.createBiquadFilter(); fl.type=type; fl.frequency.value=f; fl.Q.value=q; const g=ac.createGain(); env(g,t,.003,peak,dur); s.connect(fl).connect(g).connect(master); s.start(t); s.stop(t+dur+.05); return fl; };
  const tone = (t, f, dur, peak, type='sine', f2) => { const o=ac.createOscillator(); o.type=type; o.frequency.setValueAtTime(f,t); if (f2) o.frequency.exponentialRampToValueAtTime(f2,t+dur); const g=ac.createGain(); env(g,t,.005,peak,dur); o.connect(g).connect(master); o.start(t); o.stop(t+dur+.05); };
  const play = fn => { if (!on()) return; if (!init()) return; if (ac.state==='suspended') ac.resume(); fn(ac.currentTime+.01); };
  return {
    on, toggle(){ try { localStorage.setItem('bp_sound', on()?'off':'on'); } catch(e){} },
    tick: () => play(t=>{ noise(t,.03,3200,6,.5); tone(t,1800,.02,.08,'square'); }),
    stamp: () => play(t=>{ tone(t,140,.16,.9,'sine',55); noise(t,.09,700,.8,.6,'lowpass'); noise(t+.01,.05,2500,2,.25); }),
    rustle: () => play(t=>{ const fl=noise(t,.55,1500,.7,.35); fl.frequency.exponentialRampToValueAtTime(4500,t+.5); noise(t+.12,.35,3000,1,.18); }),
    bell: () => play(t=>{ tone(t,1568,1.1,.35); tone(t,2349,.8,.15); tone(t,3136,.5,.06); }),
    drumroll: () => play(t=>{ for (let k=0;k<26;k++) noise(t+k*.045,.04,1800,1.2,.08+.3*k/26); tone(t+1.2,110,.35,.9,'sine',50); noise(t+1.2,.25,900,.7,.6,'lowpass'); }),
    alarm: () => play(t=>{ for (let k=0;k<4;k++) tone(t+k*.22,k%2?660:880,.18,.12,'square'); }),
    gavel: () => play(t=>{ for (const d of [0,.28]){ tone(t+d,240,.09,.8,'triangle',160); noise(t+d,.03,1500,3,.5); } })
  };
})();
function soundFor(phase, prev){
  if (!SND.on() || phase===prev) return;
  if (['front','election','end','extend','interlude'].includes(phase)) SND.rustle();
  if (phase==='front' && CARDS[G.card] && CARDS[G.card].sev==='Crisis') setTimeout(SND.alarm, 450);
  if (phase==='front' && G.pol && (G.pol.votes||[]).some(v=>v.q===G.qn-1)) setTimeout(SND.gavel, 300);
  if (phase==='election') setTimeout(SND.drumroll, 250);
  if (phase==='end') setTimeout(SND.bell, 400);
}
const motionOK = () => !document.body.classList.contains('nomotion') && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
function animateIn(){
  const first=$('#app').querySelector('section'); if (!first || !motionOK()) return;
  first.classList.add(first.classList.contains('paper')||first.classList.contains('title') ? 'in-paper' : 'in-slide');
  for (const el of document.querySelectorAll('[data-count]')){
    const to=+el.dataset.count, from=+el.dataset.from, dp=+el.dataset.dp, u=el.dataset.u, t0=performance.now(), dur=900;
    const step=now=>{ const k=Math.min(1,(now-t0)/dur), e=1-Math.pow(1-k,3); el.textContent=(from+(to-from)*e).toFixed(dp)+u; if (k<1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
}
function fiscalForm(){
  const E=G.E, r=last(E), b=isBudget(), lim=b?3:G.emPkg?2:.5, lp=lastParts(r), tar=r.tar||0, tr=r.tr||0;
  const row=(id,label,val,hint,min)=>rangeRow(id,label,Math.max(min??0,val-lim).toFixed(2),(val+lim).toFixed(2),val,.25,'%',hint);
  return `<div class="fgrp"><h4>Spending</h4>
      ${row('base','Government spending, % of GDP',r.base,'Changes hit demand next quarter.')}
      ${row('inv','Public investment (infrastructure, R&D), % of GDP',r.inv,'After a year, raises long-run growth. Pay for it or it backfires.')}
      ${row('tr','Transfers to households, % of GDP',tr,'Benefits and checks: hit consumer spending fast. Count toward the deficit.')}</div>
    <div class="fgrp"><h4>Taxes <small id="taxtot">total ${f2(r.tax)}% of GDP</small></h4>
      ${row('ti','Income tax, % of GDP',lp.ti,'Hits consumer spending.')}
      ${row('tc','Corporate tax, % of GDP',lp.tc,'Hits business investment.')}
      ${row('ts','Sales tax, % of GDP',lp.ts,'Hits consumer spending and nudges prices up.')}</div>
    <div class="fgrp"><h4>Trade</h4>${rangeRow('tar','Tariff on imports, %',Math.max(0,tar-5).toFixed(0),Math.min(25,tar+5).toFixed(0),tar,1,'%','Set by decree, any quarter. Raises prices and some revenue; partners retaliate against exports.')}</div>`;
}
function readFiscal(){
  const v=id=>+$('#'+id).value, ti=v('ti'), tc=v('tc'), ts=v('ts');
  return {tax:ti+tc+ts, ti, tc, ts, base:v('base'), inv:v('inv'), tr:v('tr'), tar:v('tar')};
}
function vFiscal(){
  const mf = isMulti();
  const E=G.E, r=last(E), b=isBudget();
  const share = budgetShare(G.pol, G.pol.bipartisan);
  const c=CARDS[G.card], hp=humanPM();
  const choice = (c.choice && !hp) ? `<fieldset class="choice"><legend>${esc(c.choice.q)}</legend>
    <label><input type="radio" name="ch" value="a"> ${esc(c.choice.a.label)} <small>${esc(c.choice.a.note)}</small></label>
    <label><input type="radio" name="ch" value="b"> ${esc(c.choice.b.label)} <small>${esc(c.choice.b.note)}</small></label></fieldset>` : '';
  const pmNote = hp && G.pmPlan ? `<p class="note">${c.choice?`The prime minister answered the card: <b>${esc(c.choice[G.pmPlan.choice||'b'].label)}</b>. `:''}</p>` : '';
  return `<section class="desk">
    <h2>${mf?deskTitle('fm'):`Finance Minister's desk · Q${G.qn}`} ${b?'<em>Budget quarter</em>':''}</h2>
    <p class="sub">${b?`Annual budget: big changes allowed, and the central bank sees it before deciding. With ${G.pol.seats} seats, lawmakers will pass about ${Math.round(share*100)}% of the change you propose${hp?', after the prime minister reviews it':''}.`: G.emPkg ? 'Emergency package: changes up to 2 points, passed in full and shown to the central bank before it decides. Costs 5 points of approval in every bloc.' : 'Between budgets you can adjust each line by up to 0.5 points. The central bank will not see this until next quarter.'}</p>
  `+deskShell('fiscal', `${pmBox()}${mandBox('fiscal')}${cardBox()}${choice}${pmNote}
      ${fiscalForm()}
      ${fmJointBox()}
      ${issBox()}${hp?'':whipBox()}${pledgeCtl('fiscal')}
      ${!b && !G.emPkg && G.pol.emergency.fiscal>0 ? '<p><button id="em-f" class="alt">Emergency package instead (once per game)</button></p>' : ''}${G.emPkg ? '<p><button id="em-x" class="alt">Cancel the emergency package</button></p>' : ''}`,
      '', `<button id="lock-f">Seal the budget</button>`, true);
}
function vOpp(){
  const E=G.E, c=CARDS[G.card];
  return `<section class="desk">
    <h2>Opposition desk · Q${G.qn}</h2>
    <p class="sub">${isMulti()?`${esc(pName(seatOf('opp')))}, you lead the opposition. Win the next election and you become prime minister.`:`You lost the election. The AI government sets the budget${c.choice?' and answers this quarter\'s card':''}; you can win power back at the next election.`}</p>
  `+deskShell('fiscal', `${cardBox()}
      <fieldset class="choice"><legend>Your move this quarter</legend>
        <label><input type="radio" name="opp" value="block"> Block <small>The government's budget changes pass at half size</small></label>
        <label><input type="radio" name="opp" value="campaign"> Campaign <small>Government loses 2 points with one bloc:</small> <select id="oppbloc">${BLOCS.map(b=>`<option value="${b.k}">${b.n}</option>`).join('')}</select></label>
        <label><input type="radio" name="opp" value="attack"> Attack the central bank <small>Costs it 0.03 credibility and the government 1 point everywhere</small></label>
        <label><input type="radio" name="opp" value="shadow"> Shadow budget <small>Government loses 2 points everywhere if it misses its targets</small></label>
      </fieldset>${isMulti() && G.qn%4===0 ? `<fieldset class="choice"><legend>Write next quarter's testimony questions (up to 3 each; the rest are picked for you)</legend><p><b>For the finance minister</b></p>${Object.entries(TQ.fm).map(([k,v])=>`<label><input type="checkbox" name="oq_fm" value="${k}"> ${esc(v.q)}</label>`).join('')}<p><b>For the central bank chief</b></p>${Object.entries(TQ.cb).map(([k,v])=>`<label><input type="checkbox" name="oq_cb" value="${k}"> ${esc(v.q)}</label>`).join('')}</fieldset>` : ''}${whipBox()}`, '', `<button id="lock-o">Seal the opposition's move</button>`, true);
}
function vElection(){
  const el=G.lastElection, res=el.res, x=G.pol.results[G.pol.results.length-1];
  const govSeats=res.seats, msg = isMulti() ? (x.note || 'The government holds on. The cabinet stays.') : res.govWins ? `The ${esc(x.govParty)} stays in power. The prime minister and the finance minister carry on.` : `The ${esc(x.oppParty)} takes power. A new prime minister arrives with new priorities; the finance minister stays.`;
  return `<section class="paper"><div class="mast"><span>Election night</span><h1>${paperTitle()}</h1><span>After Q${G.qn-1}</span></div>
    <div class="front"><article class="lead"><small>Results</small><h2>${esc(G.news[0].h)}</h2><p>${msg}</p>
      <div class="seatbar"><i style="width:${govSeats}%"></i><i style="width:${100-govSeats}%"></i></div><div class="seatkey"><span>${esc(x.govParty||'Government')}: ${govSeats} seats</span><span>${esc(x.oppParty||'Opposition')}: ${100-govSeats} seats</span></div></article>
    <article class="event"><small>How the blocs voted</small>${pollBoxBefore()}</article></div>
    <p class="go"><button id="go-el">On to Q${G.qn}</button></p></section>`;
}
function pollBoxBefore(){
  const x=G.pol.results[G.pol.results.length-1];
  return `<p>Government vote share: <b>${G.lastElection.res.gov.toFixed(1)}%</b>. Small swings in votes become big swings in seats.</p>
  <div class="blocs">${BLOCS.map(b=>`<div><span>${b.n} <small>${G.pol.sizes[b.k]}% of voters</small></span><i style="width:${x.blocs[b.k].toFixed(0)}%"></i><b>${x.blocs[b.k].toFixed(0)}%</b></div>`).join('')}</div><p class="note">Approval of the outgoing government by bloc on election day.</p>`;
}
function vCBOut(){
  return `<section class="desk"><h2>Central bank desk · Q${G.qn}</h2>
    <p class="sub">Lawmakers removed you. An acting chief who loves low rates sets policy. You return after a year if inflation is back within a point of target.</p>
  `+deskShell('cb', '<p>The acting chief decides this quarter. Your desk reopens when you return.</p>', '', `<button id="lock-c">Let the acting chief decide</button>`, false);
}
function vBudget(){
  return `<section class="paper"><div class="mast"><span>Special edition</span><h1>${paperTitle()}</h1><span>Q${G.qn}</span></div>
    <div class="front one"><article class="lead"><small>Breaking</small><h2>${esc(G.budgetNews)}</h2><p>${G.emPkg?'The emergency package is public. The central bank sets rates knowing it.':'The annual budget is public. The central bank sets rates knowing it.'}</p></article></div>
    <p class="go"><button id="go-pc">${NETON() && NET.role()==='fiscal' ? 'Send to the central bank' : 'Central bank\'s turn'}</button></p></section>`;
}
const QE={buy:['Buy bonds','+3 points of GDP. Pushes long rates down (0.05 per point held), helps borrowers and the government, but feeds the bubble meter; costs credibility if inflation is already above target.'],hold:['Hold','Keep the balance sheet where it is.'],sell:['Sell bonds','\u22123 points of GDP. Pushes long rates back up; a quiet way to tighten.']};
function qeBox(){
  const b=last(G.E).b||0;
  return `<fieldset class="choice"><legend>Bond buying</legend><p class="hint">The bank holds ${f1(b)}% of GDP in government bonds (limit 30%). This works on long rates, the policy rate on short ones.</p>
    ${Object.entries(QE).map(([k,[t,n]])=>`<label><input type="radio" name="qe" value="${k}" ${k==='hold'?'checked':''} ${(k==='buy'&&b>=30)||(k==='sell'&&b<=0)?'disabled':''}> ${t} <small>${n}</small></label>`).join('')}</fieldset>`;
}
const CY=[['mom','Momentum','#9aa5a8'],['rate','Interest rates','#5b8cff'],['fis','Budget','#e8a33d'],['shock','Demand shocks','#b48ead'],['bust','Busts','#ff5a5f'],['borrow','Long-term borrowing costs','#22b5a6']];
const CP=[['exp','Expectations','#5b8cff'],['dem','Demand pressure','#e8a33d'],['sup','Supply shocks','#ff5a5f']];
function staffCharts(){
  const E=G.E, P=E.P, r=last(E), lagged=G.diff!=='easy';
  const key=c=>`<p class="key">${c.map(([k,t,col])=>`<span><i style="background:${col}"></i>${t}</span>`).join('')}</p>`;
  const imb=r.imb||0, pct=Math.min(100, imb/P.ithr*100);
  const hike = (r.sh||0)*r.d/100;
  return `<div class="staff"><h4>Staff analysis</h4>
    <p class="hint">${lagged?'Final figures only, so the latest quarter shows up next turn.':'Easy mode: includes the latest quarter.'}</p>
    <h5>What's driving inflation (gap from target, points)</h5><div data-chart="cp" class="chart sm"></div>${key(CP)}
    <h5>What's driving the economy (output gap, points)</h5><div data-chart="cy" class="chart sm"></div>${key(CY)}
    <h5>Bubble meter</h5><div class="meter" role="img" aria-label="Financial imbalance ${f1(imb)} of ${P.ithr} bust line"><div style="width:${pct}%;background:${pct>75?'var(--hot)':pct>45?'#e8a33d':'var(--cool)'}"></div></div>
    <p class="hint">Financial imbalance ${f1(imb)} of ${f1(P.ithr)}. Past the line it bursts, hitting output by ${f1(P.bm*P.ithr)}+ points. Booms, cheap money and bond buying fill it.</p>
    <h5>Borrowing costs</h5><div data-chart="br" class="chart sm"></div>
    <p class="hint">${Math.round((r.sh||0)*100)}% of the debt is short-term, so a 1-point hike adds about ${f2(hike)}% of GDP to the government's yearly interest bill right away.</p></div>`;
}
function barChart(el, comps, rows, labels){
  const w=el.clientWidth||600, h=180, pad={l:34,r:10,t:10,b:22}, n=rows.length;
  if (!n){ el.innerHTML='<p class="note">Fills in once final figures arrive.</p>'; return; }
  let hi=1, lo=-1;
  for (const r of rows){ let up=0,dn=0; for (const [k] of comps){ const v=r[k]||0; if(v>0) up+=v; else dn+=v; } hi=Math.max(hi,up); lo=Math.min(lo,dn); }
  hi=Math.ceil(hi); lo=Math.floor(lo);
  const Y=v=>pad.t+(h-pad.t-pad.b)*(1-(v-lo)/(hi-lo)), bw=(w-pad.l-pad.r)/Math.max(n,4);
  let s=`<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="stacked bars">`;
  const st=Math.max(1,Math.ceil((hi-lo)/4));
  for (let v=lo; v<=hi; v+=st) s+=`<line x1="${pad.l}" x2="${w-pad.r}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${pad.l-6}" y="${Y(v)+4}" text-anchor="end" class="ax">${v}</text>`;
  rows.forEach((r,i)=>{
    const x=pad.l+i*bw+bw*.15, bwi=bw*.7; let up=0, dn=0, tot=0;
    for (const [k,t,c] of comps){ const v=r[k]||0; tot+=v; if (Math.abs(v)<.005) continue;
      const a = v>0? up : dn, b = a+v; if (v>0) up=b; else dn=b;
      s+=`<rect class="br" style="animation-delay:${i*40}ms" x="${x}" y="${Math.min(Y(a),Y(b))}" width="${bwi}" height="${Math.abs(Y(a)-Y(b))}" fill="${c}"><title>${t}: ${sgn(v)}</title></rect>`; }
    s+=`<line x1="${x-2}" x2="${x+bwi+2}" y1="${Y(tot)}" y2="${Y(tot)}" stroke="var(--dink)" stroke-width="2.5"><title>Net: ${sgn(tot)}</title></line>`;
    s+=`<text x="${x+bwi/2}" y="${h-6}" text-anchor="middle" class="ax">${labels[i]}</text>`;
  });
  s+=`<line x1="${pad.l}" x2="${w-pad.r}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--dmut)"/>`;
  el.innerHTML=s+'</svg>';
}
function vCB(){
  if (G.pol.cbOut) return vCBOut();
  const E=G.E, r=last(E), P=E.P;
  const pub = isBudget() || G.emPkg;
  return `<section class="desk">
    <h2>Central bank desk · Q${G.qn}</h2>
    <p class="sub">${pub ? (G.emPkg?'You have seen the finance minister\'s emergency package.':'You have seen this year\'s budget.') : 'The finance minister\'s move this quarter is sealed; staff assume no change.'} Rates take 2 to 4 quarters to bite.</p>
  `+deskShell('cb', `${mandBox('cb')}${cardBox()}
      ${G.peg&&G.peg.on ? pegBox() : rangeRow('rate','Policy rate',capOn()?Math.max(0,r.i-.5):0,capOn()?Math.min(20,r.i+.5):20,r.i,.25,'%',`Neutral is about ${f1(G.est.rs+P.tgt)}% by staff estimate. Above it slows the economy.`)}
      ${G.pol.votePending?`<p class="warn">Lawmakers vote on your job this quarter. ${esc(G.pol.voteReason)}. ${(G.pol.strikes||0)>0&&!G.endless?'You already have one strike: losing this vote can remove you.':'Losing it is strike one: a credibility hit and a rate cap, not removal.'}</p>`:''}${voteRisk()?`<p class="warn">Heads up: ${esc(voteRisk())}</p>`:''}${capOn()?`<p class="warn">On notice: rate moves are capped at 0.5 points a quarter through Q${G.pol.rateCap}.</p>`:''}
      ${G.pol.emergency.cb>0?'<label class="chk" for="lolr"><input type="checkbox" id="lolr"> Emergency lending to banks (once per game). Halves any bust or bank run this quarter. Costs 0.1 credibility.</label>':''}
      ${qeBox()}${cbJointBox()}${pledgeCtl('cb')}`, staffCharts(), `<button id="lock-c">Seal the rate decision</button>`, false);
  // fm used by forecast binding
}
function vAgenda(who){
  if (G.endless) return `<section class="pass"><h2>${who==='fiscal'?'Finance minister':'Central bank'}: endless mode</h2>
    <p>Play until the economy collapses. Shocks grow every 4 quarters. Each desk gets a public mandate for every 4-quarter stretch; hitting it earns approval (finance minister) or credibility (central bank).</p>
    <p class="secret">${goalLine(who)}</p>
    <button id="go-ag">${NETON()?'Got it':who==='fiscal'&&G.mode==='duo'?'Got it. Pass to the Central Bank':'Got it. Start the game'}</button></section>`;
  const a = AGENDAS[who].find(x=>x.id===G.agenda[who]);
  return `<section class="pass"><h2>${who==='fiscal'?'Finance minister':'Central bank'}: your secret goal</h2>
    <p class="secret">${esc(a.t)}</p><p>${G.mode==='duo'?'':'Your AI partner plays the other desk. '}You win only if the country ends Muddled Through or better and your own goal is met. Keep this to yourself; it is revealed at the end.</p>
    <button id="go-ag">${NETON()?'Got it':who==='fiscal'&&G.mode==='duo'?'Got it. Pass to the Central Bank':'Got it. Start the game'}</button></section>`;
}
function vEnd(){
  if (G.endless) return vEndEndless();
  if (isMulti()) return vEndMulti();
  const E=G.E, t=totals(E, G.played), P=E.P;
  const res = who => { const a=AGENDAS[who].find(x=>x.id===G.agenda[who]); const ok=['Golden Age','Steady Hands','Muddled Through'].includes(t.tier) && a.check(E,G); return {a, ok}; };
  const f=res('fiscal'), c=res('cb');
  let verdict = t.fails? 'The country collapsed. Nobody wins.' : t.tier==='Lost Decade' ? 'A lost decade. Nobody wins, whatever the secret goals say.' : f.ok&&c.ok ? 'Both of you win.' : f.ok ? 'The finance minister wins.' : c.ok ? 'The central bank wins.' : 'Nobody hit their goal.';
  if (G.fmOut){ f.ok=false; verdict = `Lawmakers removed the finance minister after Q${G.fmOut}. Game over${humanF()?': the finance minister loses':''}.` + (humanC() && c.ok ? ' The central bank still hit its goal.' : ''); }
  else if (NETON() && !t.fails && t.tier!=='Lost Decade'){ const me = NET.role()==='fiscal'?f:c; verdict = (f.ok&&c.ok?'You both win. ':me.ok?'You win. ':'You missed your secret goal. ') + (f.ok&&!c.ok?'The finance minister wins.':c.ok&&!f.ok?'The central bank wins.':f.ok&&c.ok?'':'Nobody hit their goal.'); }
  else if (G.mode!=='duo' && !t.fails && t.tier!=='Lost Decade'){ const me = G.mode==='soloF'?f:c; verdict = me.ok ? 'You win.' : 'You missed your secret goal.'; }
  return `<section class="paper"><div class="mast"><span>Final edition</span><h1>${paperTitle()}</h1><span>${esc(country().name)}</span></div>
    <div class="front"><article class="lead"><small>National verdict</small><h2 class="tier">${esc(t.tier)}</h2><p>${verdict}</p>
      <div class="bars">${[['Score in play',t.inPlay],['Ghost quarters (autopilot after you left)',t.ghost],['Legacy bonus',t.bonus],...(P.scoreAdj?[['Era difficulty adjustment',P.scoreAdj]]:[]),...(E.h.length-2!==20?[['Scaled to a 20-quarter game','×'+f2(20/(E.h.length-2))]]:[])].map(b=>`<div><span>${b[0]}</span><b>${typeof b[1]==="string"?b[1]:f1(b[1])}</b></div>`).join('')}<div class="tot"><span>Total (Golden Age ${P.gold}+, Steady Hands ${P.steady}+, Muddled Through ${P.muddled}+)</span><b>${f1(t.total)}</b></div></div></article>
    <article class="event"><small>Secret goals revealed</small>
      ${humanF()?`<p><b>Finance minister:</b> ${esc(f.a.t)} <em class="${f.ok?'yes':'no'}">${f.ok?'Achieved':'Missed'}</em></p>`:''}
      ${humanC()?`<p><b>Central bank:</b> ${esc(c.a.t)} <em class="${c.ok?'yes':'no'}">${c.ok?'Achieved':'Missed'}</em></p>`:''}
      ${(G.pledges||[]).length?`<p>Pledges: ${G.pledges.filter(x=>x.status==='kept').length} kept, ${G.pledges.filter(x=>x.status==='broken').length} broken.</p>`:''}
      <small>Autopsy</small><p>Your staff put the neutral rate at ${f1(G.est.rs+P.tgt)}%; it was ${f1(P.rs+P.tgt)}%. They put the natural unemployment rate at ${f1(G.est.nairu)}%; it was ${f1(P.nairu)}%.</p>
      <small>Politics</small>${G.pol.results.map(x=>`<p>After Q${x.q}: the ${esc(x.govParty||'government')} ${x.govWon?`held on with ${x.seats} seats`:`lost to the ${esc(x.oppParty||'opposition')} (${100-x.seats} seats)`}.</p>`).join('')}${G.pm?`<p>Prime minister's trust in the finance minister at the end: ${Math.round(G.pm.trust)}.</p>`:''}${G.pol.votes.map(v=>`<p>Confidence vote after Q${v.q}: chief ${v.removed?'removed':'kept'}, ${v.against} votes against.</p>`).join('')}
      ${t.fails?`<p class="no">Hard fail: ${esc(E.h.slice(2).find(r=>r.status!=='OK').status)}.</p>`:''}</article></div>
    <div class="fig"><h4>The whole term, including the ghost quarters</h4><div data-chart="main" class="chart"></div></div>
    ${revealBox()}${reportBox()}
    <p class="go"><button id="replay" class="alt2">Replay every quarter</button> <button id="again">${window.NET?"Back to the menu":"Play again"}</button></p></section>`;
}
function vReplay(){
  const L=G.log||[], k=Math.max(0,Math.min(L.length-1,G.rq||0)), x=L[k];
  if (!x) return `<section class="paper"><p>No quarters to replay.</p><p class="go"><button id="rp-back">Back to results</button></p></section>`;
  const d=(a,b,u2='')=>{const v=b-a; return Math.abs(v)<.005?'no change':`${v>0?'+':''}${f2(v)}${u2}`;};
  const c=CARDS[x.card];
  const fis = x.aiGov ? `AI government (you were in opposition${x.opp?`; your move: ${x.opp}${x.opp==='campaign'?' with '+x.oppBloc:''}`:''})` : (G.mode==='soloC'?'AI finance minister':'Finance minister');
  const pl = arr => arr.map(p=>`${p.by==='cb'?'Central bank':'Finance minister'}: ${PLEDGES[p.type].t} through Q${p.to}`).join('; ');
  return `<section class="paper"><div class="mast"><span>The full record</span><h1>${paperTitle()}</h1><span>Q${x.q} of ${L.length}</span></div>
    <div class="replaynav"><button id="rp-prev" class="alt2" ${k===0?'disabled':''}>Previous</button><select id="rp-q" aria-label="Quarter">${L.map((y,j)=>`<option value="${j}" ${j===k?'selected':''}>Quarter ${y.q}</option>`).join('')}</select><button id="rp-next" class="alt2" ${k===L.length-1?'disabled':''}>Next</button></div>
    <div class="front"><article class="lead"><small>Quarter ${x.q} · event: ${esc(c.name)}${x.choice?` · response: ${esc(c.choice[x.choice].label.toLowerCase())}`:''}</small>
      <h4>${esc(fis)}</h4><p>Taxes ${d(x.prev.tax,x.m.tax,' pts')} · spending ${d(x.prev.base,x.m.base,' pts')} · infrastructure ${d(x.prev.inv,x.m.inv,' pts')} · borrowing ${ISS[x.iss||'bal'][0].toLowerCase()}${x.auction?' · <b>failed auction</b>':''}${x.emPkg?' · <b>emergency package</b>':''}${x.whip?` · whip: ${x.whip==='against'?'remove the chief':'keep the chief'}`:''}</p>
      <h4>${x.acting?'Acting central bank chief':(G.mode==='soloF'?'AI central bank':'Central bank')}</h4><p>Rate ${f2(x.prev.i)}% to ${f2(x.m.i)}%${x.qe&&x.qe!=='hold'?` · <b>${x.qe==='buy'?'bought':'sold'} bonds</b>`:''}${x.lolr?' · <b>emergency lending</b>':''}</p>
      ${x.made.length?`<p><b>New pledges:</b> ${esc(pl(x.made))}</p>`:''}${x.broken.length?`<p class="no">Broken: ${esc(pl(x.broken))}</p>`:''}
      <h4>What happened</h4><p>Inflation ${f1(x.out.pi)}% · output gap ${sgn(x.out.y)} · unemployment ${f1(x.out.u)}% · credibility ${f2(x.out.C)} · debt ${f1(x.out.d)}% · government approval ${x.approval.toFixed(0)}% · ${x.seats} seats</p></article>
    <article class="event"><small>Headlines from that quarter</small>${x.news.map(h=>`<p>${esc(h)}</p>`).join('')}</article></div>
    <p class="go"><button id="rp-back">Back to results</button></p></section>`;
}
function vSetup(){
  return `<section class="paper setup"><div class="mast"><span>One or two players</span><h1>Basis Points</h1><span>Prototype</span></div>
    <div class="front"><article class="lead"><h2>Run a country's economy. One of you is the finance minister, one is the central bank.</h2>
      <p>Twelve quarters. Each quarter the finance minister sets the budget, then the central bank sets the interest rate, both in secret. Next quarter's paper shows what happened. When you finish, the economy runs eight more quarters on autopilot, so a mess you leave behind still counts.</p>
      <p>The finance minister answers to an AI prime minister who sets priorities and can veto budgets; lose their trust and lawmakers can vote you out. Elections after Q6 and Q12 can bring a new prime minister. Miss inflation badly and lawmakers may vote out the central bank chief.</p>
      <p>Keep inflation near target, the economy near full capacity, and debt sustainable. Each of you wins if the country ends Muddled Through or better and you hit your secret goal.</p></article>
    <article class="event"><label class="sel" for="pr">Country<select id="pr">${Object.entries(PROFILES).map(([k,p])=>`<option value="${k}" ${k===G.profile?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label>
      <label class="sel" for="md">Players<select id="md">${[['duo','Two players, one screen'],['soloF','Solo: you are the finance minister'],['soloC','Solo: you run the central bank']].map(([k,t])=>`<option value="${k}" ${k===(G.mode||'duo')?'selected':''}>${t}</option>`).join('')}</select></label>
      <label class="sel" for="kind">Game<select id="kind">${KIND_OPTS().map(([k,t])=>`<option value="${k}">${t}</option>`).join('')}${chainProgress().idx>0?'<option value="chain-new">Campaign: start over from era 1</option>':''}</select></label>
      <p class="note">Scenarios set their own economy and length; the real era is revealed at the end. Campaign progress is saved in this browser.</p>
      <label class="sel" for="df">Difficulty<select id="df">${['easy','normal','hard'].map(d=>`<option value="${d}" ${d===G.diff?'selected':''}>${d[0].toUpperCase()+d.slice(1)}</option>`).join('')}</select></label>
      <p class="note">Easy: exact data, good forecasts, a warning of next quarter's event. Hard: noisy data, no forecasts, booms and slumps that feed on themselves.</p>
      <button id="new">Start a new game</button></article></div></section>`;
}

/* ---------- render ---------- */
function render(){
  const v = (window.NET && NET.view(G.phase)) || {setup:vSetup, 'agenda-fiscal':()=>vAgenda('fiscal'), 'agenda-cb':()=>vAgenda('cb'), front:vFront, 'pass-fiscal':()=>vPass('fiscal'), fiscal:vFiscal, budget:vBudget, 'pass-cb':()=>vPass('cb'), cb:vCB, end:vEnd, election:vElection, replay:vReplay, extend:vExtend, interlude:vInterlude, mpass:vMPass, magenda:vMAgenda, reshuffle:vReshuffle, mdesk:()=>({pm:vPM, fm:vFM, pmr:vPMR, opp:vOpp, cb:vCB}[G.seat])()}[G.phase];
  document.body.dataset.mode = /fiscal|cb|pass|wait|mdesk|mpass|magenda/.test(G.phase) ? 'desk' : 'paper';
  const prevPhase=render.last; render.last=G.phase;
  try { document.body.dataset.seat = seatKey(); } catch(e){} applyLamp();
  $('#app').innerHTML = topbar() + v();
  bind(); bindTabs(); bindDesk(); bindSound(); drawCharts(); if (!window.NET || NET.scrollTop()) window.scrollTo(0,0);
  if (prevPhase!==G.phase){ animateIn(); soundFor(G.phase, prevPhase); }
}
function bind(){
  const on=(id,fn)=>{const el=$('#'+id); if(el) el.onclick=fn;};
  on('new', ()=>newGame());
  on('go-ag', ()=>{ if (NETON()) return NET.agendaDone(); G.phase = (G.phase==='agenda-fiscal' && humanC()) ? 'agenda-cb' : 'front'; render(); });
  on('go-f', ()=>{ if (isMulti() && !NETON()){ G.budgetShown=false; return nextSeat(null); } if (NETON()){ if (isMulti()) return NET.frontStart(); G.phase='fiscal'; return render(); } if (!humanF()) return aiFiscalTurn(); G.phase = G.mode==='duo'?'pass-fiscal':'fiscal'; render(); });
  on('go-fd', ()=>{ G.phase='fiscal'; render(); });
  on('go-pc', ()=>{ if (isMulti()){ G.seat='cb'; G.phase = NETON() ? 'cb' : 'mpass'; return render(); } toCB(); });
  on('go-cd', ()=>{ G.phase='cb'; render(); });
  on('lock-f', lockFiscal);
  on('lock-c', lockCB);
  on('lock-o', lockOpp);
  const keep=()=>{ const ch=document.querySelector('input[name=ch]:checked'); G.choice=ch?ch.value:G.choice; const w=document.querySelector('input[name=whip]:checked'); G.whipDraft=w?w.value:G.whipDraft; };
  on('em-f', ()=>{ keep(); G.emPkg=true; render(); });
  on('em-x', ()=>{ keep(); G.emPkg=false; render(); });
  if (G.phase==='fiscal'){ if (G.choice){ const e=document.querySelector(`input[name=ch][value=${G.choice}]`); if(e) e.checked=true; } if (G.whipDraft){ const e=document.querySelector(`input[name=whip][value=${G.whipDraft}]`); if(e) e.checked=true; } }
  on('go-el', ()=>{ G.phase='front'; render(); });
  for (const b of document.querySelectorAll('[data-pickfm]')) b.onclick=()=>{ if (NETON()) return NET.pickFM(+b.dataset.pickfm); applyReshuffle(+b.dataset.pickfm); G.phase='front'; render(); };
  on('go-seat', ()=>{ G.phase='mdesk'; render(); });
  on('lock-pm', lockPM); on('lock-pmr', lockPMR);
  on('go-magshow', ()=>{ G.agendaShow=true; render(); });
  on('go-mag', ()=>{ G.agendaShow=false; G.agendaIdx++; if (G.agendaIdx>=G.multi.n) G.phase='front'; render(); });
  on('go-int', ()=>{ G.phase = isMulti() ? 'magenda' : G.mode==='soloC'?'agenda-cb':'agenda-fiscal'; render(); });
  on('share-card', shareCard);
  on('ext-yes', ()=>extendDecision(true)); on('ext-no', ()=>extendDecision(false));
  on('end-run', ()=>{ if (!confirm('End this endless run now?')) return; if (NETON()) return NET.endRun(); endPlay(); });
  on('chain-next', ()=>{ if (window.NET) return NET.chainNext(); newGame({profile:G.profile, diff:G.diff, mode:G.mode, kind:'chain'}); });
  on('replay', ()=>{ G.rq=0; G.phase='replay'; render(); });
  on('rp-back', ()=>{ if (window.NET && G.fromStats) return NET.toLobby(); G.phase='end'; render(); });
  on('rp-prev', ()=>{ G.rq=Math.max(0,(G.rq||0)-1); render(); });
  on('rp-next', ()=>{ G.rq=(G.rq||0)+1; render(); });
  if ($('#rp-q')) $('#rp-q').onchange=e=>{ G.rq=+e.target.value; render(); };
  on('again', ()=>{ if (window.NET) return NET.toLobby(); const pr=G.profile, df=G.diff, md=G.mode; G=fresh(); G.profile=pr; G.diff=df; G.mode=md; render(); });
  for (const el of document.querySelectorAll('input[type=range]')){
    const upd=()=>{ $('#'+el.id+'-o').textContent=f2(+el.value)+'%'; updFc(); };
    el.oninput=upd;
  }
  for (const el of document.querySelectorAll('input[name=ch],input[name=qe]')) el.onchange=updFc;
  updFc();
  window.NET?.bind();
}
function updFc(){
  const fc=$('#fc'); if(!fc || (G.phase==='fiscal' && !$('#ti')) || ((G.phase==='cb'||(G.phase==='mdesk'&&G.seat==='cb')) && !$('#rate')) || (G.phase==='mdesk' && (G.seat==='opp'||G.seat==='pmr'||G.seat==='pm'))) return;
  const r=last(G.E); let m;
  const dr = G.phase==='mdesk' ? G.seat : G.phase;
  if (dr==='fiscal' || dr==='pm' || dr==='fm'){ const ch=document.querySelector('input[name=ch]:checked'); if (ch) G.choice=ch.value;
    m={i:r.i, tax:r.tax, base:r.base, inv:r.inv};
    if ($('#ti')){ const f=readFiscal(); m={i:r.i, ...f, mix:{inc:f.ti/f.tax, corp:f.tc/f.tax, sales:f.ts/f.tax}}; const tt=$('#taxtot'); if (tt) tt.textContent=`total ${f2(f.tax)}% of GDP`; } }
  else { const fm=(isBudget()||G.emPkg)?G.fiscalMove:{tax:r.tax,base:r.base,inv:r.inv,tr:r.tr||0,tar:r.tar||0}; m={i:+$('#rate').value, ...fm, qe:document.querySelector('input[name=qe]:checked')?.value||'hold'}; }
  const note = (dr==='cb') && CARDS[G.card].choice ? ' The government\'s response to this card is sealed, so staff leave it out.' : '';
  const f=forecast(m, (dr==='fiscal'||dr==='pm'||dr==='fm')?G.choice:null);
  fc.innerHTML = f ? `Staff forecast, a year out: inflation <b>${f1(f.piLo)}–${f1(f.piHi)}%</b> (most likely ${f1(f.pi)}%), output gap <b>${sgn(f.yLo)} to ${sgn(f.yHi)}</b>. The range covers 8 in 10 outcomes${DIFFICULTY[G.diff].forecast==='noisy'?'; on this difficulty the staff can also be biased':''}.${note}` : 'Hard mode: no staff forecasts. Trust your gut.';
}
window.bpState = () => G;
window.BP = {get G(){return G}, set G(v){G=v}, SND, render, pickX, FM_X, CB_X, initMulti, multiGoalPool, applyReshuffle, settleBudget, applyPmPlan, aiPmReview, pmState, aiFisBudget, aiIss:()=>aiIss(), lastParts, aiPmPlan, seatOf, isMulti, resolve, setupGame, extendDecision, endPlay, chainProgress, SCEN, SCEN_ORDER, KIND_OPTS, newEconomy, newPolitics, draw, pick, gauss, rng, AGENDAS, CARDS, DIFFICULTY, last, isBudget, aiMove, totals, esc, f1, f2, $};
const ro = new ResizeObserver(()=>drawCharts()); ro.observe(document.body);
if (!window.BP_ONLINE) window.claude?.hot?.ready ? window.claude.hot.ready(start) : start(window.claude?.hot?.data ?? {});
}
