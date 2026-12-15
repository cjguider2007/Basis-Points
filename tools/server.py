import json, threading, sys, os
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
STORE={}; LOCK=threading.Lock()
ROOT=sys.argv[2] if len(sys.argv)>2 else '.'
class H(SimpleHTTPRequestHandler):
    def __init__(s,*a,**k): super().__init__(*a, directory=ROOT, **k)
    def log_message(s,*a): pass
    def do_POST(s):
        n=int(s.headers.get('Content-Length',0)); b=json.loads(s.rfile.read(n) or b'{}'); op=s.path.split('/')[-1]; code=200; out=None
        with LOCK:
            k=b.get('k')
            if op=='get': out=STORE.get(k)
            elif op=='put': STORE[k]=b['v']
            elif op=='patch':
                if k not in STORE: code=404
                else: STORE[k]={**STORE[k], **b['f']}
            elif op=='create':
                if k in STORE: code=409
                else: STORE[k]=b['v']
            elif op=='cas':
                if (STORE.get(k) or {}).get('ver',0)!=b['ver']: code=409
                else: STORE[k]={**STORE[k], **b['f']}
            elif op=='list': out=[{'k':kk,'v':v} for kk,v in STORE.items() if kk.startswith(b['prefix'])]
            elif op=='del': STORE.pop(k,None)
            elif op=='reset': STORE.clear()
        body=json.dumps({'v':out}).encode(); s.send_response(code); s.send_header('Content-Type','application/json'); s.send_header('Content-Length',str(len(body))); s.end_headers(); s.wfile.write(body)
ThreadingHTTPServer(('127.0.0.1', int(sys.argv[1])), H).serve_forever()
