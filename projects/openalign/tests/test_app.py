"""Tests in real Chrome.   pip install playwright
python tests/test_app.py          all parts, side by side
python tests/test_app.py edit     one part: align, codons, edit, tree, files, look, home"""
import functools, http.server, os, pathlib, re, subprocess, sys, tempfile, threading
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = pathlib.Path(os.environ.get('SHOTS', tempfile.mkdtemp()))
PARTS = ['align', 'codons', 'edit', 'tree', 'files', 'look', 'home']
if len(sys.argv) < 2:
    jobs = [(n, subprocess.Popen([sys.executable, __file__, n], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)) for n in PARTS]
    for n, j in jobs: print(f'--- {n}\n{j.communicate()[0]}', end='')
    raise SystemExit(any(j.returncode for _, j in jobs))
PART = sys.argv[1]

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
failed = []
def check(name, ok, detail=''):
    print(('ok    ' if ok else 'FAIL  ') + name + ('' if ok else f'\n      {str(detail)[:500]}'))
    if not ok: failed.append(name)

def fasta(text): return {r.split('\n')[0].split()[0]: ''.join(r.split('\n')[1:]) for r in text.split('>')[1:]}

with sync_playwright() as p:
    page = p.chromium.launch(channel='chrome').new_context(viewport={'width': 1440, 'height': 900}, accept_downloads=True).new_page()
    page.set_default_timeout(8000)
    page.on('pageerror', lambda e: check('no page errors', False, e))
    page.on('console', lambda m: m.type == 'error' and check('no console errors', False, m.text))
    page.goto(f'http://127.0.0.1:{srv.server_port}/')

    def do(name): page.click(f'button[data-do={name}]:visible')
    def example(name): page.click(f'[data-example="{name}"]'); page.wait_for_selector('#ribbon', state='visible')
    def paste(text, add=None):
        do('paste'); page.fill('dialog textarea', text)
        if add is not None: page.set_checked('dialog [name=add]', add)
        page.click('dialog .main'); page.wait_for_timeout(150)
    def said(text, t=40000):
        page.wait_for_function("t => { const e = document.querySelector('#toast'); return !e.hidden && e.textContent.includes(t) }", arg=text, timeout=t)
        page.evaluate("document.querySelector('#toast').hidden = true")
    def seqs():
        do('save')
        with page.expect_download() as d: page.click('[data-format=fasta]')
        return fasta(pathlib.Path(d.value.path()).read_text())
    def cell(row, column):  # the middle of a cell on the screen
        b = page.locator('#sheet canvas').bounding_box()
        return b['x'] + 170 + (column + .5) * 14 * .78, b['y'] + 20 + 26 + 19 + 4 + (row + .5) * 19
    def name(row, **k): x, y = cell(row, 0); page.mouse.click(x - 100, y, **k)
    def drag(a, b): page.mouse.move(*a); page.mouse.down(); page.mouse.move(*b, steps=5); page.mouse.up()
    def picked(text): page.click(f'#picked button:has-text("{text}")')
    def state(): return page.inner_text('#state')

    if PART == 'align':
        example('globins.fasta'); before = seqs()
        check('opened', state() == '20 sequences, not aligned', state())
        for program in ('clustalw', 'clustalo'):
            do('align'); page.select_option('[name=program]', program); page.click('dialog .main'); said('Aligned')
            after = seqs()
            check(f'{program}: residues unchanged', {k: v.replace('-', '') for k, v in after.items()} == before)
            check(f'{program}: same length', len({len(v) for v in after.values()}) == 1)
            # The histidine that binds the heme iron: H88 in alpha, H93 in beta, H94 in myoglobin (with Met 1)
            col = lambda n, k: [i for i, c in enumerate(after[n]) if c != '-'][k - 1]
            check(f'{program}: proximal histidine in one column', col('HBA_HUMAN', 88) == col('HBB_HUMAN', 93) == col('MYG_HUMAN', 94), (col('HBA_HUMAN', 88), col('HBB_HUMAN', 93), col('MYG_HUMAN', 94)))
        paste('>a\nMKUV*LBZJ\n>b\nMKVLAA\n', False); do('align'); page.click('dialog .main'); said('Aligned')
        check('unusual letters survive', seqs()['a'].replace('-', '') == 'MKUV*LBZJ', seqs())
        do('undo'); check('undo', seqs() == {'a': 'MKUV*LBZJ', 'b': 'MKVLAA'}); do('redo'); check('redo', len({len(v) for v in seqs().values()}) == 1)
        # Only a block, and stopping
        paste('>a\nMKKKKWWWWACDEFGH\n>b\nMKKKKWWACDEFGH--\n>c\nMKKKKWWWWACDEFGH\n', False)
        drag(cell(0, 5), cell(2, 15)); picked('Align this part'); page.click('dialog .main'); said('Aligned')
        s = seqs(); check('block aligned, rest untouched', all(v[:5] == 'MKKKK' for v in s.values()) and s['b'].replace('-', '') == 'MKKKKWWACDEFGH' and s['b'].endswith('ACDEFGH'), s)
        paste(''.join(f'>s{i}\n{"MKVLAWGHHTEEDKLLPQRSTVNYC" * 40}\n' for i in range(70)), False)
        do('align'); page.select_option('[name=program]', 'clustalw'); page.click('dialog .main'); page.wait_for_function("/Comparing|Joining/.test(document.querySelector('#busy p').textContent)"); do('cancel'); page.wait_for_timeout(200)
        check('cancel', page.is_hidden('#busy') and page.is_hidden('#toast'))

    if PART == 'codons':
        example('cytochrome-b.fasta'); before = seqs()
        do('align'); page.check('[name=codons]'); page.select_option('[name=table]', '2'); page.click('dialog .main'); said('Aligned'); after = seqs()
        check('residues unchanged', {k: v.replace('-', '') for k, v in after.items()} == before)
        check('gaps are whole codons', all(len(m) % 3 == 0 for v in after.values() for m in re.findall('-+', v.rstrip('-'))), after)
        page.check('#asprotein'); page.fill('#find', 'MTN'); check('finds protein in DNA', 'hit' in page.inner_text('#hits'), page.inner_text('#hits'))
        page.screenshot(path=SHOTS / 'codons.png')
        page.uncheck('#asprotein'); page.fill('#find', 'ATGAYN'); check('finds DNA codes', 'hit' in page.inner_text('#hits'))
        name(0); picked('Reverse complement'); a = seqs()['Human'].replace('-', ''); check('reverse complement', a == before['Human'].translate(str.maketrans('ACGT', 'TGCA'))[::-1])
        do('undo'); do('maketree'); page.select_option('[name=method]', 'nj'); page.click('dialog .main'); page.wait_for_selector('#canvas svg')
        nwk = page.evaluate("[...document.querySelectorAll('#canvas .tip')].map(t => t.textContent)")
        check('primates are neighbors', {'Human', 'Chimpanzee', 'Gorilla'} in [set(nwk[i:i + 3]) for i in range(9)], nwk)

    if PART == 'edit':
        paste('>a\nMKVLAWGH\n>b\nMKVLAWGH\n>c\nMKVLAWGH\n')
        page.mouse.click(*cell(1, 3)); page.keyboard.press('Space'); page.keyboard.press('-')
        s = seqs(); check('gaps go into one row', s == {'a': 'MKVLAWGH--', 'b': 'MKV--LAWGH', 'c': 'MKVLAWGH--'}, s)
        page.locator('#sheet canvas').focus(); page.keyboard.press('Backspace'); s = seqs(); check('Backspace removes a gap', s['b'] == 'MKV-LAWGH' and s['a'] == 'MKVLAWGH-', s)
        page.locator('#sheet canvas').focus(); page.keyboard.press('Backspace'); page.keyboard.press('Backspace'); check('but never a residue', seqs()['b'] == 'MKVLAWGH'); said('Only gaps')
        x, y = cell(2, 0); drag((x - 100, y), (x - 100, cell(0, 0)[1] - 9)); check('drag a name to the top', list(seqs()) == ['c', 'a', 'b'], list(seqs()))
        x, y = cell(1, 0); page.mouse.dblclick(x - 100, y); page.fill('dialog [name=name]', 'new <b>'); page.click('dialog .main'); page.wait_for_timeout(100)
        name(1); check('rename', page.inner_text('#picked span') == '1 sequence'); picked('Delete'); check('delete', list(seqs()) == ['c', 'b'])
        x, y = cell(0, 2); drag((x, y - 40), (cell(0, 4)[0], y - 40)); picked('Delete columns'); check('delete columns', set(seqs().values()) == {'MKWGH'}, seqs())
        page.reload(); page.wait_for_selector('#ribbon', state='visible'); check('refresh keeps the work', set(seqs().values()) == {'MKWGH'})
        paste('ACGTACGTACGTACGTACGTACGT', True); said('cannot be added')

    if PART == 'tree':
        example('globins.fasta'); do('maketree'); check('asks to align first', 'Align first' in page.inner_text('dialog')); page.click('dialog .main'); page.click('dialog .main'); said('Aligned')
        for method in ('nj', 'bionj', 'upgma', 'fasttree'):
            do('maketree'); page.select_option('[name=method]', method); page.click('dialog .main')
            page.wait_for_function("m => document.querySelector('#treenote').textContent.startsWith(m)", arg={'nj': 'Neighbor', 'bionj': 'BioNJ', 'upgma': 'UPGMA', 'fasttree': 'FastTree'}[method], timeout=40000)
            tips = page.locator('#canvas .tip').all_text_contents()
            groups = [{'HBA', 'HBAZ', 'HBAT'}, {'HBB', 'HBB1', 'HBD', 'HBG1', 'HBE'}, {'MYG'}]
            kinds = [next((i for i, g in enumerate(groups) if t.split('_')[0] in g), None) for t in tips]
            runs = [k for i, k in enumerate(kinds) if k is not None and (i == 0 or kinds[i - 1] != k)]
            check(f'{method}: alpha, beta and myoglobin each together', len(tips) == 20 and sorted(runs) == [0, 1, 2], tips)
        page.click('[data-view=tree]')
        for layout in ('circle', 'unrooted', 'rect'): page.select_option('#layout', layout); page.wait_for_timeout(100); page.screenshot(path=SHOTS / f'{layout}.png'); check(f'{layout} is drawn', page.locator('#canvas .tip').count() == 20)
        before = page.locator('#canvas .node').count()
        def node(text, i=6): page.locator('#canvas .node').nth(i).click(); page.click(f'#menu button:has-text("{text}")')
        node('Fold'); check('fold', page.locator('#canvas .tip').count() < 20); do('undo'); check('undo unfolds', page.locator('#canvas .tip').count() == 20)
        node('Put the root here'); check('root', page.locator('#canvas .tip').count() == 20 and 'by hand' in page.inner_text('#treenote')); do('midpoint')
        page.locator('#canvas .node').nth(4).click(); page.locator('#menu [data-c]').nth(1).click(); check('color', page.locator('#canvas [fill="#d4752b"]').count() > 1)
        node('Select these'); check('select from the tree', page.is_visible('#picked') and page.locator('#canvas .on').count() > 1)
        page.locator('#canvas').screenshot(path=SHOTS / 'treecolor.png')
        order = page.locator('#canvas .tip').all_text_contents(); do('treeorder'); check('order alignment', list(seqs()) == order)
        for f in ('nwk', 'svg', 'png'):
            do('savetree')
            with page.expect_download() as d: page.click(f'[data-t={f}]')
            data = pathlib.Path(d.value.path()).read_bytes(); check(f'save {f}', len(data) > 400 and {'nwk': b'(', 'svg': b'<svg', 'png': b'\x89PNG'}[f] in data[:5])
            if f == 'nwk': newick = data.decode()
        paste(newick, True); check('reads its own tree', sorted(page.locator('#canvas .tip').all_text_contents()) == sorted(order))

    if PART == 'files':
        gb = 'LOCUS       TEST 60 bp DNA circular\nDEFINITION  A test.\nFEATURES             Location/Qualifiers\n     source          1..60\n     CDS             complement(join(4..12,16..24))\n                     /gene="abc"\n                     /codon_start=1\n     promoter        30..45\n                     /label="P1"\nORIGIN\n        1 ' + 'acgttacatcatgggttacatcatcccgggaaatttcccgggaaatttcccgggaaattt'[:60] + '\n//\n'
        page.locator('#pick').set_input_files([{'name': 'x.gb', 'mimeType': 'text/plain', 'buffer': gb.encode()}])
        check('asks which parts', 'abc, translated' in page.inner_text('dialog') and 'P1' in page.inner_text('dialog'), page.inner_text('dialog')); page.click('[data-all=gene]'); page.click('dialog .main'); page.wait_for_timeout(100)
        s = 'acgttacatcatgggttacatcatcccggg'.upper(); s = (s[3:12] + s[15:24]).translate(str.maketrans('ACGT', 'TGCA'))[::-1]; check('gene is cut out', seqs() == {'abc': s}, (seqs(), s))
        page.locator('#pick').set_input_files([{'name': 'bad.bin', 'mimeType': '', 'buffer': bytes(range(256)) * 9}]); said('not supported')
        page.locator('#pick').set_input_files([{'name': 'x.txt', 'mimeType': '', 'buffer': b'this is just a text, with words.'}]); said('not recognised')
        page.locator('#pick').set_input_files([{'name': 't.nwk', 'mimeType': '', 'buffer': b"((a:1,b:2)0.9:1,(c:1,'d e':1)0.5:1);"}]); page.wait_for_selector('#canvas svg'); check('Newick', page.locator('#canvas .tip').count() == 4 and '90' in page.text_content('#canvas'))
        paste('>a\nMKVL-W\n>b\nMKVLAW\n', False)
        for f in ('clustal', 'phylip', 'nexus', 'stockholm', 'msf'):
            do('save')
            with page.expect_download() as d: page.click(f'[data-format={f}]')
            page.locator('#pick').set_input_files([{'name': d.value.suggested_filename, 'mimeType': '', 'buffer': pathlib.Path(d.value.path()).read_bytes()}]); page.wait_for_timeout(150); check(f'{f} there and back', seqs() == {'a': 'MKVL-W', 'b': 'MKVLAW'}, seqs())
        for f in ('svg', 'png'):
            do('save')
            with page.expect_download() as d: page.click(f'[data-picture={f}]')
            check(f'picture {f}', len(pathlib.Path(d.value.path()).read_bytes()) > 1500)

    if PART == 'look':
        example('globins.fasta'); do('align'); page.click('dialog .main'); said('Aligned')
        seen = set()
        for value in page.locator('#palette option').evaluate_all('o => o.map(x => x.value)'):
            page.select_option('#palette', value); page.wait_for_timeout(60); shot = page.locator('#sheet canvas').screenshot(path=SHOTS / f'color-{value}.png'); seen.add(shot)
        check('every palette looks different', len(seen) >= 13, len(seen))
        page.select_option('#palette', 'custom'); page.locator('#legend input').first.fill('#123456'); page.wait_for_timeout(80); check('own color', page.locator('#legend input').first.input_value() == '#123456')
        page.set_viewport_size({'width': 390, 'height': 800}); page.wait_for_timeout(150); page.screenshot(path=SHOTS / 'phone.png'); check('no sideways scrolling on a phone', page.evaluate('document.documentElement.scrollWidth') <= 390)
        page.set_viewport_size({'width': 1440, 'height': 900})
        # 400 sequences of 20,000 columns must stay smooth
        paste(''.join(f'>s{i}\n{"MKVLAWGHHTEEDKLLPQRSTVNYC" * 800}\n' for i in range(400)), False)
        page.wait_for_function("document.querySelector('#state').textContent.startsWith('400')")
        ms = page.evaluate("""async () => { const s = document.querySelector('#sheet'), t = performance.now(); for (let i = 1; i <= 20; i++) { s.scrollTo(i * 5000, i * 150); await new Promise(requestAnimationFrame); } return (performance.now() - t) / 20 }""")
        check(f'large file scrolls ({ms:.0f} ms a frame)', ms < 60)

    if PART == 'home':
        front = lambda: page.is_visible('#start') and page.is_hidden('#ribbon') and page.is_hidden('#picked')
        example('globins.fasta'); page.wait_for_timeout(100)
        check('Classic is the default', page.input_value('#palette') == 'classic')
        name(1); page.click('#logo'); page.wait_for_timeout(200); check('logo leads to the front page', front())
        page.click('#continue button'); check('continue', state().startswith('20') and page.is_visible('#ribbon'))
        do('align'); page.go_back(); page.wait_for_timeout(200); check('Back leads to the front page and closes dialogs', front() and page.locator('dialog[open]').count() == 0)
        page.go_forward(); page.wait_for_timeout(200); check('Forward leads to the work', page.is_visible('#ribbon') and state().startswith('20'))
        page.reload(); page.wait_for_timeout(400); check('refresh stays in the work', page.is_visible('#ribbon') and state().startswith('20'))
        page.go_back(); page.wait_for_timeout(400); check('Back after a refresh', front()); page.reload(); page.wait_for_timeout(400); check('refresh stays on the front page', front() and page.is_visible('#continue'))
        paste('>a\nACGT\n>b\nACGA\n'); check('something new replaces it', list(seqs()) == ['a', 'b'] and page.input_value('#palette') == 'classic', state())
        page.click('#logo'); page.wait_for_timeout(200); paste('((a:1,b:2):1,c:1);'); page.wait_for_selector('#canvas svg'); check('a tree alone is new too', page.is_hidden('#sheet') and page.locator('#canvas .tip').count() == 3)
        page.go_back(); page.wait_for_timeout(200); check('one step back is enough', front())
        example('globins.fasta'); page.wait_for_timeout(150); box = page.locator('#sheet canvas'); before = box.screenshot()
        page.mouse.move(700, 300); page.keyboard.down('Control'); page.mouse.wheel(0, -300); page.keyboard.up('Control'); page.wait_for_timeout(200)
        check('pinching does not zoom', box.screenshot() == before and page.evaluate('visualViewport.scale') == 1)
        do('bigger'); page.wait_for_timeout(100); check('the button does', box.screenshot() != before)
        shot = box.screenshot
        for _ in range(12): do('smaller')
        page.wait_for_timeout(500); check('zoomed far out', shot() != before)
        page.mouse.move(5, 5); page.reload(); page.wait_for_timeout(500); check('a refresh starts at the normal size', shot() == before)
        for _ in range(12): do('smaller')
        page.wait_for_timeout(500)
        page.evaluate("() => { const s = JSON.parse(sessionStorage.openalign); s.view.zoom = 2; window.onpagehide = () => { sessionStorage.openalign = JSON.stringify(s); }; }")
        page.reload(); page.wait_for_timeout(500); check('an old saved zoom is ignored', shot() == before)
        for _ in range(12): do('smaller')
        page.click('#logo'); page.wait_for_timeout(200); example('globins.fasta'); page.wait_for_timeout(300); page.screenshot(path=SHOTS / 'default.png')
        check('a new file starts at the normal size', shot() == before)

raise SystemExit(bool(failed))
