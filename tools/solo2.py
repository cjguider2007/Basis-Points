import asyncio, random, subprocess, time
from playwright.async_api import async_playwright
exec(open('duo.py').read().split("async def main")[0].split("PORT=8765")[1])
PORT=8771
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=await b.new_page(viewport={'width':1000,'height':900}); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(f'http://localhost:{PORT}/index.html?mockuser=carol'); await pg.evaluate("fetch('/api/reset',{method:'POST',body:'{}'})"); await pg.evaluate("localStorage.clear()"); await pg.reload()
        await pg.wait_for_selector('#o-solo'); await pg.select_option('#o-role','fiscal'); await pg.select_option('#o-kind','chain'); await pg.click('#o-solo')
        for era in range(2):
            for it in range(800):
                ph=await pg.evaluate("BP.G && BP.G.phase")
                if ph=='end' and await pg.query_selector('#again'): break
                if not await act(pg,'carol','rule'): await asyncio.sleep(.1)
            t=await pg.evaluate("JSON.stringify([BP.G.scen, BP.G.qn, BP.totals(BP.G.E,BP.G.played).tier, Math.round(BP.totals(BP.G.E,BP.G.played).total), BP.G.chain.after])")
            print('era', era, t, 'reveal' if await pg.query_selector('.reveal') else 'NO REVEAL', flush=True)
            if era==0: await pg.click('#chain-next'); await asyncio.sleep(1)
        await pg.click('#again'); await asyncio.sleep(1.5)
        await pg.select_option('#o-kind','endless'); await pg.click('#o-solo')
        for it in range(800):
            ph=await pg.evaluate("BP.G && BP.G.phase")
            if ph=='end' and await pg.query_selector('#again'): break
            if ph=='front' and await pg.evaluate('BP.G.qn')>=6:
                pg.once('dialog', lambda d: asyncio.ensure_future(d.accept())); await pg.click('#end-run'); await asyncio.sleep(.5); continue
            if not await act(pg,'carol','rule'): await asyncio.sleep(.1)
        await asyncio.sleep(1.5)
        print('endless end', await pg.evaluate("JSON.stringify([BP.G.played, BP.G.mandHits])"), (await pg.inner_text('.event'))[:300].replace('\n',' | '))
        await pg.click('#again'); await asyncio.sleep(1.5)
        await pg.screenshot(path='lobby.png', full_page=True)
        print(await pg.evaluate("(async()=>JSON.stringify((await (await fetch('/api/get',{method:'POST',body:JSON.stringify({k:'users/carol'})})).json()).v))()"))
        print('ERR', errs[:5]); await b.close()
srv=subprocess.Popen(['python3','/home/claude/otest/server.py',str(PORT),'/home/claude/basis-points/site']); time.sleep(1)
try: asyncio.run(main())
finally: srv.kill()
