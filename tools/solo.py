import asyncio, random, subprocess, time
from playwright.async_api import async_playwright
exec(open('duo.py').read().split("async def main")[0].split("PORT=8765")[1])
PORT=8766
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=await b.new_page(viewport={'width':1000,'height':900}); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(f'http://localhost:{PORT}/index.html?mockuser=carol'); await pg.evaluate("fetch('/api/reset',{method:'POST',body:'{}'})"); await pg.evaluate("localStorage.clear()"); await pg.reload()
        for r in ['fiscal','cb','fiscal']:
            await pg.wait_for_selector('#o-solo'); await pg.select_option('#o-role', r); await pg.select_option('#o-df', random.choice(['easy','normal','hard'])); await pg.click('#o-solo')
            quit_done=False
            for it in range(600):
                ph=await pg.evaluate("BP.G && BP.G.phase")
                if ph=='end' and await pg.query_selector('#again'): break
                if not quit_done and await pg.evaluate("BP.G.qn")==4:
                    # leave mid-game and resume
                    await pg.click('#o-quit'); await pg.wait_for_selector('#o-solo-resume'); await pg.click('#o-solo-resume'); quit_done=True; continue
                if not await act(pg,'carol','rule'): await asyncio.sleep(.1)
            t=await pg.evaluate("JSON.stringify([BP.G.mode, BP.G.qn, BP.totals(BP.G.E,BP.G.played).tier])"); v=await pg.inner_text('.lead p')
            print(r, t, '|', v[:80], 'resumed' if quit_done else '')
            await pg.click('#again'); await asyncio.sleep(1.5)
        await pg.screenshot(path='lobby.png', full_page=True)
        print(await pg.evaluate("(async()=>JSON.stringify((await (await fetch('/api/get',{method:'POST',body:JSON.stringify({k:'users/carol'})})).json()).v))()"))
        print('ERR', errs[:5]); await b.close()
srv=subprocess.Popen(['python3','/home/claude/otest/server.py',str(PORT),'/home/claude/basis-points/site']); time.sleep(1)
try: asyncio.run(main())
finally: srv.kill()
