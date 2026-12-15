import shutil, os
R='/home/claude/basis-points/site'; os.makedirs(R, exist_ok=True)
t=open('template.html').read()
eng=open('engine.js').read()+'\n'+open('politics.js').read(); ui=open('ui.js').read()
local=t.replace('/*ENGINE*/',eng).replace('/*UI*/',ui)
open(R+'/local.html','w').write('<!DOCTYPE html><meta charset="utf-8"><title>Basis Points</title><meta http-equiv="refresh" content="0; url=./"><a href="./">Basis Points has moved to the main page.</a>')
css=""".code{font:700 44px "IBM Plex Mono",monospace;letter-spacing:.15em;margin:8px 0}
.timer{font-variant-numeric:tabular-nums}.timer.low{color:var(--hot);font-weight:700}
.notice{display:block;width:100%;background:#e8a33d;color:#111;padding:6px 10px;border-radius:4px;font-weight:600}
.hist{padding-left:18px}.hist li{margin:6px 0}button.sm{min-height:34px;padding:4px 10px;font-size:14px}
.sel input{font:16px "IBM Plex Sans";min-height:44px;padding:6px 10px;border:2px solid var(--line);background:var(--paper);color:var(--ink);text-transform:uppercase;letter-spacing:.1em;width:10em}
details{margin:12px 0}.board{padding-left:20px}.board li{margin:4px 0}button.on{background:var(--ink);color:var(--paper)}
.reveal{border-top:4px double var(--line);margin-top:18px;padding-top:10px}.reveal h3{margin:4px 0 8px}summary{cursor:pointer;font-weight:600}
"""
on=t.replace('</style>', css+'</style>',1).replace('/*ENGINE*/',eng).replace('/*UI*/',ui)
on=on.replace('<main id="app">','<script>window.BP_ONLINE=true</script>\n<main id="app">',1)
on=on.replace('</body>','<script src="fb.js"></script>\n<script src="net.js"></script>\n</body>',1)
on=on.replace('<title>','<title>',1)
open(R+'/index.html','w').write(on)
shutil.copy('/home/claude/online/fb.js', R+'/fb.js'); shutil.copy('/home/claude/online/net.js', R+'/net.js')
print('built', len(on), len(local))
