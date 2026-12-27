"""Exercises from courses, typed into the app in a real browser, with the answers they must give.
python tests/test_courses.py                          every file in tests/courses, at the same time
python tests/test_courses.py tests/courses/exams.txt  one file, with the Python and the answer of each line
Lines of a file:
  # text            a heading
  ---               a new empty worksheet
  x^2+1             typed key by key into a math line, then Enter (→ is the right arrow, ⏎ is Enter)
  paste: x^2+1      pasted into a math line
  code:             a Python code block, up to a line with only: end
  X => answer       the answer that X must give, as Python; without it only errors count
PICS=dir saves the plots."""
import functools,http.server,pathlib,sys,threading,re,os,base64
from playwright.sync_api import sync_playwright
HERE=pathlib.Path(__file__).resolve().parent
if len(sys.argv)<2:
    import subprocess
    jobs=[(f.stem,subprocess.Popen([sys.executable,__file__,str(f)],stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)) for f in sorted((HERE/'courses').glob('*.txt'))]; failed=0
    for name,job in jobs:
        out=job.communicate()[0]; failed+=job.returncode!=0; print(name+':',out.strip().split('\n')[-1])
        if job.returncode: print('\n'.join(b for b in out.split('\n>> ') if 'ERROR' in b or 'WRONG' in b or 'SLOW' in b or 'Traceback' in b))
    raise SystemExit(bool(failed))
R=str(pathlib.Path(__file__).resolve().parent.parent)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory=R)); threading.Thread(target=srv.serve_forever,daemon=True).start()
lines=pathlib.Path(sys.argv[1]).read_text().split('\n'); squash=lambda s:re.sub(r'\s+','',s or '')
bad=n=0
with sync_playwright() as p:
    b=p.chromium.launch(channel='chrome'); g=b.new_context(viewport={'width':1300,'height':900}).new_page(); g.set_default_timeout(8000); g.on('pageerror',lambda e:print('   PAGE ERROR',e))
    g.goto(f'http://127.0.0.1:{srv.server_port}/'); g.wait_for_selector('math-field')
    g.evaluate("""() => { const W = Worker.prototype.postMessage; window.SENT = null; Worker.prototype.postMessage = function (m, ...r) { if (m.type === 'run') window.SENT = m.code; return W.call(this, m, ...r) } }""")
    def idle(): g.wait_for_timeout(120); g.wait_for_function("document.querySelector('#status').className === 'ready' && !document.querySelector('.running')",timeout=90000); g.wait_for_timeout(80)
    def add(kind): g.evaluate("document.querySelector('#scroll').scrollTop = 1e9"); x=g.locator('.block').last.bounding_box(); g.mouse.click(600,min(x['y']+x['height']+12,860)); g.wait_for_timeout(120); g.click(f'#ribbon [data-mode={kind}]'); g.wait_for_timeout(150)
    idle(); i=0
    while i<len(lines):
        l=lines[i].rstrip(); i+=1
        if not l.strip(): continue
        if l.startswith('#'): print('\n'+l); continue
        if l.strip()=='---': g.click('#tabs > button'); g.wait_for_timeout(300); continue
        want=None; g.evaluate("window.SENT = null")
        if l.strip()=='code:':
            src=[]
            while i<len(lines) and lines[i].strip()!='end': src.append(lines[i]); i+=1
            i+=1; add('code'); g.evaluate("s => document.querySelector('.block.on .CodeMirror').CodeMirror.setValue(s)",'\n'.join(src)); g.locator('.block.on .CodeMirror').click(); g.keyboard.press('Shift+Enter'); shown='code: '+src[0]+' …'
        else:
            if ' => ' in l: l,want=l.rsplit(' => ',1)
            shown=l; add('math'); g.wait_for_timeout(60)
            if l.startswith('paste:'): g.evaluate("t => { const d = new DataTransfer(); d.setData('text/plain', t); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, composed: true, cancelable: true })); }",l[6:].strip()); g.wait_for_timeout(260)
            else:
                for j,part in enumerate(l.split('→')):
                    if j: g.keyboard.press('ArrowRight')
                    [(g.keyboard.press('Enter') if q else None, g.keyboard.type(w)) for q,w in enumerate(part.split('⏎'))]
            if os.environ.get('TEX'): print('   tex:',g.evaluate("(document.querySelector('.block.on math-field')||document.activeElement).value"))
            g.keyboard.press('Shift+Enter')
        n+=1
        try: idle()
        except Exception: print('>>',shown,'\n   SLOW: more than 90 s'); bad+=1; g.click('#stop') if g.locator('#stop').count() else None; continue
        outs=g.evaluate("""() => { const bs = [...document.querySelectorAll('.block')].filter(b => b.querySelector('.out')); const b = bs.at(-1); return b ? [...b.querySelectorAll('.out')].map(o => o.classList.contains('err') ? ['ERROR', o.innerText] : o.querySelector('img') ? ['PLOT', o.querySelector('img').src] : ['', o.dataset.text || (o.querySelector('annotation')||{}).textContent || o.innerText]) : [] }""")
        got=''
        try:
            last=g.locator('.block:has(.out) .out').last; last.scroll_into_view_if_needed(); last.click(); got=g.evaluate("(() => { const d = new DataTransfer(), e = new ClipboardEvent('copy', { clipboardData: d, bubbles: true, cancelable: true }); document.activeElement.dispatchEvent(e); document.dispatchEvent(e); return d.getData('text/plain') })()"); 
        except Exception as e: got=''
        print('>>',shown)
        sent=g.evaluate("window.SENT")
        if not shown.startswith('code:'): print('   python:',(sent or '(did not run)').strip()[:300].replace('\n',' ; '))
        for k,(kind,t) in enumerate(outs):
            if kind=='ERROR': bad+=1; print('   ERROR:',t.strip()[:300].replace('\n',' | '))
            elif kind=='PLOT':
                print('   PLOT')
                if os.environ.get('PICS'): os.makedirs(os.environ['PICS'],exist_ok=True); pathlib.Path(os.environ['PICS'],f'{n}.png').write_bytes(base64.b64decode(t.split(',',1)[1])) if t.startswith('data:') else None
            elif k==len(outs)-1 and got: print('   answer:',got.strip()[:700])
            else: print('   shown:',squash(t)[:300])
        if want is not None:
            ok=squash(want)==squash(got); bad+=not ok; print('   OK' if ok else f'   WRONG, expected {want}')
    b.close()
print(f'\n{n} lines, {bad} problems')
raise SystemExit(bool(bad))
