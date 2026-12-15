import asyncio, random, subprocess, time, sys
from playwright.async_api import async_playwright
src=open('duo.py').read(); exec(src.split("async def main")[0].split("PORT=8765")[1])
PORT=8767
async def click(pg, sel):
    try:
        el=await pg.query_selector(sel)
        if el and await el.is_visible(): await el.click(timeout=2000); return True
    except Exception: pass
    return False
async def play(pg, kind, mode, diff, ext_plan, maxq=None, label=''):
    await pg.goto(f'http://localhost:{PORT}/local.html'); await pg.wait_for_selector('#new')
    await pg.select_option('#kind', kind); await pg.select_option('#md', mode); await pg.select_option('#df', diff); await pg.click('#new')
    ext=list(ext_plan)
    for it in range(1500):
        ph=await pg.evaluate("BP.G.phase")
        if ph=='end': break
        if ph=='pass-fiscal': await click(pg,'#go-fd'); continue
        if ph=='pass-cb': await click(pg,'#go-cd'); continue
        if ph=='extend':
            await click(pg, '#ext-yes' if (ext and ext.pop(0)) else '#ext-no'); continue
        if maxq and ph=='front' and await pg.evaluate("BP.G.qn")>=maxq:
            pg.once('dialog', lambda d: asyncio.ensure_future(d.accept())); await click(pg,'#end-run'); await asyncio.sleep(.3); continue
        if not await act(pg,'x','rule'): await asyncio.sleep(.05)
    r=await pg.evaluate("JSON.stringify({ph:BP.G.phase, qn:BP.G.qn, len:BP.G.len, played:BP.G.played, scen:BP.G.scen, peg:BP.G.peg, tier:BP.totals(BP.G.E,BP.G.played).tier, total:Math.round(BP.totals(BP.G.E,BP.G.played).total), mh:BP.G.mandHits, chain:BP.G.chain&&BP.G.chain.after})")
    has_reveal = bool(await pg.query_selector('.reveal'))
    print(label, kind, mode, diff, r, 'reveal' if has_reveal else '', flush=True)
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=await b.new_page(viewport={'width':1000,'height':900}); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(f'http://localhost:{PORT}/local.html'); await pg.evaluate("localStorage.clear()")
        await play(pg,'standard','soloF','normal',[True,False],label='ext yes,no')
        await play(pg,'standard','duo','easy',[False],label='ext no')
        for k in ['depression','oil','volcker','bubble','peg','gfc','transitory']:
            await play(pg,'scen:'+k, random.choice(['soloF','soloC','duo']), 'normal', [])
        await play(pg,'chain','soloC','normal',[],label='chain1')
        await play(pg,'chain','soloF','normal',[],label='chain2')
        await play(pg,'endless','soloF','normal',[],maxq=14,label='endless end-run')
        await play(pg,'endless','duo','hard',[],label='endless to collapse')
        await pg.screenshot(path='endless_end.png', full_page=True)
        print('ERR', errs[:5]); await b.close()
srv=subprocess.Popen(['python3','/home/claude/otest/server.py',str(PORT),'/home/claude/basis-points/site']); time.sleep(1)
try: asyncio.run(main())
finally: srv.kill()
