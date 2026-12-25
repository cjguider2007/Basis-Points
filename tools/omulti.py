import asyncio, random, subprocess, time, sys
from playwright.async_api import async_playwright
exec('\n'.join(l for l in open('multi.py').read().split('async def main')[0].split('\n') if not l.startswith('PORT=')))
PORT=8810
NAMES=['alice','bob','carol','dave']
async def act(pg):
    for sel in ['#go-ag','#go-int','#go-el','#go-pc','#o-ext-no']:
        if await click(pg, sel): return True
    ph=await pg.evaluate("BP.G && BP.G.phase")
    if ph=='front': return await click(pg,'#go-f')
    return await mact(pg)
async def main(n, kind):
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome'); ctx=await b.new_context(viewport={'width':1000,'height':900}); errs=[]
        pgs=[]
        for nm in NAMES[:n]:
            pg=await ctx.new_page(); pg.on('pageerror', lambda e,nm=nm: errs.append((nm,str(e)[:300]))); pgs.append(pg)
        A=pgs[0]
        await A.goto(f'http://localhost:{PORT}/index.html?mockuser=alice'); await A.evaluate("fetch('/api/reset',{method:'POST',body:'{}'})"); await A.evaluate("localStorage.clear()"); await A.reload()
        await A.click('#m-play'); await A.click('[data-go=m-multi]'); await A.click('[data-pick=host]')
        if kind.startswith('scen:'): await A.click('[data-gmode=campaign]'); await A.click(f'[data-kind="{kind}"]')
        else: await A.click(f'[data-gmode={kind}]')
        await A.check(f'input[name=o-np][value="{n}"]', force=True); await A.click('#m-start')
        await A.wait_for_selector('.code'); code=(await A.inner_text('.code')).strip()
        for pg,nm in zip(pgs[1:],NAMES[1:n]):
            await pg.goto(f'http://localhost:{PORT}/index.html?mockuser={nm}&join={code}'); await asyncio.sleep(1)
        await asyncio.sleep(4)
        print("phases", [await pg.evaluate("BP.G && BP.G.phase") for pg in pgs], errs[:3], [(await pg.inner_text("main"))[:200] for pg in pgs], flush=True)
        if True:
            await A.evaluate("(async()=>{const l=await (await fetch('/api/list',{method:'POST',body:JSON.stringify({prefix:'games/'})})).json(); const g=l.v.find(x=>x.k.split('/').length==2 && x.v.status=='playing'); const st=JSON.parse(g.v.state); st.len=8; await fetch('/api/patch',{method:'POST',body:JSON.stringify({k:g.k,f:{state:JSON.stringify(st)}})});})()")
            await asyncio.sleep(1.5)
        seen=set(); t0=time.time(); last=None; stall=0
        for it in range(6000):
            phs=[await pg.evaluate("BP.G && BP.G.phase") for pg in pgs]
            if all(p=='end' for p in phs): break
            for pg in pgs:
                ph=await pg.evaluate("BP.G && BP.G.phase")
                if ph=='mdesk': seen.add(await pg.evaluate("BP.G.seat"))
                if ph=='reshuffle': seen.add('reshuffle')
            did=False
            for pg in pgs:
                try: did = await act(pg) or did
                except Exception: pass
            q=await A.evaluate("BP.G && BP.G.qn")
            if (q,tuple(phs))==last: stall+=1
            else: stall=0; last=(q,tuple(phs))
            if stall>150:
                print("STALL", phs, q, [await pg.evaluate("JSON.stringify({seat:BP.G.seat,err:(document.querySelector(\"#err\")||{}).textContent,b:[...document.querySelectorAll(\"button\")].map(b=>b.id).join(\",\"),n:(document.querySelector(\".note\")||{}).textContent})") for pg in pgs]); break
            if not did: await asyncio.sleep(.1)
        r=[await pg.evaluate("JSON.stringify({ph:BP.G.phase, q:BP.G.qn, tier:BP.totals(BP.G.E,BP.G.played).tier, roles:BP.G.multi&&BP.G.multi.players.map(p=>p.role+':'+(p.goal||'?')), res:BP.G.pol.results.map(r=>[r.q,r.govWon])})") for pg in pgs]
        print(n, kind, it, round(time.time()-t0), sorted(seen)); [print('  ',x) for x in r]
        recs=await A.evaluate("(async()=>{const l=await (await fetch('/api/list',{method:'POST',body:JSON.stringify({prefix:'users/'})})).json(); return l.v.filter(x=>x.k.includes('/games/')).map(x=>x.k.split('/')[1]+':'+x.v.role+':'+x.v.won).join(' ');})()")
        print('  saved:', recs); print('ERR', errs[:5], flush=True)
        await A.screenshot(path=f'om_{n}.png', full_page=True)
        await b.close()
srv=subprocess.Popen(['python3','/home/claude/otest/server.py',str(PORT),'/home/claude/basis-points/site']); time.sleep(1)
try:
    for n,k in [(int(a.split(':',1)[0]), a.split(':',1)[1]) for a in sys.argv[1:]]:
        random.seed(n); asyncio.run(main(n,k))
finally: srv.kill()
