import asyncio, random, sys, json, subprocess, time
from playwright.async_api import async_playwright
PORT=8770
async def act(pg, name, strat):
  try:
    return await act2(pg,name,strat)
  except Exception as e:
    return False
async def act2(pg, name, strat):
    ph = await pg.evaluate("window.BP && BP.G ? BP.G.phase : null")
    async def click(sel):
        try:
            el=await pg.query_selector(sel)
            if el and await el.is_visible(): await el.click(timeout=2000); return True
        except Exception as e: pass
        return False
    if ph and ph.startswith('agenda'): return await click('#go-ag')
    if ph=='front': return await click('#go-f')
    if ph=='election': return await click('#go-el')
    if ph=='extend':
        if await pg.query_selector('#o-ext-yes'):
            yes = EXT.get(name, [])
            return await click('#o-ext-yes' if (yes and yes.pop(0)) else '#o-ext-no')
        return False
    if ph=='front' and ENDAT and await pg.query_selector('#end-run') and await pg.evaluate('BP.G.qn')>=ENDAT:
        pg.once('dialog', lambda d: asyncio.ensure_future(d.accept())); return await click('#end-run')
    if ph=='budget': return await click('#go-pc')
    if ph=='fiscal':
        if await pg.query_selector('#lock-o'):
            await pg.check('input[name=opp][value=%s]'%random.choice(['block','campaign','attack','shadow']))
            if await pg.query_selector('input[name=whip]'): await pg.check('input[name=whip][value=for]')
            return await click('#lock-o')
        if await pg.query_selector('input[name=ch]'): await pg.check('input[name=ch][value=%s]'%random.choice('ab'))
        if await pg.query_selector('input[name=whip]'): await pg.check('input[name=whip][value=%s]'%random.choice(['for','against']))
        if random.random()<.3 and await pg.query_selector('#pledge'): await pg.select_option('#pledge', random.choice(['notax','nospend']))
        if strat=='rule':
            await pg.evaluate("""()=>{const r=BP.last(BP.G.E); const s=document.querySelector('#tax'); if(r.fg>0.3){s.value=+s.value+0.5; s.dispatchEvent(new Event('input'));}}""")
        return await click('#lock-f')
    if ph=='cb':
        if await pg.query_selector('#rate'):
            await pg.evaluate("""()=>{const G=BP.G,P=G.E.P,d=G.read[G.qn-1]||BP.last(G.E); const i=Math.max(0,Math.round((P.rs+d.pi+.5*(d.pi-P.tgt)+.5*d.y)*4)/4); const s=document.querySelector('#rate'); s.value=i; s.dispatchEvent(new Event('input'));}""")
            if random.random()<.2 and await pg.query_selector('input[name=qe][value=buy]:not([disabled])'): await pg.check('input[name=qe][value=buy]')
        return await click('#lock-c')
    return False
EXT={}; ENDAT=None; FASTLEN=2
async def main(seed, timeout_test=False, kind='standard', ext=None, endat=None):
    global EXT, ENDAT; EXT=ext or {}; ENDAT=endat
    random.seed(seed)
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=await b.new_context(viewport={'width':1000,'height':900})
        errs=[]
        A=await ctx.new_page(); Bp=await ctx.new_page()
        for pg,n in [(A,'alice'),(Bp,'bob')]:
            pg.on('pageerror', lambda e,n=n: errs.append((n,str(e))))
            pg.on('console', lambda m,n=n: errs.append((n,m.text)) if m.type=='error' and 'fonts' not in m.text and 'Failed to load resource' not in m.text else None)
        await A.goto(f'http://localhost:{PORT}/index.html?mockuser=alice'); await A.evaluate("fetch('/api/reset',{method:'POST',body:'{}'})"); await A.evaluate("localStorage.clear()"); await A.reload(); await A.wait_for_selector('#o-create')
        await A.select_option('#o-role', 'fiscal'); await A.select_option('#o-kind', kind); await A.click('#o-create'); await A.wait_for_selector('.code')
        code=(await A.inner_text('.code')).strip()
        await Bp.goto(f'http://localhost:{PORT}/index.html?mockuser=bob&join={code}')
        await asyncio.sleep(3)
        if FASTLEN:
            await A.evaluate("(async()=>{const l=await (await fetch('/api/list',{method:'POST',body:JSON.stringify({prefix:'games/'})})).json(); const g=l.v.find(x=>x.k.split('/').length==2 && x.v.status=='playing'); const st=JSON.parse(g.v.state); st.len=%d; await fetch('/api/patch',{method:'POST',body:JSON.stringify({k:g.k,f:{state:JSON.stringify(st)}})});})()" % FASTLEN)
        t0=time.time()
        for it in range(6000):
            pa=await A.evaluate("BP.G && BP.G.phase"); pb=await Bp.evaluate("BP.G && BP.G.phase")
            if pa=='end' and pb=='end' and await A.query_selector('#again') and await Bp.query_selector('#again'): break
            if timeout_test and await Bp.evaluate("(BP.G&&BP.G.qn)||0")==2 and pb=='cb':
                # bob (cb) goes idle; force clock expiry
                await A.evaluate("(async()=>{const l=await (await fetch('/api/list',{method:'POST',body:JSON.stringify({prefix:'games/'})})).json(); const g=l.v.find(x=>x.k.split('/').length==2 && x.v.status=='playing'); await fetch('/api/patch',{method:'POST',body:JSON.stringify({k:g.k,f:{deadline:Date.now()-10000}})});})()")
                await asyncio.sleep(5); timeout_test=False; continue
            did=await act(A,'alice','rule') or await act(Bp,'bob','rule')
            if not did: await asyncio.sleep(.15)
        ra=await A.evaluate("JSON.stringify({len:BP.G.len, peg:BP.G.peg, endless:BP.G.endless, q:BP.G.qn, tier: BP.totals(BP.G.E,BP.G.played).tier, total:BP.totals(BP.G.E,BP.G.played).total, ag:BP.G.agenda})")
        rb=await Bp.evaluate("JSON.stringify({len:BP.G.len, peg:BP.G.peg, endless:BP.G.endless, q:BP.G.qn, tier: BP.totals(BP.G.E,BP.G.played).tier, total:BP.totals(BP.G.E,BP.G.played).total, ag:BP.G.agenda})")
        verdictA=await A.inner_text('.lead h2') if await A.query_selector('.lead h2') else ''
        await A.screenshot(path=f'/home/claude/otest/end_{seed}.png', full_page=True)
        stats=await A.evaluate("(async()=>JSON.stringify((await (await fetch('/api/get',{method:'POST',body:JSON.stringify({k:'users/alice'})})).json()).v))()")
        print('seed',seed,'iters',it, round(time.time()-t0,1),'s'); print(' A',ra); print(' B',rb); print(' stats',stats[:150] if stats else None)
        print(' ERR', errs[:8]); print(' log', await A.evaluate('JSON.stringify(BP.G.news.map(n=>n.h).slice(0,3))'))
        await b.close()
srv=subprocess.Popen(['python3','/home/claude/otest/server.py',str(PORT),'/home/claude/basis-points/site'])
time.sleep(1)
try:
    asyncio.run(main(4, kind='standard', ext={'alice':[True,True],'bob':[True,False]}))
finally: srv.kill()
