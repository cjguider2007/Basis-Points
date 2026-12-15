import asyncio, random, subprocess, time, sys, json
from playwright.async_api import async_playwright
src=open('duo.py').read(); exec(src.split("async def main")[0].split("PORT=8765")[1])
PORT=int(sys.argv[3]) if len(sys.argv)>3 else 8790
async def click(pg, sel):
    try:
        el=await pg.query_selector(sel)
        if el and await el.is_visible(): await el.click(timeout=3000); return True
    except Exception: pass
    return False
async def start(pg, ctx, kind, diff='normal', role='fiscal'):
    await pg.wait_for_selector('#m-play'); await pg.click('#m-play')
    if ctx=='single': await pg.click('[data-pick=single]')
    else: await pg.click('[data-go=m-multi]'); await pg.click(f'[data-pick={ctx}]')
    if kind.startswith('scen:') or kind.startswith('chain'):
        await pg.click('[data-gmode=campaign]'); await pg.click(f'[data-kind="{kind}"]')
    else: await pg.click(f'[data-gmode={kind}]')
    await pg.wait_for_selector('#m-start')
    if await pg.query_selector(f'input[name=o-role][value={role}]'): await pg.check(f'input[name=o-role][value={role}]', force=True)
    await pg.check(f'input[name=o-df][value={diff}]', force=True)
    await pg.click('#m-start')
async def loop(pgs, names, ext=None, endat=None, maxit=3000):
    ext={k:list(v) for k,v in (ext or {}).items()}
    for it in range(maxit):
        phs=[await pg.evaluate("BP.G && BP.G.phase") for pg in pgs]
        if all(p=='end' for p in phs) and all([await pg.query_selector('#again') for pg in pgs]): return it
        did=False
        for pg,n,ph in zip(pgs,names,phs):
            if ph=='interlude': did=await click(pg,'#go-int') or did; continue
            if ph=='pass-fiscal': did=await click(pg,'#go-fd') or did; continue
            if ph=='pass-cb': did=await click(pg,'#go-cd') or did; continue
            if ph=='extend':
                l=ext.get(n,[])
                sel = ('#o-ext-yes' if (l and l[0]) else '#o-ext-no') if await pg.query_selector('#o-ext-yes') else ('#ext-yes' if (l and l[0]) else '#ext-no')
                if await click(pg, sel):
                    if l: l.pop(0)
                    did=True
                continue
            if endat and ph=='front' and await pg.query_selector('#end-run') and await pg.evaluate('BP.G.qn')>=endat:
                pg.once('dialog', lambda d: asyncio.ensure_future(d.accept())); did=await click(pg,'#end-run') or did; continue
            did = await act(pg, n, 'rule') or did
        if not did: await asyncio.sleep(.12)
    return -1
async def summary(pg):
    return await pg.evaluate("JSON.stringify({ph:BP.G.phase, qn:BP.G.qn, len:BP.G.len, played:BP.G.played, kind:BP.G.kind, tier:BP.totals(BP.G.E,BP.G.played).tier, total:Math.round(BP.totals(BP.G.E,BP.G.played).total), strikes:BP.G.pol.strikes||0, removed:BP.G.pol.votes.filter(v=>v.removed).length, chainAfter:BP.G.chain&&BP.G.chain.after&&BP.G.chain.after.idx})")
async def main(which):
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome'); errs=[]
        def mk(ctx,n):
            async def f():
                pg=await ctx.new_page(); pg.on('pageerror', lambda e,n=n: errs.append((n,str(e)[:200]))); return pg
            return f()
        if which=='single':
            ctx=await b.new_context(viewport={'width':390,'height':844}); pg=await mk(ctx,'s')
            await pg.goto(f'http://localhost:{PORT}/index.html?mockuser=none'); await pg.evaluate("localStorage.clear()"); await pg.reload()
            for kind,role,diff in [('standard','fiscal','normal'),('endless','cb','hard'),('scen:depression','cb','normal'),('scen:peg','fiscal','easy'),('chain','fiscal','normal'),('chain','cb','normal')]:
                await start(pg,'single',kind,diff,role)
                it=await loop([pg],['s'], ext={'s':[True,False]}, endat=10)
                print('single', kind, role, it, await summary(pg), flush=True)
                await click(pg,'#again'); await asyncio.sleep(.6)
            await start(pg,'local','scen:gfc','normal')
            it=await loop([pg],['s']); print('local gfc', it, await summary(pg), flush=True)
            await click(pg,'#again'); await asyncio.sleep(.5)
        else:
            ctx=await b.new_context(viewport={'width':1100,'height':900}); A=await mk(ctx,'alice'); B=await mk(ctx,'bob')
            await A.goto(f'http://localhost:{PORT}/index.html?mockuser=alice'); await A.evaluate("fetch('/api/reset',{method:'POST',body:'{}'})"); await A.evaluate("localStorage.clear()"); await A.reload()
            kind=sys.argv[2]
            await start(A,'host',kind,'normal','fiscal'); await A.wait_for_selector('.code'); code=(await A.inner_text('.code')).strip()
            await B.goto(f'http://localhost:{PORT}/index.html?mockuser=bob&join={code}')
            await asyncio.sleep(3)
            if kind=='standard':
                await A.evaluate("(async()=>{const l=await (await fetch('/api/list',{method:'POST',body:JSON.stringify({prefix:'games/'})})).json(); const g=l.v.find(x=>x.k.split('/').length==2 && x.v.status=='playing'); const st=JSON.parse(g.v.state); st.len=2; await fetch('/api/patch',{method:'POST',body:JSON.stringify({k:g.k,f:{state:JSON.stringify(st)}})});})()")
            it=await loop([A,B],['alice','bob'], ext={'alice':[True,True],'bob':[True,False]}, endat=6, maxit=5000)
            print('online', kind, it, await summary(A), await summary(B), flush=True)
            await A.screenshot(path=f'on_{kind.replace(":","_")}.png', full_page=True)
        print('ERR', errs[:6]); await b.close()
srv=subprocess.Popen(['python3','/home/claude/otest/server.py',str(PORT),'/home/claude/basis-points/site']); time.sleep(1)
try: asyncio.run(main(sys.argv[1]))
finally: srv.kill()
