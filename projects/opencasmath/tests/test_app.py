"""End-to-end test in real Chrome (needs internet for Pyodide).
pip install playwright sympy numpy pandas matplotlib
python tests/test_app.py            all parts, in parallel
python tests/test_app.py typing     one part: typing, actions, text, tables, session, document, functions, programs, commands, copy, units, mixed, variables, notebook, plots, space or sizes"""
import time, re, functools, http.server, os, pathlib, subprocess, sys, tempfile, threading
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
TMP = pathlib.Path(tempfile.mkdtemp())
SHOTS = pathlib.Path(os.environ.get('SHOTS', TMP))
PARTS = ['equations', 'typing', 'actions', 'text', 'tables', 'session', 'document', 'functions', 'typeall', 'programs', 'commands', 'copy', 'units', 'mixed', 'variables', 'notebook', 'plots', 'space', 'sizes', 'more']
if len(sys.argv) < 2:
    jobs = [(n, subprocess.Popen([sys.executable, __file__, n], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)) for n in PARTS]
    for n, j in jobs: print(f'--- {n}\n{j.communicate()[0]}')
    raise SystemExit(any(j.returncode for _, j in jobs))
PART = sys.argv[1]

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
failed = []
def check(name, ok, detail=''):
    print(('ok    ' if ok else 'FAIL  ') + name + ('' if ok else f'\n      {detail}'))
    if not ok: failed.append(name)

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome')
    page = browser.new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True).new_page()
    page.set_default_timeout(6000)
    page.on('pageerror', lambda e: check('no page errors', False, e))
    page.on('console', lambda m: print('  console:', m.text[:300]) if m.type == 'error' else None)
    page.goto(f'http://127.0.0.1:{srv.server_port}/')

    def idle(t=90000):
        page.wait_for_timeout(250)
        page.wait_for_function("document.querySelector('#status').className === 'ready' && !document.querySelector('.running')", timeout=t)
        page.wait_for_timeout(250)
    def last(sel='.block:has(.out)'):  # python + output of the last computed block
        return page.evaluate("s => { const b = [...document.querySelectorAll(s)].at(-1); return b ? b.querySelector('.outs').innerText.replace(/[\\s\\u200b]+/g, '') : null }", sel)
    def code(): page.wait_for_timeout(200); return page.evaluate("document.querySelector('#codeview .CodeMirror').CodeMirror.getValue()")
    def typed(keys, shot=None):
        page.keyboard.type(keys, delay=12); page.keyboard.press('Enter'); idle(); return code()
    def add(kind):  # a new line of this kind at the end
        page.evaluate("document.querySelector('#scroll').scrollTop = 1e9"); box = page.locator('.block').last.bounding_box(); page.mouse.click(700, min(box['y'] + box['height'] + 12, 678)); page.wait_for_timeout(120)
        page.get_by_role('button', name='Insert 3 × 3 table').click() if kind == 'table' else page.click(f'#ribbon [data-mode={kind}]'); page.wait_for_timeout(120)
    def new_tab(): page.click('#tabs > button'); page.wait_for_timeout(400)
    def reopen(path):
        page.evaluate("document.querySelectorAll('.block').forEach(b => b.dataset.old = 1)")
        with page.expect_file_chooser() as fc: page.click('[data-do=open]')
        fc.value.set_files(str(path)); page.wait_for_function("document.querySelector('.block') && !document.querySelector('.block[data-old]') || /could not be opened/.test(document.querySelector('#toast').textContent)"); page.wait_for_timeout(500)
    def round_trip():
        src = code(); f = TMP / 'rt.py'; f.write_text(src); reopen(f); check('round trip', code() == src, 'differs'); page.locator('.tab.on .x').click()
    def action(name, exact=True): page.locator('#actions').get_by_role('button', name=name, exact=exact).first.click(); idle()

    page.wait_for_selector('math-field'); check('opens empty, ready to type', page.locator('.block').count() == 1 and page.locator('.out').count() == 0 and page.locator('.tab').count() == 1 and page.locator('#scroll').inner_text().strip(' \u200b\n') == '')
    check('Python starts hidden', page.locator('#codeview').is_hidden()); page.click('#pytoggle'); check('Python window is 180 high', page.locator('#bottom').bounding_box()['height'] == 180)
    if PART == 'typeall':  # every function can be typed key by key
        names = page.evaluate('''import('/js/functions.js').then(async m => { window.T = await import('/js/translate.js'); return m.FUNCTIONS.filter(f => f.name.length > 1).map(f =>
          f.example && !/\\/(\\w+(\\([^)]*\\))?|\\([^()]*\\))[-+*]|\\^\\w*[a-z]\\w*[-+*]/.test(f.example) ? [f.example, T.translate(f.example.replace(/_/g, '\\\\_')).expr] : [f.name + '(q)', null]) })''')
        names += [('int x^2 dx', 'integrate(x**2, x)'), ('int(x^2,x)', 'integrate(x**2, x)'), ('sqrt(2)+1', 'sqrt(2) + 1'), ('sqrt(sqrt(2)+1)+3', 'sqrt(sqrt(2) + 1) + 3'), ('intensity', 'intensity'), ('since', 'since'), ('maxval', 'maxval'), ('alphabet', 'alphabet'), ('rest', 'rest'),
                  ('sinx', 'sin(x)'), ('2sin(x)cos(x)', '2*sin(x)*cos(x)'), ('sum(k^2,k=1..5)', 'summation(k**2, (k, 1, 5))'), ('f(1/x,2)', "Function('f')(1/x, 2)"), ('x_1+x_2', 'x_1 + x_2')]
        wrong = []; page.locator('math-field').click(); page.wait_for_timeout(300)
        for keys, want in names:
            page.evaluate("(f => { f.value = ''; f.focus() })(document.querySelector('math-field'))"); page.keyboard.type(keys)
            got = page.evaluate("(() => { try { return T.translate(document.querySelector('math-field').value).expr } catch (e) { return '!' + e.message } })()")
            if want and got != want or not want and (keys[:-3].lower() not in got.lower() or got.startswith('!')) and 'needs' not in got: wrong.append((keys, got, want))
        check(f'typing all {len(names)} functions', len(names) > 800 and not wrong, wrong[:8]); browser.close(); print(); raise SystemExit(bool(failed))
    reopen(ROOT / 'examples' / 'example.py'); check('a file takes the place of an empty sheet', page.locator('.tab').count() == 1); page.click('#runall'); page.wait_for_timeout(300)
    idle(); check('example runs', page.locator('.out').count() >= 9 and not page.locator('.out.err').count(), page.locator('.out').count())

    if PART == 'typing':
        new_tab()
        page.wait_for_timeout(150); tall = page.evaluate("(() => { const f = document.querySelector('.block.on math-field'), a = getComputedStyle(f.shadowRoot.querySelector('.ML__caret'), '::after'); return parseFloat(a.height) / parseFloat(a.fontSize) })()"); check('math caret is as tall as the letters', tall > 1.15, tall)
        c = typed('a:=5'); check('assignment', 'a = Integer(5)' in c, c[-200:])
        c = typed('a/2'); check('exact fraction', last() == '25r1' and 'r1 = a/2' in c, (last(), c[-200:]))
        c = typed('int x^2'); check('missing dx is explained', 'dx' in (last() or ''), last())
        page.locator('.block.on math-field').press('ArrowUp'); page.wait_for_timeout(100)
        page.locator('.block.on math-field').evaluate("f => f.executeCommand('moveToMathfieldEnd')")
        c = typed(' dx'); check('fix and re-run integral', 'integrate(x**2, x)' in c, c[-300:])
        page.locator('.block').last.locator('math-field').click()
        for keys, want in [('sin(x)^2+cos(x)^2', 'sin(x)**2 + cos(x)**2'), ('solve(x^2-4,x)', 'solve(x**2 - 4, x)'), ('sqrt(x', 'sqrt(x)'), ('e^x', 'exp(x)'), ('pi/4', 'pi/4'),
                           ('rate:=3', 'rate = Integer(3)'), ('2rate', '2*rate'), ('factor(x^2-1)', 'factor(x**2 - 1)'), ('f(x):=x^2+a', 'f = Lambda(x, x**2 + a)'), ('f(3)', '= f(3)'),
                           ("y''+y=0", "Eq(diff(Function('y')(x), x, 2) + Function('y')(x), 0)"), ('print', 'print_'), ('integrate(x,x)', '= integrate(x, x)'), ('x<=3', 'x <= 3'), ('width', 'width'), ('alpha+1', 'alpha + 1'), ('x_1+x_2', 'x_1 + x_2'), ('[1,2,3]', '[1, 2, 3]')]:
            c = typed(keys); tail = '\n'.join(c.split('\n')[-14:]); check(f'type {keys}', want in tail and not page.locator('.block').nth(-2).locator('.err').count(), tail + '\n' + str(page.locator('.block').nth(-2).inner_text()))
        ime = page.context.new_cdp_session(page)
        for base, commit, want in [('x', '^2', 'x**2 + 1'), ('x', 'â', 'x**a + 1'), ('x_1', '^2', 'x_1**2 + 1'), ('x', '^', 'x**1 + 1')]:  # ^ as a dead key
            page.keyboard.type(base); page.wait_for_timeout(100)
            ime.send('Input.dispatchKeyEvent', {'type': 'rawKeyDown', 'key': 'Dead', 'code': 'BracketRight', 'windowsVirtualKeyCode': 229}); ime.send('Input.imeSetComposition', {'text': '^', 'selectionStart': 1, 'selectionEnd': 1}); page.wait_for_timeout(100)
            up = page.evaluate("document.querySelector('.block.on math-field').value"); ime.send('Input.insertText', {'text': commit}); ime.send('Input.dispatchKeyEvent', {'type': 'keyUp', 'key': 'Dead', 'code': 'BracketRight'}); page.wait_for_timeout(100)
            if commit == '^': page.keyboard.type('1')
            if commit == 'â': page.keyboard.press('ArrowRight')
            c = typed('+1'); check(f'dead key {base} {commit}', '^{' in up and want in c.split('@math@')[-1], (up, c[-120:]))
        page.screenshot(path=SHOTS / 'typed.png'); round_trip()

    if PART == 'actions':
        new_tab()
        def press(title, keys, code_want, want=None):
            page.locator(f'#left button[title^="{title}"]').first.click(); page.wait_for_timeout(100)
            for k, t in enumerate(keys):
                if k: page.keyboard.press('Tab')
                page.keyboard.type(t, delay=12)
            page.keyboard.press('Enter'); idle(); c = code().split('@math@')[-1]; check(f'{title}: {keys}', code_want in c and not page.locator('.out.err').count() and (want is None or last().startswith(want)), (last(), c[-200:]))
        press('Gradient', ['x^2*y'], 'nabla(x**2*y)'); press('Double integral without', ['x*y'], 'integrate(x*y, x, y)'); press('Double integral with limits', ['0', '1', '0', '2', 'x*y'], 'integrate(integrate(x*y, (x, 0, 2)), (y, 0, 1))', '1')
        press('Triple integral without', ['x*y*z'], 'integrate(x*y*z, x, y, z)'); press('Triple integral with limits', ['0', '1', '0', '2', '0', '2', 'x*y*z'], '(x, 0, 2)), (y, 0, 2)), (z, 0, 1))', '2')
        press('Second derivative', ['x', 'x^2'], 'diff(x**2, x, 2)', '2'); press('Derivative of order n', ['3', 'x', '3', 'x^3'], 'diff(x**3, x, 3)', '6'); press('Derivative of order n', ['n', 'x', 'n', 'sin(x)'], 'nth_derivative(sin(x), x, n)', 'sin'); press('First derivative of', ['f', 't'], "diff(Function('f')(t), t)"); press('Derivative of order n of', ['f', '4', 'x'], "diff(Function('f')(x), x, 4)"); typed('g(x):=x^5'); press('Derivative of order n of', ['g', '3', 'x'], 'diff(g(x), x, 3)', '60'); press('Derivative of order n of', ['g', 'n', 'x'], 'nth_derivative(g(x), x, n)'); typed('g^(2)(1)'); check('typed f^(2)(1)', last().startswith('20'), (last(), code()[-120:]))
        press('Second partial', ['y', 'x*y^2'], 'diff(x*y**2, y, 2)', '2x'); press('Mixed second', ['x', 'y', 'x*y'], 'diff(x*y, x, y)', '1')
        colors = lambda title: page.evaluate("""t => [...document.querySelector(`#left button[title="${t}"]`).querySelectorAll('.ML__mathit')].map(x => x.textContent + ' ' + getComputedStyle(x).color)""", title)
        c = colors('Definite integral'); check('names on the buttons are pink, f is green, d is black', sorted(c) == ['a rgb(216, 27, 132)', 'b rgb(216, 27, 132)', 'd rgb(17, 17, 17)', 'f rgb(11, 107, 46)', 'x rgb(216, 27, 132)'], c)
        typed('nabla*<x^2,y,z>'); check('nabla times a vector is the divergence', last().startswith('2x+2'), last()); typed('nabla(x)'); check('nabla', 'nabla(x)' in code())
        glow = lambda: page.evaluate("getComputedStyle(document.activeElement.shadowRoot.querySelector('.ML__latex')).backgroundColor")
        mode = lambda m: (page.click(f'#ribbon [data-mode={m}]'), page.wait_for_timeout(250)); page.keyboard.type('a'); page.wait_for_timeout(150); blue = glow(); mode('mathtext'); gray = glow(); mode('math'); check('math text is gray, math is blue', (blue, gray, glow()) == ('rgb(226, 236, 255)', 'rgb(230, 231, 234)', 'rgb(226, 236, 255)'), (blue, gray))
        new_tab()
        page.click('button[title="Definite integral"]'); page.keyboard.type('0'); page.keyboard.press('Tab'); page.keyboard.type('1'); page.keyboard.press('Tab'); c = typed('x^2')
        check('palette integral', 'integrate(x**2, (x, 0, 1))' in c and last() == '31r1', (last(), c[-250:]))
        page.click('button[title="Fraction  ( / )"]'); page.keyboard.type('x+1'); page.keyboard.press('Tab'); c = typed('x-1'); check('palette fraction', '(x + 1)/(x - 1)' in c, c[-200:])
        page.keyboard.type('x'); page.click('button[title="Power  ( ^ )"]'); c = typed('3'); check('palette power applies to what is before', 'x**3' in c, c[-200:])

        new_tab()
        typed('x^2-2=0'); page.locator('.block.math').first.locator('math-field').click(); page.wait_for_timeout(200)
        page.screenshot(path=SHOTS / 'panel.png')
        action('Solve'); check('action: solve', 'r2 = solve(r1, x)' in code() and '2' in last(), code()[-300:])
        action('Decimal'); check('action: decimals', '1.414213562' in last(), last())
        action('−'); check('action: fewer digits', '1.41421356]' in last(), last()); check('digits in python', 'approx(r2, 9)' in code())
        action('Normal'); check('action: exact', '1.4' not in last(), last())
        action('Scientific'); check('format: scientific', '1.41421⋅10' in last().replace('·', '⋅'), last()); check('scientific in python', "number_format(r2, 'scientific', 6)" in code() and 'digits=6 format=scientific' in code())
        action('Currency'); check('format: currency', '$1.41' in last(), last()); check('currency in python', "number_format(r2, 'USD')" in code())
        page.get_by_label('Currency', exact=True).and_(page.locator('select')).select_option('EUR'); idle(); check('format: another currency', '€1.41' in last(), last())
        f = TMP / 'money.py'; f.write_text(code()); ran = subprocess.run([sys.executable, f], capture_output=True, text=True, encoding='utf-8', env={**os.environ, 'PYTHONIOENCODING': 'utf-8'}); check('the saved file shows money too', '€1.41' in ran.stdout, ran.stdout + ran.stderr)
        src = code(); reopen(f); check('the format is kept in the file', code() == src and 'format=EUR' in src); page.locator('.tab.on .x').click(); page.wait_for_timeout(300); page.locator('.block.math').nth(1).locator('math-field').click(); page.wait_for_timeout(200)
        action('Normal'); check('format: back to normal', '€' not in last() and 'format=' not in code(), last())
        action('[1]'); check('action: pick a root', 'r3 = r2[1]' in code(), code()[-200:])
        page.locator('.block').last.locator('math-field').click()
        add('math')
        typed('x^3+x'); page.keyboard.press('ArrowUp'); page.wait_for_timeout(200)
        action('Differentiate'); check('action: differentiate', 'diff(r4, x)' in code(), code()[-300:])
        page.locator('.block.on math-field').count(); action('Evaluate'); check('action: evaluate at', '.subs(x, 0)' in code(), code()[-300:])

        def fresh(keys): new_tab(); typed(keys); page.keyboard.press('ArrowUp'); page.wait_for_timeout(200)
        def result(name, want, button): action(button); check(name, want in last() and not page.locator('.out.err').count(), last())
        fresh('x^2+y'); result('action: series', 'x2', 'Series'); page.locator('math-field').first.click(); page.wait_for_timeout(150); action('Plot'); check('action: surface plot', page.locator('.out :is(img, canvas)').count() == 1)
        fresh("y''+y=0"); result('action: solve ODE', 'C', 'Solve for y(x)')
        fresh('[x+y=3,x-y=1]'); result('action: solve system', '2', 'Solve for x, y')
        new_tab(); page.get_by_role('button', name='Insert 2 × 2 matrix').click()
        for k in '213': page.keyboard.type(k); page.keyboard.press('Tab')
        typed('4'); page.locator('math-field').first.click(); page.wait_for_timeout(150)
        for button, want in [('Determinant', '5'), ('Inverse', '54'), ('Eigenvalues', '1'), ('Transpose', '2'), ('Row reduce', '1')]:
            page.locator('math-field').first.click(); page.wait_for_timeout(100); action(button)
            check('matrix: ' + button, not page.locator('.out.err').count() and page.locator('.block.on .out').count() == 1, page.locator('.outs').all_inner_texts())
        page.screenshot(path=SHOTS / 'matrix.png'); round_trip()
        new_tab(); page.keyboard.type('v:='); page.get_by_label('Rows', exact=True).fill('3'); page.get_by_label('Columns', exact=True).fill('1'); page.keyboard.press('Enter'); page.wait_for_timeout(150)
        for k in '78': page.keyboard.type(k); page.keyboard.press('Tab')
        c = typed('9'); check('vector of a chosen size goes at the caret', 'v = Matrix([[7], [8], [9]])' in c, c[-200:])
        page.get_by_label('Rows', exact=True).fill('2'); page.get_by_label('Columns', exact=True).fill('4'); page.get_by_role('button', name='Insert 2 × 4 matrix').click(); page.wait_for_timeout(150)
        for k in '1234567': page.keyboard.type(k); page.keyboard.press('Tab')
        c = typed('8'); check('2 × 4 matrix', 'Matrix([[1, 2, 3, 4], [5, 6, 7, 8]])' in c, c[-200:]); page.screenshot(path=SHOTS / 'vector.png')
        new_tab(); check('no scrolling into empty space', page.evaluate("(s => s.scrollHeight <= s.clientHeight)(document.querySelector('#scroll'))"))

    if PART == 'actions':  # products of vectors and matrices
        new_tab()
        for t in ['u:=<1,2,3>', 'v:=<4,5,6>', 'A:=Matrix([[1,2],[3,4]])', 'B:=Matrix([[0,1],[1,I]])', 'w:=<x,I,1>']: typed(t)
        def use(name, a, b=None):  # from the left palette
            if a and name not in ('Inner', 'Length'): page.keyboard.type(a)
            page.locator(f'#left button[title^="{name}"]').click(); page.wait_for_timeout(80); page.keyboard.type(a if name in ('Inner', 'Length') else b)
            if name == 'Inner': page.keyboard.press('Tab'); page.keyboard.type(b)
            page.keyboard.press('Enter'); idle(); return re.sub(r'r\d+$', '', last())
        for name, a, b, want in [('Dot', 'u', 'v', '32'), ('Cross', 'u', 'v', '−36−3'), ('Inner', 'u', 'v', '32'), ('Inner', 'A', 'B', '5−4I'), ('Inner', 'w', 'w', 'x2+2'), ('Outer', 'u', 'v', '48125101561218'), ('Length', 'v', None, '√77'), ('Matrix product', 'A', 'B', '241+2I3+4I'), ('Outer', 'A', 'B', None), ('Dot', 'A', 'B', '241+2I3+4I')]:
            got = use(name, a, b); check(f'{name}: {a}, {b}', not page.locator('.out.err').count() and (want is None or sorted(want[:12]) == sorted(got[:12]) or want in got), got)
        def two(rows, cols, a, sign, b):  # two matrices from the palette with a sign put between them afterwards
            page.get_by_label('Rows', exact=True).fill(str(rows)); page.get_by_label('Columns', exact=True).fill(str(cols)); make = page.locator('#left button', has_text=re.compile('^Insert .* (matrix|vector)$'))
            for part in (a, b):
                make.click(); page.wait_for_timeout(120)
                for k, x in enumerate(part): page.keyboard.type(str(x)); page.keyboard.press('Tab' if k < len(part) - 1 else 'ArrowRight')
                page.wait_for_timeout(50)
            f = page.locator('.block.on math-field'); f.evaluate("f => { for (let p = 0; p <= f.lastOffset; p++) { f.position = p; if (/end\\{bmatrix\\}$/.test(f.getValue(0, p, 'latex').trim())) break; } }")
            page.locator(f'#left button[title^="{sign}"]').click(); page.wait_for_timeout(80); v = f.evaluate('f => f.value'); page.keyboard.press('Enter'); idle(); return re.sub(r'r\d+$', '', re.sub('[⎡⎢⎣⎤⎥⎦]', '', last())), v
        for rows, cols, a, sign, b, want in [(3, 1, (1, 2, 3), 'Cross', (4, 5, 6), '−36−3'), (1, 3, (1, 2, 3), 'Cross', (4, 5, 6), '−36−3'), (3, 1, (1, 2, 3), 'Dot', (4, 5, 6), '32'), (1, 3, (1, 2, 3), 'Dot', (4, 5, 6), '32'), (3, 1, (1, 2, 3), 'Outer', (4, 5, 6), '48125101561218'), (2, 2, (1, 2, 3, 4), 'Matrix product', (0, 1, 1, 0), '2413')]:
            got, v = two(rows, cols, a, sign, b); check(f'{sign} put between two {rows} × {cols}', got.strip('[]') == want and 'placeholder' not in v, (got, v))
        make = page.locator('#left button', has_text=re.compile('^Insert .* (matrix|vector)$')); page.get_by_label('Rows', exact=True).fill('3'); page.get_by_label('Columns', exact=True).fill('1')
        make.click(); page.wait_for_timeout(120); page.keyboard.type('1'); page.keyboard.press('Tab'); page.keyboard.type('0'); page.keyboard.press('Tab'); page.keyboard.type('0'); page.locator('#left button[title^="Cross"]').click(); page.wait_for_timeout(80)
        make.click(); page.wait_for_timeout(120); page.keyboard.type('0'); page.keyboard.press('Tab'); page.keyboard.type('1'); page.keyboard.press('Tab'); page.keyboard.type('0'); page.keyboard.press('Enter'); idle(); check('matrix, sign, matrix without leaving the last cell', re.sub(r'[^0-9]', '', re.sub(r'r\d+$', '', last())) == '001', last())
        for t, want in [('u*v', '32'), ('u.v', '32'), ('2*u*v+1', '65'), ('dot(u,v)', '32'), ('cross(u,v)', '−36−3'), ('inner(u,v)', '32'), ('outer(u,v)', '48125101561218'), ('norm(cross(u,v))', '3√6'), ('CrossProduct(u,v)', '−36−3')]:
            typed(t); got = last(); check(f'typed {t}', want in got or sorted(want) == sorted(re.sub(r'r\d+$', '', got)), got)
        page.keyboard.type('for u in range(2,4):'); page.keyboard.press('Enter'); page.keyboard.type('u*v'); page.keyboard.press('Enter'); page.keyboard.press('Enter'); idle(); check('a vector name used again in a loop', '81012121518' in re.sub(r'\D', '', last()) and not page.locator('.out.err').count(), last())
        page.screenshot(path=SHOTS / 'products.png'); f = TMP / 'prod.py'; f.write_text(code()); r = subprocess.run([sys.executable, f.name], cwd=TMP, capture_output=True, text=True); check('products run in ordinary Python', r.returncode == 0, r.stderr[-400:]); round_trip()
        new_tab(); typed('p:=<1,2>'); typed('q:=<3,4>'); page.keyboard.type('p'); page.locator('#left button[title^="Cross"]').click(); page.wait_for_timeout(80); typed('q'); check('a cross product in the plane is explained', '3numbers' in last(), last())

    if PART == 'text':
        new_tab()  # text
        page.keyboard.type('"'); page.wait_for_timeout(200); page.keyboard.type('Plain ')
        page.click('[data-fmt=bold]'); page.keyboard.type('bold'); page.click('[data-fmt=bold]'); page.keyboard.type(' 2*3 snake_case'); page.keyboard.press('Enter'); page.keyboard.type('second line')
        c = code(); check('text to markdown', '# Plain **bold** 2\\*3 snake_case\n# second line' in c, c[-200:])
        page.keyboard.press('Shift+Home'); page.select_option('#size', '24'); c = code(); check('font size', '# <span style="font-size:24px">second line</span>' in c, c[-200:])
        page.select_option('#style', 'h2'); c = code(); check('heading', '# ## <span' in c, c[-200:])
        page.keyboard.press('End'); page.keyboard.press('F5'); page.keyboard.type('x^2'); page.keyboard.press('Escape')
        for late in range(20):  # a busy computer can take a few seconds to give the formula the keys
            page.wait_for_timeout(300); c = code()
            if '$$x^2$$' in c: break
        print('formula after', .3 * (late + 1), 's'); check('inline math', '$$x^2$$' in c, c[-200:])
        page.keyboard.press('Shift+Enter')  # new math line below
        page.wait_for_timeout(200); add('code'); page.keyboard.type('def g(n):\nreturn n**2\n'); page.keyboard.press('Shift+Tab'); page.keyboard.type('for k in range(3):\nprint("k is", k)\n'); page.keyboard.press('Shift+Tab'); page.keyboard.type('g(4)'); page.keyboard.press('Shift+Enter'); idle()
        check('function and loop output', last() == 'kis0kis1kis216', last())
        c = typed('g(5)+1'); check('math uses a Python function', last().startswith('26'), last())
        add('code'); page.keyboard.type('u = 1\nundefined_name'); page.keyboard.press('Shift+Enter'); idle(); check('errors name the line', 'line2' in last() and page.locator('.out.err').count() == 1, last())
        color = page.evaluate("getComputedStyle(document.querySelector('.out.txt')).color"); check('outputs are blue', color == 'rgb(10, 47, 224)', color)
        page.screenshot(path=SHOTS / 'text.png'); round_trip()

        new_tab(); add('text')  # formatting, by keys and by the header
        md = lambda: code().split('# @text@\n')[-1].strip()
        for key, a, z in [('ControlOrMeta+b', '**', '**'), ('ControlOrMeta+i', '_', '_'), ('ControlOrMeta+u', '<u>', '</u>'), ('ControlOrMeta+Shift+x', '~~', '~~')]:
            page.keyboard.type('a '); page.keyboard.press(key); page.keyboard.type('word'); page.wait_for_timeout(50); on = page.locator('#fmt [aria-pressed=true]').count(); page.keyboard.press(key); page.keyboard.type(' b'); got = md()
            check(f'{key} while typing', got == f'# a {a}word{z} b' and on == 1, (got, on)); page.keyboard.press('ControlOrMeta+a'); page.keyboard.press('Backspace'); page.wait_for_timeout(100)
            if page.locator('.block.on .text').count() == 0: add('text')
        def pick(kind, name): page.click(f'[data-color={kind}]'); page.locator('#colors').get_by_role('button', name=name, exact=True).click(); page.wait_for_timeout(100)
        def word(n=5):
            page.keyboard.press('End')
            for _ in range(n): page.keyboard.press('Shift+ArrowLeft')
        page.keyboard.type('one ~~ two three'); word(); pick('foreColor', 'Red'); check('text color', md() == '# one \\~\\~ two <span style="color:#d32f2f">three</span>', md())
        word(); pick('hiliteColor', 'Yellow'); c = md(); check('highlight on top of it', 'color:#d32f2f' in c and 'background-color:#fff176' in c and c.count('three') == 1, c)
        page.select_option('#size', '24'); c = md(); check('size keeps the colors', all(x in c for x in ('font-size:24px', ';color:#d32f2f' if ';color' in c else 'color:#d32f2f', 'background-color:#fff176')), c)
        page.keyboard.press('ControlOrMeta+b'); page.click('[data-fmt=strikeThrough]'); c = md(); check('all at once', '**' in c and '~~' in c.replace('\\~', '') and 'color:#d32f2f' in c, c); page.click('[data-color=foreColor]'); page.screenshot(path=SHOTS / 'format.png'); page.keyboard.press('Escape'); check('Escape closes the colors', page.locator('#colors').is_hidden())
        src = code(); look = "[...document.querySelectorAll('.tab.on, .text')].filter(x => x.matches('.text')).map(t => { const w = document.createTreeWalker(t, 4), o = []; while (w.nextNode()) { const s = getComputedStyle(w.currentNode.parentElement); o.push([w.currentNode.data, s.color, s.fontSize, s.fontWeight]); } return o; })"
        before = page.evaluate(look); f = TMP / 'fmt.py'; f.write_text(src); reopen(f); check('looks the same after opening again', code() == src and page.evaluate(look) == before, (before, page.evaluate(look))); page.locator('.tab.on .x').click(); page.wait_for_timeout(200)
        page.locator('.text').last.click(); word(); pick('foreColor', 'Automatic'); pick('hiliteColor', 'No highlight'); c = md(); check('colors can be removed', 'color' not in c and 'three' in c, c)
        page.keyboard.press('ControlOrMeta+a'); page.keyboard.press('Backspace'); page.wait_for_timeout(100)
        if page.locator('.block.on .text').count() == 0: add('text')
        page.keyboard.type('snake_case word'); page.keyboard.press('Home'); page.keyboard.press('Shift+End'); page.keyboard.press('ControlOrMeta+i'); check('italic with an underscore', md() == '# <i>snake_case word</i>', md())
        word(2); page.keyboard.press('ControlOrMeta+b'); page.keyboard.press('End'); page.keyboard.press('ControlOrMeta+b'); page.keyboard.press('ControlOrMeta+i'); page.keyboard.type('x'); round_trip()
        page.click('#ribbon [data-mode=math]'); page.wait_for_timeout(100); check('off outside text', page.locator('[data-color=foreColor]').is_disabled())

    if PART == 'tables':
        new_tab()  # tables
        csv = TMP / 'data.csv'; csv.write_text('a,b,c,d,e\n' + '\n'.join(','.join(str(r * 10 + k) for k in range(5)) for r in range(300)))
        with page.expect_file_chooser() as fc: (page.locator('#files > summary').click() if not page.evaluate("document.querySelector('#files').open") else None, page.click('#flist button:has-text("Upload")'))
        fc.value.set_files(str(csv)); idle()
        check('csv table shown', page.locator('table.data tbody tr').count() == 200 and 'of 300 rows' in page.locator('.table').inner_text())
        page.locator('td[data-r="3"][data-c="4"]').click(); check('cell reference', 'T[3, 4] = 34' in page.locator('.ref').inner_text(), page.locator('.ref').inner_text())
        page.screenshot(path=SHOTS / 'table.png')
        add('math'); page.wait_for_timeout(200); c = typed('T[3,4]'); check('T[3, 4] in math', last() == '34r1' and 'r1 = T[3, 4]' in c, (last(), c[-200:]))
        c = typed('T[3,4]:=x'); c = typed('T[3,4]+1'); check('assign a cell', last().startswith('x+1'), last())
        add('table'); idle(); page.locator('.block').last.locator('tbody input').first.click(); page.keyboard.type('7'); page.keyboard.press('Enter'); page.keyboard.type('8'); page.wait_for_timeout(500); idle()
        check('typed table', '[7, None, None],\n    [8, None, None]' in code(), code()[-300:])
        add('code'); page.keyboard.type('import scipy.optimize\nround(scipy.optimize.brentq(lambda t: t**2-2, 0, 2), 6)'); page.keyboard.press('Shift+Enter'); idle(120000); check('scipy', last() == '1.414214', last())

        def upload(name, data):  # Tables, Upload CSV
            f = TMP / name; f.write_bytes(data); add('math')
            with page.expect_file_chooser() as fc: page.locator('#left').get_by_role('button', name='Upload CSV…').click()
            fc.value.set_files(str(f)); page.wait_for_timeout(400); idle(); return page.locator('.block.table').last.inner_text().split()
        got = upload('plain.csv', b'time,height\n0,2.5\n1,7\n'); check('a CSV becomes a table', all(x in got for x in ['time', 'height', '2.5', '7']), got)
        got = upload('dansk.csv', 'måned;beløb\njanuar;1,5\nmaj;2,25\n'.encode('cp1252')); check('Danish Excel CSV', all(x in got for x in ['måned', 'beløb', '1.5', '2.25']) and 'sep=";", decimal=",", encoding="cp1252"' in code(), (got, code()[-300:]))
        page.get_by_label('Table rows').fill('2'); page.get_by_label('Table columns').fill('4'); page.keyboard.press('Enter'); page.wait_for_timeout(200); idle(); check('table of a chosen size', page.locator('.block.on tbody tr').count() == 2 and page.locator('.block.on tbody input').count() == 8); page.keyboard.press('ControlOrMeta+z')
        page.get_by_label('Table rows').fill('3'); page.get_by_label('Table columns').fill('3')
        name = page.locator('.block.table').last.locator('.tname').inner_text().replace('=', '').split()[0]; add('math'); typed(f'{name}[1,1]*2'); check('numbers from it are numbers', last().startswith('4.5'), last()); page.screenshot(path=SHOTS / 'csv.png')
        add('table'); idle(); page.screenshot(path=SHOTS / 'newtable.png'); box = page.locator('.block.on').bounding_box(); check('a new table is in view, without an upload button', box['y'] + box['height'] <= page.locator('#bottom').bounding_box()['y'] + 1 and page.locator('#page, #actions').get_by_role('button', name='CSV').count() == 0); page.locator('.block.on tbody input').first.click(); page.keyboard.type('1'); page.keyboard.press('ControlOrMeta+z')

        # save, run with ordinary Python, open again
        page.locator('.tab.on button').first.dblclick(); page.keyboard.type('Round trip'); page.keyboard.press('Enter')
        with page.expect_download() as d: page.click('[data-do=save]')
        out = TMP / d.value.suggested_filename; d.value.save_as(out); before = out.read_text(); check('file name', out.name == 'Round trip.py', out.name)
        src = before.replace('import scipy.optimize\n', '').replace('round(scipy.optimize.brentq(lambda t: t**2-2, 0, 2), 6)', '')
        (TMP / 'plain.py').write_text(src); r = subprocess.run([sys.executable, 'plain.py'], cwd=TMP, capture_output=True, text=True); check('exported file runs in ordinary Python', r.returncode == 0 and 'x + 1' in r.stdout, r.stderr[-600:])
        reopen(out); check('reopen gives the same file', code() == before, 'differs')
        edited = TMP / 'edited.py'; edited.write_text('import os\n\n# @math@ label=1\n# $x+1$\nr1 = x + 2\npprint(r1)\n'); reopen(edited); c = code(); check('hand-edited Python is kept', 'r1 = x + 2' in c and '# @code@\nimport os' in c, c)

    if PART == 'session':
        other = page.context.new_page(); other.goto(page.url); other.wait_for_selector('math-field'); check('a new browser tab is empty', other.locator('.tab').count() == 1 and other.locator('.block').count() == 1)
        other.click('#pytoggle'); other.locator('math-field').click(); other.keyboard.type('q+1'); other.wait_for_timeout(700); keys = "new Promise(ok => { const r = indexedDB.open('opencadmath'); r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').getAllKeys(); q.onsuccess = () => { r.result.close(); ok(q.result.filter(k => k.startsWith('tab:state')).length) } } })"
        both = page.evaluate(keys); other.reload(); other.wait_for_timeout(700); kept = 'q + 1' in other.evaluate("document.querySelector('#codeview .CodeMirror').CodeMirror.getValue()"); other.close(); page.wait_for_timeout(10500)
        third = page.context.new_page(); third.goto(page.url); third.wait_for_timeout(2500); check('closing a tab forgets its work', both == 2 and kept and third.locator('.block').count() == 1 and page.evaluate(keys) == 1, (both, kept, page.evaluate(keys))); third.close()
        # reload: outputs stay, and earlier definitions are replayed before use
        round_trip(); new_tab(); typed('a:=5'); typed('a+2'); page.wait_for_timeout(900); n = page.locator('.out').count()
        page.reload(); page.wait_for_timeout(1500); check('worksheet survives reload', page.locator('.out').count() == n and n == 2, (n, page.locator('.out').count()))
        page.locator('.block').last.locator('math-field').click(); typed('a+1'); check('definitions replayed after reload', last().startswith('6r'), last())

        # sections, delete, undo
        new_tab(); add('section'); page.keyboard.type('Part'); page.keyboard.press('Enter'); page.keyboard.type('1+1'); page.keyboard.press('Enter'); idle()
        page.click('.fold'); check('section folds, and the line below stays', page.locator('.block.math:visible').count() == 1, page.locator('.block.math:visible').count()); page.click('.fold')
        k = page.locator('.block').count(); page.locator('.sect input').click(); page.keyboard.press('Shift+ArrowDown'); check('selection across lines', page.locator('.block.sel').count() == 2); page.keyboard.press('Delete'); page.wait_for_timeout(150); gone = page.locator('.sect').count() == 0; page.keyboard.press('ControlOrMeta+z'); page.wait_for_timeout(200); check('delete and undo', gone and page.locator('.sect').count() == 1 and page.locator('.sect input').input_value() == 'Part', (k, page.locator('.block').count(), page.locator('.sect input').count() and page.locator('.sect input').input_value()))

        def levels(): return page.evaluate("[...document.querySelectorAll('.block:not(.under)')].map(b => b.querySelectorAll('.frame').length + (b.querySelector('.sect') ? 's' : '')).join(' ')")
        new_tab(); page.keyboard.type('a:=1'); page.keyboard.press('Enter'); idle(); page.click('#ribbon [data-mode=section]'); page.keyboard.type('One'); page.keyboard.press('Enter'); page.keyboard.type('a+1'); page.keyboard.press('Enter'); idle()
        page.click('#ribbon [data-mode=section]'); page.keyboard.type('Two'); page.keyboard.press('Enter'); page.keyboard.type('a+2'); page.keyboard.press('Enter'); idle()
        check('a section inserted in a section goes inside it', levels() == '0 1s 1 2s 2 2 1 0', levels())
        page.click('#ribbon [data-mode=section]'); page.keyboard.type('Three'); page.keyboard.press('Enter'); page.keyboard.type('a+3'); page.keyboard.press('Enter'); idle()
        fonts = page.evaluate("[...document.querySelectorAll('.sect input')].map(i => { const c = getComputedStyle(i); return [parseFloat(c.fontSize), c.fontStyle + c.fontWeight] })"); check('inner titles are smaller and look different', fonts[0][0] > fonts[1][0] > fonts[2][0] and len({f[1] for f in fonts}) == 3, fonts)
        page.keyboard.press('ArrowDown'); page.keyboard.type('a+4'); page.keyboard.press('Enter'); idle(); check('there is a line below each section', levels() == '0 1s 1 2s 2 3s 3 2 2 1 0', levels())
        for _ in range(2): page.keyboard.press('ArrowDown'); page.wait_for_timeout(500)
        page.keyboard.type('a+5'); page.keyboard.press('Enter'); idle(); check('and again, to the outside', levels() == '0 1s 1 2s 2 3s 3 2 1 0 0', levels()); page.screenshot(path=SHOTS / 'sections.png')
        check('the end of a section is saved', '@ label=5 depth=0' in code(), code()[-200:]); round_trip()
        page.locator('.fold').nth(1).click(); check('folding hides only what is inside', levels() == '0 1s 1 1s 1 0 0', levels()); page.screenshot(path=SHOTS / 'folded.png'); page.locator('.fold').nth(1).click()
        numbers = lambda: page.locator('.number').all_inner_texts(); check('sections are numbered', numbers() == ['(1)', '(1.1)', '(1.1.1)'], numbers())
        size = page.evaluate('''[...document.querySelectorAll('.block:has(.sect)')].map(b => { const t = b.querySelector('.fold path').getBoundingClientRect(), n = b.querySelector('.sect input'), l = [...b.querySelectorAll('.frame')].at(-1).getBoundingClientRect(); return [t.height / parseFloat(getComputedStyle(n).fontSize), l.left + .5 - (t.left + t.width / 2), l.top - t.bottom] })''')
        check('the line starts in the middle under an even triangle and touches it', all(.9 < a < 1.3 and abs(b) < .1 and -5 <= c <= 0 for a, b, c in size), size)
        check('the line turns in only at the end', page.locator('.frame.last').count() == 3, page.locator('.frame.last').count())
        right = page.evaluate("[...document.querySelectorAll('.number, .out .label')].map(x => x.getBoundingClientRect().right - parseFloat(getComputedStyle(x).paddingRight))"); edge = page.evaluate("[document.querySelector('.fold path').getBoundingClientRect().left, document.querySelector('.block.math .body').getBoundingClientRect().left]"); check('sections start a little left of the math', 7 < edge[1] - edge[0] < 9, edge); check('the numbers are in the column of r1, r2', len(right) > 5 and max(right) - min(right) < 1.5, right)
        page.locator('.sect input').nth(1).click(); action('Move out'); check('move a section out', levels() == '0 1s 1 0 1s 1 2s 2 1 0 0' and numbers() == ['(1)', '(2)', '(2.1)'], (levels(), numbers())); action('Move in'); check('and back in', levels() == '0 1s 1 2s 2 3s 3 2 1 0 0', levels())
        new_tab(); page.click('#ribbon [data-mode=section]'); page.keyboard.type('Box'); page.wait_for_timeout(100); page.mouse.click(600, 640); page.keyboard.type('9+1'); page.keyboard.press('Enter'); idle(); check('a click below the line writes outside it', levels() == '1s 1 0 0', levels())
        new_tab(); page.click('#ribbon [data-mode=section]'); page.keyboard.type('Empty'); page.keyboard.press('Enter')
        for _ in range(4): page.keyboard.press('Enter'); page.wait_for_timeout(80)
        page.keyboard.type('7'); page.wait_for_timeout(200); check('Enter makes empty lines in a section', levels() == '1s 1 1 1 1 1 0', levels())
        page.keyboard.press('ArrowDown'); page.wait_for_timeout(150); page.keyboard.press('Backspace'); page.wait_for_timeout(500); check('the line below a section can not be deleted', levels() == '1s 1 1 1 1 1 0' and page.evaluate("document.querySelector('.block.on math-field').value") == '7', levels())
        page.keyboard.press('ControlOrMeta+a'); page.keyboard.press('ControlOrMeta+a'); page.keyboard.press('Delete'); page.wait_for_timeout(300); check('everything can still be deleted', levels() == '0', levels())
        page.click('#ribbon [data-mode=section]'); page.keyboard.type('One'); page.keyboard.press('ArrowDown'); page.keyboard.press('ArrowDown'); page.keyboard.type('8'); page.wait_for_timeout(150); page.keyboard.press('Backspace'); page.keyboard.press('Backspace'); page.wait_for_timeout(500); check('also after writing in it', levels() == '1s 1 0', levels())

        # console, stop
        page.click('[data-view=console]'); page.keyboard.type('zz = 6*7'); page.keyboard.press('Enter'); idle(); page.keyboard.type('zz'); page.keyboard.press('Enter'); idle(); check('console', page.locator('#clog .out').last.inner_text().strip() == '42', page.locator('#clog').inner_text())
        page.click('[data-view=code]'); add('code'); page.keyboard.type('while True: pass'); page.keyboard.press('Shift+Enter'); page.wait_for_timeout(1000)
        check('stop is available', page.locator('#stop').is_enabled()); page.click('#stop'); idle(); page.locator('.block').last.locator('math-field').click(); typed('2+2'); check('works after stop', last().startswith('4'), last())
        page.screenshot(path=SHOTS / 'end.png')
        page.set_viewport_size({'width': 700, 'height': 900}); page.wait_for_timeout(200); page.screenshot(path=SHOTS / 'narrow.png')
        check('no sideways page scroll', page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
    if PART == 'document':  # the page behaves as one text
        kinds = lambda: page.evaluate("[...document.querySelectorAll('.block:not(.under)')].map(b => b.className.split(' ')[1]).join(' ')")
        check('no block controls on the page', page.locator('#page button:not(.label):not(.fold):not(.tools button)').count() == 0)
        check('no switches for the side panels', page.get_by_role('button', name='Palettes').count() + page.get_by_role('button', name='Actions').count() == 0)
        page.screenshot(path=SHOTS / 'document.png')
        new_tab(); page.click('[data-mode=text]'); page.wait_for_timeout(100)
        big = lambda: page.evaluate("(() => { const c = document.querySelector('#caret'), r = c.getBoundingClientRect(); return c.hidden ? 0 : [r.height, r.width, r.left] })()")
        page.wait_for_timeout(100); a = big(); page.keyboard.type('First line'); page.wait_for_timeout(100); z = big(); page.screenshot(path=SHOTS / 'caret.png'); check('text caret is large and follows typing', a and z and a[0] > 23 and a[1] == 2 and z[2] > a[2] + 40, (a, z))
        page.keyboard.press("Enter"); page.keyboard.type('Before'); page.keyboard.press('Enter'); page.keyboard.press('Enter'); page.keyboard.type(' after'); page.keyboard.press('ArrowUp')
        page.click('[data-mode=math]'); page.keyboard.type('x+1'); page.wait_for_timeout(200); c = code()
        check('math on an empty line splits the text', kinds() == 'text math text' and '# First line\n# Before' in c and c.rstrip().endswith('#  after'), (kinds(), c[-200:]))
        page.keyboard.press('Enter'); idle(); check('Enter gives a new line', kinds() == 'text math math text', kinds())
        page.keyboard.press('ArrowDown'); page.wait_for_timeout(500); check('an unused line disappears', kinds() == 'text math text', kinds())
        page.keyboard.press('ArrowLeft'); page.keyboard.type('Y'); page.wait_for_timeout(150); check('arrows go from text into math', '1Y' in code() or 'Y' in code().split('@text@')[1] + code().split('@math@')[1], code()[-200:])
        page.keyboard.press('Backspace'); page.wait_for_timeout(500)
        for _ in range(3): page.keyboard.press('Backspace')
        page.keyboard.press('Backspace'); page.wait_for_timeout(200); check('text joins again when the math is deleted', kinds() == 'text', kinds())
        page.keyboard.type('!'); page.wait_for_timeout(150); check('caret stays at the join', '# Before!' in code(), code()[-120:])
        page.keyboard.press('ControlOrMeta+a'); page.keyboard.press('ControlOrMeta+a'); check('select all', page.locator('.block.sel').count() == 1)
        page.keyboard.press('Escape'); page.keyboard.press('Enter'); page.click('[data-mode=math]'); page.keyboard.type('a:=2'); page.keyboard.press('Enter'); page.keyboard.type('a+3'); page.keyboard.press('Enter'); idle()
        page.wait_for_timeout(500); before = code(); a = page.locator('.block.math').first.bounding_box(); z = page.locator('.block.math').nth(1).bounding_box()
        page.mouse.move(a['x'] + 60, a['y'] + 12); page.mouse.down(); page.mouse.move(z['x'] + 80, z['y'] + 5, steps=6); page.mouse.up(); page.wait_for_timeout(150)
        check('drag across lines', page.locator('.block.sel').count() == 2, page.locator('.block.sel').count()); page.screenshot(path=SHOTS / 'select.png')
        page.keyboard.press('ControlOrMeta+x'); page.wait_for_timeout(200); check('cut', 'a = Integer(2)' not in code(), code()[-150:])
        page.locator('.text').first.click(position={'x': 5, 'y': 10}); page.keyboard.press('Home'); page.keyboard.press('ControlOrMeta+v'); page.wait_for_timeout(300); c = code()
        check('paste elsewhere', 'a = Integer(2)' in c and c.index('a = Integer(2)') < c.index('First line') and 'r1 = a + 3' in c, c[-300:])
        for _ in range(2): page.keyboard.press('ControlOrMeta+z'); page.wait_for_timeout(150)
        check('undo paste and cut', code() == before, code()[-300:])
        page.keyboard.press('ControlOrMeta+Shift+z'); page.wait_for_timeout(150); check('redo', 'a = Integer(2)' not in code())
        page.keyboard.press('ControlOrMeta+z'); page.wait_for_timeout(150)
        m = page.locator('.block.math math-field').first; m.click(); page.keyboard.press('Home'); page.wait_for_timeout(100); page.keyboard.press('Enter'); page.wait_for_timeout(150); check('Enter at the start pushes the line down', kinds().startswith('text math math'), kinds())
        page.keyboard.press('F5'); page.wait_for_timeout(200); page.keyboard.type('note'); page.wait_for_timeout(150); check('F5 switches to text', '# note' in code(), code()[-300:])
        page.click('#pytoggle'); check('Python hides from its own window', page.locator('#codeview').is_hidden() and page.locator('#pytoggle').inner_text() == 'Show')
        page.wait_for_timeout(800); page.reload(); page.wait_for_timeout(800); check('and stays hidden', page.locator('#codeview').is_hidden()); page.screenshot(path=SHOTS / 'hidden.png'); page.click('#pytoggle'); check('and comes back', page.locator('#codeview').is_visible())
    if PART == 'functions':
        new_tab(); page.keyboard.type('trans'); page.wait_for_timeout(200); check('suggestions under the caret', page.locator('#suggest').is_visible() and 'transpose(A)' in page.locator('#suggest').inner_text() and page.locator('#suggest').bounding_box()['y'] > page.locator('.block.on math-field').bounding_box()['y'] + 20)
        page.keyboard.press('Tab'); c = typed('[[1,2],[3,4]]'); check('Tab fills in the function', 'r1 = Matrix([[1, 2], [3, 4]]).T' in c and last() == '[1234]r1' and page.locator('#suggest').is_hidden(), (last(), c[-200:]))
        for keys, want in [('A:=[[1,2],[3,5]]', 'A = [[1, 2], [3, 5]]'), ('transpose(A)', 'Matrix(A).T'), ('eigenvals(A)', 'Matrix(A).eigenvals()'), ('A^T', None), ('B:=transpose(A)', 'B = Matrix(A).T'), ('B^T', 'B.T'), ('det(B)', 'B.det()'), ('inverse(B)', 'B.inv()'), ('laplace_transform(t,t,s)', 'laplace_transform(t, t, s, noconds=True)'), ('limit(sin(x)/x,x,0)', 'limit(sin(x)/x, x, 0)')]:
            c = typed(keys); check(f'type {keys}', want is None or want in c and not page.locator('.block').nth(-2).locator('.err').count(), c[-300:])
        typed('transpos(A)'); check('a misspelled function gets a suggestion', 'Didyoumeantranspose' in last(), last())
        typed('height:=3'); page.keyboard.type('hei'); page.wait_for_timeout(200); page.keyboard.press('Tab'); c = typed('+1'); check('own names are suggested', 'height + 1' in c, c[-200:])
        page.keyboard.type('integ'); page.wait_for_timeout(200); page.keyboard.press('ArrowDown'); page.keyboard.press('Enter'); page.wait_for_timeout(100); on = page.locator('.block.on math-field').evaluate('f => f.value'); check('arrows and Enter pick from the list', 'ntegr' in on and '(' in on, on)
        page.keyboard.press('ControlOrMeta+a'); page.keyboard.press('Backspace'); page.keyboard.type('x+rot'); page.keyboard.press('Escape'); check('Escape closes the list', page.locator('#suggest').is_hidden())
        add('code'); page.keyboard.type('facto'); page.wait_for_timeout(200); page.screenshot(path=SHOTS / 'suggest.png'); page.keyboard.press('Tab'); page.keyboard.type('x**2-1'); page.wait_for_timeout(200); check('suggestions in code', 'factor(x**2-1)' in code(), code()[-120:])
        new_tab(); page.fill('#find', 'rows and columns'); check('search by description', page.locator('.fn').first.locator('code').inner_text() == 'transpose', page.locator('#fnlist').inner_text()[:200])
        page.fill('#find', 'laplace'); page.locator('.fn').first.click(); check('a function explains itself', all(x in page.locator('.fnpage').inner_text() for x in ['Laplace transform', 'Example', 'laplace_transform(expression, t, s)']), page.locator('.fnpage').inner_text())
        page.get_by_role('button', name='Try the example').click(); idle(); check('try the example', 's+1' in last(), last()); page.screenshot(path=SHOTS / 'functions.png')
        page.get_by_role('button', name='All functions').click(); page.fill('#find', 'cross'); page.locator('.fn').first.click(); add('math'); page.locator('#fnlist').get_by_role('button', name='Insert', exact=True).click(); page.wait_for_timeout(150); page.keyboard.type('[1,0,0]'); page.keyboard.press('Tab'); typed('[0,1,0]'); check('insert from the panel', '001' in last() and 'Matrix([1, 0, 0]).cross(Matrix([0, 1, 0]))' in code(), (last(), code()[-200:]))
        page.fill('#find', 'zzzz'); check('no match says so', 'Nothing found' in page.locator('#fnlist').inner_text()); page.fill('#find', ''); page.locator('#fnlist details[data-group=Solving] summary').click(); page.wait_for_timeout(100); names = page.locator('.fn code').all_inner_texts(); check('browse by subject', len(names) == 14, names); check('functions from a to z', names == sorted(names, key=str.lower), names); subjects = page.evaluate("[...document.querySelectorAll('#fnlist details')].map(d => d.dataset.group)"); check('subjects from a to z', subjects[:-2] == sorted(subjects[:-2], key=str.lower) and subjects[-2] == 'More from SymPy', subjects); check('Python is the last subject', page.locator('#fnlist details').last.get_attribute('data-group') == 'Python: loops and functions')
    if PART == 'programs':  # Python in math lines
        def lines(text):
            for l in text.split('\n'): page.keyboard.type(l, delay=5); page.keyboard.press('Enter'); page.wait_for_timeout(60)
            idle()
        outs = lambda: page.evaluate("[...document.querySelectorAll('.outs')].map(o => o.innerText.replace(/[\\s\\u200b]+/g, '')).filter(Boolean)")
        def plain(name):
            f = TMP / f'{name}.py'; f.write_text(code()); r = subprocess.run([sys.executable, f.name], cwd=TMP, capture_output=True, text=True, env={**os.environ, 'MPLBACKEND': 'agg'}); check(f'{name}: the saved file runs in ordinary Python', r.returncode == 0, r.stderr[-500:]); return r.stdout
        new_tab(); lines('for n in range(1,4)\ndiff(x^n,x)\n1/n\n'); check('loop in math lines', last() == '112x213x231' and 'for n in map(Integer, range(1, 4)):' in code() and page.locator('.block.inner').count() == 2, (last(), code()[-400:]))
        lines('def f(x,n):\ns=0\nfor k in range(n):\ns+=x**k\n'); lines('return s'); lines('f(y,3)'); check('function in math lines', 'y2+y+1' in last(), last())
        lines('a:=7\nif a==3 or a<0:\nprint("three or",a)\nelse:\nprint("a is",a)\n'); check('if and else', last() == 'ais7', last())
        lines('while a>1:\na=a/2\n\na'); check('while changes a name outside it', last().startswith('87'), last())
        lines('return 3'); check('misplaced words are explained', 'return' in last(), last()); page.keyboard.press('ArrowUp'); page.wait_for_timeout(200); page.keyboard.press('ControlOrMeta+a'); page.keyboard.press('Backspace'); page.wait_for_timeout(500); add('math')
        lines('for q in range(3):\nq'); page.keyboard.press('Backspace'); page.wait_for_timeout(150); check('Backspace steps out', page.locator('.block.on.inner').count() == 0)
        page.keyboard.press('ArrowUp'); page.wait_for_timeout(200); page.keyboard.press('Shift+Enter'); idle(); check('Shift Enter runs the loop', '012' in outs(), outs())
        add('code'); page.keyboard.type('g = w**2 + f(w, 2)\ng'); page.keyboard.press('Shift+Enter'); idle(); check('code uses letters and functions from math', 'w2+w+1' in last(), last())
        c = typed('diff(g,w)'); check('and math uses names from code', last().startswith('2w+1'), last())
        page.screenshot(path=SHOTS / 'programs.png'); plain('typed'); round_trip()
        titles = page.evaluate("import('/js/functions.js').then(m => m.PYTHON.map(f => f.name))"); new_tab()
        for t in titles:
            add('math'); page.fill('#find', t); page.locator('.fn').filter(has=page.get_by_text(t, exact=True)).first.click(); n = page.locator('.out').count()
            if t == 'function with def': page.screenshot(path=SHOTS / 'pyhelp.png')
            page.get_by_role('button', name='Try the example').click(); idle(); check(f'example: {t}', page.locator('.out').count() > n and not page.locator('.out.err').count(), outs()[-2:] + page.locator('.out.err').all_inner_texts())
        print('  ', outs()); plain('examples'); round_trip()
    if PART == 'commands':  # commands copied from proprietary math software, tests/commands.txt
        def paste(text): page.evaluate("t => { const d = new DataTransfer(); d.setData('text/plain', t); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, composed: true, cancelable: true })); }", text); page.wait_for_timeout(250)
        def answer():
            page.keyboard.press('Shift+Enter'); idle(); b = page.locator('.block:has(.out)').last
            return re.sub(r'[\s\u200b]+', '', b.locator('.outs').inner_text()), b.locator('.out :is(img, canvas)').count(), b.locator('.out.err').count()
        want = {'plot3d([u': 'Nothingtodraw', '<1, 2': '32', 'Reduced': '100', 'GramS': '12', 'LinearS': 't3+1', 'Norm': '5√3', 'animate3d': None, 'with(student': '(x+1)2−1', 'contour': None, 'dsolve({D': 'x(t)=', 'fieldplot3d': None, 'dsolve({x': 'y(t)=e', 'Gradient(g': 'g(x,y)', 'with(Student[M': 'w(', 'gradplot(f': 'givefavaluefirst', 'Hessian': 'f(', 'implicit': None, 'pointplot': None, 'plot': None, 'with(Student[VectorCalculus]); C': '000', 'with(Student[VectorCalculus]); D': '4x2ex2', 'solve': '+ln(2),3)', 'mtaylor': 'wholenumber', 'f :=': 'x2y'}
        lines = (ROOT / 'tests/commands.txt').read_text().strip().split('\n'); new_tab(); start = time.time()
        for n, line in enumerate(lines):
            add('math'); paste(line); t = time.time(); text, pictures, errors = answer(); key = next(k for k in want if line.startswith(k)); value = want[key]
            ok = pictures == 1 and not errors if value is None else value in text and (errors == 0 or key in ('gradplot(f', 'mtaylor'))
            check(f'{line[:60]}  ({time.time() - t:.1f}s)', ok, (text[:300], pictures, errors))
            if key in ('GramS', 'Hessian'): check('typeset without errors', 'substack' not in text and not page.locator('.ML__error').count())
            if n in (3, 6, 10, 11, 15, 17, 21): page.screenshot(path=SHOTS / f'commands{n}.png')
        m = page.locator('.movie').first; check('the animation has 20 pictures and plays', m.locator('input').get_attribute('max') == '19')
        a = m.locator('input').input_value(); page.wait_for_timeout(500); check('it moves', m.locator('input').input_value() != a); m.get_by_role('button', name='Pause').click(); a = m.locator('input').input_value(); page.wait_for_timeout(400); check('it stops', m.locator('input').input_value() == a)
        for l, v in [('f(x,y):=x^2-y^2\n', None), ('udvikl:=1', None), ('udvik:=2', None), ('grad:=2', None), ('gradplot(f(x, y), x = -10 .. 10, y = -10 .. 10, grid = [10, 10], arrows = thick, axes = frame)', 'plot'), ('mtaylor(exp(x*y - y), [x = udvikl, y = udvik], grad + 1)', '2'), ('Gradient(f(x,y),[x,y]=[1,1])', '2−2'), ('Hessian(f(x, y), [x, y] = [0, 0])', '200−2'), ('plot3d([u, v*(sqrt(9 - u^2) - (4*u)/5), v], u = -1 .. 1, v = 0 .. 1, thickness = 3)', 'plot')]:
            add('math'); paste(l.strip()); text, pictures, errors = answer()
            if v: check(f'with values: {l[:40]}', pictures == 1 if v == 'plot' else v in text and not errors, (text[:200], pictures, errors))
        page.screenshot(path=SHOTS / 'commandsvalues.png'); check('long plotting code is folded', page.locator('.more').count() == 1 or 'def pointplot3d' in code())
        f = TMP / 'commands.py'; text = code(); f.write_text(re.sub(r'(?m)^(gradplot\(Function.*|(r\d+) = mtaylor\(.*grad \+ 1\)\npprint\(\2\))', 'pass', text, count=3)); r = subprocess.run([sys.executable, f.name], cwd=TMP, capture_output=True, text=True, env={**os.environ, 'MPLBACKEND': 'agg'}); check('the saved file runs in ordinary Python', r.returncode == 0, r.stderr[-700:]); round_trip()
        # typed by hand
        new_tab()
        for keys, v in [('<1,2,3>.<1,5,7>', '32'), ('Norm(<1,5,7>)', '5√3'), ('D(x)(t)', 'x(t)'), ('solve({x+y=3,x-y=1},{x,y})', 'x:2'), ('Curl(<y,-x,z>)', '00−2'), ('dsolve({D(x)(t)=2*x(t),x(0)=3})', '3e2t'), ('Gradient(g(x,y),[x,y])', 'g(x,y)'), ('completesquare(x^2', None), ('contourplot(x*y)', 'plot'), ('plot({sin(x),cos(x)},x=-infinity..infinity)', 'plot'), ('plot([sin(x),x],x=0..5,y=-2..2,color=[red,blue])', 'plot'), ('pointplot([2,3])', 'plot'), ('fieldplot([-y,x],x=-Pi..Pi)', 'plot')]:
            add('math'); page.keyboard.type(keys, delay=12)
            if keys.startswith('complete'): page.keyboard.press('ArrowRight'); page.keyboard.type('+2*x)', delay=12); v = '(x+1)2−1'
            text, pictures, errors = answer(); check(f'typed {keys}', (pictures == 1 if v == 'plot' else v in text) and not errors, (text[:200], pictures, errors, code()[-250:]))
        page.screenshot(path=SHOTS / 'commandstyped.png')
        new_tab(); typed('contourplot(x*y,x=-1..1,y=-1..1)'); now = code(); earlier = now.replace('"""', '"""An earlier version. ').replace('worksheet_', 'earlier_'); reopen_at = TMP / 'earlier.py'; reopen_at.write_text(earlier); reopen(reopen_at); check('a file with older helper functions opens as before', now.split('\n')[1:] == code().split('\n')[1:], code()[-200:])
        with page.context.expect_page() as pop: page.click('#status a')
        check('licences', all(x in pop.value.inner_text('body') for x in ('SymPy Development Team', 'Khan Academy', 'Marijn Haverbeke', 'Arno Gourdol')))
        new_tab(); add('math'); paste('a := 3;\nfor n from'.split('\n')[0] + '\nb := a^2;\nplot(\n  sin(b*x),\n  x = 0 .. 1)'); check('several commands become several lines', page.locator('math-field').count() == 3, page.locator('math-field').count())
        page.click('text=Run all'); idle(); check('and run', page.locator('.out.err').count() == 0 and page.locator('.out :is(img, canvas)').count() == 1)
        page.keyboard.press('ControlOrMeta+z'); page.wait_for_timeout(300)
    if PART == 'copy':  # clicking around never loses anything, and results can be copied
        page.context.grant_permissions(['clipboard-read', 'clipboard-write']); new_tab()
        clip = lambda: page.evaluate('navigator.clipboard.readText()')
        for t in ['a:=7', 'x^2+a', 'B:=2*Matrix([[1,2],[3,4]])', '1/(2+I)', 'solve(x^2=5,x)', 'dsolve({D(y)(t)=y(t),y(0)=3})', 'ln(x)+e^x+sqrt(2)/3', 'exp(I*x)']: typed(t)
        n = page.locator('.outs > .out').count(); values = {}
        for k in range(n):  # every result: click, copy, paste in a new line, the same comes out
            o = page.locator('.outs > .out').nth(k); o.scroll_into_view_if_needed(); o.locator(':scope > :first-child').first.click(); page.wait_for_timeout(60); page.keyboard.press('ControlOrMeta+c'); page.wait_for_timeout(120); values[k] = clip()
            if k == 2: check('the result is marked', page.locator('.picked').count() == 1); page.screenshot(path=SHOTS / 'picked.png')
        check('results are copied as Python', values[0] == '7' and values[1] == 'x**2 + 7' and values[2] == 'Matrix([[2, 4], [6, 8]])' and values[4] == '[-sqrt(5), sqrt(5)]', values)
        for k in range(n):
            o = page.locator('.outs > .out').nth(k); o.scroll_into_view_if_needed(); o.locator(':scope > :first-child').first.click(); page.wait_for_timeout(60); page.keyboard.press('ControlOrMeta+c'); page.wait_for_timeout(80)
            add('math'); page.keyboard.press('ControlOrMeta+v'); page.wait_for_timeout(120); page.keyboard.press('Enter'); idle(); o = page.locator('.outs > .out').last; o.scroll_into_view_if_needed(); o.locator(':scope > :first-child').first.click(); page.wait_for_timeout(60); page.keyboard.press('ControlOrMeta+c'); page.wait_for_timeout(80)
            check(f'copy and paste {values[k][:40]}', clip() == values[k] or (values[k], clip()) == ('(2 - I)/5', '2/5 - I/5'), (clip(), code()[-160:]))
        cell = page.locator('.outs > .out').nth(2).get_by_text('6', exact=True).last; cell.scroll_into_view_if_needed(); q = cell.bounding_box(); page.mouse.dblclick(q['x'] + q['width'] / 2, q['y'] + q['height'] / 2); page.wait_for_timeout(60); page.keyboard.press('ControlOrMeta+c'); page.wait_for_timeout(80); check('one number of a matrix', clip() == '6', clip())
        page.locator('.outs > .out').nth(2).locator(':scope > :first-child').click(position={'x': 5, 'y': 5}); page.keyboard.press('ControlOrMeta+c'); add('text'); page.keyboard.type('Here '); page.keyboard.press('ControlOrMeta+v'); page.wait_for_timeout(100); page.keyboard.type(' and on'); c = code(); check('a result in text becomes a formula', 'Here $\\begin{bmatrix}2&4' in c and 'and on' in c, c[-200:])
        add('code'); page.keyboard.press('ControlOrMeta+v'); page.keyboard.press('Shift+Enter'); idle(); check('and Python in code', 'Matrix([[2, 4], [6, 8]])\n' in code() + '\n' and not page.locator('.out.err').count(), code()[-200:])
        add('math'); typed('plot(sin(x),x=0..5)'); page.locator('.out img').last.click(); page.keyboard.press('ControlOrMeta+c'); page.wait_for_timeout(500); check('a plot is copied as a picture', page.evaluate("navigator.clipboard.read().then(x => x[0].types.includes('image/png'))"))
        # a line that was selected, then a click elsewhere and beside it: typing must not replace it
        f = page.locator('math-field').nth(1); f.scroll_into_view_if_needed(); was = f.evaluate('f => f.value'); box = f.bounding_box()
        for where, x, y in [('margin', 285, box['y'] + box['height'] / 2), ('right margin', 1150, box['y'] + box['height'] / 2)]:
            f.evaluate("f => { f.focus(); f.executeCommand('selectAll') }"); page.locator('math-field').nth(3).click(); page.wait_for_timeout(100); page.mouse.click(x, y); page.wait_for_timeout(100); page.keyboard.type('+1'); page.wait_for_timeout(100); now = f.evaluate('f => f.value'); check(f'typing after a click in the {where} adds', now == was + '+1', now); was = now
        f.evaluate("f => { f.focus(); f.executeCommand('selectAll') }"); page.locator('.outs > .out').nth(1).locator(':scope > :first-child').click(); page.keyboard.type('zz'); page.keyboard.press('Backspace'); page.wait_for_timeout(100); check('a click on blue and typing leaves the line alone', f.evaluate('f => f.value') == was, f.evaluate('f => f.value'))
        page.keyboard.press('ArrowUp'); page.wait_for_timeout(100); page.keyboard.type('+2'); page.wait_for_timeout(100); check('an arrow goes back to the line', f.evaluate('f => f.value') == was + '+2', (page.locator('math-field').evaluate_all('l => l.map(f => f.value)'), page.evaluate('[document.activeElement.outerHTML.slice(0, 60), document.querySelectorAll(".picked").length]')))
        a = page.locator('.block').nth(1).bounding_box(); y = a['y'] + a['height'] - 1; page.mouse.move(700, y); page.mouse.down(); page.mouse.move(702, y + 3); page.mouse.up(); check('an unsteady click selects no lines', page.locator('.block.sel').count() == 0)
        page.screenshot(path=SHOTS / 'copied.png')
        new_tab(); typed('A:=Pi*r^2'); typed('7+1'); typed('x+x'); sel = lambda: page.locator('.block.sel').count(); mid = lambda l: (lambda q: (q['x'] + min(q['width'] / 2, 20), q['y'] + q['height'] / 2))(l.bounding_box())
        blue = lambda k: page.locator('.outs > .out').nth(k).locator(':scope > :first-child'); black = lambda k: page.locator('math-field').nth(k)
        def drag(a, b): page.mouse.move(*mid(a)); page.mouse.down(); page.mouse.move(*mid(b), steps=6); page.mouse.up(); page.wait_for_timeout(80)
        blue(0).click(); page.keyboard.press('Enter'); page.keyboard.type('99'); page.wait_for_timeout(150); vals = page.locator('math-field').evaluate_all('l => l.map(f => f.value)'); check('Enter on a result makes a new line below it', vals[1] == '99' and vals[2] == '7+1', vals); page.keyboard.press('ControlOrMeta+a'); page.keyboard.press('Backspace')
        blue(0).click(); page.keyboard.press('Enter'); page.wait_for_timeout(100); check('or uses the empty one', page.locator('math-field').count() == len(vals)); page.keyboard.press('Backspace'); page.wait_for_timeout(150)
        drag(blue(1), black(1)); page.screenshot(path=SHOTS / 'blueblack.png'); check('drag from blue to its black', sel() == 1); page.keyboard.press('ControlOrMeta+c'); page.wait_for_timeout(100); check('copies the line', 'r1 = Integer(7 + 1)' in clip(), clip())
        page.keyboard.press('Backspace'); page.wait_for_timeout(150); check('deletes both', '7+1' not in code() and page.locator('.outs > .out').count() == 2, code()[-200:]); page.keyboard.press('ControlOrMeta+v'); idle(); check('and pastes again', '# $7+1$' in code(), code()[-200:])
        drag(black(0), blue(0)); check('drag from black to blue', sel() == 1); page.keyboard.press('Escape'); blue(0).click(); page.keyboard.press('Shift+ArrowUp'); page.wait_for_timeout(60); check('Shift and the arrow', sel() == 1); page.keyboard.press('Escape')
        blue(0).click(); black(0).click(modifiers=['Shift']); page.wait_for_timeout(60); check('Shift and a click', sel() == 1); page.keyboard.press('Delete'); page.wait_for_timeout(150); check('and Delete', 'pi*r**2' not in code(), code()[-200:])
        page.keyboard.press('ControlOrMeta+z'); page.wait_for_timeout(200); check('undo', 'pi*r**2' in code()); q = blue(0).bounding_box(); page.mouse.move(q['x'] + 1, q['y'] + q['height'] / 2); page.mouse.down(); page.mouse.move(q['x'] + q['width'], q['y'] + q['height'] / 2, steps=4); page.mouse.up(); check('a drag within the blue takes a part of it', sel() == 0 and page.evaluate('getSelection().toString().length') > 0)
    if PART == 'units':
        page.context.grant_permissions(['clipboard-read', 'clipboard-write']); new_tab()
        last = lambda: page.evaluate('''() => { const o = [...document.querySelectorAll('.outs > .out')].at(-1); return o.classList.contains('err') ? '!' + o.textContent : o.classList.contains('math') ? o.innerText.replace(/\\s+/g, ' ') : o.textContent }''')
        def got(): # the last result, as Python
            o = page.locator('.outs > .out').last; o.scroll_into_view_if_needed()
            if 'math' not in o.get_attribute('class'): return ('!' if 'err' in o.get_attribute('class') else '') + o.inner_text()
            o.locator(':scope > :first-child').first.click(); page.wait_for_timeout(60); page.keyboard.press('ControlOrMeta+c'); page.wait_for_timeout(100); return page.evaluate('navigator.clipboard.readText()')
        def calc(keys, want):
            add('math'); typed(keys); have = got(); check(f'{keys} = {want}', have[0] == '!' and want[1:] in have if want[0] == '!' else have.split('\n')[0] == want, have)
        names = page.evaluate('''async () => (await import('/js/palettes.js')).PALETTES.find(p => p.units).units.flatMap(u => u[1].split(' '))''')
        kind = lambda name: page.get_by_label('Kind of unit').select_option(label=name)
        check('kinds are in one menu', page.locator('#units .kind:visible').count() == 1 and page.locator('#units select option').count() == 14 and page.locator('#units').bounding_box()['height'] < 260, page.locator('#units').bounding_box()); check('Files start folded', not page.evaluate("document.querySelector('#files').open"))
        add('math'); page.screenshot(path=SHOTS / 'unitpalette.png')
        for k in range(len(names)):  # every button puts in its own unit
            page.evaluate("k => { const b = document.querySelectorAll('#units .kind .keys button')[k], g = b.closest('.kind'), s = document.querySelector('#units select'), i = [...document.querySelectorAll('#units .kind')].indexOf(g); if (+s.value !== i) { s.value = i; s.dispatchEvent(new Event('change')); } }", k); page.locator('#units .kind .keys button').nth(k).click()
        page.wait_for_timeout(300); page.keyboard.press('Enter'); idle(); line = [l for l in code().split('\n') if l.startswith('r1 = ')][0]
        have = __import__('re').findall(r"Unit\('([^']+)'\)", line); check('every unit button', have == names, (len(have), [x for x in zip(have, names) if x[0] != x[1]][:5])); check('and they are known', page.locator('.out.err').count() <= 1, last()); check('all kinds', 'There is no unit' not in last(), last())
        new_tab()
        page.keyboard.type('60'); page.fill('#units .ask input', 'km/h'); page.keyboard.press('Enter'); page.wait_for_timeout(100); page.keyboard.type('*2'); kind('Time'); page.locator('#units .kind button[title="h"]').click(); page.keyboard.press('Enter'); idle(); check('60 km/h * 2 h', got() == "120*Unit('km')", got()); page.screenshot(path=SHOTS / 'units.png')
        crossed = lambda: page.locator('.outs > .out').last.locator('svg').count(); check('what cancels is crossed out by itself', crossed() == 2 and page.locator('.outs > .out').count() == 1, crossed()); check('nothing to press for it', page.get_by_text('Show what cancels').count() == 0 and page.locator('#units button', has_text='cancel').count() == 0)
        action('Decimal'); check('also with decimals', crossed() == 2 and got() == "120.0*Unit('km')", got()); action('Normal'); check('and back', crossed() == 2 and 'combine_units(60*Unit' in code() and 'cancel_units' not in code().split('@math@')[-1], code()[-200:])
        for keys, want, marks in [('m1:=3*Unit(mol)*18*Unit(g/mol)', "54*Unit('g')", 2), ('m1/(2*Unit(g))', '27', 2), ('5*Unit(m/s)*2*Unit(min)', "600*Unit('m')", 2), ('5*Unit(m)*2*Unit(s)', "10*Unit('m*s')", 0), ('m1:=m1/(3*Unit(g))', '18', 2), ('100*Unit(km)/(2*Unit(h))', "50*Unit('km/h')", 0)]: calc(keys, want); check(f'{keys}: crossed out {marks}', crossed() == marks, crossed())
        page.locator('.outs > .out').nth(3).scroll_into_view_if_needed(); page.screenshot(path=SHOTS / 'cancel.png')
        add('text'); page.keyboard.type('We drive '); page.keyboard.press('F5'); page.keyboard.type('60*Unit(km/h)*2*Unit(h)'); page.wait_for_timeout(150); page.keyboard.press('Enter'); idle(); check('in a sentence too', crossed() == 2 and got() == "120*Unit('km')", (crossed(), got()))
        for keys, want in [('v:=5*Unit(m/s)', "5*Unit('m/s')"), ('t:=2*Unit(min)', "2*Unit('min')"), ('v*t', "600*Unit('m')"), ('v+t', "!can't be added"), ('5*Unit(m)+3*Unit(cm)', "503*Unit('m')/100"), ('convert(v,Unit(km/h))', "18*Unit('km/h')"),
                           ('convert(v,Unit(kg))', "!can't be converted"), ('convert(20*Unit(°C),Unit(K))', "5863*Unit('K')/20"), ('dimension(Unit(mol/L))', 'concentration (amount/length³)'), ('f(x):=3*Unit(m/s)*x', None), ('f(4*Unit(s))', "12*Unit('m')"),
                           ('solve(v*s=10*Unit(m),s)', "[2*Unit('s')]"), ('int(3*Unit(m/s)*x,x)', "3*x**2*Unit('m/s')/2"), ('Unit(box)', '!no unit called box')]:
            if want is None: add('math'); typed(keys)
            elif want.endswith("')/100") or want.endswith("')/20") or want.endswith("')/2"): u = want.rindex("*Unit"); e = want.rindex('/'); calc(keys, want[:u] + want[e:] + want[u:e])
            else: calc(keys, want)
        kind('Your own'); page.fill('[aria-label="Name of your unit"]', 'box'); page.fill('[aria-label="Size of your unit"]', '12 kg'); page.click('#ownunits button:has-text("Make")'); page.wait_for_timeout(300); idle(); check('a unit of my own', 'new_unit(\'box\', 12*Unit(\'kg\'))' in code(), code()[-200:]); check('it has a button', page.locator('#ownunits .own button[title="box"]').count() == 1)
        calc('convert(3*Unit(box),Unit(g))', "36000*Unit('g')")
        page.fill('[aria-label="Name of your unit"]', 'kr'); page.click('#ownunits button:has-text("Make")'); page.wait_for_timeout(300); idle(); calc('12*Unit(kr/L)*2*Unit(L)', "24*Unit('kr')"); page.screenshot(path=SHOTS / 'ownunit.png')
        page.locator('.outs > .out').last.locator(':scope > :first-child').first.click(); page.keyboard.press('ControlOrMeta+c'); add('math'); page.keyboard.press('ControlOrMeta+v'); page.wait_for_timeout(100); page.keyboard.press('Enter'); idle(); check('copied with its unit', got() == "24*Unit('kr')", got())
        add('math'); page.keyboard.type('for n in range(1,3):'); page.keyboard.press('Enter'); page.keyboard.type('n*Unit(km)*Unit(1/m)'); page.keyboard.press('Enter'); page.keyboard.press('Enter'); idle(); check('in a loop', got() == '2000', (got(), code()[-300:]))
        text = code(); (SHOTS / 'units.py').write_text(text); check('the page has the file name OpenCADMath', text.startswith('# OpenCADMath worksheet:'))
        reopen(SHOTS / 'units.py'); idle(); check('saved and opened again', code().split('\n')[1:] == text.split('\n')[1:])
        (SHOTS / 'old.py').write_text(text.replace('OpenCADMath', 'Openleaf').replace('worksheet: worksheet_2', 'worksheet: Old one')); reopen(SHOTS / 'old.py'); check('files with the old name still open', page.locator('.tab.on').inner_text().startswith('Old one') and code().split('\n')[1:] == text.split('\n')[1:], page.locator('.tab.on').inner_text())
    if PART == 'mixed':  # constants, purple values, text and math on one line, vectors on axes
        new_tab(); field = lambda: page.evaluate("document.querySelector('.block.on math-field')?.value")
        for keys, latex, want in [('2Pi+pi', '2\\typedPi+\\pi', '2*pi + pi'), ('e^2', '\\exponentialE^2', 'exp(2)'), ('Pi/4', '\\frac{\\typedPi}{4}', 'pi/4'), ('1+2Pi/3', '1+\\frac{2\\typedPi}{3}', '1 + 2*pi/3'), ('e^2/3', None, 'exp(2)/3'), ('I/2', None, 'I/2'), ('3I+i', '3\\imaginaryI+i', '3*I + i'), ('each+Ix+Pix+e1', 'each+Ix+Pix+e1', 'each + Ix + Pix + e1'), ('exp(1)', None, 'exp(1)'), ('2e', '2\\exponentialE', '2*E'), ('else1+I', None, 'else1 + I')]:
            page.keyboard.type(keys, delay=12); page.wait_for_timeout(80); have = field(); page.keyboard.press('Enter'); idle(); check(f'type {keys}', want in code().split('@math@')[-1] and (latex is None or have == latex), (have, code()[-150:]))
        check('results show them the same way', page.locator('.out .ML__cmr', has_text='I').count() >= 2 and page.locator('.out .ML__cmr', has_text='e').count() >= 2)
        typed('2Pi*r+x*Pi'); shown = page.locator('.out').last.inner_text(); line = "[...document.querySelectorAll('math-field')].at(%d).shadowRoot.querySelector('.ML__latex').textContent"; ran = page.evaluate(line % -2); check('Pi becomes π when it is computed', 'π' in shown and 'Pi' not in shown and ran.count('π') == 2 and 'Pi' not in ran, (shown, ran))
        page.keyboard.type('x+2Pi+7'); page.wait_for_timeout(120); now = page.evaluate(line % -1); check('and is Pi while typing', 'Pi' in now and 'π' not in now and '\\typedPi' not in code(), now)
        page.keyboard.press('ArrowLeft'); page.keyboard.press('Shift+Enter'); idle(); page.keyboard.type('5'); page.wait_for_timeout(120); check('the caret stays where it was', field() == 'x+2\\pi+57', field()); page.keyboard.press('End'); page.keyboard.press('Enter'); idle()
        typed('polar(1+I)'); shown = page.locator('.out').last.inner_text(); check('results have π', 'π' in shown and 'Pi' not in shown, shown)
        typed('k:=4'); typed('k=4'); gaps = page.evaluate("""[...document.querySelectorAll('math-field')].slice(-3, -1).map(f => { const w = document.createTreeWalker(f.shadowRoot.querySelector('.ML__latex'), 4), out = []; while (w.nextNode()) if (/[k:=4]/.test(w.currentNode.data)) { const r = document.createRange(); r.selectNodeContents(w.currentNode); const q = r.getBoundingClientRect(); out.push([w.currentNode.data, q.left, q.right, getComputedStyle(w.currentNode.parentElement).fontSize]); } return out })"""); print(gaps)
        typed('w:=Pi+I-e'); near = page.evaluate("""(() => { const w = document.createTreeWalker([...document.querySelectorAll('math-field')].at(-2).shadowRoot.querySelector('.ML__latex'), 4), out = []; while (w.nextNode()) { const t = w.currentNode; if (!/[\\w:=+\u2212]/.test(t.data)) continue; const r = document.createRange(); r.selectNodeContents(t); const q = r.getBoundingClientRect(); if (q.width) out.push([t.data, q.left, q.right]); } return out.slice(1).map((x, i) => [out[i][0] + x[0], x[1] - out[i][2]]) })()"""); check('and constants have it too', all(d > 3 for k, d in near if k not in ('Pi', ':=')), near)
        page.keyboard.type('q:=7'); page.wait_for_timeout(120); tint = page.evaluate("[...document.querySelector('.block.on math-field').shadowRoot.querySelectorAll('.ML__latex *')].map(x => getComputedStyle(x).backgroundColor).filter(c => c !== 'rgba(0, 0, 0, 0)')"); check('no tint on := while typing', tint == [], tint); page.screenshot(path=SHOTS / 'typing.png'); page.keyboard.press('ControlOrMeta+a'); page.keyboard.press('Backspace')
        check(':= has the room and size of =', all(g[1][1] - g[0][2] > 3 and g[-1][1] - g[-2][2] > 3 for g in gaps) and gaps[0][1][3] == gaps[1][1][3], gaps); page.screenshot(path=SHOTS / 'assign.png')
        page.keyboard.type('Pi'); page.wait_for_timeout(100); page.keyboard.press('Backspace'); page.wait_for_timeout(80); check('Backspace takes Pi away', field() == '', field())
        page.keyboard.type('Pi+I'); page.wait_for_timeout(100)
        for _ in range(4): page.keyboard.press('ArrowLeft')
        n = page.evaluate("document.querySelector('.block.on math-field').position"); check('arrows step over the constants', n == 0, n); page.keyboard.press('End'); page.keyboard.press('Enter'); idle()
        page.keyboard.type('a+1'); page.wait_for_timeout(150); bg = page.evaluate("(() => { const f = document.querySelector('.block.on math-field'), x = f.shadowRoot.querySelector('.ML__latex'); return [getComputedStyle(x).backgroundColor, x.getBoundingClientRect().width, f.getBoundingClientRect().width] })()"); check('blue behind the math that is being typed', bg[0] == 'rgb(226, 236, 255)' and bg[1] < 120 < bg[2], bg); page.screenshot(path=SHOTS / 'constants.png')
        page.click('#find'); page.wait_for_timeout(100); check('and gone after', page.evaluate("[...document.querySelectorAll('math-field')].every(f => getComputedStyle(f.shadowRoot.querySelector('.ML__latex')).backgroundColor === 'rgba(0, 0, 0, 0)')"))

        new_tab(); page.wait_for_timeout(100)
        def purple(): return page.evaluate("(document.querySelector('.block.on math-field').value.match(/d81b84|0b6b2e/g) || []).length")
        page.click('button[title="Fraction  ( / )"]'); page.wait_for_timeout(150); page.screenshot(path=SHOTS / 'purple.png'); check('starts purple', purple() == 2, field()); page.keyboard.type('x'); page.wait_for_timeout(80); check('one turns black', purple() == 1, field()); page.keyboard.type('+1'); page.keyboard.press('Tab'); page.keyboard.type('sin(x)'); page.wait_for_timeout(80); check('and the other', purple() == 0, field()); page.keyboard.press('Enter'); idle(); check('fraction', '(x + 1)/sin(x)' in code(), code()[-150:])
        page.click('button[title="Definite integral"]'); page.wait_for_timeout(150); page.keyboard.press('Enter'); idle(); check('the values mean what they say', 'integrate(f, (x, a, b))' in code(), code()[-150:])
        for title in page.evaluate("[...document.querySelectorAll('#left details.pal')].slice(0, 2).flatMap(d => [...d.querySelectorAll('button')].map(b => b.title))"):
            add('math'); page.click(f'#left button[title="{title}"]'); page.wait_for_timeout(100); k = purple(); page.keyboard.press('Enter'); idle(); err = page.locator('.block').nth(-2).locator('.err').all_inner_texts(); check(f'{title}: works as inserted', (k or title == 'dy/dx') and not err, (k, err, code()[-120:]))
        add('math'); page.click('button[title="Partial derivative with respect to a variable you choose"]'); page.wait_for_timeout(100); page.keyboard.type('z'); page.keyboard.press('Tab'); page.keyboard.type('z^2'); page.keyboard.press('Enter'); idle(); check('partial with a variable of your choice', 'diff(z**2, z)' in code(), code()[-150:])
        add('math'); page.click('button[title="Partial derivative with respect to y"]'); page.wait_for_timeout(100); page.keyboard.type('x*y'); page.keyboard.press('Enter'); idle(); check('partial y', 'diff(x*y, y)' in code(), code()[-150:]); check('no Commands', page.locator('#left summary', has_text='Commands').count() == 0)

        new_tab(); kinds = lambda: page.evaluate("[...document.querySelectorAll('.block')].map(b => b.className.split(' ')[1]).join(' ')")
        page.keyboard.type('v:=5'); page.keyboard.press('F5'); page.wait_for_timeout(150); page.keyboard.type('is the speed and '); page.keyboard.press('F5'); page.keyboard.type('t:=3'); page.wait_for_timeout(200); page.screenshot(path=SHOTS / 'mixing.png'); page.keyboard.press('F5'); page.wait_for_timeout(100); page.keyboard.type('the time, so '); page.click('[data-mode=math]'); page.keyboard.type('v*t'); page.wait_for_timeout(100); page.keyboard.press('Enter'); idle()
        c = code(); check('text and math on one line', '# $$v\\coloneq5$$ is the speed and $$t\\coloneq3$$ the time, so $$v\\cdot t$$' in c and 'r1 = v*t' in c and page.locator('.out').all_inner_texts()[-1].replace('\u200b', '').strip().startswith('15'), (c[-400:], page.locator('.out').all_inner_texts())); check('Enter gives a new line', kinds() == 'text math', kinds())
        typed('r1+v'); check('and it can be used below', 'r2 = r1 + v' in code() and page.locator('.out').last.inner_text().startswith('20'), code()[-100:]); page.screenshot(path=SHOTS / 'mixed.png'); round_trip()
        same = page.evaluate("[getComputedStyle(document.querySelector('.text')).fontSize, getComputedStyle(document.querySelector('.block.math math-field')).fontSize]"); check('text is as large as math', same[0] == same[1] == '20px', same)
        page.locator('.chip').first.click(); page.wait_for_timeout(200); page.keyboard.press('End'); page.keyboard.type('0'); page.keyboard.press('Enter'); idle(); page.locator('.block.math math-field').last.click(); page.wait_for_timeout(100); check('a formula in the text can be changed', 'v = Integer(50)' in code() and page.locator('.text .out, .block.text .out').last.inner_text().startswith('150'), (code()[-300:], page.locator('.out').all_inner_texts()))
        page.locator('.text').first.click(position={'x': 700, 'y': 12}); page.keyboard.press('End'); page.keyboard.type('!'); page.wait_for_timeout(150); check('text goes on after the formula', '$$v\\cdot t$$ !' in code(), code()[-300:]); page.keyboard.press('Enter'); page.wait_for_timeout(200); page.keyboard.type('More text'); page.wait_for_timeout(150); check('Enter in the text gives a text line', '# @text@\n# More text' in code() , code()[-300:]); idle()
        page.keyboard.press('Home'); page.keyboard.press('ArrowRight'); page.keyboard.type('x'); page.wait_for_timeout(100); page.keyboard.press('ControlOrMeta+z'); page.wait_for_timeout(200); check('undo', '# More text' in code() and '$$v\\cdot t$$ !' in code(), code()[-300:])
        for gap in (0, 30):  # as fast as anyone can type
            new_tab(); tap = lambda t: (page.keyboard.press(t) if t in ('F5', 'Enter') else page.keyboard.type(t, delay=gap), page.wait_for_timeout(gap))
            for t in ['v:=5', 'F5', 'is speed, ', 'F5', 'v^2', 'F5', 'squared, ', 'F5', 'v+1', 'Enter', 'v+2', 'Enter']: tap(t)
            page.wait_for_timeout(500); idle(); c = code(); check(f'nothing goes astray, {gap} ms', '$$v\\coloneq5$$ is speed, $$v^2$$ squared, $$v+1$$' in c and '# $v+2$' in c, c[-300:])
        new_tab(); page.keyboard.type('x+1'); page.keyboard.press('F5'); page.wait_for_timeout(100); check('to text', kinds() == 'text', kinds()); page.keyboard.press('F5'); page.wait_for_timeout(200); check('and straight back', kinds() == 'math' and field() == 'x+1', (kinds(), field()))
        page.keyboard.press('Enter'); idle(); page.locator('math-field').first.click(); page.wait_for_timeout(100); page.keyboard.press('F5'); page.wait_for_timeout(150); page.keyboard.type('a note'); page.wait_for_timeout(200); check('its result and name stay', 'labels=1' in code() and page.locator('.out .label').inner_text() == 'r1', code()[-200:])
        page.keyboard.press('Home'); page.wait_for_timeout(50); page.keyboard.press('ArrowRight'); page.wait_for_timeout(150); page.keyboard.type('2'); page.wait_for_timeout(150); check('the arrows go into a formula', '$$2x+1$$' in code(), code()[-200:])
        page.get_by_label('Kind of unit').select_option(label='Speed and acceleration'); page.keyboard.press('End'); page.locator('[title="km/h"]').first.click(); page.wait_for_timeout(200); check('palettes work in it', 'llbracket' in code(), code()[-200:])

        new_tab(); typed('u:=2ex+3ey-ez'); c = code(); check('vector on axes', 'u = 2*ex + 3*ey - ez' in c and 'ex, ey, ez =' in c, c[-200:]); check('shown that way', '\n' not in page.locator('.out').first.inner_text().strip() or page.locator('.out').first.locator('.ML__mathbf').count() == 3, page.locator('.out').first.inner_text())
        typed('u*u'); check('dot', page.locator('.out').last.inner_text().startswith('14'), page.locator('.out').last.inner_text()); typed('cross(u,ex)'); page.screenshot(path=SHOTS / 'axes.png'); typed('(a,b)*ex+(c,d)*ey+(k,f)*ez'); page.screenshot(path=SHOTS / 'axes2.png'); check('pairs', 'ex*Matrix([[a, b]]) + ey*Matrix([[c, d]]) + ez*Matrix([[k, f]])' in code() and not page.locator('.out.err').count(), (code()[-250:], page.locator('.out.err').all_inner_texts()))
        page.locator('math-field').first.click(); page.wait_for_timeout(150); action('Column'); check('as a column', page.locator('.out').first.locator('.ML__mathbf').count() == 0 and 'axes=0' in code()); action('ex, ey, ez'); check('and back', page.locator('.out').first.locator('.ML__mathbf').count() == 3); round_trip()
        new_tab(); page.click('button[title^="Vector written with"]'); page.wait_for_timeout(150); page.keyboard.type('1'); page.keyboard.press('Tab'); page.keyboard.type('x^2'); page.keyboard.press('Enter'); idle(); check('from the palette', '1*ex + x**2*ey + c*ez' in code() and not page.locator('.out.err').count(), code()[-200:])
    if PART == 'variables':  # palettes in text, entries of a new matrix, the table of variables
        field = lambda: page.evaluate("document.querySelector('.block.on math-field')?.value"); kinds = lambda: page.evaluate("[...document.querySelectorAll('.block')].map(b => b.className.split(' ')[1]).join(' ')")
        table = lambda: (page.wait_for_timeout(250), idle(), page.evaluate("[...document.querySelectorAll('#variables tbody tr')].map(r => [r.title.slice(7), r.cells[1].innerText.replace(/[\\u200b\\s]+/g, ' ').trim()])"))[2]
        new_tab(); check('no formula button', page.get_by_text('Formula in text').count() == 0)
        page.keyboard.press('F5'); page.keyboard.type('The area is '); page.click('button[title="Definite integral"]'); page.keyboard.type('0'); page.keyboard.press('Tab'); page.keyboard.type('1'); page.keyboard.press('Tab'); page.keyboard.type('x^2'); page.wait_for_timeout(150); page.screenshot(path=SHOTS / 'inline.png')
        check('the integral goes in at the caret, and typing goes into it', kinds() == 'text' and '# The area is $$\\int_0^1' in code() and 'integrate(x**2, (x, 0, 1))' in code(), (kinds(), code()[-200:])); page.keyboard.press('Enter'); idle(); check('and is computed', page.locator('.out').count() == 1 and not page.locator('.out.err').count(), page.locator('.out').all_inner_texts())
        new_tab(); page.keyboard.press('F5'); page.keyboard.type('One two'); [page.keyboard.press('ArrowLeft') for _ in range(4)]; page.click('button[title="Pi"]'); page.keyboard.type('+1'); page.wait_for_timeout(150); check('in the middle of a sentence too', '# One$$\\pi+1$$ two' in code(), code()[-100:])

        new_tab(); check('no variables yet', table() == []); purple = lambda: page.evaluate("(document.querySelector('.block.on math-field').value.match(/d81b84|0b6b2e/g) || []).length")
        size = lambda m, n: (page.get_by_label('Rows', exact=True).fill(str(m)), page.get_by_label('Columns', exact=True).fill(str(n)), page.locator('#left .size button').first.click(), page.wait_for_timeout(150))
        page.keyboard.type('A:='); size(2, 3); page.screenshot(path=SHOTS / 'entries.png'); check('entries named by row and column', purple() >= 6 and all(f'm_{i}_{j}' in code() for i in (1, 2) for j in (1, 2, 3)), (field(), code()[-200:]))
        page.keyboard.type('7'); page.wait_for_timeout(60); left = page.evaluate("document.querySelector('.block.on math-field').value"); check('typing replaces a whole entry', '{bmatrix}7' in left and 'm_{1,1}' not in left and '1,1' not in left, left); page.keyboard.press('Tab'); page.keyboard.type('x'); page.keyboard.press('Enter'); idle()
        check('the others stay names', 'A = Matrix([[7, x, m_1_3], [m_2_1, m_2_2, m_2_3]])' in code() and not page.locator('.out.err').count(), code()[-200:]); check('and look the same in the result', 'm1,3' in re.sub(r'[\s\u200b]', '', page.locator('.out').first.inner_text()), page.locator('.out').first.inner_text())
        size(4, 1); check('vector', 'm_4_1' in code(), code()[-150:]); page.keyboard.press('ControlOrMeta+a'); page.keyboard.press('Backspace'); page.keyboard.type('m:=5'); page.keyboard.press('Enter'); idle(); size(1, 2); check('another letter when m is taken', 'Matrix([[a_1_1, a_1_2]])' in code(), code()[-150:]); page.keyboard.press('Enter'); idle()
        size(12, 12); t = page.evaluate("performance.now()"); page.keyboard.type('123'); page.wait_for_timeout(20); t = page.evaluate("performance.now()") - t; check('a big one stays quick', t < 1500, t); check('and is right', '[[123, a_1_2,' in code(), code()[-900:-700]); page.keyboard.press('ControlOrMeta+a'); page.keyboard.press('Backspace')

        for l in ['f(x):=x^2', 's:=3x+1', 'p:=plot(x^2)', 'E1:=x^2=4', 'L:=[1,2,3]', 'v:=<1,2>', 'w_0:=1/3', 'B:=eye(6)', 'd:=5Unit(m)']: page.keyboard.type(l); page.keyboard.press('Enter'); idle()
        have = dict(table()); page.screenshot(path=SHOTS / 'variables.png'); print(have)
        check('every variable is listed', list(have) == ['A', 'm', 'f', 's', 'p', 'E1', 'L', 'v', 'w_0', 'B', 'd'], list(have))
        check('with what it is', have['m'] == '5' and have['p'] == 'Plot' and have['B'] == 'Matrix, 6 × 6' and have['A'].startswith('Matrix, 2 × 3') and have['v'].startswith('Vector, 2 × 1') and have['f'].startswith('Function') and have['L'].startswith('List, 3 items') and have['E1'].startswith('Equation') and have['s'].replace(' ', '') == '3x+1' and '5' in have['d'], have)
        page.keyboard.type('m:=6'); page.keyboard.press('Enter'); idle(); check('a new value shows', dict(table())['m'] == '6'); page.locator('#variables tr[title="Insert s"]').click(); page.wait_for_timeout(100); check('a click writes the name', field() == 's', field()); page.keyboard.press('ControlOrMeta+a'); page.keyboard.press('Backspace')
        add('code'); page.keyboard.type('import math\nfrom math import sin as si\nz = symbols("z")\nn = 4\nT = "hi"\ndef g(a, b): return a'); page.keyboard.press('Shift+Enter'); idle(); more = dict(table()); check('from Python code', more.get('n') == '4' and more.get('T') == 'Text hi' and more.get('g') == 'Function g(a, b)' and not {'math', 'si', 'z'} & set(more), more)
        page.click('#left button:has-text("Insert 3 × 3 table")') if page.locator('#left button:has-text("Insert 3 × 3 table")').count() else None; idle(); check('tables', any(x.startswith('Table, 3 × 3') for x in dict(table()).values()), table())
        new_tab(); check('each worksheet has its own', table() == []); page.locator('.tab').nth(-2).locator('button').first.click(); check('and gets it back', 'B' in dict(table())); page.wait_for_timeout(700); page.reload(); page.wait_for_selector('#variables'); page.wait_for_timeout(400); check('also after a refresh', 'B' in dict(table())); round_trip()
    if PART == 'notebook':  # math text, and worksheets as Jupyter notebooks
        import json
        K = page.keyboard; mode = lambda m: (page.click(f'#ribbon [data-mode={m}]'), page.wait_for_timeout(150)); on = lambda: page.evaluate("[...document.querySelectorAll('#modes .on')].map(x => x.textContent).join()"); field = lambda: page.evaluate("document.querySelector('.block.on math-field')?.value")
        def export():
            with page.expect_download() as d: page.click('[data-do=notebook]')
            check('the file is called worksheet_N', __import__('re').fullmatch(r'worksheet_\d+\.ipynb', d.value.suggested_filename), d.value.suggested_filename)
            f = TMP / 'out.ipynb'; d.value.save_as(f); return json.loads(f.read_text()), d.value.suggested_filename
        def load(nb, name='in.ipynb'): (TMP / name).write_text(json.dumps(nb)); reopen(TMP / name)
        body = lambda c: ''.join(c['source'])
        new_tab(); mode('mathtext'); K.type('x^2+1/3'); K.press('Enter'); idle(); check('math text is not computed', page.locator('.out').count() == 0 and '# @mathtext@\n# $x^2+\\frac13$' in code(), code()[-200:]); check('and goes on as math text', on() == 'Math text', on())
        K.type('for'); K.press('Enter'); K.press('Backspace'); K.press('ControlOrMeta+a'); K.type('y=2'); K.press('Tab'); page.wait_for_timeout(100); check('a loop word is just a word', 'indent' not in code(), code()[-200:])
        mode('math'); check('it can become math', on() == 'Math' and '# @math@\n# $y=2$' in code(), code()[-200:]); K.press('End'); K.press('Enter'); idle(); n = page.locator('.out').count(); check('that is computed', n == 1, n)
        page.locator('.block:has(.out) math-field').click(); page.wait_for_timeout(150); K.press('Shift+F5'); page.wait_for_timeout(200); check('and back with Shift F5', on() == 'Math text' and page.locator('.out').count() == 0, (on(), page.locator('.out').count())); K.press('ControlOrMeta+z'); page.wait_for_timeout(300); check('undo', '# @math@' in code())
        new_tab(); mode('text'); K.type('Let '); mode('mathtext'); K.type('a>0'); K.press('Escape'); K.type('hold'); page.wait_for_timeout(200); check('math text in a sentence', '# Let $a>0$ hold' in code(), code()[-120:])
        page.locator('.chip').click(); page.wait_for_timeout(200); check('the header shows it', on() == 'Math text', on()); mode('math'); check('and can make it compute', 'Let $$a>0$$' in code(), code()[-120:]); mode('mathtext'); K.press('Escape'); check('or not', 'Let $a>0$ hold' in code(), code()[-120:])
        new_tab(); mode('mathtext'); K.type('b=c'); K.press('F5'); page.wait_for_timeout(200); K.type('is known'); check('text after math text', '# $b=c$ is known' in code(), code()[-120:])
        # every Greek letter, small and capital
        new_tab(); mode('math'); low = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi psi omega'.split(); every = low + [w.capitalize() for w in low]
        def button(w): return page.locator('details.pal').filter(has=page.locator('summary', has_text='Greek')).locator(f'button[title="{w}"]')
        missing = [w for w in every if not button(w).count()]; check('all 48 Greek letters are in the panel', not missing, missing)
        wrong = []
        for w in every:
            page.evaluate("(f => { f.value = ''; f.focus() })(document.querySelector('math-field'))"); button(w).evaluate('b => b.click()'); K.type('+1'); page.wait_for_timeout(230); c = code().strip().split('\n')
            got = next((l for l in c[::-1] if '+ 1' in l), ''); name = {'lambda': 'lamda'}.get(w, w)
            if f"{'\\'}{w}" not in '\n'.join(c[-4:]) or not re.search(rf'\b{name}_? \+ 1', got): wrong.append((w, c[-3:]))
        check('and each can be used in math', not wrong, wrong[:4])
        page.evaluate("(f => { f.value = ''; f.focus() })(document.querySelector('math-field'))")
        for w in ['Pi', 'Alpha', 'Chi', 'omicron', 'Upsilon']: button(w).evaluate('b => b.click()'); K.type('+')
        K.type('2'); K.press('Enter'); idle(); check('a capital Pi is a letter, not 3.14', all(x in last() for x in 'ΠΧΥ') or all(x in last() for x in 'ΠXΥ'), last()); page.screenshot(path=SHOTS / 'greek.png')
        # letters with something around them
        layout = page.locator('details.pal').filter(has=page.locator('summary', has_text='Layout')).locator('button'); titles = layout.evaluate_all('l => l.map(b => b.title)'); check('the layouts are together', len(titles) == 14 and 'Subscript  ( _ )' in titles and page.locator('#left button[title="Power  ( ^ )"]').count() == 1, titles); bad = []
        new_tab()
        for t in titles:
            mode('math'); page.locator(f'#left button[title="{t}"]').click(); page.wait_for_timeout(80); K.press('Enter'); idle()
            if page.locator('.out.err').count() or not re.search(r'\nr\d+ = \w', code().split('# @math@')[-1]) : bad.append((t, code()[-150:]))
        check('every layout can be computed', not bad, bad[:3])
        check('and keeps its look in the result', page.evaluate("[...document.querySelectorAll('.out')].length") == 14 and all(w in code() for w in ('a_upleftn', 'a_lowleftn', 'a_above_b', 'a_below_b')), code()[:600])
        src = code(); (TMP / 'layout.py').write_text(src); ran = subprocess.run([sys.executable, str(TMP / 'layout.py')], capture_output=True, text=True); check('the file runs in plain Python', ran.returncode == 0 and 'a' in ran.stdout, ran.stderr[-400:]); round_trip()
        new_tab(); mode('math'); K.type('y'); page.locator('#left button[title^="Proportional"]').click(); K.type('x'); K.press('Enter'); idle(); check('proportional is shown, not computed', 'propto x' in code() and page.locator('.out').count() == 0, code()[-120:])
        page.locator('#left button[title="Empty set"]').click(); page.locator('#left button[title^="Union"]').click(); K.type('{1}'); K.press('Enter'); idle(); check('the empty set', last().startswith('{1}'), last()); check('there is', page.locator('#left button[title^="There is"]').count() == 1)
        # arrows
        order = page.locator('#left > details > summary').all_inner_texts(); check('Arrows come before Python and Files', order[-3:] == ['Arrows', 'Python', 'Files'], order); pal = page.locator('#left details.pal').filter(has=page.locator('summary', has_text='Arrows')); pal.locator('summary').click()
        new_tab(); mode('math'); bad = []; pal.scroll_into_view_if_needed(); page.screenshot(path=SHOTS / 'arrows.png')
        for t in pal.locator('button').evaluate_all('l => l.map(b => b.title)'):
            page.evaluate("(f => { f.value = ''; f.focus() })(document.querySelector('.block.on math-field'))"); K.type('A'); pal.locator(f'button[title="{t}"]').click(); marked = 'textcolor' in page.evaluate("document.querySelector('.block.on math-field').value")
            if marked: K.press('End')
            K.type('B'); page.wait_for_timeout(230); c = code().strip().split('\n')[-1]; problem = page.locator('.problem:visible').count()
            if problem or not (c.startswith('pass  # ') or t.startswith(('If … then', 'If and only')) and re.search('Implies|Equivalent', c)): bad.append((t, c))
        check('every arrow can be used', not bad, bad[:4]); page.evaluate("(f => { f.value = ''; f.focus() })(document.querySelector('.block.on math-field'))")
        typed('2H_2+O_2->2H_2O'); check('a reaction is only shown', page.locator('.out').count() == 0 and re.search(r'pass  # .*2H_2O\n', code() + '\n'), code()[-150:]); K.type('f:=x'); pal.locator('button[title^="Is sent to"]').click(); K.type('x^2'); K.press('Enter'); idle(); typed('f(3)'); check('x ↦ x² is a function', last().startswith('9'), (last(), code()[-150:])); round_trip()
        labels = page.evaluate("[...document.querySelectorAll('#left button')].filter(b => /^(Double|Triple) integral/.test(b.title)).map(b => b.textContent.replace(/[^a-z]/g, ''))"); check('dy and dz are on the buttons', len(labels) == 4 and all('dxdy' in l for l in labels) and sum('dxdydz' in l for l in labels) == 2, labels)
        # a whole worksheet
        new_tab(); mode('section'); K.type('First'); K.press('Enter'); page.wait_for_timeout(200); mode('text'); K.type('Some text'); K.press('Shift+Enter'); page.wait_for_timeout(200); mode('mathtext'); K.type('g:=2Pi*I'); K.press('Enter'); page.wait_for_timeout(150); mode('math')
        for l in ['int(x^2,x=0..1)', 'plot(x^2,x=0..1)', 'k:=4']: K.type(l); K.press('Enter'); idle()
        K.type('for n in range(1,3):'); K.press('Enter'); K.type('n^k'); K.press('Enter'); K.press('Enter'); idle(); mode('text'); K.type('Half is '); mode('math'); K.type('k/2'); K.press('Enter'); idle(); mode('code'); K.type('print("hi")'); K.press('Shift+Enter'); idle()
        src = code(); nb, name = export(); cells = nb['cells']; kinds = [(c['cell_type'], body(c)) for c in cells]
        check('a notebook file', name.endswith('.ipynb') and nb['nbformat'] == 4 and kinds[0][1].startswith('# ') and kinds[1][1].startswith('from sympy import *\ninit_printing()'), kinds[:2])
        check('a section is a heading', ('markdown', '## First') in kinds, kinds); check('text and math text are Markdown', ('markdown', 'Some text\n\n$$g\\mathrel{:=}2\\pi\\cdot\\mathrm{i}$$') in kinds, kinds[3])
        check('math is code', ('code', 'r1 = integrate(x**2, (x, 0, 1))\nr1') in kinds and ('code', 'k = Integer(4)\nk') in kinds, kinds); check('a loop is one cell', ('code', 'for n in map(Integer, range(1, 3)):\n    display(n**k)') in kinds, kinds)
        i = kinds.index(('markdown', 'Half is $\\frac{k}{2}$')); check('a formula in text is computed below it', kinds[i + 1][0] == 'code' and 'k/2' in kinds[i + 1][1], kinds[i + 1]); given = json.dumps([c.get('outputs') for c in cells]); check('results are in it', 'text/latex' in given and 'image/png' in given and 'hi\\n' in given)
        load(nb); check('opened again it is the same', code().split('\n')[1:] == src.split('\n')[1:], code()[-300:]); page.locator('.tab.on .x').click()
        cells[[k for _, k in kinds].index('k = Integer(4)\nk')]['source'] = ['k = 7\n', 'k']; cells[3]['source'] = 'Other text\n\n$$u^2$$\n\nmore'; load(nb); c = code(); check('changes made in Jupyter are kept', 'k = 7\nk' in c and '# Other text' in c and '# @mathtext@\n# $u^2$' in c and 'integrate(x**2' in c, c[-900:]); page.locator('.tab.on .x').click()
        load({'cells': [{'cell_type': 'markdown', 'source': ['# Week 1\n', 'Look at $x$ and $$y$$ here.\n', '\n', '* one']}, {'cell_type': 'code', 'source': '%matplotlib inline\nq = 5\nprint(q)', 'outputs': []}, {'cell_type': 'markdown', 'source': '## Part'}], 'nbformat': 4, 'nbformat_minor': 2, 'metadata': {}}, 'week.ipynb'); c = code()
        check('any other notebook opens', '# @section@ level=1\n# Week 1' in c and '# Look at $x$ and $y$ here.' in c and '# - one' in c and '# %matplotlib inline\nq = 5' in c and 'level=2\n# Part' in c and page.locator('.tab.on').inner_text().startswith('week'), c[-500:]); page.locator('.block.code .CodeMirror').click(); K.press('Shift+Enter'); idle(); check('and runs', last() == '5', last())
        (TMP / 'bad.ipynb').write_text('nonsense'); reopen(TMP / 'bad.ipynb'); check('a broken one says so', 'could not be opened' in page.locator('#toast').inner_text(), page.locator('#toast').inner_text())
    if PART == 'more':  # percent, ±, statistics, conic sections, sliders
        last = lambda: ' '.join(page.locator('.block').nth(-2).locator('.outs').inner_text().replace('\u200b', '').split()); red = lambda: page.locator('.out.err').all_inner_texts(); math = lambda: (new_tab(), page.click('#ribbon [data-mode=math]')); end = lambda: code()[-400:]
        math()
        for keys, py in (('1.5e-3', 'r1 = 1.5e-3'), ('2e^3', 'r2 = 2*exp(3)'), ('20%*300', 'Rational(20, 100)*300'), ('5±2', '[Integer(5 + 2), Integer(5 - 2)]'), ('x mod 3', 'Mod(x, 3)'), ('convert(1/(x^2-1),parfrac,x)', 'apart(1/(x**2 - 1), x)'), ('nCr(5,2)', 'binomial(5, 2)')):
            typed(keys); check(f'type {keys}', py in end(), end())
        check('no errors in these', not red(), red()); typed('x=(-b±sqrt(b^2-4a*c))/(2a)'); check('both solutions', last().count('=') == 2, last()); typed('plot(±sqrt(1-x^2),x=-1..1)'); check('both halves in one plot', page.locator('.plot').count() == 1 and 'overlay(' in end(), end()); round_trip()
        math(); typed('X:=Normal(0,1)'); typed('P(X>1)'); check('probability', 'probability(X > 1)' in code() and '0.158655' in last(), last()); typed('Y:=2X+3'); typed('E(Y)'); check('expected value', 'mean(Y)' in end() and last().startswith('3'), (last(), end())); typed('std(Y)'); check('deviation', last().startswith('2'), last())
        typed('B:=Binomial(10,1/2)'); typed('P(B=3)'); check('binomial distribution', '15' in last() and '128' in last(), last()); typed('P(1<X<2)'); check('between two numbers', '0.135905' in last(), last())
        typed('median([3,1,2,7])'); typed('linreg([1,2,3],[2,4,7])'); check('a line through points', '0.986842' in last(), last()); check('no errors in statistics', not red(), red()); page.screenshot(path=SHOTS / 'stats.png')
        src = code(); (TMP / 'stats.py').write_text(src); ran = subprocess.run([sys.executable, str(TMP / 'stats.py')], capture_output=True, text=True, env={**os.environ, 'MPLBACKEND': 'agg'}); check('plain Python runs it', ran.returncode == 0 and 'R^2: 0.986842' in ran.stdout, ran.stderr[-400:]); round_trip()
        math(); typed('conic(4x^2+9y^2-8x+36y+4=0)'); check('an ellipse', all(w in last() for w in ('Ellipse', 'center', 'foci', 'eccentricity')), last()); page.screenshot(path=SHOTS / 'conic.png')
        for keys, kind in (('conic(x^2+y^2=9)', 'Circle'), ('conic(y=x^2-4x+7)', 'Parabola'), ('conic(x*y=1)', 'Hyperbola'), ('conic(x^2-y^2=0)', 'Two lines that cross'), ('conic(x+y=1)', 'ValueError')): typed(keys); check(keys, kind in last(), last())
        typed('y^2-x^2=4'); page.locator('math-field').nth(-2).click(); page.wait_for_timeout(200); action('Conic section'); check('from the right panel', 'Hyperbola' in page.locator('.block.on .outs').inner_text(), page.locator('.block.on .outs').inner_text()); page.screenshot(path=SHOTS / 'conic2.png'); src = code(); (TMP / 'conic.py').write_text(src.replace('conic(Eq(x + y, 1))', '0')); ran = subprocess.run([sys.executable, str(TMP / 'conic.py')], capture_output=True, text=True); check('plain Python says it too', ran.returncode == 0 and 'Ellipse\ncenter: (1, -2)' in ran.stdout, ran.stderr[-400:])
        math(); plots = ['polarplot(1+cos(t),t=0..2pi)', 'loglogplot(x^3,x=1..100)', "slopefield(y'=y-x,x=-2..2,y=-2..2,y(0)=1/2)", 'slopefield(y-x,x=-2..2,y=-2..2,[[0,1],[0,1/2]])', 'implicitplot3d(x^2+y^2+z^2=1,x=-1..1,y=-1..1,z=-1..1)', 'densityplot(x*y,x=-1..1,y=-1..1)', 'histogram([1,2,2,3,3,3])', 'barplot([a,b,c],[3,5,2])']
        for n, keys in enumerate(plots): typed(keys); check(keys, page.locator('.plot').count() == n + 1 and not red(), (last(), end()))
        round_trip(); s = page.locator('.plot').nth(1); s.scroll_into_view_if_needed(); s.hover(); page.mouse.wheel(0, 0); page.locator('.plot.space').first.click(position={'x': 200, 'y': 200}); page.screenshot(path=SHOTS / 'moreplots.png')
        # a slider
        math(); typed('a:=2'); typed('b:=a^2'); typed('plot(sin(a*x),x=0..6)'); typed('c:=7'); page.locator('math-field').first.click(); page.wait_for_timeout(300); check('no slider at first', page.locator('.slider').count() == 0); page.locator('#actions').get_by_role('button', name='Off', exact=True).click(); page.wait_for_timeout(300); check('it is switched on in the panel', page.locator('.slider input').count() == 1)
        before = page.locator('.plot > img').get_attribute('src'); r = page.locator('.slider input').bounding_box(); y = r['y'] + r['height'] / 2; page.mouse.move(r['x'] + r['width'] * .6, y); page.mouse.down()
        blank = page.evaluate("() => { window.gaps = 0; window.watch = setInterval(() => { if (!document.querySelector('.plot')) window.gaps++ }, 5) }")
        for k in range(1, 13): page.mouse.move(r['x'] + r['width'] * (.6 + k * .02), y); page.wait_for_timeout(60)
        page.mouse.up(); idle(); page.wait_for_timeout(700); idle(); v = float(page.locator('.slider input').input_value()); outs = page.locator('.outs').all_inner_texts()
        check('it changes the value', v > 5 and f'{v:g}' in page.locator('math-field').first.evaluate('f => f.value') and f'a = {"Integer(" if v == int(v) else ""}{v:g}' in code(), (v, code()[-500:])); got = float(re.sub(r'[^\d.]', '', outs[1].split('=')[-1]) or 0); check('what uses it follows', abs(got - v * v) < 1e-6, (v, outs)); check('the plot too', page.locator('.plot > img').get_attribute('src') != before); check('and nothing flickers', page.evaluate('() => { clearInterval(window.watch); return window.gaps }') == 0)
        page.screenshot(path=SHOTS / 'slider.png'); page.locator('#actions input[title="Slider to"]').fill('20'); page.keyboard.press('Enter'); page.wait_for_timeout(300); check('its ends can be changed', page.locator('.slider input').get_attribute('max') == '20' and 'slider=-10,20,0.1' in code(), code()[-500:]); round_trip()
        page.locator('math-field').first.click(); page.wait_for_timeout(300); page.locator('#actions').get_by_role('button', name='On', exact=True).click(); page.wait_for_timeout(300); check('and off again', page.locator('.slider').count() == 0 and 'slider=' not in code())
        page.locator('math-field').first.click(); page.keyboard.press('ControlOrMeta+z'); page.wait_for_timeout(400); check('undo brings it back', page.locator('.slider').count() == 1)
    if PART == 'equations':  # differential equations: ordinary, partial and stochastic
        last = lambda: ' '.join(page.locator('.block').nth(-2).locator('.outs').inner_text().replace('\u200b', '').split()); red = lambda: page.locator('.out.err').all_inner_texts(); math = lambda: (new_tab(), page.click('#ribbon [data-mode=math]'))
        def runs(name, *want): f = TMP / f'{name}.py'; f.write_text(code()); ran = subprocess.run([sys.executable, str(f)], capture_output=True, text=True, env={**os.environ, 'MPLBACKEND': 'agg'}); check(f'plain Python runs {name}', ran.returncode == 0 and all(w in ran.stdout for w in want), (ran.stdout[-300:], ran.stderr[-300:]))
        math()
        for keys, want in (("dsolve(y'=2y)", 'C'), ("dsolve(y'=2y,y(0)=3)", '3e'), ("dsolve(y''+y=0,y(0)=0,y(pi/2)=1)", 'sin(x)'), ("dsolve([x'(t)=y(t),y'(t)=-x(t)],[x(0)=1,y(0)=0])", 'cos(t)'), ("ndsolve(y'=2y,y(0)=3,x=1)", '22.1671'), ("ndsolve(y'=sin(x*y),y(0)=1,x=2)", '1.8224')): typed(keys); check(keys, want in last(), last())
        plots = ["odeplot(y''+y'/5+sin(y)=0,y(0)=2,y'(0)=0,x=0..20)", "phaseplot([x'(t)=x(t)-x(t)*y(t),y'(t)=x(t)*y(t)-y(t)],[x(0)=2,y(0)=1],t=0..10)", 'sdeplot(dX=2*(1-X)*dt+0.5*dW,X(0)=0,t=0..5,paths=20)']
        for n, keys in enumerate(plots): typed(keys); check(keys, page.locator('.plot').count() == n + 1 and not red(), (last(), red()))
        check('no errors', not red(), red()); page.screenshot(path=SHOTS / 'ode.png'); runs('ode'); round_trip()
        math(); typed("dsolve(y'=y^2+x,y(0)=1)"); check('without a formula it says what to do', 'odeplot' in last(), last()); typed("ndsolve(y'=k*y,y(0)=1,x=1)"); check('a missing value is named', 'a value for k' in last(), last())
        math()
        for keys, want in (('pdsolve(u_t=u_xx,u(x,0)=x*(1-x),u(0,t)=0,u(1,t)=0)', '∑'), ('pdsolve(u_t=u_xx,u(x,0)=sin(pi*x),u(0,t)=0,u(1,t)=0)', 'sin(πx)'), ('pdsolve(u_tt=c^2*u_xx,u(x,0)=exp(-x^2),u_t(x,0)=0)', 'ct'), ('pdsolve(u_t+2*u_x=0,u(x,0)=sin(x))', 'sin(2t−x)'), ('sdesolve(dX=mu*X*dt+sigma*X*dW,X(0)=1)', 'Geometric Brownian motion'), ('sdesolve(dX=theta*(mu-X)*dt+sigma*dW,X(0)=1)', 'dW(s)')): typed(keys); check(keys, want in last() and not red(), last())
        page.screenshot(path=SHOTS / 'pde.png'); runs('pde', 'Ornstein-Uhlenbeck'); round_trip()
        math(); typed("y''+y=0"); page.locator('math-field').first.click(); page.wait_for_timeout(300); page.locator('#actions input[title="Starting value of y"]').fill('5'); action('Solve with start'); check('starting values in the right panel', '5cos(x)' in page.locator('.block.on .outs').inner_text().replace(' ', ''), page.locator('.block.on .outs').inner_text())
        page.locator('math-field').first.click(); page.wait_for_timeout(300); action('Plot solution'); check('and its curve', page.locator('.plot').count() == 1 and not red(), red())
        math(); page.keyboard.type('u_t=k*u_x+x_a', delay=12); check('an index ends by itself', page.evaluate('document.activeElement.value').replace(' ', '') in ('u_{t}=k\\cdotu_{x}+x_{a}', 'u_t=k\\cdotu_x+x_a'), page.evaluate('document.activeElement.value'))
    elif PART == 'sizes':  # dragging the corners of plots
        M = page.mouse; near = lambda a, b, e=8: abs(a - b) <= e
        size = lambda sel: (lambda b: (b['width'], b['height']))(page.locator(sel).last.bounding_box())
        def pull(sel, grip, dx, dy, shift=False):
            page.locator(sel).last.scroll_into_view_if_needed(); b = page.locator(sel).last.locator('xpath=..').locator(f'.grip.{grip}').bounding_box(); x, y = b['x'] + b['width'] / 2, b['y'] + b['height'] / 2
            if shift: page.keyboard.down('Shift')
            M.move(x, y); M.down()
            for i in range(1, 9): M.move(x + dx * i / 8, y + dy * i / 8)
            M.up(); page.keyboard.up('Shift'); page.wait_for_timeout(1500)
        def look(): return json.loads(re.findall(r'plots=(\S+)', code())[-1])[':0'].get('size') if 'plots=' in code() else None
        import json
        for name, line, sel in [('2D', 'plot(sin(x),x=0..6)', '.plot.flat > img'), ('3D', 'plot3d(x*y,x=-2..2,y=-2..2)', '.plot.space canvas'), ('animation', 'animate3d([u*cos(v),u*sin(v),t*u^2],u=0..1,v=-pi..pi,t=-1..1,frames=4)', '.plot.space canvas')]:
            new_tab(); page.click('#ribbon [data-mode=math]'); typed(line); page.locator(sel).last.scroll_into_view_if_needed();
            page.locator(sel).last.click(position={'x': 90, 'y': 60}); page.wait_for_timeout(300); names = {'Title': 'Fart på "æøå" = 50% #1 {a}', 'Name of the x-axis': "tid's t (s)", 'Name of the y-axis': '$\\alpha^2$ = x_1'}; written = lambda: {t: page.locator(f'#actions input[title="{t}"]').input_value() for t in names}
            for t, v in names.items(): f = page.locator(f'#actions input[title="{t}"]'); f.fill(v); f.press('Enter'); page.wait_for_timeout(700)
            w, h = size(sel)
            if 'canvas' in sel: ink = page.evaluate("s => { const c = [...document.querySelectorAll(s)].at(-1), d = c.getContext('2d').getImageData(c.width * .2, 8, c.width * .6, 44).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += d[i] < 128; return n }", sel); check(f'{name}: the title is drawn', ink > 1200, ink)
            pull(sel, 'se', -100, -10); a, b = size(sel); check(f'{name}: a corner follows the mouse and keeps the proportions', near(a, w - 200) and near(a / b, w / h, .04), (w, h, a, b))
            pull(sel, 's', 0, 60); c, d = size(sel); check(f'{name}: an edge changes the height', near(c, a) and near(d, b + 60), (a, b, c, d)); pull(sel, 'se', 40, -50, True); e, f = size(sel); check(f'{name}: with Shift the shape changes', near(e, c + 80) and near(f, d - 50), (c, d, e, f))
            check(f'{name}: nothing else moved', page.locator('.sel').count() == 0 and set(json.loads(re.findall(r'plots=(\S+)', code())[-1])[':0']) - {'size'} <= {'0'} and '"x":' not in code() and '"azim"' not in code(), code()[-300:])
            page.screenshot(path=SHOTS / f'size_{name}.png'); saved = look(); check(f'{name}: it is in the file', saved and near(saved[0], e, 1) and near(saved[1], f, 6), (saved, e, f)); src = code(); (TMP / 's.py').write_text(src)
            with page.expect_download() as dl: page.click('[data-do=notebook]')
            dl.value.save_as(TMP / 's.ipynb'); nb = json.loads((TMP / 's.ipynb').read_text()); meta = [o['metadata'] for q in nb['cells'] for o in q.get('outputs', []) if 'image/png' in o.get('data', {})]; check(f'{name}: and in the notebook', name == 'animation' or meta[-1].get('image/png', {}).get('width') == saved[0], meta)
            page.locator('.tab.on .x').click()
            for kind in ('py', 'ipynb'):
                reopen(TMP / f's.{kind}'); page.click('#runall'); idle(); page.wait_for_timeout(300); g, k = size(sel); page.locator(sel).last.click(position={'x': 90, 'y': 60}); page.wait_for_timeout(300); check(f'{name}: the title and the names of the axes are kept in .{kind}', written() == names, written()); check(f'{name}: opened again from .{kind} it is as large', near(g, e) and near(k, f) and look() == saved, (e, f, g, k)); 
                if kind == 'py': page.locator('.tab.on .x').click()
            page.locator(sel).last.click(position={'x': 90, 'y': 60}); page.wait_for_timeout(300); page.get_by_role('button', name='Usual size', exact=True).click(); page.wait_for_timeout(1200); check(f'{name}: the usual size', near(size(sel)[0], w) and near(size(sel)[1], h) and look() is None, (w, h, size(sel)))
            i = page.locator('#actions input[title="Width of the plot"]'); i.fill('300'); i.press('Enter'); page.wait_for_timeout(1200); check(f'{name}: typed size', near(size(sel)[0], 300), size(sel))
    if PART in ('plots', 'space'):  # moving, zooming and turning
        K, M = page.keyboard, page.mouse
        nums = lambda: page.evaluate("[...document.querySelectorAll('#actions input')].map(i => i.value)")
        val = lambda t: float(page.locator(f'#actions input[title="{t}"]').input_value())
        def put(t, v): f = page.locator(f'#actions input[title="{t}"]'); f.fill(v); f.press('Enter'); page.wait_for_timeout(900)
        def drag(box, dx, dy, x=None, y=None):
            b = box.bounding_box(); x, y = b['x'] + (x or b['width'] / 2), b['y'] + (y or b['height'] / 2); M.move(x, y); M.down()
            for i in range(1, 9): M.move(x + dx * i / 8, y + dy * i / 8)
            M.up(); page.wait_for_timeout(900)
        near = lambda a, b, e=.02: abs(a - b) < e
        pixels = lambda sel: page.evaluate("s => document.querySelector(s).toDataURL().length", sel)
        if PART == 'plots':
            new_tab(); page.click('#ribbon [data-mode=math]'); typed('plot(sin(x),x=0..6)'); flat = page.locator('.plot.flat').first; flat.click(position={'x': 200, 'y': 200}); page.wait_for_timeout(200)
            a, b = val('x from'), val('x to'); check('the axes are in the panel', a < 0 < 6 < b, nums()); drag(flat, -120, 0); check('dragging moves the plot', val('x from') > a + 1 and near(val('x to') - val('x from'), b - a), nums()); check('and selects nothing', page.locator('.sel').count() == 0)
            M.wheel(0, -200); page.wait_for_timeout(900); check('the wheel zooms in', val('x to') - val('x from') < b - a - 1, nums()); flat.dblclick(position={'x': 250, 'y': 200}); page.wait_for_timeout(900); check('a double click goes back', near(val('x from'), a) and 'plots=' not in code(), nums())
            flat.hover(); page.get_by_role('button', name='Zoom to a box that you draw').click(); drag(flat, 100, 60, 200, 100); check('zoom to a box', val('x from') > a + .5 and val('x to') < b - 2 and val('y to') < 1.1, nums())
            put('x from', '-2pi'); put('x to', '10'); check('typed limits, with pi', near(val('x from'), -6.28319) and near(val('x to'), 10), nums()); put('y from', '-2'); put('Title', 'Waves'); put('Name of the x-axis', 'time')
            page.locator('#actions select[title="Style of the axes"]').select_option('boxed'); page.wait_for_timeout(900); page.get_by_role('button', name='Grid', exact=True).click(); page.wait_for_timeout(900); page.screenshot(path=SHOTS / 'plots1.png'); c = code()
            check('it is saved in the file', all(w in c for w in ('plots={', '"Waves"', '"boxed"', '"grid":true', '"time"')), c[-500:])
            flat.click(position={'x': 200, 'y': 200}); page.evaluate("() => { navigator.clipboard.write = async i => { window.clip = (await i[0].getType('image/png')).size } }"); K.press('ControlOrMeta+c'); page.wait_for_timeout(400); check('copied as a picture', (page.evaluate('window.clip') or 0) > 5000, page.evaluate('window.clip'))
            round_trip(); page.click('#runall'); idle(); page.locator('.plot.flat').first.click(position={'x': 200, 'y': 200}); page.wait_for_timeout(300); check('running again keeps the view', near(val('x to'), 10) and 'Waves' in nums(), nums())
            new_tab(); page.click('#ribbon [data-mode=math]'); typed('plot(exp(-x^2),x=-infinity..infinity)'); f = page.locator('.plot.flat').last; drag(f, 80, 0); f.click(position={'x': 200, 'y': 200}); page.wait_for_timeout(300); check('from infinity to ordinary axes', near(val('x from'), -10, 6), nums())
        else:
            # surfaces and solids given by parameters
            ok = lambda n=1: page.locator('.plot.space').count() == n and not page.locator('.out.err').count() and not page.locator('.out.txt').count(); told = lambda: (page.locator('.outs').all_inner_texts()[-2:], code()[-250:])
            new_tab(); page.click('#ribbon [data-mode=math]'); typed('plot3d_parametric_volume([v*u^2*cos(w),v*u^2*sin(w),u],u=0..1,v=0..1,w=0..pi/2)'); check('a solid with parameters', ok() and 'plot3d_parametric_volume([v*u**2*cos(w), v*u**2*sin(w), u], (u, 0, 1), (v, 0, 1), (w, 0, pi/2))' in code(), told())
            s = page.locator('.plot.space').last; before = pixels('.plot.space canvas'); drag(s, 80, 20); check('a solid can be turned', pixels('.plot.space canvas') != before); page.screenshot(path=SHOTS / 'volume1.png')
            src = code(); (TMP / 'volume.py').write_text(src); ran = subprocess.run([sys.executable, str(TMP / 'volume.py')], capture_output=True, text=True, env={**os.environ, 'MPLBACKEND': 'agg'}); check('the solid is drawn by plain Python', ran.returncode == 0, ran.stderr[-400:]); round_trip()
            new_tab(); page.click('#ribbon [data-mode=math]'); typed('r(u,v,w):=<u*sin(v)*cos(w),u*sin(v)*sin(w),u*cos(v)>'); typed('plot3d_parametric_volume(r(u,v,w),u=1..2,v=0..pi,w=0..3pi/2,scaling=constrained)'); check('a solid from a vector function', ok(), told()); page.screenshot(path=SHOTS / 'volume2.png')
            new_tab(); page.click('#ribbon [data-mode=math]'); typed('plot3d_parametric_volume(u,v,w,u=0..1,v=0..1-u,w=0..1-u-v)'); check('limits that depend on each other', ok(), told()); page.screenshot(path=SHOTS / 'volume3.png'); typed('plot3d_parametric_surface(u*cos(v),u*sin(v),v,u=0..1,v=0..6)'); check('a surface with parameters', ok(2) and 'surface3d([u*cos(v), u*sin(v), v], (u, 0, 1), (v, 0, 6))' in code(), told())
            new_tab(); page.click('#ribbon [data-mode=math]'); typed('plot3d(x^2+5y=z,x=-2..2,y=-2..2)'); check('plot3d takes an equation', ok(), told()); typed('plot3d(x*y,x=0..2,y=0..x)'); check('and limits that depend on x', ok(2), told())
            typed('p:=plot3d_parametric_volume([u,v,w],u=0..1,v=0..1,w=0..1)'); typed('q:=plot3d_parametric_line([t,t,2t],t=0..1)'); typed('display(p,q)'); check('a solid and a curve together', ok(5), told()); K.type('plot3d_parametric_volume([u,v,w],u=0..1,v=0..1)'); page.wait_for_timeout(300); K.press('Enter'); idle(); check('what is missing is said', 'three ranges' in page.locator('#page').inner_text(), told())
            # things that once went wrong
            last = lambda: ' '.join(page.locator('.block').nth(-2).locator('.outs').inner_text().split()); new_tab(); page.click('#ribbon [data-mode=math]')
            typed('17 mod 5+1'); check('mod is a remainder', last().startswith('3') and 'Mod(17, 5) + 1' in code(), told()); typed('{x,x^2}'); check('} ends an exponent', 'r2 = {x, x**2}' in code(), told()); typed('<1,2;3,4>'); check('a matrix by rows', 'Matrix([[1, 2], [3, 4]])' in code(), told())
            typed('x:=3'); typed('g(t):=t^2'); typed('solve(x^2=4,x)'); check('solving for a name that has a value', 'already has the value 3' in last(), told()); typed('restart'); typed('solve(x^2=4,x)'); check('restart clears the names', '2]' in last() and "x, g = symbols('x g')" in code(), told())
            (TMP / 'odd.py').write_text('# OpenCADMath worksheet: odd\n# @setup@\nfrom sympy import *\n\n# @math@ plots={":0":{"0":{"x":["a",null],"y":[1,0],"grid":true},"size":[1]}}\n# $\\operatorname{plot}\\left(\\sin\\left(x\\right),x=0..6\\right)$\nplot(sin(x), (x, 0, 6))\n')
            with page.expect_file_chooser() as fc: page.click('[data-do=open]')
            fc.value.set_files(str(TMP / 'odd.py')); page.wait_for_timeout(600); page.click('#runall'); idle(); check('a file with odd plot settings', page.locator('.plot').count() == 1 and page.locator('#actions').inner_text() != '', told())
            for how in ('empty', 'unsaved', 'saved'):
                one = page.context.browser.new_context(accept_downloads=True).new_page(); asked = []; one.on('dialog', lambda d: (asked.append(d.type), d.dismiss())); one.goto(page.url); one.wait_for_selector('math-field'); one.wait_for_timeout(500)
                if how != 'empty': one.click('#ribbon [data-mode=text]'); one.keyboard.type('Work'); one.wait_for_timeout(600)
                if how == 'saved':
                    with one.expect_download(): one.click('[data-do=save]')
                one.close(run_before_unload=True); page.wait_for_timeout(700); check(f'closing the tab, {how}', asked == (['beforeunload'] if how == 'unsaved' else []), asked)
            alone = page.context.browser.new_context(viewport={'width': 390, 'height': 844}); alone.route('**/cdn.jsdelivr.net/**', lambda r: r.abort()); one = alone.new_page(); one.goto(page.url); one.wait_for_selector('#again', state='visible'); one.wait_for_selector('math-field'); check('a phone needs no scrolling sideways', one.evaluate('document.documentElement.scrollWidth <= innerWidth'))
            one.click('#ribbon [data-mode=math]'); one.keyboard.type('1+1'); one.keyboard.press('Enter'); one.wait_for_selector('.out.err'); check('without internet it says so', 'internet' in one.locator('.out.err').inner_text() and not one.locator('.running').count()); alone.unroute('**/cdn.jsdelivr.net/**'); one.click('#again'); one.wait_for_selector('.out.math', timeout=90000); check('and Try again computes it', not one.locator('.out.err').count()); alone.close()
            # errors have a title, and are picked and copied as results are
            new_tab(); page.click('#ribbon [data-mode=math]')
            for keys, kind in (('5%3', 'SyntaxError: Didn’t expect'), ('x^2+', 'SyntaxError: Something'), ('<1,2;3>', 'ValueError: Every row'), ('nosuch(3)', 'NameError: name'), ('<1,2>+<1,2,3>', 'ShapeError')):
                typed(keys); check(f'the error of {keys} has a title', last().startswith(kind) and page.locator('.out.err strong').last.inner_text() == kind.split(':')[0], last())
            check('each error is there once', page.locator('#page').inner_text().count('Didn’t expect') == 1, page.locator('#page').inner_text()); red = page.locator('.out.err').nth(3); n = page.locator('.block').count(); red.click(); check('a click picks the error', 'picked' in red.get_attribute('class') and 'NameError' in page.evaluate('getSelection().toString()'))
            page.screenshot(path=SHOTS / 'errors.png'); clip = page.evaluate("() => { const d = new DataTransfer(); document.body.dispatchEvent(new ClipboardEvent('copy', { clipboardData: d, bubbles: true, cancelable: true })); return d.getData('text/plain') }"); check('it can be copied', clip.startswith("NameError: name 'nosuch'") and 'no function' in clip, clip)
            K.press('Enter'); page.wait_for_timeout(300); K.type('7*6'); page.wait_for_timeout(200); check('Enter makes a new line below it', page.locator('.block').count() == n + 1 and '7' in page.locator('.block').nth(4).locator('math-field').evaluate('f => f.value'), page.locator('.block').count())
            # in space
            new_tab(); page.click('#ribbon [data-mode=math]'); typed('plot3d([u,v*(sqrt(u^2-9)-(4*u)/5),0],u=-1..1,v=0..1,thickness=3)'); said = page.locator('.outs').first.inner_text(); check('a surface that is not real says why', page.locator('.plot').count() == 0 and 'sqrt(u^2 - 9) is not a real number for u from -1 to 1' in said and '9 - u^2 is positive' in said, said)
            typed('plot3d([u,v*(sqrt(9-u^2)-(4*u)/5),0],u=-1..1,v=0..1,thickness=3)'); check('and with the other sign it is drawn', page.locator('.plot.space').count() == 1); page.screenshot(path=SHOTS / 'flat.png')
            new_tab(); page.click('#ribbon [data-mode=math]'); typed('plot3d(x^2-y^2,x=-2..2,y=-2..2,axes=boxed)'); s = page.locator('.plot.space').last; before = pixels('.plot.space canvas'); drag(s, 100, 40); check('dragging turns it', near(val('Turn, in degrees'), -110, 41) and val('Turn, in degrees') != -60 and pixels('.plot.space canvas') != before, nums()); boxed = page.locator('#actions select[title="Style of the axes"]').input_value(); check('with a box around it', boxed == 'boxed', boxed)
            page.screenshot(path=SHOTS / 'plots2.png'); page.get_by_role('button', name='Top', exact=True).click(); page.wait_for_timeout(500); check('from above', val('Tilt, in degrees') == 90, nums()); page.get_by_role('button', name='Default', exact=True).click(); page.wait_for_timeout(500)
            put('x from', '0'); check('a surface for other x', val('x from') == 0 and near(val('x to'), 2.1, .25), nums()); put('z to', '1'); page.screenshot(path=SHOTS / 'plots3.png'); check('z can be cut off', val('z to') == 1, nums()); round_trip()
            new_tab(); page.click('#ribbon [data-mode=math]'); typed('animate3d([u*cos(v),u*sin(v),t*u^2],u=0..1,v=-pi..pi,t=-1..1,frames=6)'); s = page.locator('.plot.space').last; page.wait_for_timeout(500); drag(s, 90, 0); check('an animation turns too', val('Turn, in degrees') != -60, nums()); page.screenshot(path=SHOTS / 'plots4.png')
            new_tab(); page.click('#ribbon [data-mode=code]'); K.insert_text('import matplotlib.pyplot as plt, numpy as np\nX, Y = np.meshgrid(np.linspace(-2, 2, 30), np.linspace(-2, 2, 30))\nplt.figure().add_subplot(projection="3d").contour(X, Y, X*Y)\nplt.show()'); K.press('Shift+Enter'); idle()
            f = page.locator('.plot.flat').last; old = f.locator('> img').get_attribute('src'); drag(f, 80, 0); check('what cannot be drawn here is turned by Python', f.locator('> img').get_attribute('src') != old and 'azim' in code(), code()[-300:])
            new_tab(); page.click('#ribbon [data-mode=code]'); K.insert_text('import matplotlib.pyplot as plt\nfig, (a, b) = plt.subplots(1, 2)\na.plot([1, 4, 2]); b.plot([3, 1, 2])\nplt.show()'); K.press('Shift+Enter'); idle(); f = page.locator('.plot.flat').last; w = f.bounding_box()['width']; drag(f, -40, 0, w * .75); check('two plots side by side move alone', '"1":{"x"' in code() and '"0":{"x"' not in code(), code()[-300:])
    browser.close()
print(f'\n{len(failed)} failed' if failed else '\nall passed'); raise SystemExit(bool(failed))
