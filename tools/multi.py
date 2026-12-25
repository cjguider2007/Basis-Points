import asyncio, random, subprocess, time, sys, json
from playwright.async_api import async_playwright
PORT=int(sys.argv[2]) if len(sys.argv)>2 else 8800
async def click(pg, sel):
    try:
        el=await pg.query_selector(sel)
        if el and await el.is_visible(): await el.click(timeout=3000); return True
    except Exception: pass
    return False
async def mact(pg):
    await pg.evaluate("()=>{ if (document.querySelector('.deskwrap[data-view=desk]')){ const b=document.querySelector('[data-open=decide]'); if (b) b.click(); } }")
    ph=await pg.evaluate("BP.G && BP.G.phase")
    seat=await pg.evaluate("BP.G && BP.G.seat")
    for sel in ['#go-magshow','#go-mag','#go-int','#go-seat','#go-f','#go-el','#go-pc','#o-ext-no','#ext-no']:
        if await click(pg, sel): return True
    if ph=='reshuffle':
        return await click(pg,'[data-pickfm]')
    if ph=='mdesk' or ph in ('pm','fm','opp','cb'):
        try:
          if await pg.query_selector('input[name=ch]'): await pg.check('input[name=ch][value=%s]'%random.choice('ab'), force=True)
          if await pg.query_selector('input[name=whip]'): await pg.check('input[name=whip][value=%s]'%random.choice(['for','against']), force=True)
          if await pg.query_selector('input[name=prio]'): await pg.check('input[name=prio][value=%s]'%random.choice(['spend','infra','debt','hold','jobs']), force=True)
          if await pg.query_selector('input[name=fmwhip]'): await pg.check('input[name=fmwhip][value=%s]'%random.choice(['for','for','against']), force=True)
          if await pg.query_selector('input[name=rev]'):
              opts=await pg.evaluate("[...document.querySelectorAll('input[name=rev]')].map(e=>e.value)"); await pg.check('input[name=rev][value=%s]'%random.choice(opts), force=True)
          if await pg.query_selector('input[name=opp]'): await pg.check('input[name=opp][value=%s]'%random.choice(['block','campaign','attack','shadow']), force=True)
        except Exception: pass
        if await pg.query_selector('#base'):
            await pg.evaluate("""()=>{const s=document.querySelector('#base'); s.value=+s.value+(Math.random()-.5); s.dispatchEvent(new Event('input'));}""")
        if await pg.query_selector('#rate'):
            await pg.evaluate("""()=>{const G=BP.G,P=G.E.P,d=G.read[G.qn-1]||BP.last(G.E); const s=document.querySelector('#rate'); if(s.type!=='range') return; s.value=Math.max(0,Math.round((P.rs+d.pi+.5*(d.pi-P.tgt)+.5*d.y)*4)/4); s.dispatchEvent(new Event('input'));}""")
        await pg.evaluate("""()=>{const g={}; for(const e of document.querySelectorAll('input[type=radio][name^=tq_]')) (g[e.name]=g[e.name]||[]).push(e); for(const k in g){ const a=g[k]; a[Math.floor(Math.random()*a.length)].checked=true; } const j=document.querySelector('#jprop'); if(j&&Math.random()<.5&&j.options.length>1){ j.selectedIndex=1+Math.floor(Math.random()*(j.options.length-1)); } const s=document.querySelector('#jsign'); if(s&&Math.random()<.6) s.checked=true; const iv=document.querySelector('#iv'); if(iv&&Math.random()<.15) iv.selectedIndex=1+Math.floor(Math.random()*2); const b=document.querySelector('#backstop'); if(b&&Math.random()<.5) b.checked=true; const l=document.querySelector('#ltv'); if(l&&Math.random()<.15) l.selectedIndex=Math.floor(Math.random()*l.options.length); const t=document.querySelector('#tgtnew'); if(t&&Math.random()<.2) t.selectedIndex=Math.floor(Math.random()*t.options.length); const r=document.querySelector('#ltvreq'); if(r&&Math.random()<.1&&r.options.length>1) r.selectedIndex=1; }""")
        for sel in ['#lock-pm','#lock-pmr','#lock-fm','#lock-o','#lock-c','#lock-f']:
            if await click(pg, sel): return True
    return False
async def main(n, kind):
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome'); pg=await b.new_page(viewport={'width':1000,'height':900}); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)[:300]))
        await pg.goto(f'http://localhost:{PORT}/index.html?mockuser=none'); await pg.evaluate("localStorage.clear()"); await pg.reload()
        await pg.click('#m-play'); await pg.click('[data-go=m-multi]'); await pg.click('[data-pick=local]')
        if kind.startswith('scen:'): await pg.click('[data-gmode=campaign]'); await pg.click(f'[data-kind="{kind}"]')
        else: await pg.click(f'[data-gmode={kind}]')
        await pg.check(f'input[name=o-np][value="{n}"]', force=True); await pg.click('#m-start')
        seen=set()
        for it in range(1500):
            ph=await pg.evaluate("BP.G.phase")
            if ph=='end' and await pg.query_selector('#again'): break
            if ph=='mdesk': seen.add(await pg.evaluate("BP.G.seat"))
            if ph=='reshuffle': seen.add('reshuffle')
            if not await mact(pg): await asyncio.sleep(.08)
        r=await pg.evaluate("JSON.stringify({ph:BP.G.phase, q:BP.G.qn, tier:BP.totals(BP.G.E,BP.G.played).tier, roles:BP.G.multi.players.map(p=>p.role), res:BP.G.pol.results.map(r=>[r.q,r.govWon,r.note]), votes:BP.G.pol.votes.length})")
        print(n, kind, it, sorted(seen), r, flush=True); print('ERR', errs[:5])
        await pg.screenshot(path=f'multi_{n}.png', full_page=True)
        await b.close()
srv=subprocess.Popen(['python3','/home/claude/otest/server.py',str(PORT),'/home/claude/basis-points/site']); time.sleep(1)
try:
    for n,k in [(3,'standard'),(4,'standard'),(4,'scen:oil')]:
        random.seed(n); asyncio.run(main(n,k))
finally: srv.kill()
