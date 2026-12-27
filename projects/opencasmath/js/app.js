import { MathfieldElement, convertLatexToMarkup } from '../vendor/mathlive/mathlive.min.mjs';
import { Kernel } from './kernel.js';
import { formulas, newBlock, newDoc, analyse, toPython, fromPython, setHelpers, nextLabel, CURRENCIES, validName, nameToLatex, needs, uid, nest, outer, inner, indentLines, keyword, opens } from './worksheet.js';
import { flatPlot, spacePlot, lookOf, axesOf } from './plot.js';
import { toHTML, toMarkdown, chip, esc, INK, MACROS } from './markdown.js';
import { PALETTES, matrix } from './palettes.js';
import { readPaste } from './paste.js';
import { titled, translate, newContext, unitLatex, uncolor, PINK, GREEN, MARKED, mark } from './translate.js';
import { FUNCTIONS, PYTHON, byName, search, typeset, template, word } from './functions.js';
import { toNotebook, fromNotebook } from './notebook.js';
import { openVector, leaveDots, leaveIndex, closeSet, overConstant, typeWord, leaveBox, suggestKey, suggestMath, offer, hide as hideSuggestions } from './typing.js';
import { SYMPY, BUILTINS } from './sympy-names.js';
import * as store from './store.js';

const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...kids) => {
  const { data, ...rest } = props, e = Object.assign(document.createElement(tag), rest);
  if (data) Object.assign(e.dataset, data);
  e.append(...kids.filter(k => k !== null && k !== undefined && k !== false && k !== 0)); return e;
};
const btn = (label, title, onclick, cls = '') => el('button', { textContent: label, title, onclick, className: cls, type: 'button' });
// The typesetter has no \substack, and rows with fractions in them need some room
const roomy = latex => latex.replace(/\\bmod(?![A-Za-z])/g, '\\;\\mathrm{mod}\\;').replace(/\\substack\{((?:[^{}]|\{[^{}]*\})*)\}/g, (_, x) => x.replace(/\\\\/g, ',\\,'))
  .replace(/\\begin\{matrix\}((?:(?!\\begin\{)[^])*?)\\end\{matrix\}/g, (m, x) => /\\frac/.test(x) ? `\\begin{matrix}${x.replace(/\\\\(?!\[)/g, '\\\\[0.5em]')}\\end{matrix}` : m);
const tex = (latex, mode = 'math') => convertLatexToMarkup(roomy(latex), { defaultMode: mode, macros: MACROS });

// ================================================================ state
let savedRange = null; // the caret in text, kept while a header control is used
let docs = [], doc, infos = new Map(), activeId = null, py = { text: '', ranges: new Map() };
const files = new Map(); // name -> Uint8Array
const views = new Map(); // block id -> { root, body, outs, field?, cm?, focus() }
const live = new Set(); // blocks computed by the Python that is running now
const byId = id => doc.blocks.find(b => b.id === id);
const active = () => byId(activeId);

MathfieldElement.fontsDirectory = null; // the page's stylesheet already provides them
MathfieldElement.soundsDirectory = null;

const kernel = new Kernel((kind, text) => {
  $('#status').className = kind; $('#state').textContent = text;
  $('#stop').disabled = kind !== 'busy'; $('#again').hidden = kind !== 'error';
});

let saveTimer, codeTimer;
const persist = () => {
  clearTimeout(saveTimer);
  store.save('state', { docs, active: doc.id, python: !document.body.classList.contains('no-bottom') }).catch(() => toast('This browser isn’t letting the page remember your work during a refresh. Use Save to keep it.'));
};
function touched() { // after any edit
  clearTimeout(saveTimer); saveTimer = setTimeout(persist, 500);
  clearTimeout(codeTimer); codeTimer = setTimeout(refresh, 120);
  clearTimeout(histTimer); histTimer = setTimeout(checkpoint, 400);
}
function refresh() { // re-translate and update everything derived from the source
  clearTimeout(codeTimer);
  infos = analyse(doc); py = toPython(doc, infos);
  for (const b of doc.blocks) {
    const v = views.get(b.id); if (!v) continue;
    const i = infos.get(b.id);
    v.body.style.marginLeft = b.indent ? b.indent * 30 + 'px' : ''; v.root.classList.toggle('inner', !!b.indent); v.root.classList.toggle('plain', !!b.plain);
    if (i?.part && b.outputs.length) { b.outputs = []; drawOutputs(b); } // the output belongs below the last line
    if (b.type === 'math') drawSlider(b, v);
    if (b.type === 'math') { v.problem.textContent = i.error && activeId !== b.id && !b.outputs.some(o => o.text === titled(i.error)) ? titled(i.error) : ''; v.problem.hidden = !v.problem.textContent; }
    v.outs.classList.toggle('stale', b.outputs.length > 0 && b.ranSource !== undefined && b.ranSource !== source(b));
  }
  showCode(); drawOwnUnits();
}
const lineSource = b => `${b.indent || 0} ${b.latex}`;
const groupOf = (b, all = infos) => (all.get(b.id)?.group || []).map(byId).filter(Boolean); // the lines of the loop or function b is in
const source = b => b.plain ? '' : b.type === 'math' ? infos.get(b.id)?.group && !infos.get(b.id).part ? groupOf(b).map(lineSource).join('\n') : b.latex : b.type === 'text' ? formulas(b.md).join('\n') : b.type === 'code' ? b.code : b.type === 'table' ? JSON.stringify([b.name, b.file, b.csv, b.columns, b.rows]) : '';

// ================================================================ outputs
function renderOut(item, block) {
  const o = el('div', { className: 'out ' + { math: 'math', text: 'txt', error: 'err', image: 'img', movie: 'img', table: 'tab' }[item.type] });
  if (item.type === 'math') o.innerHTML = tex(item.latex);
  else if (item.type === 'text') o.append(el('pre', { textContent: item.text.replace(/\n$/, '') }));
  else if (item.type === 'image') o.append(block && item.plot ? plotBox(item, block, o) : el('img', { src: 'data:image/png;base64,' + item.data, alt: 'Plot' }));
  else if (item.type === 'movie') o.append(movie(item, block, o));
  else if (item.type === 'error') { const kind = /^[A-Z]\w*(?=:|$)/.exec(item.text)?.[0] || ''; o.append(el('div', {}, el('strong', { textContent: kind }), item.text.slice(kind.length) + (item.line ? `  (line ${item.line})` : ''), ...(item.hint ? [el('small', { textContent: item.hint })] : []))); }
  else if (item.type === 'table') o.append(dataTable(item));
  if (block) {
    o.addEventListener('click', e => { if (!range && !e.shiftKey && !e.target.closest('button, input') && getSelection().isCollapsed) pickOut(o, item, block); });
    if (item.type === 'math') o.addEventListener('dblclick', e => { // one entry of a matrix, a numerator, or else the number or name itself
      const all = o.firstElementChild, cell = e.target.closest('[class*=vlist] > *'), n = cell && all.contains(cell) && !cell.querySelector('[class*=vlist]') ? cell : e.target;
      if (n !== o && all.contains(n) && n.textContent.trim()) { unpick(); getSelection().selectAllChildren(n); }
    });
    o.addEventListener('contextmenu', () => { if (picked?.el !== o && getSelection().isCollapsed) pickOut(o, item, block); });
  }
  const own = item.name || item.value && block?.type === 'math' && block.label && infos.get(block.id)?.target === `r${block.label}` && `r${block.label}`;
  if (own && block) o.append(btn(own, `This result is called ${own}. Click to use it in a new math line.`, () => insertAfter(block, newBlock('math', { latex: `r${block.label}` })).focus(), 'label'));
  return o;
}
// Clicking a result selects it, so that it can be copied; dragging or double-clicking selects a part of it
let picked = null;
function pickOut(el, item, block) {
  unpick(); document.activeElement?.blur?.(); picked = { el, item, block }; el.classList.add('picked');
  if (item.plot && block.plotAt !== item.plot.block + item.plot.n) { block.plotAt = item.plot.block + item.plot.n; drawPanel(); }
  if (el.firstElementChild && item.type !== 'movie' && item.type !== 'image') getSelection().selectAllChildren(el.firstElementChild);
}
function unpick() { if (!picked) return; picked.el.classList.remove('picked'); picked = null; getSelection().removeAllRanges(); }
addEventListener('pointerdown', e => { if (!e.shiftKey && !(e.button && picked?.el.contains(e.target))) unpick(); }, true);
addEventListener('focusin', () => { if (picked && document.activeElement !== document.body) unpick(); });
addEventListener('keydown', e => {
  if ((e.key === 'Backspace' || e.key === 'Delete') && !range && document.activeElement === document.body && !waiting) { e.preventDefault(); return; } // some browsers go back a page
  if (!picked || e.metaKey || e.ctrlKey || e.altKey || !/^(Escape|Enter|Arrow\w+)$/.test(e.key)) return;
  const b = picked.block; e.preventDefault(); e.stopImmediatePropagation(); unpick();
  if (e.shiftKey && /Up|Down/.test(e.key)) { setRange(b.id, b.id); return; } // the line it came from as well
  if (e.key === 'Enter') { // a new line below it, or the empty one that is there already
    const n = doc.blocks[doc.blocks.indexOf(b) + 1]; if (n?.type === 'math' && isBlank(n) && n.depth === b.depth) { views.get(n.id).focus(); return; }
    checkpoint(); insertAfter(b, newBlock('math')).focus(); touched(); return;
  }
  views.get(b.id)?.focus('end');
}, true);
// A result as math that can be edited again. Its Python form is exact (I, log, exp), so that comes first
function editable(item) {
  const works = x => { try { translate(x, newContext()); return true; } catch { return false; } };
  const got = item.text && readPaste(item.text); if (got?.length === 1 && works(got[0].latex)) return got[0].latex;
  const own = (item.raw || item.latex).replace(/\\left\[\\begin\{matrix\}/g, '\\begin{bmatrix}').replace(/\\end\{matrix\}\\right\]/g, '\\end{bmatrix}'); return works(own) ? own : '';
}
function copyResult(e) {
  if (range) return;
  let whole = picked?.el.isConnected ? picked : null; const s = getSelection();
  if (!whole) {
    if (s.isCollapsed || !s.rangeCount) return;
    const up = n => (n.nodeType === 1 ? n : n.parentElement), el = up(s.getRangeAt(0).commonAncestorContainer).closest('.outs > .out.math'); if (!el) return;
    const b = byId(el.closest('.block').dataset.id), item = b?.outputs[[...el.parentElement.children].indexOf(el)]; if (!item) return;
    // Part of it reads as text when it lies on one line; half a fraction or half a matrix doesn't
    const r = s.getRangeAt(0), row = n => up(n).closest('[class*=vlist] > *'), text = s.toString().replace(/[\u200b\u2061\s]+/g, '').replace(/−/g, '-').replace(/[⋅·]/g, '*');
    if (text && row(r.startContainer) === row(r.endContainer) && !r.cloneContents().querySelector('[class*=vlist], svg')) { e.preventDefault(); e.stopImmediatePropagation(); e.clipboardData.setData('text/plain', text); return; }
    pickOut(el, item, b); whole = picked;
  }
  e.preventDefault(); e.stopImmediatePropagation();
  const { item, el } = whole, data = (type, x) => e.clipboardData.setData(type, x);
  if (item.type === 'math') { data('text/plain', item.text || item.latex); const m = editable(item); if (m) data('application/x-opencadmath-math', m); }
  else if (item.type === 'error') data('text/plain', item.text.trimEnd() + (item.line ? `  (line ${item.line})` : '') + (item.hint ? `\n${item.hint}` : ''));
  else if (item.type === 'text') data('text/plain', item.text.trimEnd());
  else if (item.type === 'table') data('text/plain', [['', ...item.columns], ...item.rows.map((r, i) => [item.index[i], ...r])].map(r => r.join('\t')).join('\n'));
  else { // a plot, or the picture that an animation is at
    copyPicture(el);
  }
}
function copyPicture(el) {
  const canvas = el.querySelector('canvas'), bytes = Uint8Array.from(atob((canvas ? canvas.toDataURL('image/png') : el.querySelector('img').src).split(',')[1]), c => c.charCodeAt(0));
  navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([bytes], { type: 'image/png' }) })]).then(() => toast('Picture copied.'), () => toast('The browser blocked copying the picture.'));
}
for (const t of ['copy', 'cut']) document.addEventListener(t, copyResult, true);
document.addEventListener('paste', e => { // a copied result: as math in a line, as a formula in text
  const latex = e.clipboardData.getData('application/x-opencadmath-math'), b = active(), v = b && views.get(b.id); if (!latex || range) return;
  if (inline && inFormula(e)) { e.preventDefault(); e.stopImmediatePropagation(); inline.field.insert(latex, { format: 'latex', selectionMode: 'after' }); inline.field.dispatchEvent(new Event('input')); return; }
  const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); checkpoint(); };
  if (v?.field && e.composedPath().includes(v.field)) { stop(); v.field.insert(latex, { format: 'latex', selectionMode: 'after' }); b.latex = plain(v.field.value); }
  else if (v?.text?.contains(e.target)) { stop(); const r = getSelection().getRangeAt(0), h = el('div'); h.innerHTML = chip(latex); r.deleteContents(); r.insertNode(h.firstChild); r.collapse(false); v.sync(); }
  else if (document.activeElement === document.body) { stop(); unpick(); put(newBlock('math', { latex })).auto = false; views.get(activeId)?.focus('end'); }
  else return;
  refresh(); touched(); checkpoint();
}, true);
// ---- plots that can be moved, zoomed and turned
for (const t of ['focusin', 'change']) $('#actions').addEventListener(t, e => { if (e.target.matches('input')) e.target.dataset.was = e.target.value; });
function freshPanel() { // new numbers, with the caret where it was; not while somebody is typing one
  const at = document.activeElement, name = $('#actions').contains(at) && (at.title || at.textContent); if (at?.matches?.('#actions input') && at.dataset.was !== at.value) return;
  drawPanel(); if (!name) return; const now = [...$('#actions').querySelectorAll('input, select, button')].find(x => (x.title || x.textContent) === name); now?.focus({ preventScroll: true }); if (now?.matches('input')) now.select();
}
const lookName = p => `${p.block.split(':')[1] || ''}:${p.n}`;
const isPlot = o => !!o.plot && Object.keys(o.plot.axes).length > 0;
function plotBox(item, b, o) {
  const p = item.plot, name = lookName(p); p.look = b.looks?.of[name] || {};
  const keep = () => { b.looks = { source: source(b), of: { ...b.looks?.of, [name]: p.look } }; };
  const box = (item.scene || item.scenes ? spacePlot : flatPlot)(item.scenes ? Object.assign(item, { scene: item.scene || item.scenes[0] }) : item, {
    picked: () => picked?.el === o, pick: () => pickOut(o, item, b),
    redraw: async () => { const d = doc; keep(); const now = await kernel.send('replot', { doc: d.id, block: p.block, n: p.n, look: item.plot.look }); if (!now && d === doc && d.blocks.includes(b)) run(b); return now; }, // gone after a reload: make it again
    changed: () => { p.look = item.plot.look; keep(); touched(); if (activeId === b.id) freshPanel(); },
  });
  Object.defineProperty(item, 'box', { value: box, enumerable: false, configurable: true, writable: true }); return box;
}
// What the panel at the right has for a plot
const number = s => { const m = /^\s*([-+−]?)\s*(\d*\.?\d*(?:e[-+]?\d+)?)\s*\*?\s*(pi|π)?\s*(?:\/\s*(\d+\.?\d*))?\s*$/i.exec(s); if (!m || !m[2] && !m[3]) return NaN; return (m[1] && m[1] !== '+' ? -1 : 1) * (m[2] ? +m[2] : 1) * (m[3] ? Math.PI : 1) / (m[4] ? +m[4] : 1); };
function plotPanel(b, { h, row, acts, field, note }) {
  const all = b.outputs.filter(isPlot); if (!all.length) return false;
  const item = all.find(o => o.plot.block + o.plot.n === b.plotAt) || all.at(-1), box = item.box; if (!box) return false;
  const [k, a] = axesOf(item), look = lookOf(item, k), space = a.space, names = space ? ['x', 'y', 'z'] : ['x', 'y'], get = n => look[n] ?? a[n];
  const redraw = () => { box.control.ask(); if (space && item.scene) drawPanel(); }, set = (n, v) => { if (v === undefined) delete look[n]; else look[n] = v; redraw(); };
  h('Plot'); acts(btn('Zoom in', 'Closer', () => box.control.zoom(1.5)), btn('Zoom out', 'Further away', () => box.control.zoom(1 / 1.5)), btn('Reset view', 'Back to the first view', () => { box.control.reset(); drawPanel(); }));
  if (space) {
    const turn = field(Math.round(get('azim')), 'Turn, in degrees', '52px'), tilt = field(Math.round(get('elev')), 'Tilt, in degrees', '52px'), go = (z, e) => { look.azim = z; look.elev = e; redraw(); };
    turn.onchange = tilt.onchange = () => { const z = number(turn.value), e = number(tilt.value); if (isFinite(z) && isFinite(e)) go(z, Math.max(-90, Math.min(90, e))); };
    row('Turn', turn, 'tilt', tilt); acts(btn('Default', 'The usual view', () => go(-60, 30)), btn('Top', 'From above', () => go(-90, 90)), btn('Front', 'Along the y-axis', () => go(-90, 0)), btn('Side', 'Along the x-axis', () => go(0, 0)));
  }
  h('Size'); const [wide, high] = box.control.size().map((v, i) => field(v, i ? 'Height of the plot' : 'Width of the plot', '58px'));
  wide.onchange = high.onchange = () => { const w = Math.round(number(wide.value)), h = Math.round(number(high.value)); if (w > 0 && h > 0) box.control.resize(Math.max(160, Math.min(1600, w)), Math.max(120, Math.min(1600, h))); };
  row('Width', wide, 'height', high); if (item.plot.look?.size) acts(btn('Usual size', 'As large as it was at first', () => box.control.usual()));
  h('Axes');
  if (item.type !== 'movie' || space) for (const n of names) {
    const now = a.infinite && !look[n] ? ['−∞', '∞'] : get(n).map(v => String(+v.toPrecision(6))), lo = field(now[0], `${n} from`, '74px'), hi = field(now[1], `${n} to`, '74px');
    lo.onchange = hi.onchange = () => {
      if (!lo.value.trim() && !hi.value.trim()) { set(n); return; } const v = [number(lo.value), number(hi.value)]; if (!v.every(isFinite)) return;
      if (v[0] >= v[1]) { toast('The first number has to be smaller than the second.'); return; } if (a[n + 'log'] && v[0] <= 0) { toast('A logarithmic axis can only show numbers above 0.'); return; } set(n, v);
    };
    row(a[n + 'label'] && a[n + 'label'].length < 4 ? a[n + 'label'] : n, lo, 'to', hi);
  }
  const style = el('select', { ariaLabel: 'Style of the axes', title: 'Style of the axes' }, ...[['normal', 'Normal'], ['boxed', 'Boxed'], ['none', 'None']].map(([v, t]) => el('option', { value: v, textContent: t, selected: v === get('style') }))); style.onchange = () => set('style', style.value); row('Style', style);
  const flip = (t, tip, n) => btn(t, tip, () => set(n, !get(n)), get(n) ? 'on' : '');
  acts(flip('Grid', 'Lines at the numbers', 'grid'), flip('Equal scale', 'One step is as long on every axis', 'equal'), ...(space ? [] : [flip('Log x', 'Logarithmic x-axis', 'xlog'), flip('Log y', 'Logarithmic y-axis', 'ylog')]));
  h('Labels'); for (const [n, t] of [['title', 'Title'], ...names.map(x => [x + 'label', x])]) { const i = field(get(n) ?? '', t === 'Title' ? 'Title' : `Name of the ${t}-axis`); i.style.flex = '1'; i.onchange = () => set(n, i.value); row(t, i); }
  h('Copy'); acts(btn('Picture', 'Copy the plot as you see it', () => copyPicture(box)), ...(b.type === 'math' && infos.get(b.id)?.code ? [btn('Python', 'Copy this line as Python', () => copy(infos.get(b.id).code))] : []));
  note(space ? 'Drag the plot to turn it. Hold Shift to slide it. Click it and scroll to zoom.' : 'Drag the plot to move it. Click it and scroll to zoom. An empty height fits itself to the curve.'); return true;
}
// An animation: its pictures one after another, with a button to stop and a slider to look at one of them
function movie(item, b, o) {
  const space = item.scenes && b && plotBox(item, b, o), frames = item.scenes || item.frames, img = space || el('img', { alt: 'Animation' }), at = el('input', { type: 'range', min: 0, max: frames.length - 1, value: 0, ariaLabel: 'Picture' });
  const pictures = space ? [] : frames.map(f => { const p = new Image(); p.src = 'data:image/png;base64,' + f; return p; }); // decoded ahead, so that it runs smoothly
  const show = i => { if (space) { item.scene = frames[i]; space.control.show(frames[i]); } else img.src = item.scenes ? 'data:image/png;base64,' + item.frames[0] : pictures[i].src; at.value = i; }, box = el('div', { className: 'movie' }); let timer = 0;
  const set = on => { clearInterval(timer); timer = on ? setInterval(() => { if (!box.isConnected) { if (seen) clearInterval(timer); return; } seen = true; show((+at.value + 1) % frames.length); }, 120) : 0; play.textContent = on ? 'Pause' : 'Play'; };
  let seen = false; const play = btn('Pause', 'Play or pause the animation', () => set(!timer));
  at.oninput = () => { set(false); show(+at.value); };
  box.append(img, el('div', {}, play, at)); show(0); set(!matchMedia('(prefers-reduced-motion: reduce)').matches); return box;
}
function dataTable(item, onpick) {
  const t = el('table', { className: 'data' });
  t.append(el('thead', {}, el('tr', {}, el('th'), ...item.columns.map((c, i) => el('th', { title: `Column ${i}` }, ...(onpick ? [el('small', { textContent: i })] : []), c)))));
  t.append(el('tbody', {}, ...item.rows.map((r, ri) => el('tr', {}, el('th', { textContent: item.index[ri] }), ...r.map((c, ci) => el('td', { textContent: c, data: { r: ri, c: ci } }))))));
  if (onpick) t.onclick = e => { const td = e.target.closest('td'); if (td) { t.querySelector('.pick')?.classList.remove('pick'); td.classList.add('pick'); onpick(+td.dataset.r, +td.dataset.c, td.textContent); } };
  const w = el('div', {}, el('div', { className: 'twrap' }, t)), [r, c] = item.shape;
  if (r > item.rows.length || c > item.columns.length) w.append(el('div', { className: 'note', textContent: `Showing ${item.rows.length} of ${r} rows, ${item.columns.length} of ${c} columns` }));
  return w;
}
function drawOutputs(b) {
  const v = views.get(b.id); if (!v) return;
  if (b.type === 'table') { drawTable(b, v); v.outs.replaceChildren(...b.outputs.filter(o => o.type !== 'table').map(o => renderOut(o, b))); }
  else v.outs.replaceChildren(...b.outputs.map(o => renderOut(o, b)));
}
function addOutput(b, item) {
  const v = views.get(b.id), last = b.outputs.at(-1);
  if (item.type === 'text' && last?.type === 'text' && !last.value && !item.value) {
    last.text += item.text;
    const pre = !sliding && v?.outs.lastElementChild?.querySelector('pre'); if (pre) pre.textContent = last.text.replace(/\n$/, '');
  } else { b.outputs.push(item); if (b.type !== 'table' && !sliding) v?.outs.append(renderOut(item, b)); }
}

// ================================================================ running
let queue = Promise.resolve(), epoch = 0;
function run(b) { // returns when b and anything it needed has been computed
  const d = doc, e = epoch;
  const lines = analyse(d).get(b.id)?.group; if (lines) b = byId(lines.at(-1)); // a loop runs as a whole
  return queue = queue.then(async () => {
    if (e !== epoch || !d.blocks.includes(b)) return;
    // After a reload Python has forgotten everything: first repeat the earlier blocks that had been run.
    for (const x of d.blocks.slice(0, Math.max(0, d.blocks.indexOf(b)))) if ((x.ran || x.type === 'math' && !x.plain && defines(d, x)) && !live.has(x.id) && e === epoch) await runOne(d, x);
    if (e === epoch) await runOne(d, b);
  }).catch(err => { if (err.message !== 'stopped') console.error(err); });
}
// A function that was written but never run is run when something below it is
const defines = (d, x) => { const g = analyse(d).get(x.id)?.group; return !!g && keyword(d.blocks.find(y => y.id === g[0]).latex) === 'def'; };
async function runOne(d, b) {
  const e = epoch; let all = analyse(d), i = all.get(b.id); if (d === doc) (i?.group || [b.id]).forEach(id => settle(byId(id)));
  if (!i || i.empty) { b.outputs = []; b.ran = false; b.info = null; if (d === doc) drawOutputs(b); return; }
  if (i.part) { b.outputs = []; b.info = null; live.add(b.id); if (d === doc) drawOutputs(b); return; }
  if (i.wantsLabel && !b.label) { b.label = nextLabel(d); all = analyse(d); i = all.get(b.id); }
  if (d === doc) infos = all;
  if (i.pieces?.some(p => p.wantsLabel && !p.target)) { // a name such as r3 for every formula that has none
    b.labels = [...(b.labels || [])]; const n = i.pieces.filter(p => p.wantsLabel).length; while (b.labels.length < n) b.labels.push(nextLabel(d));
    all = analyse(d); i = all.get(b.id); if (d === doc) infos = all;
  }
  const v = views.get(b.id);
  b.outputs = []; b.ranSource = source(b);
  if (b.looks && b.looks.source !== undefined && b.looks.source !== source(b)) for (const look of Object.values(b.looks.of)) for (const a of Object.values(look)) for (const n of ['x', 'y', 'z']) delete a[n]; // it says something else now, perhaps another range
  if (b.looks) b.looks.source = source(b);
  const wrong = i.failed || i.error;
  if (wrong) { b.info = null; addOutput(b, { type: 'error', text: titled(wrong) }); }
  else {
    v?.root.classList.add('running'); if (b.type !== 'table' && !sliding) v?.outs.replaceChildren();
    try {
      let r = null;
      for (const [k, p] of (i.pieces || [i]).entries()) { // a text can have several formulas
        if (p.error) { r = { ok: false }; addOutput(b, { type: 'error', text: titled(p.error) }); continue; }
        r = await kernel.send('run', { doc: d.id, block: i.pieces ? `${b.id}:${k}` : b.id, code: p.code, mode: p.mode, target: p.target, symbols: p.symbols, needs: p.needs, digits: b.digits, format: b.format, shown_as: p.shownAs, factors: p.factors, axes: b.basis ?? !!p.axes, looks: b.looks?.of }, item => { if (i.pieces && item.value && /^r\d+$/.test(p.target)) item.name = p.target; addOutput(b, item); });
      }
      b.info = r.ok ? r : null; b.ran = true; live.add(b.id);
    } catch (err) {
      if (err.message !== 'stopped') addOutput(b, { type: 'error', text: titled(err.message) }); else addOutput(b, { type: 'error', text: titled('Stopped') });
    }
    v?.root.classList.remove('running');
  }
  if (d === doc) { drawOutputs(b); refresh(); if (b.id === activeId) drawPanel(); readVariables(); }
  if (e === epoch) touched();
}
// ---------------------------------------------------------------- sliders
// A line such as a := 5 can have a slider, switched on in the right panel. Moving it computes everything that uses a again
let sliding = false;
const slides = b => b?.type === 'math' && !b.plain && !b.indent && /^\s*((?:\\[A-Za-z]+|[A-Za-z])\w*(?:_\{?[A-Za-z0-9,]+\}?)?)\s*(\\coloneqq?|:=)\s*(-?(?:\d+\.?\d*|\.\d+))\s*$/.exec(b.latex);
const places = n => (String(n).split('.')[1] || '').length;
function drawSlider(b, v) {
  const m = b.slider && slides(b); if (!m) { v.slider?.remove(); v.slider = null; return; }
  const [from, to, step] = b.slider;
  if (!v.slider) {
    const i = el('input', { type: 'range' }), ends = [el('span'), el('span')]; v.slider = el('div', { className: 'slider' }, ends[0], i, ends[1]); Object.assign(v.slider, { i, ends }); v.body.after(v.slider);
    i.oninput = () => { b.latex = b.latex.replace(/-?(\d+\.?\d*|\.\d+)\s*$/, String(+(+i.value).toFixed(Math.max(places(b.slider[0]), places(b.slider[2]))))); v.field.setValue(b.latex, { silenceNotifications: true, mode: 'math' }); touched(); slide(b); };
  }
  const { i, ends } = v.slider; if (document.activeElement !== i || +i.min !== from || +i.max !== to || +i.step !== step) { Object.assign(i, { min: from, max: to, step }); i.value = m[3]; }
  i.ariaLabel = `Value of ${infos.get(b.id)?.target || 'this name'}`; ends[0].textContent = from; ends[1].textContent = to;
}
// The lines below b that use its name, or a name that was made with it
function users(d, b) {
  const all = analyse(d), words = c => (c || '').replace(/#.*$/gm, '').match(/(?<![\w.])[A-Za-z_]\w*/g) || [], names = new Set([all.get(b.id)?.target]), found = [];
  for (const x of d.blocks.slice(d.blocks.indexOf(b) + 1)) {
    const i = all.get(x.id); if (!i || i.empty || i.part) continue;
    const made = [i.target, x.label && `r${x.label}`, ...(i.pieces || []).map(p => p.target), ...[...(i.code || '').matchAll(/^(?:def )?([A-Za-z_]\w*)(?=\s*(?:=(?!=)|\())/gm)].map(k => k[1])].filter(Boolean);
    if (words((i.code || '').replace(/^\w+ = /, '')).some(w => names.has(w))) { made.forEach(k => names.add(k)); if (x.ran) found.push(x); } else if (i.target) names.delete(i.target);
  }
  return found;
}
let wanted = null;
async function slide(b) { // while Python is busy only the newest value waits
  if (wanted) { wanted = b; return; } wanted = b;
  while (wanted) {
    const now = wanted, d = doc, e = epoch; wanted = true; if (!live.has(now.id)) await run(now);
    await (queue = queue.then(async () => { sliding = true; try { for (const x of [now, ...users(d, now)]) if (e === epoch && d.blocks.includes(x)) await runOne(d, x); } finally { sliding = false; } }).catch(x => console.error(x)));
    if (wanted === true) wanted = null;
  }
}
function sliderPanel(b, { h, row, acts, field }) {
  const m = slides(b); if (!m) return; h('Slider');
  const n = +m[3], size = Math.abs(n) <= 10 ? 10 : 2 * Math.abs(n), change = s => { checkpoint(); b.slider = s; refresh(); touched(); checkpoint(); drawPanel(); };
  acts(btn(b.slider ? 'On' : 'Off', b.slider ? 'Take the slider away' : 'Put a slider below this line that changes its value', () => change(b.slider ? undefined : [-size, size, size > 10 ? 1 : .1]), b.slider ? 'on' : ''));
  if (!b.slider) return;
  const f = b.slider.map((x, k) => field(x, ['Slider from', 'Slider to', 'Slider step'][k], '58px'));
  f.forEach(i => { i.onchange = () => { const s = f.map(x => parseFloat(x.value.replace(',', '.').replace('−', '-'))); if (s.every(isFinite) && s[0] < s[1] && s[2] > 0) change(s); else { toast('A slider goes from a smaller to a larger number, in steps above 0.'); drawPanel(); } }; });
  row('From', f[0], 'to', f[1]); row('Step', f[2]);
}
async function runAll() {
  const d = doc; await kernel.send('reset', { doc: d.id }).catch(() => {});
  d.blocks.forEach(b => live.delete(b.id));
  const last = d.blocks.findLast(b => source(b)); d.blocks.forEach(b => { if (source(b)) b.ran = true; });
  if (last) await run(last);
}
function stop() { docs.forEach(d => { d.vars = []; }); drawVariables(); epoch++; live.clear(); queue = Promise.resolve(); kernel.restart(); }

// ================================================================ blocks
const MATH_SHORTCUTS = (() => {
  const s = { '=>': '\\Rightarrow', '<=>': '\\Leftrightarrow' };
  Object.assign(s, { ':=': '\\coloneq', '<=': '\\le', '>=': '\\ge', '!=': '\\ne', '->': '\\to', '*': '\\cdot' });
  return s;
})();
// MathLive nests its own wrapper inside \operatorname; keep the saved LaTeX plain.
const plain = latex => uncolor(latex).replace(/\\typedPi(?![A-Za-z])/g, '\\pi').replace(/:=(?=([A-Za-z])?)/g, (m, x) => x ? '\\coloneq ' : '\\coloneq').replace(/\\operatorname\{\\mathrm\{((?:\w|\\_)+)\}\}/g, '\\operatorname{$1}');
// Typing x^2+1 should give x²+1: step out of a finished exponent or index before an operator.
// An exponent that has nothing more to come: the T of a transposed matrix, or one in brackets
function done(inner) {
  if (/^(T|H|\\top ?)$/.test(inner)) return true;
  if (!/^\\left\(.*\\right\)$/s.test(inner)) return false;
  let d = 0; for (const m of inner.matchAll(/\\left(?![a-z])|\\right(?![a-z])/g)) { d += m[0] === '\\left' ? 1 : -1; if (!d && m.index + 7 < inner.length) return false; }
  return true;
}
function leaveScript(f, key) {
  if (!f.selectionIsCollapsed || !/^[-+*/=<>:!^,.()\]' A-Z]$/.test(key)) return;
  // Moving the caret would break up two-key shortcuts such as <= and :=, so look before stepping.
  if (!/[_^]/.test(f.value) || /[<>:!-]$/.test(f.getValue(Math.max(0, f.position - 1), f.position, 'latex'))) return;
  const pos = f.position, start = () => { const p = f.position; f.executeCommand('moveToGroupStart'); const s = f.position; f.position = p; return s; };
  const s = start(); if (s === pos) return;
  const inner = f.getValue(s, pos, 'latex');
  f.executeCommand('moveAfterParent');
  const at = f.position, before = at > pos ? f.getValue(start(), at, 'latex') : '';
  const m = [`{${inner}}`, inner].map(x => before.endsWith(x) && before.at(-x.length - 1)).find(c => c === '^' || c === '_');
  const number = /^\d+$/.test(inner), closing = /[,)\] ]/.test(key);
  if ((key === '(' || key === "'") && !(number && (m === '_' || m === '^' && key === '(')) && !(key === '(' && m === '^' && /^\\left\(/.test(inner) && done(inner))) { f.position = pos; return; } // p_1(x), f_1', Z^2(Z-1) and f^(2)(x)
  if (key === '.') { if (m === '^' && done(inner) || m === '_' && number) return; f.position = pos; return; } // A^T.B, but x^1.5
  const limits = /\\(sum|prod|lim|int)(_|\^|\\limits)[^\\]*$/.test(before);
  if (/[A-Z]/.test(key)) { if (!number || m !== '_' || limits) f.position = pos; return; } // H_2O
  if (key === ',' && m === '_') { // x_1, x_2 are two names, A_1,2 is one entry of a matrix
    const name = /([A-Za-z]\w*|\\[a-zA-Z]+)\s*_(\{[^{}]*\}|\w)$/.exec(before)?.[1] || '', open = f.getValue(0, pos, 'latex').replace(/\\left|\\right/g, '');
    if (number && !(infos.tabular || []).includes(name) && (/^[a-z\\]/.test(name) || (open.match(/[(\[{<]|\\l(brack|brace)/g) || []).length > (open.match(/[)\]}>]|\\r(brack|brace)/g) || []).length + 0 && s > 1)) return;
    f.position = pos; return;
  }
  if (m === '^' && (number || closing || done(inner) || /[=<>:]/.test(key)) || m === '_' && (number || closing && !limits)) return key === ' ';
  f.position = pos;
}
// Everything that has to happen before a key reaches the math field. True when that was all.
const leaveAll = (f, key) => { for (let k = 0; k < 6; k++) { const at = f.position; if (leaveScript(f, key) || leaveBox(f, key)) return true; if (f.position === at || !/[,\]=<>]/.test(key)) return false; } return false; }; // out of an exponent inside a fraction and the other way round
const beforeKey = (f, key) => leaveDots(f, key) || leaveIndex(f, key) || closeSet(f, key) || leaveAll(f, key) || overConstant(f, key) || typeWord(f, key);
// On Danish, German, French and other layouts ^ is a "dead" key: the system holds it back until the
// next key and then delivers both at once (^2, or â). Raise the exponent straight away, and type
// what follows into it.
function deadKeys(f) {
  let lastKey = null, on = false, raised = false;
  const inner = e => e.composedPath()[0] !== f, hold = e => e.stopImmediatePropagation();
  const isHat = s => /^[\^\u02c6\u0302]/.test(s || '');
  const safari = /^((?!chrom|android).)*safari/i.test(navigator.userAgent); // sends the key after the composition starts
  const raise = () => { if (raised) return; raised = true; leaveScript(f, '^'); f.executeCommand('moveToSuperscript'); f.dispatchEvent(new Event('input')); };
  f.addEventListener('keydown', e => { if (!inner(e)) return; lastKey = e.key; if (on || e.key === 'Dead') hold(e); }, true);
  f.addEventListener('keypress', e => { if (on) hold(e); }, true);
  f.addEventListener('compositionstart', e => { if (lastKey !== 'Dead' && !safari) return; on = true; raised = false; hold(e); if (isHat(e.data)) raise(); }, true);
  f.addEventListener('compositionupdate', e => { if (!on) return; hold(e); if (isHat(e.data)) raise(); }, true);
  f.addEventListener('compositionend', e => {
    if (!on) return; hold(e);
    const sink = e.composedPath()[0]; setTimeout(() => { on = false; sink.textContent = ''; });
    const text = raised ? e.data.normalize('NFD').replace(/[\^\u02c6\u0302]/g, '') : e.data;
    if (raised && !e.data) f.executeCommand('deleteBackward'); // Backspace took the ^ back
    for (const c of text.trim()) if (!beforeKey(f, c)) f.executeCommand(['typedText', c, { focus: true, feedback: false, simulateKeystroke: true }]);
    lastKey = null; f.dispatchEvent(new Event('input'));
  }, true);
  f.addEventListener('input', e => { if (on && inner(e)) hold(e); }, true);
}
// MathLive's caret is shorter than its letters. The margins cancel the extra height, so lines don't move.
const CARET = new CSSStyleSheet();
CARET.replaceSync('.ML__caret::after, .ML__text-caret::after { height: 1.2em !important; margin-top: -.25em !important; margin-bottom: -.25em !important; bottom: 0 !important; } [style*="d81b84"], [style*="216, 27, 132"], [style*="d81b84"] *, [style*="216, 27, 132"] * { color: #d81b84 !important; } [style*="0b6b2e"], [style*="11, 107, 46"], [style*="0b6b2e"] *, [style*="11, 107, 46"] * { color: #0b6b2e !important; } :host(:focus-within) .ML__latex { background: var(--typing, #e2ecff); box-shadow: 0 0 0 4px var(--typing, #e2ecff); }');
// The parts of a line that still have the value a palette gave them, as [start, end]
const ENTRY = new RegExp(`^\\\\textcolor\\{${PINK}\\}\\{\\w_\\{[\\d,]+\\}\\}$`);
function purples(f) {
  const out = []; let color; if (!MARKED.test(f.value)) return out;
  for (let i = 0; i < f.lastOffset; i++) { const c = MARKED.exec(f.getValue(i, i + 1, 'latex'))?.[1]; if (!c) continue; const last = out.at(-1); if (last?.[1] === i && c === color) last[1]++; else out.push([i, i + 1]); color = c; }
  for (const r of out) for (let z = r[1] + 1; f.getValue(r[1], r[1] + 1, 'latex') === '' && z <= Math.min(f.lastOffset, r[1] + 9); z++) if (ENTRY.test(f.getValue(r[0], z, 'latex'))) { r[1] = z; break; } // m_{1,2} with its index
  return out;
}
function nextPurple(f, from, back) {
  const all = purples(f), r = back ? all.findLast(([, z]) => z < from) : all.find(([a]) => a >= from); if (r) f.selection = { ranges: [r] }; return !!r;
}
// Tab goes to the next purple value; typing takes the place of the one that is selected or beside the caret
function purpleKey(f, e) {
  if (e.metaKey || e.ctrlKey || e.altKey || !MARKED.test(f.value)) return false;
  if (e.key === 'Tab') { const [a, z] = f.selection.ranges[0]; if (!nextPurple(f, e.shiftKey ? Math.min(a, z) : f.selectionIsCollapsed ? f.position : Math.max(a, z), e.shiftKey)) return false; e.preventDefault(); e.stopImmediatePropagation(); return true; }
  if (!/^[\p{L}\d.([|"-]$/u.test(e.key)) return false;
  const [a, z] = f.selection.ranges[0], r = purples(f).find(([p, q]) => f.selectionIsCollapsed ? f.position >= p && f.position <= q && e.key !== '-' : Math.min(a, z) === p && Math.max(a, z) === q); if (!r) return false;
  f.selection = { ranges: [r] }; f.insert('', { insertionMode: 'replaceSelection' }); return false;
}
// A | is |x|, a second one right after it makes ||x||, and in <1 | 2> it goes to the next column
function typeBar(f) {
  const pos = f.position, after = f.pastNorm === pos; f.pastNorm = null; if (after) return; // the second bar of a finished norm
  let inVector = openVector(f.getValue(0, pos, 'latex'));
  for (let k = 0, at = pos; k < 4 && !inVector; k++) { // also in det(<u | v>)
    f.executeCommand('moveToGroupStart'); inVector = openVector(f.getValue(f.position, at, 'latex')); f.position = at; f.executeCommand('moveAfterParent'); if (f.position <= at) break; at = f.position;
  }
  f.position = pos;
  if (inVector) { leaveAll(f, ','); f.insert('|', { insertionMode: 'insertAfter', selectionMode: 'after' }); return; }
  if (f.selectionIsCollapsed) {
    f.executeCommand('moveToGroupStart'); const from = f.position; f.position = pos; f.executeCommand('moveAfterParent'); const to = f.position, around = to > pos ? f.getValue(from - 1, to, 'latex') : '';
    if (/^\\left\|\s*\\right\|$/.test(around)) { f.selection = { ranges: [[from - 1, to]] }; f.insert('\\left\\Vert #?\\right\\Vert', { insertionMode: 'replaceSelection', selectionMode: 'placeholder' }); return; }
    if (/^\\left(\||\\Vert)/.test(around) && /([-+*/=(,]|\\cdot|\\times)\s*$/.test(f.getValue(from, pos, 'latex'))) { f.position = pos; f.insert('\\left|#?\\right|', { insertionMode: 'insertAfter', selectionMode: 'placeholder' }); return; }
    f.position = pos;
    for (let k = 0; k < 6; k++) { // |x^2| and |1/2|: the bar closes, from inside the exponent or fraction too
      f.executeCommand('moveToGroupStart'); const a = f.position, said = f.getValue(a, pos, 'latex'); f.executeCommand('moveAfterParent'); const z = f.position; if (z <= pos) break;
      const w = f.getValue(a - 1, z, 'latex'); if (/^\\left(\||\\Vert)/.test(w)) { if (said && !/([-+*/=(,]|\\cdot|\\times)\s*$/.test(said)) { f.pastNorm = /^\\left\\Vert/.test(w) ? z : null; return; } break; }
      if (/^\\left/.test(w)) break;
    }
    f.position = pos;
  }
  if (!beforeKey(f, '|')) f.executeCommand(['typedText', '|', { focus: true, feedback: false, simulateKeystroke: true }]);
}
function mathField(latex) {
  const f = new MathfieldElement();
  f.value = latex; f.defaultMode = 'math'; f.mathVirtualKeyboardPolicy = 'manual'; f.smartFence = true; f.smartSuperscript = false;
  deadKeys(f);
  f.popoverPolicy = 'off'; f.environmentPopoverPolicy = 'off';
  // On many keyboards | is Shift and \, which the math field takes for the start of a LaTeX command
  f.addEventListener('keydown', e => { if (e.key !== '|' || e.metaKey) return; e.preventDefault(); e.stopImmediatePropagation(); purpleKey(f, e); typeBar(f); f.dispatchEvent(new Event('input')); }, true);
  f.addEventListener('keydown', e => { if (suggestKey(e) || purpleKey(f, e)) return; if (!e.metaKey && !e.ctrlKey && e.key.length === 1 && beforeKey(f, e.key)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  f.addEventListener('input', () => requestAnimationFrame(() => { if (document.activeElement === f) suggestMath(f, infos.names || []); }));
  f.addEventListener('focusout', hideSuggestions);
  f.addEventListener('click', () => setTimeout(() => { if (f.selectionIsCollapsed) { const r = purples(f).find(([a, z]) => f.position >= a && f.position <= z); if (r) f.selection = { ranges: [r] }; } }));
  f.addEventListener('mount', () => { f.mounted = true; const now = f.value; f.maxMatrixCols = 60; f.macros = { ...f.macros, ...MACROS }; f.value = now; f.onInsertStyle = () => ({}); /* what is typed over purple is black */ f.shadowRoot.adoptedStyleSheets = [...f.shadowRoot.adoptedStyleSheets, CARET]; f.mathModeSpace = '\\:'; f.inlineShortcuts = MATH_SHORTCUTS; f.menuItems = []; });
  return f;
}

// A new math field needs a moment before it accepts focus. Hold keys typed meanwhile and
// replay them, so that typing straight on after Enter never loses or misplaces a letter.
let waiting = null;
function typeOn(keys) { // the keys left over when the caret has moved on to text, which may open a formula again
  const at = document.activeElement; if (at?.matches('math-field') && keys.length) { focusField(at, undefined, keys); return; } // or on to another math line
  for (const [i, r] of keys.entries()) {
    if (waiting) { waiting.keys.push(...keys.slice(i)); return; }
    if (r.all) document.execCommand('selectAll'); else if (r.key.length === 1) document.execCommand('insertText', false, r.key); else if (r.key === 'Backspace') document.execCommand('delete');
    else document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: r.key, code: r.code, bubbles: true, cancelable: true }));
  }
}
function focusField(f, where, keys = []) {
  const ends = () => { if (where) f.executeCommand(where === 'start' ? 'moveToMathfieldStart' : 'moveToMathfieldEnd'); };
  const ready = () => { f.focus(); return f.mounted && f.isConnected && document.activeElement === f && f.hasFocus(); };
  waiting = null; if (ready() && !keys.length) { ends(); return; }
  document.activeElement?.blur?.();
  const w = waiting = { keys: [...keys] }, until = performance.now() + 2000;
  const poll = () => {
    if (waiting !== w) return;
    if (!ready()) {
      const late = performance.now() - until; if (!f.isConnected || late > 20000) { waiting = null; return; }
      if (late < 0 || !f.mounted) { setTimeout(poll, 10); return; } // on a busy computer go on without it: what was typed must not get lost
    }
    waiting = null; ends(); // also when it took a while: what was selected before must not be typed over
    const press = k => f.dispatchEvent(new KeyboardEvent('keydown', { key: k.key, code: k.code, bubbles: true, cancelable: true }));
    const COMMAND = { Backspace: 'deleteBackward', Delete: 'deleteForward', ArrowLeft: 'moveToPreviousChar', ArrowRight: 'moveToNextChar', ArrowUp: 'moveUp', ArrowDown: 'moveDown' };
    for (const [i, k] of w.keys.entries()) { // the field sees ordinary key presses, shortcuts included
      if (k.all) f.executeCommand('selectAll');
      else if (['Enter', 'F5', 'Escape', 'Tab'].includes(k.key) || k.key === 'Backspace' && f.position === 0 || !f.value && k.key === '"') press(k);
      else if (COMMAND[k.key]) f.executeCommand(COMMAND[k.key]);
      else if (!beforeKey(f, k.key)) f.executeCommand(['typedText', k.key, { focus: true, feedback: false, simulateKeystroke: true }]);
      const rest = w.keys.slice(i + 1);
      if (waiting) { waiting.keys.push(...rest); return; } // moved on to another new line
      if (document.activeElement !== f) { typeOn(rest); return; }
    }
    if (w.keys.length) f.dispatchEvent(new Event('input'));
  };
  setTimeout(poll, 0);
}
addEventListener('keydown', e => {
  if (waiting && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'a') { e.preventDefault(); e.stopImmediatePropagation(); waiting.keys.push({ all: true }); return; } // select all waits its turn too
  if (!waiting || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey && e.key.length > 1 || !(e.key.length === 1 || /^(Enter|Backspace|Delete|F5|Escape|Tab|Arrow\w+)$/.test(e.key))) return;
  e.preventDefault(); e.stopImmediatePropagation(); waiting.keys.push({ key: e.key, code: e.code });
}, true);
addEventListener('pointerdown', () => { waiting = null; }, true);

function makeView(b) {
  const root = el('div', { className: `block ${b.type}`, data: { id: b.id } }), body = el('div', { className: 'body' }), outs = el('div', { className: 'outs' });
  const v = { root, body, outs, focus() {} };
  root.append(body);
  root.addEventListener('focusin', () => { if (!range) setActive(b.id); });
  root.addEventListener('pointerdown', () => setActive(b.id));
  ({ math: mathView, text: textView, code: codeView, section: sectionView, table: tableView })[b.type](b, v);
  root.append(outs);
  views.set(b.id, v);
  drawOutputs(b);
  return v;
}

// Pi is quick to type; computing the line turns it into π
function settle(b) {
  const f = views.get(b.id)?.field; if (!f?.value.includes('\\typedPi')) return;
  const count = s => s.split('\\typedPi').length - 1, all = count(f.value), at = f.position, before = count(f.getValue(0, at, 'latex')), last = f.lastOffset;
  f.value = f.value.replace(/\\typedPi(?![A-Za-z])/g, '\\pi'); f.position = Math.max(0, at - before * (last - f.lastOffset) / all);
}
function mathView(b, v) {
  const f = v.field = mathField(b.latex);
  v.problem = el('div', { className: 'problem', hidden: true });
  v.body.append(f); v.root.append(v.problem);
  f.addEventListener('input', () => { b.latex = plain(f.value); touched(); });
  f.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault(); e.stopImmediatePropagation();
      settle(b); b.latex = plain(f.value);
      if (e.shiftKey) { checkpoint(); run(b); }
      else if (programLine(b, f)) return;
      else if (isBlank(b)) { b.auto = false; insertAfter(b, newBlock('math', { plain: b.plain })).focus(); }
      else if (f.position === 0 && f.selectionIsCollapsed) { // push this line down
        const n = newBlock('math', { depth: b.depth, indent: b.indent, plain: b.plain }), i = doc.blocks.indexOf(b); doc.blocks.splice(i, 0, n); mount(n, v.root); foldSections(); refresh(); touched();
      } else { checkpoint(); run(b); next(b); }
    } else if (!f.value && e.key === '"') { e.preventDefault(); e.stopImmediatePropagation(); setActive(b.id); put(newBlock('text')); }
    else if (e.key === 'Tab' && f.selectionIsCollapsed && (e.shiftKey ? b.indent && !f.value.includes('placeholder') : f.position === 0)) { e.preventDefault(); e.stopImmediatePropagation(); shiftLine(b, e.shiftKey ? -1 : 1); }
    else if (e.key === 'Backspace' && f.position === 0 && f.selectionIsCollapsed) { e.preventDefault(); e.stopImmediatePropagation(); b.latex = plain(f.value); if (b.indent) { shiftLine(b, -1); return; } back(b); }
  }, true);
  v.body.addEventListener('click', () => { if (!range && (document.activeElement !== f || !f.hasFocus())) focusField(f); }, true); // MathLive is slow to take focus, and stops this event
  f.addEventListener('move-out', e => { if (['upward', 'backward'].includes(e.detail.direction)) step(b, -1, e); else step(b, 1, e); });
  f.addEventListener('focusout', () => setTimeout(() => { if (doc.blocks.includes(b)) refresh(); }));
  v.focus = where => focusField(f, where);
}

// ---- loops, conditions and functions in math lines
function shiftLine(b, by) { if (b.plain) return; checkpoint(); b.indent = Math.max(0, (b.indent || 0) + by); indentLines(doc.blocks); refresh(); touched(); }
const lineBefore = b => doc.blocks.slice(0, doc.blocks.indexOf(b)).findLast(x => x.type !== 'math' || !isBlank(x));
// Enter in such a line. After a “:” the next line is indented, an empty line steps back out,
// and stepping all the way out runs it.
function programLine(b, f) {
  const word = keyword(b.latex);
  if (b.plain || !b.indent && !word) return false;
  if (isBlank(b)) {
    b.auto = false; shiftLine(b, -1);
    if (!b.indent) { const p = lineBefore(b); if (p?.type === 'math' && !p.plain) { checkpoint(); run(p); } }
    return true;
  }
  if (['elif', 'else'].includes(word) && b.indent) { // belongs with the if (or loop) further out
    const above = doc.blocks.slice(0, doc.blocks.indexOf(b)).reverse(); let at = b.indent;
    for (const x of above) { if (x.type !== 'math') break; if (isBlank(x) || x.indent > at) continue; if (x.indent === b.indent && ['if', 'elif', 'for', 'while'].includes(keyword(x.latex)) || x.indent < b.indent && ['if', 'elif', 'for', 'while'].includes(keyword(x.latex))) { b.indent = x.indent; break; } at = x.indent; }
  }
  if (opens(b.latex) && !/(:|\\colon)\s*$/.test(b.latex)) { f.executeCommand('moveToMathfieldEnd'); f.insert(':', { format: 'latex' }); b.latex = plain(f.value); }
  checkpoint(); indentLines(doc.blocks); refresh();
  const then = ['return', 'break', 'continue'].includes(word) ? Math.max(0, b.indent - 1) : b.indent + (opens(b.latex) ? 1 : 0);
  if (!then) run(b);
  next(b, then); checkpoint(); return true;
}

function textView(b, v) {
  const t = v.text = el('div', { className: 'text', contentEditable: 'true', spellcheck: true, role: 'textbox', ariaMultiLine: 'true', ariaLabel: 'Text' });
  t.innerHTML = toHTML(b.md);
  v.sync = () => { b.md = toMarkdown(t); touched(); };
  t.addEventListener('input', v.sync);
  t.addEventListener('paste', e => { if (inFormula(e)) return; e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
  t.addEventListener('keydown', e => {
    if (inFormula(e) || e.shiftKey && e.key.startsWith('Arrow')) return;
    if (e.key === 'Enter' && !e.shiftKey && formulas(b.md).length && lastInText(t)) { e.preventDefault(); checkpoint(); run(b); insertAfter(b, newBlock('text')).focus(); return; }
    const chipBy = { ArrowLeft: 'previousSibling', ArrowRight: 'nextSibling' }[e.key]; // the arrows go into a formula
    if (chipBy && !e.metaKey && !e.altKey && !e.ctrlKey) { const c = chipBeside(chipBy); if (c) { e.preventDefault(); editChip(c, v, e.key === 'ArrowLeft' ? 'end' : 'start'); return; } }
    if (e.key === 'Backspace' && !t.querySelector(':scope > :first-child > li') && caretEnd(t, 'start')) {
      if (/^H\d$/.test(t.firstChild?.nodeName) && t.firstChild.textContent) { document.execCommand('formatBlock', false, 'div'); v.sync(); e.preventDefault(); return; }
      e.preventDefault();
      if (t.childNodes.length > 1 && !t.firstChild.textContent) { const p = doc.blocks[doc.blocks.indexOf(b) - 1]; if (p) { checkpoint(); t.firstChild.remove(); v.sync(); if (isBlank(p)) remove(p); else views.get(p.id).focus('end'); } } else back(b);
    }
    else if (e.key === 'ArrowLeft' && caretEnd(t, 'start')) { e.preventDefault(); step(b, -1); }
    else if (e.key === 'ArrowRight' && caretEnd(t, 'end')) { e.preventDefault(); step(b, 1); }
    else if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); next(b); }
    else if (e.key === 'ArrowUp' && atEdge(t, true)) { e.preventDefault(); step(b, -1); }
    else if (e.key === 'ArrowDown' && atEdge(t, false)) { e.preventDefault(); step(b, 1); }
  });
  t.addEventListener('click', e => { const c = e.target.closest('.chip'); if (c && !c.classList.contains('editing')) editChip(c, v); });
  v.body.append(t);
  v.focus = where => { waiting = null; t.focus(); const s = getSelection(); s.selectAllChildren(t); where === 'start' ? s.collapseToStart() : s.collapseToEnd(); };
}
function caretEnd(t, side) { // is the caret at the very start or end of the text?
  const s = getSelection(); if (!s.rangeCount || !s.isCollapsed) return false;
  const r = document.createRange(), line = side === 'start' ? t.firstChild : t.lastChild;
  if (line && s.anchorNode !== t && !line.contains(s.anchorNode)) return false;
  r.selectNodeContents(t); side === 'start' ? r.setEnd(s.anchorNode, s.anchorOffset) : r.setStart(s.anchorNode, s.anchorOffset);
  return !r.toString() && !r.cloneContents().querySelector('.chip');
}
function atEdge(t, top) {
  const s = getSelection(); if (!s.rangeCount || !s.isCollapsed) return false;
  let r = s.getRangeAt(0).getBoundingClientRect(); if (!r.height) r = (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement).getBoundingClientRect();
  const box = t.getBoundingClientRect(); return top ? r.top - box.top < 16 : box.bottom - r.bottom < 16;
}
// ---- formulas in a line of text. One that is being typed is a math field in the middle of the text.
let inline = null; // { field, done(where) } while the caret is in one
const inFormula = e => !!e.target?.closest?.('.chip.editing');
const caretBeside = (n, after) => { const s = getSelection(), r = document.createRange(); after ? r.setStartAfter(n) : r.setStartBefore(n); r.collapse(true); s.removeAllRanges(); s.addRange(r); };
function chipBeside(way) { // the formula right next to the caret, if there is one
  const s = getSelection(); if (!s.isCollapsed || !s.anchorNode) return null;
  let n = s.anchorNode; const k = s.anchorOffset;
  if (n.nodeType === 3) { if (way === 'previousSibling' ? k : k < n.length) return null; n = n[way]; } else n = n.childNodes[way === 'previousSibling' ? k - 1 : k];
  while (n?.nodeType === 3 && !n.length) n = n[way];
  return n?.classList?.contains('chip') ? n : null;
}
function lastInText(t) { // nothing but a space after the caret
  const s = getSelection(); if (!s.isCollapsed || !t.contains(s.anchorNode)) return false;
  const r = document.createRange(); r.selectNodeContents(t); r.setStart(s.anchorNode, s.anchorOffset); return !r.toString().trim() && !r.cloneContents().querySelector('.chip, div + div');
}
function editChip(c, v, where = 'end') {
  inline?.done(); const f = mathField(c.dataset.latex), b = byId(v.root.dataset.id);
  let live = !!c.dataset.live; c.replaceChildren(f); c.classList.add('editing');
  let open = true;
  const me = inline = { field: f, get live() { return live; }, set live(on) { live = on; if (on) c.dataset.live = '1'; else delete c.dataset.live; v.sync(); refresh(); showMode(); }, done(to) { // back to text, with the caret before or after it
    if (!open) return; open = false; if (inline === me) inline = null; if (waiting) waiting = null;
    const latex = plain(f.value).replace(/\$/g, '').trim(), h = el('div'); let at = null;
    if (c.isConnected) {
      if (latex) { h.innerHTML = chip(latex, live); at = h.firstChild; c.replaceWith(at); const n = at.nextSibling; if (!n || n.nodeType === 3 && !n.length) at.after(' '); }
      else { at = document.createTextNode(''); c.replaceWith(at); }
      v.sync(); if (to) { v.text.focus(); if (to === 'after' && latex && at.nextSibling.data === ' ') getSelection().collapse(at.nextSibling, 1); else caretBeside(at, to === 'after'); }
    }
    showMode();
  } };
  f.addEventListener('input', () => { c.dataset.latex = plain(f.value).replace(/\$/g, ''); v.sync(); });
  f.addEventListener('keydown', e => {
    const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (e.key === 'Enter') { stop(); me.done('after'); if (live) { checkpoint(); run(b); if (!e.shiftKey) next(b); } }
    else if (e.key === 'Escape') { stop(); me.done('after'); }
    else if (e.key === 'Backspace' && !f.value) { stop(); me.done('before'); }
  }, true);
  f.addEventListener('move-out', e => { e.preventDefault(); const to = ['upward', 'backward'].includes(e.detail.direction) ? 'before' : 'after'; queueMicrotask(() => me.done(to)); /* the editor still has to finish this key */ });
  f.addEventListener('focusout', () => setTimeout(() => { if (open && !waiting && document.activeElement !== f && document.hasFocus()) { me.done(); refresh(); } }, 0));
  setActive(b.id); focusField(f, where); showMode();
}
// The paragraph that the caret is in
function paragraph(v) {
  const s = getSelection(), n = s.rangeCount && v.text.contains(s.anchorNode) ? s.anchorNode : savedRange && v.text.contains(savedRange.startContainer) ? savedRange.startContainer : v.text.lastChild;
  let p = n; while (p && p !== v.text && p.parentNode !== v.text) p = p.parentNode; return p === v.text ? null : p;
}
const lineOfText = v => { const p = paragraph(v); return p ? p.textContent + (p.querySelector?.('.chip') ? '$' : '') : v.text.textContent; };
// Math in the middle of a sentence. Its paragraph becomes a line of its own, so that the result comes right below it
function mathInText(live = true) {
  const b = active(), v = views.get(b.id); checkpoint();
  withText(() => {
    const p = paragraph(v), slot = el('span'), s = getSelection(), r = s.getRangeAt(0); r.deleteContents(); r.insertNode(slot); slot.innerHTML = chip('', live); const c = slot.firstChild; slot.replaceWith(c);
    if (live && p?.nodeName === 'DIV') {
      const split = (nodes, before) => { if (!nodes.length) return; const d = el('div'); d.append(...nodes); const n = newBlock('text', { md: toMarkdown(d), depth: b.depth }), at = doc.blocks.indexOf(b); if (!n.md.trim()) return; doc.blocks.splice(before ? at : at + 1, 0, n); mount(n, before ? v.root : v.root.nextSibling); };
      const all = [...v.text.childNodes], k = all.indexOf(p); split(all.slice(0, k), true); split(all.slice(k + 1), false);
    }
    editChip(c, v);
  });
  touched();
}
const sameLine = (b, type, props) => newBlock(type, { depth: b.depth, digits: b.digits, format: b.format, basis: b.basis, ran: b.ran, outputs: b.outputs, info: b.info, ...props });
// Text on the same line as the math: the line becomes text with the formula in it, results and all
function textAfterMath(b) {
  const f = views.get(b.id).field, first = f.position === 0 && f.selectionIsCollapsed, was = live.has(b.id) && b.ranSource === source(b);
  checkpoint(); b.latex = plain(f.value).replace(/\$/g, '');
  const d = b.plain ? '$' : '$$', n = sameLine(b, 'text', { md: first ? ` ${d}${b.latex}${d} ` : `${d}${b.latex}${d} `, labels: b.label ? [b.label] : undefined });
  n.outputs.forEach(o => { if (o.value && b.label && infos.get(b.id)?.target === `r${b.label}`) o.name = `r${b.label}`; });
  const v = replace(b, n); if (was) { live.add(n.id); n.ranSource = source(n); } refresh(); v.focus(first ? 'start' : 'end'); touched(); checkpoint();
}

function codeView(b, v) {
  const cm = v.cm = CodeMirror(v.body, {
    value: b.code, mode: 'python', indentUnit: 4, matchBrackets: true, autoCloseBrackets: true, viewportMargin: Infinity, placeholder: 'Python (Shift Enter runs it)', lineWrapping: false,
    extraKeys: {
      'Shift-Enter': () => { run(b); next(b); }, 'Ctrl-Enter': () => run(b), 'Cmd-Enter': () => run(b), 'Cmd-/': 'toggleComment', 'Ctrl-/': 'toggleComment',
      Tab: c => c.somethingSelected() ? c.execCommand('indentMore') : c.execCommand('insertSoftTab'), 'Shift-Tab': 'indentLess',
      Backspace: c => { const p = c.getCursor(); if (!p.line && !p.ch && !c.somethingSelected()) back(b); else return CodeMirror.Pass; },
      Up: c => { if (c.getCursor().line === 0 && !c.somethingSelected()) step(b, -1); else return CodeMirror.Pass; },
      Down: c => { if (c.getCursor().line === c.lastLine() && !c.somethingSelected()) step(b, 1); else return CodeMirror.Pass; },
    },
  });
  cm.on('change', () => { b.code = cm.getValue(); touched(); });
  cm.on('keydown', (_, e) => { suggestKey(e); });
  cm.on('blur', hideSuggestions); cm.on('scroll', hideSuggestions);
  cm.on('cursorActivity', () => requestAnimationFrame(() => { if (performance.now() - typedAt > 100) hideSuggestions(); }));
  let typedAt = 0;
  cm.on('inputRead', (_, change) => {
    typedAt = performance.now();
    const c = cm.getCursor(), m = /(^|[^\w.])([A-Za-z_]\w+)$/.exec(cm.getLine(c.line).slice(0, c.ch));
    if (change.origin !== '+input' || !m || /comment|string/.test(cm.getTokenTypeAt(c) || '')) { hideSuggestions(); return; }
    const from = { line: c.line, ch: c.ch - m[2].length }, p = cm.charCoords(from, 'window');
    const names = new Set([...(infos.names || [])].filter(n => /^\w+$/.test(n)));
    offer(m[2], names, p.left - 8, p, f => {
      const call = !f.own; cm.replaceRange(f.name + (call ? '()' : ''), from, cm.getCursor()); if (call) cm.setCursor({ line: c.line, ch: from.ch + f.name.length + 1 }); cm.focus();
    }, f => SYMPY.has(f.name) || BUILTINS.has(f.name) || f.name === 'approx' || f.name.startsWith('plot3d'));
  });
  v.focus = where => { waiting = null; cm.focus(); if (where) cm.execCommand(where === 'start' ? 'goDocStart' : 'goDocEnd'); };
}

function sectionView(b, v) {
  const input = el('input', { value: b.title, placeholder: 'Section title', ariaLabel: 'Section title', type: '' });
  const fold = btn('', '', () => { b.collapsed = !b.collapsed; look(); foldSections(); touched(); }, 'fold');
  const row = el('div', {}, fold, input, v.number = el('span', { className: 'number' }));
  fold.innerHTML = '<svg viewBox="0 0 18 28" preserveAspectRatio="none" aria-hidden="true"><path d="M0 0h18L9 28z"/></svg>';
  const look = () => { row.className = `sect l${Math.min(b.level, 4)}`; fold.title = b.collapsed ? 'Expand section' : 'Collapse section'; fold.setAttribute('aria-expanded', !b.collapsed); };
  input.oninput = () => { b.title = input.value; touched(); };
  input.onkeydown = e => {
    if (e.key === 'Enter') { e.preventDefault(); if (b.collapsed) fold.click(); next(b); }
    else if (e.key === 'Backspace' && input.selectionEnd === 0) { e.preventDefault(); back(b); }
    else if (e.key === 'ArrowDown') step(b, 1); else if (e.key === 'ArrowUp') step(b, -1);
  };
  v.look = look; look(); v.body.append(row); v.focus = where => { waiting = null; input.focus(); const n = where === 'start' ? 0 : input.value.length; input.setSelectionRange(n, n); };
}
// Number the sections, hide what is in folded ones and draw a line from the triangle of the others down to
// their end. Every block draws its own piece of the lines it is next to, so they are always the right height.
function foldSections() {
  roomBelow();
  const SIDE = 28, HANG = 8, WIDE = [27, 23, 21, 17], // HANG: how far the triangles stick out to the left
     TOP = 6, GAP = 8, PAD = 7, SIZE = [23, 19, 17, 14], count = [], shown = []; let hide = 0; // hide: level of the folded section we are in
  for (const b of doc.blocks) {
    if (b.type === 'section') { count.length = b.level; count[b.level - 1] = (count[b.level - 1] || 0) + 1; views.get(b.id).number.textContent = `(${count.join('.')})`; }
    if (outer(b) < hide) hide = 0;
    views.get(b.id).root.classList.toggle('under', !!hide);
    if (!hide) { shown.push(b); if (b.type === 'section' && b.collapsed) hide = b.level; }
  }
  shown.forEach((b, i) => {
    const v = views.get(b.id), d = inner(b), to = shown[i + 1] ? outer(shown[i + 1]) : 0, ends = Math.max(0, d - to), head = b.type === 'section';
    if (head) v.look();
    const key = [d, ends, head, b.collapsed].join(); if (v.frame === key) return; v.frame = key;
    v.root.style.padding = d ? `${head ? TOP : 0}px 0 ${ends ? GAP + ends * PAD : 0}px ${d * SIDE}px` : '';
    v.root.querySelectorAll(':scope > .frame').forEach(x => x.remove());
    for (let k = 1; k <= d; k++) {
      const own = head && k === d; if (own && b.collapsed) continue;
      const f = el('i', { className: 'frame' + (k > to ? ' last' : '') }), size = SIZE[Math.min(d, 4) - 1];
      Object.assign(f.style, { left: (k - 1) * SIDE - HANG + (WIDE[Math.min(k, 4) - 1] - 1) / 2 + 'px', top: own ? TOP + 3 + .65 * size + .45 * WIDE[Math.min(d, 4) - 1] + 'px' : 0, bottom: k > to ? GAP + (k - to - 1) * PAD + 'px' : 0 }); v.root.append(f); // from inside the tip of the triangle; WIDE is odd, so that a line of 1px is exactly in the middle
    }
  });
}
// Everything inside a section, itself included
function subtree(b) { const i = doc.blocks.indexOf(b); let j = i + 1; while (doc.blocks[j] && outer(doc.blocks[j]) >= b.level) j++; return doc.blocks.slice(i, j); }
// There is always a line right below a section, outside it, so that you can go on writing there
function roomBelow() {
  nest(doc.blocks);
  for (const b of doc.blocks.filter(x => x.type === 'section')) {
    const i = doc.blocks.indexOf(b) + subtree(b).length, after = doc.blocks[i]; if (after && after.type !== 'section' && after.depth === b.level - 1) continue;
    const n = newBlock('math', { depth: b.level - 1 }); doc.blocks.splice(i, 0, n); mount(n, after ? views.get(after.id).root : null);
  }
}
const isRoom = b => { const i = doc.blocks.indexOf(b), before = doc.blocks[i - 1], after = doc.blocks[i + 1]; return b.type === 'math' && isBlank(b) && !!before && inner(before) > b.depth && (!after || after.type === 'section' || after.depth < b.depth); };

function tableView(b, v) {
  v.name = el('span', { className: 'tname' }); v.grid = el('div');
  v.body.append(v.name, v.grid);
  v.focus = where => { waiting = null; const c = v.grid.querySelectorAll('tbody td input'); (where === 'end' ? c[c.length - b.columns?.length] : c[0])?.focus({ preventScroll: true }); setActive(b.id); };
  v.pick = (r, c, value) => { v.picked = [r, c, value]; if (activeId !== b.id) setActive(b.id); else drawPanel(); };
}
const freshColumn = b => { for (let i = b.columns.length; ; i++) { const n = i < 26 ? String.fromCharCode(65 + i) : 'C' + i; if (!b.columns.includes(n)) return n; } };
const parseCell = s => { s = s.trim(); return s === '' ? null : /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s) && (!/^[-+]?\d+$/.test(s) || Number.isSafeInteger(+s)) ? +s : s; };
let editTimer; const edited = b => { touched(); clearTimeout(editTimer); editTimer = setTimeout(() => run(b), 350); };
function drawTable(b, v) {
  v.name.innerHTML = tex(`${nameToLatex(b.name)}=`);
  if (b.file) {
    const item = b.outputs.find(o => o.type === 'table');
    v.grid.replaceChildren(item ? dataTable(item, v.pick) : el('div', { className: 'note', textContent: files.has(b.file) ? 'Run this block to load the file.' : `${b.file} isn’t uploaded here. Add it under Files in the left panel, then run this block.` }));
    return;
  }
  if (v.grid.contains(document.activeElement) && v.grid.querySelectorAll('tbody tr').length === b.rows.length && v.grid.querySelectorAll('thead input').length === b.columns.length) return; // don't pull the cell from under the cursor
  const t = el('table', { className: 'data' }), cell = (r, c) => t.querySelector(`input[data-r="${r}"][data-c="${c}"]`);
  t.append(el('thead', {}, el('tr', {}, el('th'), ...b.columns.map((c, i) => el('th', {}, el('small', { textContent: i, title: `Column ${i}` }), el('input', { value: c, ariaLabel: `Name of column ${i}`, onchange: e => { b.columns[i] = e.target.value.trim() || freshColumn(b); e.target.value = b.columns[i]; edited(b); } }))))));
  t.append(el('tbody', {}, ...b.rows.map((r, ri) => el('tr', {}, el('th', { textContent: ri }), ...r.map((x, ci) => el('td', {}, el('input', { value: x ?? '', ariaLabel: `Row ${ri}, column ${ci}`, data: { r: ri, c: ci } })))))));
  t.addEventListener('focusin', e => { const { r, c } = e.target.dataset; if (r !== undefined) v.pick(+r, +c, e.target.value); });
  t.addEventListener('input', e => { const { r, c } = e.target.dataset; if (r !== undefined) { b.rows[r][c] = parseCell(e.target.value); edited(b); } });
  t.addEventListener('keydown', e => {
    const { r, c } = e.target.dataset; if (r === undefined) return;
    const go = { Enter: [1, 0], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[e.key]; if (!go) return;
    e.preventDefault(); let to = cell(+r + go[0], c);
    if (!to && e.key === 'Enter') { b.rows.push(b.columns.map(() => null)); e.target.blur(); drawTable(b, v); edited(b); to = v.grid.querySelector(`input[data-r="${+r + 1}"][data-c="${c}"]`); }
    if (to) { to.focus(); to.select(); } else step(b, go[0]);
  });
  t.addEventListener('paste', e => { // a block of cells copied from a spreadsheet
    const text = e.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n$/, ''), { r, c } = e.target.dataset;
    if (r === undefined || !/[\t\n]/.test(text)) return;
    e.preventDefault(); e.target.blur();
    text.split('\n').forEach((line, i) => line.split('\t').forEach((x, j) => {
      const row = +r + i, col = +c + j;
      while (b.columns.length <= col) { b.columns.push(freshColumn(b)); b.rows.forEach(q => q.push(null)); }
      while (b.rows.length <= row) b.rows.push(b.columns.map(() => null));
      b.rows[row][col] = parseCell(x);
    }));
    drawTable(b, v); edited(b);
  });
  v.grid.replaceChildren(el('div', { className: 'twrap' }, t));
}

// ---------------------------------------------------------------- one continuous document
// Lines are blocks internally, but nothing on the page shows it: the caret, selection,
// deletion, clipboard and undo all run across them.
const isBlank = b => ({ math: () => !b.latex.trim(), text: () => !b.md.trim(), code: () => !b.code.trim(), section: () => !b.title.trim() }[b.type]?.() ?? false);
const visible = b => !views.get(b.id).root.classList.contains('under');
const freshTable = () => { const used = new Set(doc.blocks.map(b => b.name)); if (!used.has('T')) return 'T'; for (let i = 2; ; i++) if (!used.has('T' + i)) return 'T' + i; };
function mount(b, before = null) { const v = makeView(b); $('#page').insertBefore(v.root, before); v.cm?.refresh(); return v; }
function unmount(b) { views.get(b.id)?.root.remove(); views.delete(b.id); }
function insertAfter(b, n) {
  if (b.type === 'section' && b.collapsed && n.depth === undefined) b.collapsed = false; // don't put it out of sight
  const i = doc.blocks.indexOf(b), nx = doc.blocks[i + 1]; doc.blocks.splice(i + 1, 0, n);
  const v = mount(n, nx ? views.get(nx.id).root : null); foldSections(); refresh(); touched(); return v;
}
function replace(b, n) { const v = insertAfter(b, n); doc.blocks.splice(doc.blocks.indexOf(b), 1); unmount(b); if (activeId === b.id) activeId = null; foldSections(); refresh(); return v; }
function remove(b) {
  const i = doc.blocks.indexOf(b); if (i < 0) return;
  doc.blocks.splice(i, 1); unmount(b);
  if (!doc.blocks.length) { doc.blocks.push(newBlock('math')); mount(doc.blocks[0]); }
  if (activeId === b.id) setActive(null);
  mergeText(); foldSections(); refresh(); touched();
}
// Put a new line where the caret is, splitting the text around it if need be
function place(n) {
  checkpoint();
  const b = active() || doc.blocks.at(-1), v = views.get(b.id);
  if (isBlank(b)) return replace(b, n);
  if (b.type !== 'text') return insertAfter(b, n);
  const tail = document.createRange(), depth = b.depth;
  if (savedRange && v.text.contains(savedRange.endContainer)) tail.setStart(savedRange.endContainer, savedRange.endOffset); else tail.setStart(v.text, v.text.childNodes.length);
  tail.setEnd(v.text, v.text.childNodes.length);
  const d = el('div'); d.append(tail.extractContents());
  const rest = toMarkdown(d).replace(/^\n/, ''); b.md = toMarkdown(v.text).replace(/\n$/, ''); v.text.innerHTML = toHTML(b.md);
  const nv = b.md.trim() ? insertAfter(b, n) : replace(b, n);
  if (rest.trim()) insertAfter(n, newBlock('text', { md: rest, depth }));
  return nv;
}
function put(n, focus = true) { const v = place(n); if (focus) v.focus(); else setActive(n.id); mergeText(); touched(); return n; }
// Neighbouring pieces of text become one, so the caret and selection move freely in it
function mergeText() {
  for (let i = 0; i + 1 < doc.blocks.length;) {
    const a = doc.blocks[i], b = doc.blocks[i + 1];
    if (a.type !== 'text' || b.type !== 'text' || a.depth !== b.depth || formulas(a.md).length || formulas(b.md).length) { i++; continue; } // results stay below their own line
    const s = getSelection(), A = views.get(a.id).text, B = views.get(b.id).text;
    const inside = s.rangeCount && (A.contains(s.anchorNode) || B.contains(s.anchorNode));
    for (const [t, x] of [[A, a], [B, b]]) if ([...t.childNodes].some(n => !/^(DIV|H[1-3]|UL|OL)$/.test(n.nodeName))) t.innerHTML = toHTML(x.md);
    let at = inside && [s.anchorNode, s.anchorOffset]; const first = B.firstChild;
    if (at && at[0] === B) at = [B.childNodes[Math.min(at[1], B.childNodes.length - 1)], 0];
    if (at && at[0] === A && at[1] >= A.childNodes.length && A.lastChild) at = [A.lastChild, A.lastChild.childNodes.length];
    A.append(...B.childNodes); doc.blocks.splice(i + 1, 1);
    const had = activeId === b.id || activeId === a.id; unmount(b); if (activeId === b.id) activeId = null;
    if (had) { A.focus(); setActive(a.id); if (inside) s.collapse(at && A.contains(at[0]) ? at[0] : first, at && A.contains(at[0]) ? at[1] : 0); }
    views.get(a.id).sync();
  }
}
// Backspace at the start of a line
function back(b) {
  const list = doc.blocks.filter(visible), i = list.indexOf(b), prev = list[i - 1], after = list[i + 1];
  checkpoint();
  if (isRoom(b)) { views.get(prev.id).focus('end'); return; } // the line below a section stays
  if (isBlank(b)) {
    if (doc.blocks.length === 1) { if (b.type !== 'math') put(newBlock('math')); return; }
    views.get((prev || after).id).focus(prev ? 'end' : 'start'); remove(b);
  } else if (prev && isBlank(prev)) remove(prev);
  else if (prev) views.get(prev.id).focus('end');
}
function step(b, by, e) {
  let i = doc.blocks.indexOf(b) + by; while (doc.blocks[i] && !visible(doc.blocks[i])) i += by;
  if (doc.blocks[i]) { e?.preventDefault(); views.get(doc.blocks[i].id).focus(by > 0 ? 'start' : 'end'); }
}
// Enter: go to a new line below. If nothing is typed there it disappears again.
function next(b, indent = 0) {
  const n = doc.blocks[doc.blocks.indexOf(b) + 1];
  if (n?.type === 'math' && isBlank(n) && visible(n) && n.depth === inner(b)) { n.indent = indent; n.plain = b.plain; refresh(); views.get(n.id).focus('start'); }
  else insertAfter(b, newBlock('math', { auto: true, indent, plain: b.plain })).focus();
  views.get(activeId)?.root.scrollIntoView({ block: 'nearest' });
}

function showMode() { const type = inline ? inline.live ? 'math' : 'mathtext' : active()?.plain ? 'mathtext' : active()?.type; document.querySelectorAll('#modes button').forEach(x => { const on = x.dataset.mode === type; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); }
function setActive(id) {
  if (id === activeId) return;
  const was = active(); activeId = id; const b = active();
  if (was?.auto && isBlank(was)) setTimeout(() => { if (activeId !== was.id && isBlank(was) && !views.get(was.id)?.field?.value && was !== doc.blocks.at(-1)) remove(was); }, 300);
  const left = was && views.get(was.id)?.field; if (left && !left.selectionIsCollapsed) left.position = left.position; // a line that is left keeps nothing selected
  views.forEach((v, k) => v.root.classList.toggle('on', k === id));
  showMode();
  document.querySelectorAll('#fmt button, #fmt select').forEach(x => { x.disabled = b?.type !== 'text'; });
  if (b?.type !== 'text') document.querySelectorAll('#fmt [aria-pressed]').forEach(x => x.setAttribute('aria-pressed', false));
  drawPanel(); showCode(true);
}
function drawDoc() {
  nest(doc.blocks); views.clear(); activeId = undefined; range = null; infos = analyse(doc); $('#page').replaceChildren();
  doc.blocks.forEach(b => mount(b)); mergeText(); foldSections(); refresh(); drawTabs(); drawVariables(); setActive(null); $('#scroll').scrollTop = 0;
  if (!histories.has(doc)) histories.set(doc, { stack: [snapshot()], at: 0 });
}

// ---------------------------------------------------------------- undo for the whole document
const histories = new WeakMap(); let histTimer;
const sourceKey = b => JSON.stringify([b.type, !!b.plain, b.latex, b.md, b.code, b.title, b.level, b.depth, b.indent || 0, b.collapsed, b.name, b.file, b.csv, b.columns, b.rows]);
const clone = b => ({ ...b, columns: b.columns && [...b.columns], rows: b.rows?.map(r => [...r]), outputs: [...b.outputs] });
function snapshot() {
  const kept = doc.blocks.filter(b => !(b.type === 'math' && isBlank(b))); // coming and going blank lines aren't edits
  return { blocks: doc.blocks.map(clone), key: kept.map(b => b.id + sourceKey(b)).join('\n'), active: activeId, caret: getCaret() };
}
function checkpoint() {
  clearTimeout(histTimer); const h = histories.get(doc); if (!h) return;
  const s = snapshot();
  if (s.key === h.stack[h.at].key) { h.stack[h.at] = s; return; }
  h.stack.length = h.at + 1; h.stack.push(s); if (h.stack.length > 200) h.stack.shift(); h.at = h.stack.length - 1;
}
function travel(by) {
  checkpoint(); const h = histories.get(doc), s = h.stack[h.at + by]; if (!s) return;
  h.at += by; setRange(null);
  const now = new Map(doc.blocks.map(b => [b.id, b])); let changed = null;
  const blocks = s.blocks.map(x => { const c = now.get(x.id); if (c && sourceKey(c) === sourceKey(x)) return c; changed ??= x.id; live.delete(x.id); return clone(x); });
  doc.blocks.forEach(b => { if (!blocks.includes(b)) unmount(b); });
  doc.blocks = blocks.length ? blocks : [newBlock('math')]; activeId = null; infos = analyse(doc);
  let anchor = null;
  for (const b of [...doc.blocks].reverse()) { let v = views.get(b.id); if (!v) v = mount(b, anchor); else if (v.root.nextSibling !== anchor) $('#page').insertBefore(v.root, anchor); anchor = v.root; }
  foldSections(); refresh(); clearTimeout(saveTimer); saveTimer = setTimeout(persist, 500);
  const to = changed || s.active; if (byId(to) && visible(byId(to))) { views.get(to).focus('end'); if (to === s.active) setCaret(byId(to), s.caret); views.get(to).root.scrollIntoView({ block: 'nearest' }); } else setActive(null);
}
function getCaret() {
  const b = active(), v = b && views.get(b.id); if (!v) return null;
  if (v.field) return v.field.position; if (v.cm) return v.cm.getCursor();
  const s = getSelection(); if (!v.text || !s.rangeCount || !v.text.contains(s.anchorNode)) return null;
  const r = document.createRange(); r.setStart(v.text, 0); r.setEnd(s.anchorNode, s.anchorOffset);
  let line = s.anchorNode; while (line !== v.text && line.parentNode !== v.text) line = line.parentNode;
  if (line === v.text) return null;
  r.setStart(line, 0); return [[...v.text.childNodes].indexOf(line), r.toString().length];
}
function setCaret(b, c) {
  const v = views.get(b.id); if (c === null || c === undefined) return;
  if (v.field) { if (typeof c === 'number' && !waiting) v.field.position = Math.min(c, v.field.lastOffset); } else if (v.cm) { if (c.line !== undefined) v.cm.setCursor(c); }
  else if (v.text && Array.isArray(c)) {
    const line = v.text.childNodes[c[0]]; if (!line) return; let left = c[1];
    const w = document.createTreeWalker(line, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) { if (left <= n.length) { getSelection().collapse(n, left); return; } left -= n.length; }
    getSelection().collapse(line, 0);
  }
}

// ---------------------------------------------------------------- selecting across lines
let range = null, dragFrom = null, dragBlue = false, dragAt = null, clip = null; // range: [anchor id, focus id]
const inRange = () => { if (!range) return []; const [i, j] = range.map(id => doc.blocks.findIndex(b => b.id === id)).sort((a, b) => a - b); return i < 0 ? [] : doc.blocks.slice(i, j + 1); };
function setRange(a, b) {
  range = a ? [a, b] : null; const on = new Set(inRange().map(x => x.id));
  views.forEach((v, id) => v.root.classList.toggle('sel', on.has(id)));
  if (range) { waiting = null; document.activeElement?.blur?.(); getSelection().removeAllRanges(); }
}
function blockAt(y) {
  let best = null, dist = Infinity;
  for (const b of doc.blocks) { if (!visible(b)) continue; const r = views.get(b.id).root.getBoundingClientRect(), d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0; if (d < dist) { best = b; dist = d; } }
  return best;
}
function deleteRange() {
  const gone = inRange(); checkpoint();
  const before = gone[0], n = newBlock('math', { auto: true, depth: outer(before) }); range = null;
  doc.blocks.splice(doc.blocks.indexOf(before), 0, n); mount(n, views.get(before.id).root);
  gone.forEach(b => { doc.blocks.splice(doc.blocks.indexOf(b), 1); unmount(b); });
  foldSections(); refresh(); views.get(n.id).focus(); checkpoint(); touched();
}
$('#scroll').addEventListener('scroll', hideSuggestions);
$('#scroll').addEventListener('pointerdown', e => {
  if (e.button || e.offsetX > $('#scroll').clientWidth && e.target === $('#scroll')) return;
  const b = blockAt(e.clientY); if (!b) return;
  if (e.target.closest('.plot')) { setRange(null); return; } // that turns or moves the plot
  if (e.shiftKey && picked) { const from = picked.block.id; e.preventDefault(); e.stopImmediatePropagation(); unpick(); setRange(from, b.id); return; } // from a result to the line it came from
  if (e.shiftKey && activeId && (range || b.id !== activeId)) { e.preventDefault(); e.stopImmediatePropagation(); setRange(range?.[0] || activeId, b.id); return; }
  setRange(null); dragFrom = b.id; dragBlue = !!e.target.closest('.outs'); dragAt = [e.clientX, e.clientY];
}, true);
// Dragging from a result to the line above it, or the other way, selects the two together
function crosses(b, y) {
  const v = views.get(b.id); if (b.type === 'table' || !v.outs.childElementCount) return false;
  return dragBlue ? y < v.body.getBoundingClientRect().bottom - 3 : y > v.outs.firstElementChild.getBoundingClientRect().top + 10;
}
addEventListener('pointermove', e => {
  if (!dragFrom || !(e.buttons & 1) || !range && Math.hypot(e.clientX - dragAt[0], e.clientY - dragAt[1]) < 8) return; // a click with an unsteady hand isn't a drag
  const b = blockAt(e.clientY); if (!b || b.id === dragFrom && !range && !crosses(b, e.clientY)) return;
  e.preventDefault(); e.stopImmediatePropagation(); document.body.classList.add('ranging'); setRange(dragFrom, b.id);
}, true);
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, () => { dragFrom = null; document.body.classList.remove('ranging'); if (range) setTimeout(() => range && document.activeElement?.blur?.()); }, true);
// Clicking beside or below the text puts the caret on the nearest line, as in a word processor
$('#scroll').addEventListener('click', e => {
  if (range || e.shiftKey || !getSelection().isCollapsed || e.target.closest('button, a, input, select, table, .out')) return;
  const inside = e.target.closest('.body'); if (inside) return;
  const last = doc.blocks.at(-1), bottom = views.get(last.id).root.getBoundingClientRect().bottom;
  if (e.clientY > bottom - 6 && inner(last)) insertAfter(last, newBlock('math', { depth: 0 })).focus(); // below a section is outside it
  else if (e.clientY > bottom && !isBlank(last) && last.type !== 'text') insertAfter(last, newBlock('math')).focus();
  else views.get(blockAt(e.clientY).id).focus('end');
});
document.addEventListener('copy', copyRange, true); document.addEventListener('cut', copyRange, true);
function copyRange(e) {
  if (!range) return; e.preventDefault(); e.stopImmediatePropagation();
  clip = { token: uid(), blocks: inRange().map(clone) };
  const { text, ranges } = py, lines = text.split('\n');
  e.clipboardData.setData('text/plain', inRange().filter(b => ranges.has(b.id)).map(b => lines.slice(ranges.get(b.id)[0], ranges.get(b.id)[1] + 1).join('\n')).join('\n\n'));
  e.clipboardData.setData('application/x-opencadmath', clip.token);
  if (e.type === 'cut') deleteRange();
}
// Plain text in a math line, such as commands copied from proprietary math software, one line each
document.addEventListener('paste', e => {
  const b = active(), f = b?.type === 'math' && views.get(b.id)?.field;
  if (!f || range || !e.composedPath().includes(f) || e.clipboardData.getData('application/x-opencadmath')) return;
  const lines = readPaste(e.clipboardData.getData('text/plain')); if (!lines) return;
  e.preventDefault(); e.stopImmediatePropagation(); checkpoint();
  const base = b.indent; let last = b;
  lines.forEach(({ latex, indent }, i) => {
    if (!i) { f.insert(latex, { format: 'latex', selectionMode: 'after' }); b.latex = plain(f.value); if (indent) b.indent += indent; return; }
    const n = newBlock('math', { latex, indent: base + indent, plain: b.plain }); insertAfter(last, n); last = n;
  });
  refresh(); touched(); if (last !== b) { views.get(last.id).focus('end'); views.get(last.id).root.scrollIntoView({ block: 'nearest' }); } checkpoint();
}, true);
document.addEventListener('paste', e => {
  const token = e.clipboardData.getData('application/x-opencadmath');
  if (!token || token !== clip?.token || e.target.closest?.('#console, #right, #bar, #pop')) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (range) deleteRange(); checkpoint();
  let last = null; const least = Math.min(...clip.blocks.map(outer)), here = active() ? isBlank(active()) ? outer(active()) : inner(active()) : 0;
  for (const x of clip.blocks) {
    const n = { ...clone(x), id: uid(), auto: false };
    if (n.type === 'section') n.level += here - least; else n.depth += here - least;
    if (n.labels) { delete n.labels; n.ran = false; }
    if (doc.blocks.some(b => b.label === n.label)) { delete n.label; n.ran = false; }
    if (n.type === 'table' && doc.blocks.some(b => b.name === n.name)) n.name = freshTable();
    last ? insertAfter(last, n) : place(n); last = n;
  }
  views.get(last.id).focus('end'); mergeText(); checkpoint(); touched();
}, true);
let allOnce = false; // the first ⌘A selects the line, the second the document
addEventListener('keydown', e => {
  const mod = e.metaKey || e.ctrlKey, here = e.target === document.body || e.target.closest?.('#page');
  if (!here) return;
  const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); }, k = e.key.toLowerCase();
  if (mod && k === 'z') { stop(); travel(e.shiftKey ? 1 : -1); return; }
  if (e.ctrlKey && !e.metaKey && k === 'y') { stop(); travel(1); return; }
  if (e.key === 'F5' && !mod) { stop(); if (e.shiftKey) setMode('mathtext'); else setMode(active()?.type === 'math' || inline ? 'text' : 'math'); return; }
  if (mod && k === 'a') { const b = active(); if (range || allOnce || !b || isBlank(b) || b.type === 'table' || document.activeElement === document.body) { stop(); setRange(doc.blocks[0].id, doc.blocks.at(-1).id); } allOnce = true; return; }
  if (!['Meta', 'Control', 'Shift', 'Alt'].includes(e.key)) allOnce = false;
  const vertical = { ArrowUp: -1, ArrowDown: 1 }[e.key];
  if (vertical && e.shiftKey && !mod) {
    const b = byId(range?.[1]) || active(); if (!b) return;
    const v = views.get(b.id);
    if (!range && (b.type === 'table' || v.text && !atEdge(v.text, vertical < 0) || v.cm && v.cm.getCursor().line !== (vertical < 0 ? 0 : v.cm.lastLine()))) return;
    let i = doc.blocks.indexOf(b) + vertical; while (doc.blocks[i] && !visible(doc.blocks[i])) i += vertical;
    stop(); if (doc.blocks[i]) setRange(range?.[0] || b.id, doc.blocks[i].id); return;
  }
  if (!range || mod || ['Shift', 'Alt'].includes(e.key)) return;
  if (e.key === 'Backspace' || e.key === 'Delete') { stop(); deleteRange(); }
  else if (e.key.length === 1) { stop(); deleteRange(); waiting?.keys.push({ key: e.key, code: e.code }); }
  else if (/^(Escape|Arrow|Enter)/.test(e.key)) { stop(); const [first, last] = [inRange()[0], inRange().at(-1)]; setRange(null); /Up|Left/.test(e.key) ? views.get(first.id).focus('start') : views.get(last.id).focus('end'); }
}, true);

// Math / Text / Code in the header: what the caret types
function setMode(type) {
  if (range) deleteRange();
  const b = active(), typing = views.get(b?.id)?.field; if (typing) b.latex = plain(typing.value); // the last key may not have arrived yet
  if (inline && (type === 'math' || type === 'mathtext')) { inline.live = type === 'math'; inline.field.focus(); return; }
  if (b?.type === 'math' && !inline && (type === 'math' || type === 'mathtext')) { // the line itself changes
    const plainNow = type === 'mathtext'; if (!!b.plain !== plainNow) { checkpoint(); b.plain = plainNow; Object.assign(b, { outputs: [], ran: false, info: null, label: undefined, indent: 0, auto: false }); live.delete(b.id); drawOutputs(b); refresh(); touched(); checkpoint(); showMode(); drawPanel(); }
    views.get(b.id).focus(); return;
  }
  if (inline && type === 'text') { inline.done('after'); return; }
  if (b?.type === type && ['math', 'text', 'code'].includes(type)) { if (type === 'text' && document.activeElement === views.get(b.id).text) return; views.get(b.id).focus('end'); return; }
  if (type === 'text' && b?.type === 'math' && !isBlank(b) && !b.indent && !infos.get(b.id)?.group) { textAfterMath(b); return; }
  if ((type === 'math' || type === 'mathtext') && b?.type === 'text' && !isBlank(b)) {
    const only = /^\s*\$\$([^$]+)\$\$\s*$/.exec(b.md) || /^\s*\$([^$]+)\$\s*$/.exec(b.md), plainNow = type === 'mathtext';
    if (only) { checkpoint(); replace(b, plainNow || !b.md.includes('$$') ? newBlock('math', { depth: b.depth, latex: only[1], plain: plainNow }) : sameLine(b, 'math', { latex: only[1], label: b.labels?.[0] })).focus('end'); touched(); checkpoint(); return; } // nothing but a formula: a math line again
    if (lineOfText(views.get(b.id)).trim()) { mathInText(!plainNow); return; }
  }
  const n = put(type === 'mathtext' ? newBlock('math', { plain: true }) : newBlock(type));
  if (type === 'section') { insertAfter(n, newBlock('math')); views.get(n.id).focus(); views.get(n.id).root.scrollIntoView({ block: 'nearest' }); }
}

// ================================================================ tabs
function drawTabs() {
  $('#tabs').replaceChildren(...docs.map(d => {
    const open = btn(d.title, 'Double-click to rename', () => { if (d !== doc) { doc = d; drawDoc(); touched(); } }); open.setAttribute('role', 'tab'); open.setAttribute('aria-selected', d === doc);
    const t = el('div', { className: 'tab' + (d === doc ? ' on' : '') }, open, btn('×', `Close ${d.title}`, () => closeDoc(d), 'x'));
    open.ondblclick = () => {
      const i = el('input', { type: 'text', value: d.title, ariaLabel: 'Worksheet name' }), end = () => { d.title = i.value.trim() || d.title; drawTabs(); touched(); };
      open.replaceWith(i); i.select(); i.onblur = end; i.onkeydown = e => { if (e.key === 'Enter') i.blur(); if (e.key === 'Escape') { i.value = d.title; i.blur(); } };
    };
    return t;
  }), btn('+', 'New worksheet', () => openDoc(newDoc(freshTitle()))));
}
const freshTitle = () => { for (let i = 1; ; i++) if (!docs.some(d => d.title === `worksheet_${i}`)) return `worksheet_${i}`; };
function openDoc(d) { docs.push(d); doc = d; drawDoc(); touched(); if (d.blocks.length === 1) views.get(d.blocks[0].id).focus(); }
function closeDoc(d) {
  const i = docs.indexOf(d); docs.splice(i, 1); kernel.send('reset', { doc: d.id }).catch(() => {}); d.blocks.forEach(b => live.delete(b.id));
  if (!docs.length) docs.push(newDoc('worksheet_1'));
  if (d === doc) { doc = docs[Math.min(i, docs.length - 1)]; drawDoc(); } else drawTabs();
  touched();
  toast(`${d.title} closed.`, 'Undo', () => { docs.splice(i, 0, d); doc = d; drawDoc(); touched(); });
}

// ================================================================ left panel
let caretField = null; // the math field that last had the caret
document.addEventListener('focusin', e => { if (e.target.tagName === 'MATH-FIELD') caretField = e.target; else if (e.target.closest?.('.block, #console')) caretField = null; });
// A product sign goes after the matrix whose last cell was just filled in, not into that cell
function leaveMatrix(f) {
  if (!/\\begin\{[bpvBV]?matrix/.test(f.value)) return;
  const pos = f.position;
  for (let n = 0; n < 6; n++) {
    const was = f.position; f.executeCommand('moveAfterParent'); if (f.position === was) break;
    if (/\\end\{[bpvBV]?matrix\}$/.test(f.getValue(0, f.position, 'latex').trim())) return;
  }
  f.position = pos;
}
function insertMath(latex) {
  const b = active(), text = b?.type === 'text' && views.get(b.id);
  let f = caretField?.isConnected ? caretField : null;
  if (text && !text.text.contains(f)) { if (inline && text.text.contains(inline.field)) f = inline.field; else if (lineOfText(text).trim()) { mathInText(); f = inline.field; } }
  if (!f) { f = (b?.type === 'math' ? views.get(b.id) : place(newBlock('math'))).field; f.focus(); }
  const put = () => {
    if (/^\\(bullet|times|otimes|cdot) $/.test(latex)) leaveMatrix(f);
    latex = latex.replace(/#@(?:\{(\w)\})?/g, (m, own) => !f.selectionIsCollapsed ? '#@' : f.position > 0 && /^#@(\{\w\})?[\^_!]/.test(latex) ? '' : own ? mark(own) : '#?');
    const at = Math.min(...f.selection.ranges[0]), values = MARKED.test(latex);
    f.focus(); f.insert(latex, { focus: true, selectionMode: values ? 'after' : 'placeholder', format: 'latex' }); if (values) nextPurple(f, at); f.dispatchEvent(new Event('input'));
    if (!f.hasFocus() || waiting) focusField(f, undefined, waiting?.keys); // what is typed next goes into it
  };
  f.mounted ? put() : f.addEventListener('mount', put, { once: true });
}
function insertCode(code) {
  const b = active(), n = needs(code);
  if (b?.type === 'code') { const cm = views.get(b.id).cm; cm.replaceSelection((cm.getCursor().ch ? '\n' : '') + code); cm.focus(); }
  else put(newBlock('code', { code }));
  return n;
}
// Rows, columns and Insert
function sizeForm(label, most, start, name, insert) {
  const box = (text, max, value) => el('input', { type: 'number', min: 1, max, value, ariaLabel: label + (label ? text.toLowerCase() : text) });
  const r = box('Rows', most[0], start[0]), c = box('Columns', most[1], start[1]), go = btn('', '', () => { read(true); insert(...read()); });
  const read = fix => [r, c].map(i => { const n = Math.max(1, Math.min(+i.max, Math.round(+i.value) || 1)); if (fix) i.value = n; return n; });
  const say = () => { const [m, n] = read(); go.textContent = `Insert ${m} × ${n} ${name(m, n)}`; };
  for (const i of [r, c]) { i.oninput = say; i.onchange = () => { read(true); say(); }; i.onfocus = () => i.select(); i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go.click(); } }; }
  say(); return el('div', { className: 'size' }, el('label', {}, 'Rows', r), el('label', {}, 'Columns', c), go);
}
const SIZES = { // one column (or row) makes a vector
  matrix: () => sizeForm('', [12, 12], [2, 2], (m, n) => m === 1 || n === 1 ? 'vector' : 'matrix', (m, n) => insertMath(matrix(m, n, ['m', 'a', 'b', 'c', 'k', 'p', 'q'].find(x => !infos.names?.has(x))))),
  table: () => {
    const form = sizeForm('Table ', [200, 26], [3, 3], () => 'table', insertTable);
    form.append(btn('Upload CSV…', 'Insert a table filled from a CSV file', () => pick('.csv,.tsv,.tab,text/csv', loadFiles))); return form;
  },
};
function insertTable(rows, columns) {
  if (range) deleteRange();
  const n = put(newBlock('table', { name: freshTable(), columns: Array.from({ length: columns }, (_, i) => String.fromCharCode(65 + i)), rows: Array.from({ length: rows }, () => Array(columns).fill(null)) }));
  views.get(n.id).root.scrollIntoView({ block: 'nearest' }); run(n);
}
// Units by kind, any other unit written out, and units of your own
const UNIT = /^[\p{L}\d°%_*/^() .\-]+$/u;
function putUnit(text) { insertMath(unitLatex(text)); }
function unitKeys(names) {
  return el('div', { className: 'keys words' }, ...names.map(u => { const k = btn('', u, () => putUnit(u), 'unit'); k.innerHTML = tex(unitLatex(u).replace(/\\[lr]{2}bracket ?/g, ''), 'inline-math'); k.onpointerdown = e => e.preventDefault(); return k; }));
}
function unitPalette(p) {
  const box = (label, hint) => el('input', { type: 'text', ariaLabel: label, placeholder: hint, spellcheck: false, autocomplete: 'off', autocapitalize: 'off' });
  const any = box('Any unit', 'kg*m/s^2'), name = box('Name of your unit', 'box'), size = box('Size of your unit', '12*kg');
  const bad = (i, t) => { toast(t); i.focus(); };
  const put = () => { const u = any.value.trim(); if (!u) return any.focus(); if (!UNIT.test(u)) return bad(any, 'Write a unit such as km/h or kg*m/s^2.'); any.value = ''; putUnit(u); };
  const make = () => {
    const n = name.value.trim(), m = /^(\d*[.,]?\d*(?:\/\d+)?)\s*\*?\s*(.*)$/.exec(size.value.trim());
    if (!/^[\p{L}_][\p{L}\d_]*$/u.test(n)) return bad(name, 'Give the unit a name of letters, such as box.');
    if (size.value.trim() && (!m[2] || !UNIT.test(m[2]))) return bad(size, 'Write the size as a number and a unit, such as 12 kg. Leave it empty for something new, such as money.');
    const number = m[1].replace(',', '.').replace(/^(\d+)\/(\d+)$/, '\\frac{$1}{$2}') || '1';
    name.value = size.value = ''; const b = put2(size1 => size1 ? `${unitLatex(n)}\\coloneq ${number}${unitLatex(m[2])}` : `${word('new_unit')}\\left(${unitLatex(n)}\\right)`, !!m[2]); run(b);
  };
  const put2 = (latex, sized) => { const b = insertBelow(newBlock('math', { latex: latex(sized) })); touched(); refresh(); return b; };
  for (const [i, go] of [[any, put], [name, make], [size, make]]) i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
  const command = (label, title, latex) => { const k = btn(label, title, () => insertMath(latex), 'word'); k.onpointerdown = e => e.preventDefault(); return k; };
  // One menu with the kinds, and below it the units of the chosen kind
  const groups = [...p.units.map(([, list]) => el('div', { className: 'kind' }, unitKeys(list.split(' ')))), el('div', { className: 'kind', id: 'ownunits' }, el('div', { className: 'own' }), el('div', { className: 'ask' }, name, el('span', { textContent: '=' }), size, btn('Make', 'Make this unit', make)), el('p', { className: 'note', textContent: 'Leave the size empty for something new, such as money.' }))];
  const kinds = el('select', { ariaLabel: 'Kind of unit' }, ...[...p.units.map(u => u[0]), 'Your own'].map((title, k) => el('option', { value: k, textContent: title })));
  const show = () => groups.forEach((g, k) => { g.hidden = k !== +kinds.value; }); kinds.onchange = show; show();
  return el('details', { className: 'pal', open: true, id: 'units' }, el('summary', { textContent: p.title }),
    el('div', { className: 'ask' }, any, btn('Insert', 'Insert this unit (Ctrl/⌘ Shift U comes here)', put)),
    kinds, ...groups,
    el('div', { className: 'keys words' }, command('convert', 'Convert to another unit', `${word('convert')}\\left(#?,#?\\right)`), command('dimension', 'What something measures', `${word('dimension')}\\left(#?\\right)`)));
}
function insertBelow(n) { const b = active(); if (b?.type === 'math' && isBlank(b)) { replace(b, n); setActive(n.id); } else put(n); return n; }
let ownUnits = '';
function drawOwnUnits() { const all = [...infos.units || []], key = all.join(' '), at = $('#ownunits .own'); if (at && key !== ownUnits) { ownUnits = key; at.replaceChildren(...(all.length ? [unitKeys(all)] : [])); } }
addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'u') { e.preventDefault(); $('#units').open = true; $('#units input').focus(); $('#units').scrollIntoView({ block: 'nearest' }); } }, true);
function drawPalettes() {
  $('#left').replaceChildren(el('details', { className: 'pal', open: true, id: 'variables' }, el('summary', { textContent: 'Variables' }), el('div', { className: 'at' })), ...PALETTES.map((p, i) => {
    if (p.units) return unitPalette(p);
    const keys = el('div', { className: `keys${p.small ? ' small' : ''}${p.words ? ' words' : ''}` });
    for (const it of p.items) {
      const k = btn('', '', () => it.math && active()?.type !== 'code' ? insertLines(it.math) : it.code ? insertCode(it.code) : insertMath(it.insert || it[1]));
      if (it.word) { k.textContent = it.word; k.className = 'word'; k.title = it.tip || it.code || it.word; } else { k.innerHTML = tex(it[0], 'inline-math'); k.title = it[2]; k.setAttribute('aria-label', it[2]); if (it[3]) k.className = it[3]; }
      k.onpointerdown = e => e.preventDefault(); // keep the caret where it is
      keys.append(k);
    }
    return el('details', { className: 'pal', open: i < 8 }, el('summary', { textContent: p.title }), p.size && SIZES[p.size](), p.items.length && keys);
  }), el('details', { className: 'pal', id: 'files' }, el('summary', { textContent: 'Files' }), el('div', { id: 'flist' })));
  drawFiles(); drawVariables();
}
// Every name that has a value, and that value or what kind of thing it is
let varTimer;
function readVariables() {
  clearTimeout(varTimer); varTimer = setTimeout(async () => {
    const d = doc, all = await kernel.send('variables', { doc: d.id }).catch(() => null); if (!all) return;
    const labels = new Set(d.blocks.flatMap(b => [b.label, ...(b.labels || [])]).filter(Boolean).map(n => `r${n}`)); // those stand in the margin
    d.vars = all.filter(v => !labels.has(v.name)); if (d === doc) drawVariables(); touched();
  }, 50);
}
function drawVariables() {
  const at = $('#variables .at'), all = doc?.vars || []; if (!at) return;
  if (!all.length) { at.replaceChildren(el('p', { className: 'note', textContent: 'Names you give a value, such as a := 5, appear here.' })); return; }
  const row = v => {
    const own = infos.raw?.get(v.name) || v.name, name = el('div'), value = el('div'); name.innerHTML = tex(nameToLatex(own), 'inline-math'); // E1 is E1_ in Python, where E1 is a function
    if (v.latex) value.innerHTML = tex(v.latex, 'inline-math'); else if (v.text) value.append(el('span', { className: 'plain', textContent: v.text }));
    const r = el('tr', { title: `Insert ${own}` }, el('td', {}, name), el('td', {}, v.kind && el('div', { className: 'kind', textContent: v.kind }), (v.latex || v.text) && value));
    r.onpointerdown = e => e.preventDefault();
    r.onclick = () => { const b = active(); if (b?.type === 'code') { const cm = views.get(b.id).cm; cm.replaceSelection(v.name); cm.focus(); } else insertMath(nameToLatex(own)); };
    return r;
  };
  const old = at.querySelector('.vars')?.scrollTop || 0, box = el('div', { className: 'vars' }, el('table', {}, el('thead', {}, el('tr', {}, el('th', { textContent: 'Name' }), el('th', { textContent: 'Value' }))), el('tbody', {}, ...all.map(row))));
  at.replaceChildren(box); box.scrollTop = old;
}
const isTable = n => /\.(csv|tsv|tab)$/i.test(n);
function drawFiles() {
  $('#flist').replaceChildren(btn('Upload CSV or data…', 'Files stay in this browser', () => pick('', loadFiles)), ...(files.size ? [] : [el('p', { className: 'note', textContent: 'You can also drop files anywhere on the page.' })]),
    ...[...files.keys()].map(n => el('div', { className: 'file' }, el('span', { textContent: n, title: n }), isTable(n) && btn('Insert', `Insert ${n} as a table`, () => insertFile(n)), btn('×', `Remove ${n}`, () => { const data = files.get(n); files.delete(n); kernel.removeFile(n); saveFiles(); drawFiles(); toast(`${n} removed.`, 'Undo', () => addFile(n, data)); }))));
}
const saveFiles = () => store.save('files', [...files]).catch(() => toast('The file is loaded, but it won’t survive a refresh of the page.'));
function addFile(n, data) { files.set(n, data); kernel.addFile(n, data); saveFiles(); drawFiles(); }
// How a CSV file is written: Excel in Danish, German or French uses 1,5;2,5 where others write 1.5,2.5
function csvStyle(name) {
  const data = files.get(name); let text, encoding;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(data); } catch { encoding = 'cp1252'; text = new TextDecoder('windows-1252').decode(data); }
  const lines = text.split(/\r?\n/).filter(l => l.trim()).slice(0, 50).map(l => l.replace(/"[^"]*"/g, '""'));
  const count = c => (lines[0] || '').split(c).length - 1, tab = count('\t'), semi = count(';'), comma = count(',');
  const sep = tab && tab >= semi && tab >= comma ? '\t' : semi && semi >= comma ? ';' : ',';
  const out = {}; if (sep !== ',') out.sep = sep;
  if (sep !== ',' && lines.slice(1).some(l => l.split(sep).some(c => /^\s*[-+]?\d+,\d+\s*$/.test(c)))) out.decimal = ',';
  if (encoding) out.encoding = encoding;
  return Object.keys(out).length ? out : undefined;
}
function insertFile(file) {
  const n = newBlock('table', { name: freshTable(), file, csv: csvStyle(file), columns: undefined, rows: undefined });
  put(n, false); views.get(n.id).root.scrollIntoView({ block: 'nearest' }); run(n);
}
async function loadFiles(list) {
  for (const f of list) {
    if (/\.(py|ipynb)$/i.test(f.name)) {
      const name = f.name.replace(/\.\w+$/, ''); let d; try { d = (/\.py$/i.test(f.name) ? fromPython : fromNotebook)(await f.text(), name); } catch (e) { toast(`${f.name} could not be opened: ${e.message}`); continue; }
      const blank = doc.blocks.length === 1 && isBlank(doc.blocks[0]) && doc;
      if (blank) docs.splice(docs.indexOf(blank), 1); // take the place of an untouched sheet
      d.kept = contents(d); openDoc(d); continue;
    }
    const known = files.has(f.name); addFile(f.name.replace(/[/\\]/g, '_'), new Uint8Array(await f.arrayBuffer()));
    if (isTable(f.name)) { const used = known && doc.blocks.filter(b => b.file === f.name); if (used?.length) used.forEach(b => { b.csv = csvStyle(f.name); run(b); }); else insertFile(f.name); }
  }
}
function pick(accept, then) { const p = $('#pick'); p.accept = accept; p.value = ''; p.onchange = () => then([...p.files]); p.click(); }

// ================================================================ right panel
async function act(b, build, type = 'math') { // insert a new line that works on b's result, and run it
  if (!live.has(b.id) || b.ranSource !== source(b)) await run(b);
  const i = infos.get(b.id); if (!i?.ref || !b.info) return;
  const n = newBlock(type, type === 'math' ? { latex: build(i.ref) } : { code: build(i.target) });
  insertAfter(b, n); setActive(n.id); views.get(n.id).root.scrollIntoView({ block: 'nearest' }); await run(n);
}
const call = (name, ...args) => `${word(name)}\\left(${args.join(',')}\\right)`;
let currency = 'USD'; // the one that was chosen last
function drawPanel() {
  const p = $('#actions'), b = active(); p.replaceChildren();
  const h = t => p.append(el('h2', { textContent: t })), row = (...k) => p.append(el('div', { className: 'row' }, ...k)), acts = (...k) => p.append(el('div', { className: 'acts' }, ...k));
  const note = t => p.append(el('p', { className: 'note', textContent: t }));
  const field = (value, label, width) => { const i = el('input', { type: 'text', value, ariaLabel: label, title: label, spellcheck: false }); if (width) i.style.width = width; return i; };
  if (b?.type === 'section') {
    // the empty lines around it move along
    const all = subtree(b), i = doc.blocks.indexOf(b), empty = x => x?.type === 'math' && isBlank(x) && x.depth === b.level - 1; let z = i + all.length, a = i - 1; while (empty(doc.blocks[z])) z++; while (empty(doc.blocks[a])) a--;
    const after = doc.blocks[z], before = doc.blocks[a], below = doc.blocks.slice(i + all.length, z), above = doc.blocks.slice(a + 1, i);
    const shift = by => { checkpoint(); const lines = by < 0 ? below : above; if (lines[0] && isRoom(lines[0])) { const [n] = lines.splice(0, 1); doc.blocks.splice(doc.blocks.indexOf(n), 1); unmount(n); } // made again where it is needed
      [...all, ...lines].forEach(x => { if (x.type === 'section') x.level += by; else x.depth += by; }); foldSections(); refresh(); touched(); checkpoint(); drawPanel(); };
    const out = btn('Move out', 'Out of the section around it', () => shift(-1)), into = btn('Move in', 'Into the section above it', () => shift(1));
    out.disabled = b.level === 1 || !!after && outer(after) >= b.level - 1; into.disabled = !before || inner(before) < b.level;
    h(b.level === 1 ? 'Section' : `Section inside a section, level ${b.level}`); acts(out, into);
    note('To write outside the section, click the line below it or press ↓ on its last line.'); return;
  }
  if (!b || b.type === 'text' && !infos.get(b.id)?.pieces) { h('Actions'); note('Put the caret in some math to solve, simplify, plot it or change its decimals.'); return; }
  if (b.plain) { h('Math text'); note('This is only shown, not computed. In a Jupyter notebook it becomes Markdown.'); acts(btn('Compute it', 'Make this a math line and compute it', () => { setMode('math'); run(b); })); return; }
  const f = b.info, ref = infos.get(b.id)?.ref;
  sliderPanel(b, { h, row, acts, field });
  if (plotPanel(b, { h, row, acts, field, note })) return;
  if (infos.get(b.id)?.group || b.indent) { h('Loop, condition or function'); acts(btn('Run', 'Shift Enter', () => run(b))); note('Lines inside are indented. Enter on an empty line steps back out and runs it. Tab at the start of a line moves it in, Backspace moves it out.'); return; }
  if (!f && b.type !== 'table') { h('Actions'); note(b.type === 'math' ? 'Press Enter to compute this line. What you can do with the result appears here.' : 'Press Shift Enter to run this code.'); if (source(b)) acts(btn(b.type === 'math' ? 'Compute' : 'Run', 'Compute this', () => run(b))); return; }

  if (b.type !== 'table') {
    h('Number format');
    const set = (format, digits) => { b.format = format; b.digits = digits; reformat(b); }, digits = n => set(b.format, Math.max(1, Math.min(1000, n)));
    const money = b.format && b.format !== 'scientific', on = yes => yes ? 'on' : '';
    acts(btn('Normal', 'Show the exact result', () => set(), on(!b.format && !b.digits)), btn('Decimal', 'Show decimals', () => set(undefined, b.digits || 10), on(!b.format && b.digits)),
      btn('Scientific', 'Show numbers with a power of ten, such as 1.5 · 10³', () => set('scientific', b.digits || 6), on(b.format === 'scientific')), btn('Currency', 'Show numbers as money, such as $1,500.00', () => set(money ? b.format : currency), on(money)));
    if (money) {
      const s = el('select', { ariaLabel: 'Currency', title: 'Currency' }, ...Object.entries(CURRENCIES).map(([value, name]) => el('option', { value, textContent: name })));
      s.value = b.format; s.onchange = () => { currency = s.value; set(currency); }; row(s);
    } else if (b.digits) { const n = field(b.digits, 'Number of digits', '46px'); n.onchange = () => digits(parseInt(n.value) || 10); row(btn('−', 'Fewer digits', () => digits(b.digits - 1)), n, btn('+', 'More digits', () => digits(b.digits + 1)), 'digits'); }
  }
  if (b.type === 'table') {
    h(`Table ${b.name}`); if (f?.shape) note(`${f.shape[0]} rows × ${f.shape[1]} columns. ${b.name}[3, 4] is row 3, column 4, counting from 0.`);
    const v = views.get(b.id), at = v.picked || [0, 0], r = field(at[0], 'Row', '46px'), c = field(at[1], 'Column', '46px');
    if (v.picked) p.append(el('p', { className: 'ref' }, el('code', { textContent: `${b.name}[${at[0]}, ${at[1]}] = ${at[2] === '' ? 'empty' : at[2]}` })));
    row('Row', r, 'column', c, btn('Get', 'Insert this value in a math line', () => act(b, x => `${nameToLatex(x)}\\left[${+r.value || 0},${+c.value || 0}\\right]`)));
    acts(btn('Statistics', 'Count, mean, spread and quartiles', () => act(b, x => `${x}.describe()`, 'code')), btn('Plot columns', 'Line plot of the numeric columns', () => act(b, x => `${x}.plot()\nplt.show()`, 'code')), btn('Sort', 'Sort by the first column', () => act(b, x => `${x}.sort_values(${x}.columns[0])`, 'code')));
    if (!b.file) {
      const change = f => () => { checkpoint(); f(); v.picked = null; drawTable(b, v); edited(b); drawPanel(); };
      h('Rows and columns'); acts(btn('Add row', 'At the bottom', change(() => b.rows.push(b.columns.map(() => null)))), btn('Add column', 'At the right', change(() => { b.columns.push(freshColumn(b)); b.rows.forEach(q => q.push(null)); })),
        btn('Remove row', 'The last row', change(() => { if (b.rows.length > 1) b.rows.pop(); })), btn('Remove column', 'The last column', change(() => { if (b.columns.length > 1) { b.columns.pop(); b.rows.forEach(q => q.pop()); } })));
    }
    h('Name'); const name = field(b.name, 'Table name', '100px');
    name.onchange = () => { if (validName(name.value)) { b.name = name.value; touched(); run(b); } else { toast(`“${name.value}” can’t be a table name. Use letters, digits and _, and avoid Python and SymPy names.`); name.value = b.name; } };
    row(name, btn('Delete table', 'Remove the table from the worksheet', () => { checkpoint(); remove(b); checkpoint(); })); return;
  }
  if (b.type === 'code' || !ref) { if (b.type === 'code') note('To solve or simplify a result from code, give it a name and use that name in a math line.'); return; }

  const vars = f.kind === 'function' ? f.free : f.free || [], prefer = ['x', 'y', 'z', 't'].find(x => vars.includes(x)) || vars[0];
  const pickVar = () => el('select', { ariaLabel: 'Variable', title: 'Variable' }, ...vars.map(x => el('option', { value: x, textContent: x, selected: x === prefer })));
  const V = s => nameToLatex(s.value).trim(), val = i => i.value.trim().replace(/\binfinity\b|\boo\b/g, '\\infty').replace(/\bpi\b/g, '\\pi') || '0';
  const expr = ['expression', 'function'].includes(f.kind);
  if (f.units) {
    const fit = f.units.fit, to = field('', 'Convert to this unit', '88px'), go = u => { if (!UNIT.test(u)) return to.focus(); const d = b.digits, format = b.format; act(b, r => call('convert', r, unitLatex(u))).then(() => { const n = active(); if ((d || format) && n && n !== b) { n.digits = d; n.format = format; reformat(n); } }); };
    h('Units'); if (f.units.kind) note(`This is ${f.units.kind}.`);
    if (fit.length) acts(...fit.slice(0, 12).map(u => btn(u, `Convert to ${u}`, () => go(u), 'unit')));
    to.placeholder = 'other unit'; to.onkeydown = e => { if (e.key === 'Enter') go(to.value.trim()); }; row('to', to, btn('Convert', 'Convert to the unit you wrote', () => go(to.value.trim())));
    acts(btn('Base units', 'Only m, kg, s, A, K, mol and cd', () => act(b, r => call('base_units', r))));
  }
  if (f.ode && f.funcs.length) { h('Differential equation'); acts(...f.funcs.map(y => btn(`Solve for ${y}`, 'dsolve', () => act(b, r => call('dsolve', r, y.replace(/^(\w+)\((\w+)\)$/, (_, a, x) => `${nameToLatex(a)}\\left(${nameToLatex(x)}\\right)`))))));
    const one = f.funcs.length === 1 && f.kind === 'equation' && /^(\w+)\((\w+)\)$/.exec(f.funcs[0]);
    if (one && f.order > 0 && f.order < 5) { // with starting values
      const [y, x] = one.slice(1).map(n => nameToLatex(n).trim()), at = field('0', 'Start at'), starts = Array.from({ length: f.order }, (_, k) => field(k ? '0' : '1', `Starting value of ${one[1]}${"'".repeat(k)}`));
      row(`Start at ${one[2]} =`, at); starts.forEach((s, k) => row(`${one[1]}${"'".repeat(k)} =`, s));
      const given = () => starts.map((s, k) => `${y}${"'".repeat(k)}\\left(${val(at)}\\right)=${val(s)}`);
      acts(btn('Solve with start', 'The solution with these starting values', () => act(b, r => call('dsolve', r, ...given()))), btn('Plot solution', 'The curve, also when there is no formula', () => act(b, r => call('odeplot', r, ...given(), `${x}=${val(at)}..${val(at) === '0' ? '' : `${val(at)}+`}10`))));
    } }
  if ((expr || f.kind === 'equation') && vars.length) {
    h(f.kind === 'equation' ? 'Solve' : 'Solve = 0'); const s = pickVar(), g = field('1', 'Starting guess');
    row('for', s, btn('Solve', 'Exact solutions', () => act(b, r => call('solve', r, V(s))))); row('near', g, btn('Solve numerically', 'One decimal solution close to the guess', () => act(b, r => call('nsolve', r, V(s), val(g)))));
  }
  if (f.kind === 'list') {
    if (f.equations && vars.length) { h('Solve system'); acts(btn(`Solve for ${vars.join(', ')}`, 'Exact solutions', () => act(b, r => call('solve', r, `\\left[${vars.map(x => nameToLatex(x).trim()).join(',')}\\right]`)))); }
    if (f.len) { h('Pick one'); acts(...Array.from({ length: Math.min(f.len, 8) }, (_, k) => btn(`[${k}]`, `Item ${k}`, () => act(b, r => `${r}\\left[${k}\\right]`)))); }
  }
  if (expr || f.kind === 'equation') {
    h('Rewrite'); const s = vars.length > 1 && pickVar();
    acts(...[['Simplify', 'simplify'], ['Expand', 'expand'], ['Factor', 'factor'], ...(f.conic ? [['Conic section', 'conic']] : []), ...(expr ? [['Combine fractions', 'together'], ['Trig simplify', 'trigsimp']] : [])].map(([t, c]) => btn(t, c, () => act(b, r => call(c, r)))), ...(expr && vars.length ? [btn('Partial fractions', 'apart', () => act(b, r => call('apart', r, s ? V(s) : nameToLatex(prefer).trim())))] : []));
  }
  if (expr && (vars.length || !f.units)) {
    h('Calculus');
    if (vars.length) {
      const s = pickVar(), lo = field('0', 'From'), hi = field('1', 'To'), at = field('0', 'Point'), o = field('6', 'Order', '40px');
      row('in', s, btn('Differentiate', 'Derivative', () => act(b, r => `\\frac{d}{d${V(s)}}\\left(${r}\\right)`)), btn('Integrate', 'Indefinite integral', () => act(b, r => `\\int ${r}\\,d${V(s)}`)));
      row(lo, 'to', hi, btn('Integrate', 'Definite integral', () => act(b, r => `\\int_{${val(lo)}}^{${val(hi)}}${r}\\,d${V(s)}`)));
      row('at', at, btn('Limit', 'Limit at this point', () => act(b, r => `\\lim_{${V(s)}\\to ${val(at)}}${r}`)), btn('Evaluate', 'Put this value in', () => act(b, r => `\\left.${r}\\right|_{${V(s)}=${val(at)}}`)));
      row('order', o, btn('Series', 'Series around the point above', () => act(b, r => call('series', r, V(s), val(at), val(o)))));
      if (vars.length <= 2) { h('Plot'); const a = field('-5', 'From'), z = field('5', 'To'); row(a, 'to', z, btn('Plot', vars.length === 1 ? 'Curve' : 'Surface', () => act(b, r => call(vars.length === 1 ? 'plot' : 'plot3d', r, ...vars.map(x => `${nameToLatex(x)}=${val(a)}..${val(z)}`))))); }
    } else if (!f.units) note('There is no variable left in this result.');
  }
  if (f.kind === 'equation' && vars.length === 2) { h('Plot'); acts(btn('Plot curve', 'plot_implicit', () => act(b, r => call('plot_implicit', r)))); }
  if (f.kind === 'matrix') {
    const m = (t, tip, g) => btn(t, tip, () => act(b, g)), sq = f.shape[0] === f.shape[1];
    h(`Matrix, ${f.shape[0]} × ${f.shape[1]}`);
    if (f.shape[0] === 3) { const on = b.basis ?? !!(infos.get(b.id).axes || infos.get(b.id).pieces?.at(-1).axes); acts(btn('Column', 'Show it as a column', () => { b.basis = false; reformat(b); }, on ? '' : 'on'), btn('ex, ey, ez', 'Show it with the unit vectors along the axes', () => { b.basis = true; reformat(b); }, on ? 'on' : '')); }
    acts(...(sq ? [m('Determinant', 'det', r => `\\det\\left(${r}\\right)`), m('Inverse', 'Inverse', r => `${r}^{-1}`), m('Eigenvalues', 'Values and multiplicities', r => `${r}.eigenvals()`), m('Eigenvectors', 'Value, multiplicity, vectors', r => `${r}.eigenvects()`)] : []), m('Transpose', 'Transpose', r => `${r}^{\\top}`), m('Row reduce', 'Reduced row echelon form and pivots', r => `${r}.rref()`), m('Simplify', 'simplify', r => call('simplify', r)));
  }
  h('Copy');
  const result = b.outputs.findLast(o => o.type === 'math');
  acts(...(result ? [btn('LaTeX', 'Copy the result as LaTeX', () => copy(result.latex))] : []), btn('Python', 'Copy this line as Python', () => copy(infos.get(b.id).code)));
  if (infos.get(b.id).target) p.append(el('p', { className: 'note' }, 'In Python and other lines this is ', el('code', { textContent: infos.get(b.id).target })));
}
async function reformat(b) { // same value, other digits or another number format
  const i = infos.get(b.id), at = b.outputs.findIndex(o => o.value);
  drawPanel(); touched();
  if (!live.has(b.id) || i.pieces) return run(b);
  const item = await kernel.send('rerender', { doc: doc.id, block: b.id, digits: b.digits, format: b.format, shown_as: i.shownAs, axes: b.basis ?? !!i.axes }).catch(() => null);
  if (item && at >= 0) { b.outputs[at] = item; drawOutputs(b); refresh(); }
}
const copy = s => navigator.clipboard.writeText(s).then(() => toast('Copied.'), () => toast('The browser blocked copying.'));

// ---------------------------------------------------------------- functions: search, read, insert
const find = $('#find');
let shown = null; // the function whose page is open
// Python that is written in math lines, one line each
function insertLines(code) {
  checkpoint(); let last = null; const first = [];
  for (const line of code.split('\n')) {
    const n = newBlock('math', { latex: typeset(line.trim()), indent: (line.length - line.trimStart().length) / 4 });
    last ? insertAfter(last, n) : place(n); last = n; first.push(n);
  }
  mergeText(); refresh(); views.get(last.id).focus('end'); views.get(last.id).root.scrollIntoView({ block: 'nearest' }); checkpoint(); return first;
}
const insertPython = f => { if (f.math && active()?.type !== 'code') return insertLines(f.code); insertCode(f.code); return [active()]; };
async function tryPython(f) { const lines = insertPython(f), done = new Set(); for (const b of lines) { const g = infos.get(b.id)?.group, owner = g ? g.at(-1) : b.id; if (!done.has(owner)) { done.add(owner); run(b); } } }
function insertFunction(f) {
  if (f.python) { insertPython(f); return; }
  const b = active();
  if (b?.type === 'code') { const cm = views.get(b.id).cm; cm.replaceSelection(`${f.name}()`); const c = cm.getCursor(); cm.setCursor({ line: c.line, ch: c.ch - 1 }); cm.focus(); } else insertMath(template(f));
}
function tryExample(f) {
  const n = newBlock('math', { latex: typeset(f.example) });
  checkpoint(); place(n); mergeText(); setActive(n.id); views.get(n.id).root.scrollIntoView({ block: 'nearest' }); run(n);
}
function drawFunctions() {
  const out = $('#fnlist'), q = find.value.trim();
  const button = (label, title, fn, cls) => { const x = btn(label, title, fn, cls); x.onpointerdown = e => e.preventDefault(); return x; }; // the caret stays where it is
  const row = f => { const x = button('', f.about, () => { shown = f; drawFunctions(); }, 'fn'); x.append(el(f.python ? 'b' : 'code', { textContent: f.name }), el('span', { textContent: f.about })); return x; };
  if (shown) {
    const f = shown, page = el('div', { className: 'fnpage' }, button('‹ All functions', 'Back to the list', () => { shown = null; drawFunctions(); }, 'plain'), el('h3', { textContent: f.name }), el('p', { textContent: f.about.replace(/([^.?!…])$/, '$1.') }), !f.python && el('code', { className: 'use', textContent: f.use }));
    if (f.example) {
      const ex = el('div', { className: 'ex' }); ex.innerHTML = tex(typeset(f.example));
      // Typed straight through, a + after a fraction or a power stays inside it, so then only the formula is shown
      page.append(el('h4', { textContent: 'Example' }), ex, /\/(\w+(\([^)]*\))?|\([^()]*\))[-+*]|\^\w*[a-z]\w*[-+*]/.test(f.example) ? '' : el('code', { textContent: f.example }));
    } else if (f.python) {
      page.append(el('h4', { textContent: f.math ? 'Example, in math lines' : 'Example, in a code block' }), f.math ? el('div', { className: 'ex' }, ...f.code.split('\n').map(l => { const d = el('div'); d.style.paddingLeft = (l.length - l.trimStart().length) * 5 + 'px'; d.innerHTML = tex(typeset(l.trim())); return d; })) : el('pre', { textContent: f.code }));
    } else if (f.code) page.append(el('h4', { textContent: 'Example in Python' }), el('pre', { textContent: f.code }));
    page.append(el('div', { className: 'acts' }, button('Insert', 'Put it where the caret is', () => insertFunction(f)), (f.example || f.python) && button('Try the example', 'Add the example to the worksheet and compute it', () => f.python ? tryPython(f) : tryExample(f))));
    out.replaceChildren(page); out.scrollTop = 0; return;
  }
  if (q) {
    const hits = search(q);
    out.replaceChildren(...hits.slice(0, 60).map(row), ...(hits.length ? hits.length > 60 ? [el('p', { className: 'note', textContent: `${hits.length - 60} more. Type more letters to narrow it down.` })] : [] : [el('p', { className: 'note', textContent: `Nothing found for “${q}”. Try another word, such as “matrix” or “root”.` })]));
  } else {
    const was = new Set([...out.querySelectorAll('details[open]')].map(d => d.dataset.group)), az = (a, b) => a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true }), last = g => /^Python/.test(g) ? 2 : g === 'More from SymPy' ? 1 : 0;
    // From a to z, the subjects too, with the long list of SymPy and Python at the end. Python keeps its order, from easy to hard
    const groups = new Map([...Map.groupBy([...[...FUNCTIONS].sort((a, b) => az(a.name, b.name)), ...PYTHON], f => f.group)].sort(([a], [b]) => last(a) - last(b) || az(a, b)));
    out.replaceChildren(...[...groups].map(([g, fs]) => {
      const d = el('details', { data: { group: g }, open: was.has(g) }, el('summary', {}, g, el('small', { textContent: fs.length })));
      const fill = () => { if (d.open && d.children.length === 1) d.append(...fs.map(row)); }; d.ontoggle = fill; fill(); return d;
    }));
  }
}
find.oninput = () => { shown = null; drawFunctions(); };
find.onkeydown = e => { if (e.key === 'Escape') { find.value = ''; shown = null; drawFunctions(); } else if (e.key === 'Enter') { const f = byName.get(find.value.trim()) || search(find.value)[0]; if (f && find.value.trim()) { shown = f; drawFunctions(); } } };

// ================================================================ bottom panel
// The plotting functions are long and always the same: one line until it is clicked
function foldHelpers() {
  const all = code.getValue().split('\n'), a = all.indexOf("BASE_UNITS = 'm kg s A K mol cd bit'.split()"), z = all.indexOf('_start_units()');
  if (a >= 0 && z > a) { const more = el('span', { className: 'more', textContent: `… units, ${z - a + 1} lines` }), mark = code.markText({ line: a, ch: 0 }, { line: z, ch: all[z].length }, { replacedWith: more }); more.onclick = () => mark.clear(); }
  const lines = code.getValue().split('\n'), from = lines.indexOf('def _listed(value):'), last = lines.indexOf('def pointplot3d(points, **options):'); if (from < 0 || last < from) return;
  let to = last; while (/^( |$)/.test(lines[to + 1] ?? '#') && !(lines[to + 1] === '')) to++;
  const more = el('span', { className: 'more', textContent: `… plotting functions, ${to - from + 1} lines` });
  const mark = code.markText({ line: from, ch: 0 }, { line: to, ch: lines[to].length }, { replacedWith: more }); more.onclick = () => mark.clear();
}
const code = CodeMirror($('#codeview'), { mode: 'python', readOnly: true, lineNumbers: true });
let marked = [];
function showCode(scroll) {
  if (document.body.classList.contains('no-bottom')) return;
  if (code.getValue() !== py.text) { const s = code.getScrollInfo(); code.setValue(py.text); foldHelpers(); code.scrollTo(s.left, s.top); }
  marked.forEach(l => code.removeLineClass(l, 'background', 'here')); marked = [];
  const r = py.ranges.get(activeId); if (!r) return;
  for (let l = r[0]; l <= r[1]; l++) marked.push(code.addLineClass(l, 'background', 'here'));
  if (scroll === true) code.scrollIntoView({ from: { line: r[0], ch: 0 }, to: { line: r[1], ch: 0 } }, 30);
}
const cin = $('#cline textarea'), past = []; let pastAt = 0;
cin.onkeydown = async e => {
  const fit = () => { cin.rows = cin.value.split('\n').length; };
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault(); const src = cin.value; if (!src.trim()) return;
    cin.value = ''; fit(); past.push(src); pastAt = past.length;
    const log = $('#clog'), items = el('div'); log.append(el('div', { className: 'echo', textContent: '>>> ' + src.replace(/\n/g, '\n... ') }), items);
    const got = [], show = item => { if (item.type === 'text' && got.at(-1)?.type === 'text') { got.at(-1).text += item.text; items.lastChild.remove(); items.append(renderOut(got.at(-1))); } else { got.push(item); items.append(renderOut(item)); } $('#console').scrollTop = 1e9; };
    await kernel.send('run', { doc: doc.id, block: 'console', code: src, mode: 'code', symbols: [], needs: needs(src) }, show).catch(err => show({ type: 'error', text: titled(err.message === 'stopped' ? 'Stopped' : err.message) }));
    readVariables();
  } else if (e.key === 'ArrowUp' && !cin.value.includes('\n') && pastAt > 0) { e.preventDefault(); cin.value = past[--pastAt]; fit(); }
  else if (e.key === 'ArrowDown' && !cin.value.includes('\n') && pastAt < past.length) { e.preventDefault(); cin.value = past[++pastAt] || ''; fit(); }
};
cin.oninput = () => { cin.rows = cin.value.split('\n').length; };
$('#console').onclick = () => { if (getSelection().isCollapsed) cin.focus(); };
document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => {
  document.querySelectorAll('[data-view]').forEach(x => x.classList.toggle('on', x === b));
  $('#codeview').hidden = b.dataset.view !== 'code'; $('#console').hidden = b.dataset.view !== 'console'; $('[data-do=copy]').hidden = b.dataset.view !== 'code';
  if (document.body.classList.contains('no-bottom')) togglePython(true);
  b.dataset.view === 'code' ? code.refresh() : cin.focus();
});
$('#grip').onpointerdown = e => {
  const h = $('#bottom').offsetHeight, y = e.clientY; e.target.setPointerCapture(e.pointerId);
  e.target.onpointermove = m => { document.body.style.setProperty('--bottom', Math.max(80, Math.min(innerHeight - 220, h + y - m.clientY)) + 'px'); code.refresh(); };
  e.target.onpointerup = () => { e.target.onpointermove = null; };
};

// ================================================================ toolbar and keys
const textActive = () => { const b = active(); return b?.type === 'text' ? views.get(b.id) : null; };
document.addEventListener('selectionchange', () => { const s = getSelection(), v = doc && textActive(); if (v && s.rangeCount && v.text.contains(s.anchorNode)) { savedRange = s.getRangeAt(0).cloneRange(); const h = (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement).closest('h1, h2, h3'); $('#style').value = h ? h.tagName.toLowerCase() : 'div'; } });
function withText(f) {
  const v = textActive(); if (!v) { toast('Click in some text first.'); return; }
  const now = getSelection(); if (now.rangeCount && v.text.contains(now.anchorNode)) savedRange = now.getRangeAt(0).cloneRange(); // the event may not have arrived yet
  v.text.focus(); if (savedRange && v.text.contains(savedRange.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(savedRange); }
  document.execCommand('styleWithCSS', false, false); f(v); v.sync();
}
// Bold, italic and so on, with the keys that word processors use: Command on a Mac, Ctrl elsewhere
const MAC = /Mac|iPhone|iPad/.test(navigator.platform), SHORT = { b: 'bold', i: 'italic', u: 'underline' };
for (const [k, name] of [...Object.entries(SHORT), ['x', 'strikeThrough']]) $(`[data-fmt=${name}]`).title += name === 'strikeThrough' ? MAC ? ' (⌘⇧X)' : ' (Ctrl+Shift+X)' : MAC ? ` (⌘${k.toUpperCase()})` : ` (Ctrl+${k.toUpperCase()})`;
document.addEventListener('keydown', e => {
  if (!(MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) || e.altKey || inFormula(e) || !textActive()?.text.contains(e.target)) return;
  const k = e.key.toLowerCase(), does = e.shiftKey ? k === 'x' && 'strikeThrough' : SHORT[k]; if (!does) return;
  e.preventDefault(); e.stopImmediatePropagation(); withText(() => document.execCommand(does)); showFormat();
}, true);
function showFormat() { // which of the buttons are on where the caret is
  const v = textActive(), here = v && v.text.contains(getSelection().anchorNode);
  if (v && !here) return;
  document.querySelectorAll('#fmt .icon[data-fmt]').forEach(x => x.setAttribute('aria-pressed', !!here && document.queryCommandState(x.dataset.fmt)));
}
document.addEventListener('selectionchange', showFormat);
const COLORS = {
  foreColor: { none: ['Automatic', INK], all: { 'Dark red': '#8e1b1b', Red: '#d32f2f', Orange: '#d9730d', Brown: '#7a4b2a', Green: '#1e7d3c', Teal: '#0b7285', Blue: '#1d3bd1', Purple: '#7a1fa2', Pink: '#c2256c', Gray: '#6b7078' } },
  hiliteColor: { none: ['No highlight', 'transparent'], all: { Yellow: '#fff176', Orange: '#ffd59e', Red: '#ffc4c0', Pink: '#ffc9e3', Purple: '#e2ccff', Blue: '#c5dcff', Turquoise: '#b5f0f0', Green: '#c3f2c3', Lime: '#e3f59a', Gray: '#e0e2e6' } },
};
const colors = $('#colors'), closeColors = () => { colors.hidden = true; };
function setColor(kind, value) {
  closeColors(); withText(() => { document.execCommand('styleWithCSS', false, kind === 'hiliteColor'); document.execCommand(kind, false, value); document.execCommand('styleWithCSS', false, false); });
}
function openColors(button) {
  const kind = button.dataset.color, { none, all } = COLORS[kind], r = button.getBoundingClientRect();
  if (!colors.hidden && colors.dataset.kind === kind) { closeColors(); return; }
  const other = el('input', { type: 'color', value: kind === 'foreColor' ? '#1d3bd1' : '#fff176' }); other.onchange = () => setColor(kind, other.value);
  colors.replaceChildren(btn(none[0], '', () => setColor(kind, none[1]), 'none'), el('div', {}, ...Object.entries(all).map(([name, value]) => { const x = btn('', name, () => setColor(kind, value), 'swatch'); x.ariaLabel = name; x.style.background = value; return x; })), el('label', {}, 'Other color', other));
  colors.dataset.kind = kind; colors.hidden = false; colors.style.left = Math.min(r.left, innerWidth - colors.offsetWidth - 8) + 'px'; colors.style.top = r.bottom + 6 + 'px';
}
colors.onmousedown = e => { if (e.target.type !== 'color') e.preventDefault(); }; // the selected text stays selected
document.querySelectorAll('[data-color]').forEach(x => { x.onmousedown = e => e.preventDefault(); x.onclick = () => openColors(x); });
document.addEventListener('pointerdown', e => { if (!e.target.closest('#colors, [data-color]')) closeColors(); }, true);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !colors.hidden) { closeColors(); e.preventDefault(); e.stopImmediatePropagation(); textActive()?.text.focus(); } }, true);
$('#fmt').onclick = e => { const k = e.target.closest('[data-fmt]')?.dataset.fmt; if (!k) return; withText(() => document.execCommand(k)); };
$('#style').onchange = e => withText(() => document.execCommand('formatBlock', false, e.target.value));
$('#size').onchange = e => { const px = e.target.value; e.target.value = ''; if (px) withText(v => {
  document.execCommand('fontSize', false, 7); const made = [];
  v.text.querySelectorAll('font[size="7"]').forEach(f => { // the browser puts the size on the same element as the color
    const s = el('span'); s.style.cssText = f.style.cssText; if (f.color) s.style.color = f.color; s.style.fontSize = px + 'px'; s.append(...f.childNodes);
    s.querySelectorAll('span[style]').forEach(x => { x.style.fontSize = ''; if (!x.getAttribute('style')) x.replaceWith(...x.childNodes); }); f.replaceWith(s); made.push(s);
  });
  if (made.length && made.some(s => s.textContent.replace(/\u200b/g, ''))) { const r = document.createRange(); r.setStart(made[0], 0); r.setEnd(made.at(-1), made.at(-1).childNodes.length); const now = getSelection(); now.removeAllRanges(); now.addRange(r); } // still selected, for the next change
}); };

// The browser's own caret in text is small and can't be resized, so draw one to match the math caret
const caret = el('div', { id: 'caret', hidden: true }); $('#scroll').append(caret);
function drawCaret() {
  const s = getSelection(), t = document.activeElement, on = t?.classList?.contains('text') && s.rangeCount && s.isCollapsed && t.contains(s.anchorNode) && document.hasFocus();
  caret.hidden = !on; document.body.classList.toggle('owncaret', !!on); if (!on) return;
  let n = s.anchorNode, r = s.getRangeAt(0).getClientRects()[0], x = r?.left;
  if (!r) { // an empty line, or next to a formula
    const before = n.nodeType === 1 && n.childNodes[s.anchorOffset - 1], after = n.nodeType === 1 && n.childNodes[s.anchorOffset];
    const at = [before, after, n].find(k => k?.nodeType === 1 && k.nodeName !== 'BR') || n.parentElement;
    r = at.getBoundingClientRect(); x = at === before && at.classList.contains('chip') ? r.right : r.left;
    if (at === n && r.height > 60) { caret.hidden = true; document.body.classList.remove('owncaret'); return; }
  }
  const h = parseFloat(getComputedStyle(n.nodeType === 1 ? n : n.parentElement).fontSize) * 1.45, box = $('#scroll'), o = box.getBoundingClientRect();
  Object.assign(caret.style, { height: h + 'px', left: x - o.left + box.scrollLeft - 1 + 'px', top: r.top + r.height / 2 - h / 2 - o.top + box.scrollTop + 'px' });
  caret.getAnimations().forEach(a => { a.currentTime = 0; }); // stay solid while typing
}
for (const t of ['selectionchange', 'input', 'focusin', 'focusout']) document.addEventListener(t, () => requestAnimationFrame(drawCaret));
for (const t of ['focus', 'blur']) addEventListener(t, drawCaret);
new ResizeObserver(drawCaret).observe($('#page'));

const saveFile = () => { refresh(); doc.kept = contents(doc); download(py.text, 'text/x-python', '.py', 'script'); };
const saveNotebook = () => { refresh(); doc.kept = contents(doc); download(JSON.stringify(toNotebook(doc, infos, b => b.ranSource === undefined || b.ranSource === source(b)), null, 1) + '\n', 'application/x-ipynb+json', '.ipynb', 'notebook'); };
function download(text, type, ending, what) {
  const a = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: (doc.title.replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'worksheet') + ending }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  const used = [...files.keys()].filter(n => py.text.includes(JSON.stringify(n)));
  if (used.length) toast(`Keep ${used.join(', ')} next to the ${what}: it reads ${used.length > 1 ? 'them' : 'it'} when it runs.`);
}
function togglePython(on = document.body.classList.contains('no-bottom')) {
  document.body.classList.toggle('no-bottom', !on);
  const t = $('#pytoggle'); t.textContent = on ? 'Hide' : 'Show'; t.setAttribute('aria-expanded', on);
  if (on) { code.refresh(); showCode(true); }
}
const DO = { open: () => pick('.py,.ipynb,.csv,.tsv', loadFiles), save: saveFile, notebook: saveNotebook, print: () => print(), runall: runAll, stop, again: () => { stop(); if (doc.blocks.some(b => b.ranSource !== undefined)) runAll(); }, python: () => { togglePython(); touched(); }, copy: () => copy(py.text) };
document.addEventListener('click', e => { const k = e.target.closest?.('[data-do]')?.dataset.do; if (k) DO[k](); });
$('#ribbon').addEventListener('pointerdown', e => { if (e.target.closest('button')) e.preventDefault(); }); // the caret stays in the document
$('#ribbon').addEventListener('click', e => { const m = e.target.closest('[data-mode]')?.dataset.mode; if (m) setMode(m); });
document.addEventListener('keydown', e => {
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key === 's') { e.preventDefault(); saveFile(); } else if (e.ctrlKey && e.key === '`') { e.preventDefault(); DO.python(); }
}, true);
addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); document.body.classList.add('drop'); } });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
addEventListener('drop', e => { document.body.classList.remove('drop'); if (e.dataTransfer.files.length) { e.preventDefault(); loadFiles([...e.dataTransfer.files]); } });
addEventListener('pagehide', () => doc && persist());
// Closing the browser tab ends the work in it, so ask first when something isn't saved. A refresh keeps it all
const contents = d => { let h = d.title.length; const s = JSON.stringify([d.title, ...d.blocks.map(b => [b.type, b.latex, b.md, b.code, b.title, b.rows, b.looks?.of, b.slider]).filter(b => b.slice(1).some(x => x?.length))]); for (let i = 0; i < s.length; i++) h = Math.imul(h, 31) + s.charCodeAt(i) | 0; return h; };
let refreshed = 0; addEventListener('keydown', e => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'r') refreshed = Date.now(); }, true);
addEventListener('beforeunload', e => { if (doc && Date.now() - refreshed > 1500 && docs.some(d => d.blocks.some(b => b.latex?.trim() || b.md?.trim() || b.code?.trim() || b.title?.trim() || b.type === 'table') && d.kept !== contents(d))) { persist(); e.preventDefault(); e.returnValue = true; } });

let toastTimer;
function toast(text, label, fn) {
  const t = $('#toast'); t.replaceChildren(text, ...(label ? [btn(label, label, () => { t.hidden = true; fn(); })] : [])); t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, label ? 7000 : 4000);
}

// ================================================================ start
setHelpers(await fetch(new URL('../py/helpers.py', import.meta.url)).then(r => r.text()));
const saved = await store.load('state').catch(() => null);
for (const [n, data] of await store.load('files').catch(() => null) || []) { files.set(n, data); kernel.addFile(n, data); }
drawPalettes();
docs = saved?.docs?.length ? saved.docs : [newDoc('worksheet_1')]; doc = docs.find(d => d.id === saved?.active) || docs[0];
togglePython(saved?.python ?? false);
drawFunctions();
drawDoc();
if (!saved) views.get(doc.blocks[0].id).focus();
