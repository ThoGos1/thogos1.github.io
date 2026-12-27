// What typing letters does in a math line, and the suggestions shown under the caret.
import { FUNCTIONS, starting, template, word } from './functions.js';
import { nameToLatex } from './worksheet.js';

const WORDS = new Map(); // typed word -> what it turns into at once
for (const g of 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi psi omega Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu Nu Xi Omicron Rho Sigma Tau Upsilon Phi Psi Omega nabla'.split(' ')) WORDS.set(g, `\\${g}`);
for (const f of 'sin cos tan cot sec csc sinh cosh tanh coth arcsin arccos arctan ln log exp det max min'.split(' ')) WORDS.set(f, `\\${f}`);
for (const [k, v] of Object.entries({ asin: '\\arcsin', acos: '\\arccos', atan: '\\arctan', int: '\\int', oo: '\\infty', infinity: '\\infty', sqrt: '\\sqrt{#?}', sum: '\\sum_{#?}^{#?}', prod: '\\prod_{#?}^{#?}', lim: '\\lim_{#?}' })) WORDS.set(k, v);
for (const f of FUNCTIONS) if (f.example && f.name.length > 1 && !WORDS.has(f.name)) WORDS.set(f.name, word(f.name));
for (const w of 'for in while if elif else def return break continue pass and or not range print'.split(' ')) WORDS.set(w, word(w)); // Python in math lines
for (const [k, v] of Object.entries({ e: '\\exponentialE', I: '\\imaginaryI', Pi: '\\typedPi', ex: '\\mathbf{e}_{x}', ey: '\\mathbf{e}_{y}', ez: '\\mathbf{e}_{z}' })) WORDS.set(k, v);
for (const w of 'minor submatrix assume complex real'.split(' ')) if (!WORDS.has(w)) WORDS.set(w, word(w));
for (const w of 'implies iff xor nand nor union intersect minus subset'.split(' ')) WORDS.set(w, word(w));
const ALONE = new Set(['e', 'I', 'Pi', 'ex', 'ey', 'ez']); // special only when nothing follows: e, but not each
const PREFIX = new Set(), FN_PREFIX = new Set('sin cos tan cot sec csc ln log exp arc'.split(' ').flatMap(w => [1, 2, 3].map(i => w.slice(0, i))));
for (const w of [...WORDS.keys(), ...FUNCTIONS.map(f => f.name)]) for (let i = 1; i <= w.length; i++) PREFIX.add(w.slice(0, i));

// The word being typed in each field: { text, base, start, end, size }. base is the part already
// turned into a symbol, start its first position, size how many positions it covers.
const runs = new WeakMap(), roots = new WeakMap();
const changed = f => f.dispatchEvent(new Event('input'));
function swap(f, r, latex, text, base) {
  const pos = r.start + r.size, last = f.lastOffset;
  f.selection = { ranges: [[r.start, pos]] };
  f.insert(latex, { insertionMode: 'replaceSelection', selectionMode: latex.includes('#?') ? 'placeholder' : 'after', format: 'latex', focus: true });
  runs.set(f, { text, base, start: r.start, size: r.size + f.lastOffset - last, end: f.position });
  changed(f);
}
const letters = s => s.replace(/_/g, '\\_');
// The editor doesn't see that pi, e and I can stand above a fraction line: 2pi/3
const CONSTANT = /\\(pi|typedPi|exponentialE|imaginaryI) ?(\^(\{[^{}]*\}|\w))?$/;
// <1,2>/3 : the whole vector goes above the line. x = 0..5/2 : only the 5 does
function overValue(f) {
  const at = f.position, put = k => { f.selection = { ranges: [[k, at]] }; f.insert('\\frac{#@}{#?}', { format: 'latex', insertionMode: 'replaceSelection', selectionMode: 'placeholder', focus: true }); changed(f); return true; };
  f.executeCommand('moveToGroupStart'); const from = f.position; f.position = at; const said = f.getValue(from, at, 'latex');
  const m = /(\.\.|\|)\s*(\d+|[A-Za-z])\s*$/.exec(said); if (m && (m[1] === '..' || openVector(said))) return put(at - m[2].length);
  if (/\\int\s*\\left\(.*\\right\)$/s.test(said)) for (let k = at - 1; k >= from; k--) if (/^\\int\s*\\left\(/.test(f.getValue(k, at, 'latex'))) { const w = f.getValue(k, at, 'latex').replace(/^\\int\s*/, ''); let d = 0; const ends = [...w.matchAll(/\\left(?![a-z])|\\right(?![a-z])/g)].filter(m => !(d += m[0] === '\\left' ? 1 : -1)); return ends[0].index + 7 >= w.length ? put(k) : false; } // int(…)/3
  if (!/(>|\\gg) ?$/.test(said)) return false;
  for (let k = at - 1; k >= from; k--) { const w = f.getValue(k, at, 'latex'); if (/^(<|\\ll)/.test(w) && !openVector(w) && openVector(f.getValue(k, at - 1, 'latex'))) return put(k); }
  return false;
}
// Whether a line ends inside a vector such as <1, 2 where < starts a value, as opposed to a < b
export function openVector(latex) {
  let depth = 0, value = true;
  for (const [m] of latex.matchAll(/\\ll(?![a-z])|\\gg(?![a-z])|\\[a-zA-Z]+|\s+|./g)) {
    if (/^\s/.test(m) || /^\\(left|right|:|,)$/.test(m)) continue;
    if (m === '<' || m === '\\lt') { if (value) depth++; value = true; } else if (m === '\\ll') { if (value) depth += 2; value = true; }
    else if (depth && (m === '>' || m === '\\gt' || m === '\\gg')) { depth -= m === '\\gg' ? 2 : 1; value = false; }
    else value = /^([-+=,.(\[|{]|\\(cdot|times|coloneq|lbrack|lbrace))$/.test(m);
  }
  return depth > 0;
}
// The second dot of 3/2..5/2 ends the fraction or exponent before it
export function leaveDots(f, key) {
  if (key !== '.' || !f.selectionIsCollapsed || f.position < 2 || f.getValue(f.position - 1, f.position, 'latex') !== '.') return false;
  const at = f.position; f.executeCommand('moveToGroupStart'); const from = f.position; if (from === 0) { f.position = at; return false; }
  const w = f.getValue(from, at, 'latex'); f.position = at; if (!/^[\w\\ ]+\.$/.test(w)) return false;
  f.executeCommand('moveAfterParent'); const out = f.position; f.position = from - 1; const box = f.getValue(from - 1, out, 'latex'); f.position = at; if (out <= at || /^\\left|^[([]/.test(box)) return false;
  f.executeCommand('deleteBackward'); f.executeCommand('moveAfterParent'); f.insert('..', { insertionMode: 'insertAfter', selectionMode: 'after' }); changed(f); return true;
}
// } typed in an exponent or a fraction ends that first: {x, x^2}
export function closeSet(f, key) {
  if (key !== '}' || !f.selectionIsCollapsed || !/\\left(\\lbrace|\\\{)/.test(f.value)) return false;
  const at = f.position;
  for (let k = 0; k < 6; k++) {
    const here = f.position; f.executeCommand('moveToGroupStart'); const a = f.position; f.executeCommand('moveAfterParent'); const z = f.position; if (z <= here || a < 1) break;
    const box = f.getValue(a - 1, z, 'latex'); if (/^\\left(\\lbrace|\\\{)/.test(box)) { f.position = here; return false; } if (/^\\left/.test(box)) break;
  }
  f.position = at; return false;
}
export function overConstant(f, key) {
  if (key === '/' && f.selectionIsCollapsed && /\.\.|>|\||\\gg|\\int/.test(f.value) && overValue(f)) return true;
  if (key !== '/' || !f.selectionIsCollapsed || !/\\(pi|typedPi|exponentialE|imaginaryI)/.test(f.value)) return false;
  const at = f.position; let k = at - 1; while (k > 0 && at - k < 12 && !CONSTANT.test(f.getValue(k, at, 'latex'))) k--;
  const m = CONSTANT.exec(f.getValue(k, at, 'latex')); if (!m || m.index) return false;
  f.executeCommand('moveToGroupStart'); const inside = f.position; f.position = at; if (k < inside || !/\\(pi|typedPi|exponentialE|imaginaryI) ?(\^(\{[^{}]*\}|\w))?$/.test(f.getValue(inside, at, 'latex'))) return false; // (1+I)/2
  for (let i = at - 1; i >= Math.max(0, k - 3); i--) if (/^\\mathrm\{[PIe]\}$/.test(f.getValue(i, i + 1, 'latex'))) { k = i - 1; break; } // the sign is drawn from letters: start before the first
  for (let j = k; j > 0; j--) { const one = f.getValue(j - 1, j, 'latex'); if (/^[\w.]$/.test(one) && !(one === '.' && j > 1 && f.getValue(j - 2, j - 1, 'latex') === '.')) k = j - 1; else break; } // nothing is the edge of a bracket
  f.selection = { ranges: [[k, at]] }; f.insert('\\frac{#@}{#?}', { format: 'latex', insertionMode: 'replaceSelection', selectionMode: 'placeholder', focus: true }); changed(f); return true;
}
export function typeWord(f, key) { // true when the key has been dealt with
  if (key === '*' && f.selectionIsCollapsed && f.position > 0 && /^\\cdot ?$/.test(f.getValue(f.position - 1, f.position, 'latex'))) { // ** is ^ in Python
    f.executeCommand('deleteBackward'); f.executeCommand('moveToSuperscript'); changed(f); return true;
  }
  let r = runs.get(f); const pos = f.position;
  const boxed = r?.base && r.text === r.base && !f.selectionIsCollapsed && Math.min(...f.selection.ranges.flat()) > r.start; // the empty box of a new root or sum is selected, not the word itself
  if (r?.end !== pos || !f.selectionIsCollapsed && !boxed) { r = null; runs.delete(f); if (!f.selectionIsCollapsed) return false; }
  if (key === '(' && r?.base && r.text === r.base) {
    if (r.base === 'sqrt') { runs.delete(f); roots.set(f, (roots.get(f) || 0) + 1); return true; } // the root sign replaces the brackets
    const call = { sum: 'sum', prod: 'product', lim: 'limit' }[r.base]; // sum(k^2, k=1..5)
    if (call) swap(f, r, word(call), call, call);
    return false;
  }
  if (!/^[A-Za-z0-9_]$/.test(key)) { runs.delete(f); return false; }
  const n = boxed ? 0 : 1, keep = () => { runs.set(f, { ...r, text: r.text + key, size: r.size + n, end: pos + n }); return false; };
  if (!r) {
    if (!/[A-Za-z]/.test(key) || pos > 0 && /^[A-Za-z]$/.test(f.getValue(pos - 1, pos, 'latex'))) return false;
    r = { text: '', base: '', start: pos, end: pos, size: 0 };
  }
  const next = r.text + key;
  if (key === '_') { if (!PREFIX.has(next)) { runs.delete(f); return false; } swap(f, r, letters(next), next, ''); return true; } // part of a name such as laplace_transform, not an index
  if (r.base) {
    const extra = next.slice(r.base.length), box = WORDS.get(r.base).includes('#?'), upright = WORDS.get(r.base).startsWith('\\operatorname');
    if (ALONE.has(r.base)) { swap(f, r, WORDS.get(next) || letters(next), next, WORDS.has(next) ? next : ''); return true; }
    if (/\d/.test(key) && !PREFIX.has(next) && !upright) { runs.delete(f); return false; }
    // sinx is still sin x, but since, limit or maxval is a name of its own
    const undo = box ? extra.length > 1 && PREFIX.has(next) : upright || PREFIX.has(next) || extra.length > 2 && r.base !== 'int' && !FN_PREFIX.has(extra.slice(1));
    if (undo) { swap(f, r, WORDS.get(next) || letters(next), next, WORDS.has(next) ? next : ''); return true; }
    if (!box && WORDS.has(extra) && extra.length > 1) { const s = r.size - (extra.length - 1); swap(f, { start: r.start + s, size: extra.length - 1 }, WORDS.get(extra), extra, extra); return true; }
    return keep();
  }
  if (WORDS.has(next)) { swap(f, r, WORDS.get(next), next, next); return true; }
  return keep();
}
// A comma, an equals sign or ] ends a denominator or a root, and ")" a root: 1/x, 2 and sqrt(2)+1 read as typed.
export function leaveBox(f, key) {
  if (!/^[,)\]=<>]$/.test(key) || !f.selectionIsCollapsed || !/\\(frac|sqrt)/.test(f.value)) return false;
  const start = () => { const p = f.position; f.executeCommand('moveToGroupStart'); const s = f.position; f.position = p; return s; };
  for (let n = 0; n < 5; n++) {
    const pos = f.position, inner = f.getValue(start(), pos, 'latex');
    f.executeCommand('moveAfterParent');
    const at = f.position, before = at > pos ? f.getValue(start(), at, 'latex') : '', end = [`{${inner}}`, inner].find(x => inner && before.endsWith(x)) || '\0'; // \sqrt2 has no braces
    const box = before.endsWith(end) && /(\\sqrt|\\frac)(\[[^\]]*\]|\{.*\}|\w)?$/s.exec(before.slice(0, -end.length))?.[1];
    if (!box) { f.position = pos; return false; }
    if (key === ')' && box === '\\sqrt') { const k = roots.get(f) || 0; if (k) roots.set(f, k - 1); return k > 0; }
  }
  return false;
}
// The index of u_t ends where the name does: u_t=k*u_xx, u_x(0,t). Sums and limits keep theirs: k=1 belongs under the sign
export function leaveIndex(f, key) {
  if (!/^[=(),\]<>*/+-]$/.test(key) || !f.selectionIsCollapsed || !f.value.includes('_')) return false;
  const pos = f.position, start = () => { const p = f.position; f.executeCommand('moveToGroupStart'); const s = f.position; f.position = p; return s; };
  const from = start(), inner = from < pos ? f.getValue(from, pos, 'latex').trim() : ''; if (!/^[A-Za-z]+$/.test(inner)) return false;
  f.executeCommand('moveAfterParent'); const at = f.position, before = at > pos ? f.getValue(start(), at, 'latex') : '';
  const end = [`_{${inner}}`, `_${inner}`].find(x => before.endsWith(x)), of = end && /(\\[A-Za-z]+|[A-Za-z]) ?$/.exec(before.slice(0, -end.length))?.[1];
  const name = of && (of.length === 1 || /^\\(alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|kappa|lambda|mu|nu|xi|rho|sigma|tau|phi|varphi|chi|psi|omega|Gamma|Delta|Theta|Lambda|Sigma|Phi|Psi|Omega)$/.test(of));
  if (!name || /[,+-]/.test(key) && !(/^[uvw]$/.test(of) && /^[xyzt]{1,3}$/.test(inner))) f.position = pos; // x_{n+1} and m_{i,j} go on
  return false;
}
export const wordAt = f => { const r = runs.get(f); return r && r.end === f.position && f.selectionIsCollapsed ? r : null; };
export const forget = f => runs.delete(f);

// ---------------------------------------------------------------- suggestions
const box = document.createElement('div');
Object.assign(box, { id: 'suggest', hidden: true }); box.setAttribute('role', 'listbox'); box.setAttribute('aria-label', 'Suggestions');
document.body.append(box);
let items = [], at = 0, moved = false, accept = null;
export function hide() { box.hidden = true; items = []; accept = null; }
export function offer(text, names, x, y, take, usable = () => true) {
  const own = [...names].filter(n => n.length > 1 && n !== text && n.toLowerCase().startsWith(text.toLowerCase())).slice(0, 3).map(n => ({ name: n, use: n, about: 'defined in this worksheet', own: true }));
  items = [...own, ...starting(text, 40).filter(f => usable(f) && !own.some(o => o.name === f.name))].slice(0, 6);
  if (!items.length) return hide();
  accept = take; at = 0; moved = false;
  box.replaceChildren(...items.map((f, i) => {
    const row = document.createElement('div'), use = document.createElement('code'), about = document.createElement('span');
    row.setAttribute('role', 'option'); use.textContent = f.use; about.textContent = f.about; row.append(use, about);
    row.onpointerdown = e => { e.preventDefault(); e.stopPropagation(); choose(i); };
    return row;
  }), Object.assign(document.createElement('small'), { textContent: 'Tab to fill in' }));
  box.hidden = false; mark();
  const h = box.offsetHeight; box.style.left = Math.max(4, Math.min(x, innerWidth - box.offsetWidth - 8)) + 'px';
  box.style.top = (y.bottom + 6 + h > innerHeight ? y.top - h - 6 : y.bottom + 6) + 'px';
}
const mark = () => [...box.children].forEach((r, i) => i < items.length && r.setAttribute('aria-selected', i === at));
function choose(i) { const f = items[i], take = accept; hide(); take(f); }
export function suggestKey(e) { // true when the key was meant for the list
  if (box.hidden || e.metaKey || e.ctrlKey || e.altKey) return false;
  if (e.key === 'Tab' && !e.shiftKey || e.key === 'Enter' && moved && !e.shiftKey) choose(at);
  else if (e.key === 'Escape') hide();
  else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.shiftKey) { at = (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; moved = true; mark(); }
  else { if (e.key === 'Enter' || /^(Arrow|Home|End)/.test(e.key)) hide(); return false; }
  e.preventDefault(); e.stopImmediatePropagation(); return true;
}
export function suggestMath(f, names, tries = 3) {
  const r = wordAt(f);
  if (!r || r.text.length < 2 || !f.hasFocus()) return hide();
  const p = f.shadowRoot.querySelector('.ML__caret')?.getBoundingClientRect();
  if (!p) { if (tries) requestAnimationFrame(() => suggestMath(f, names, tries - 1)); else hide(); return; } // not drawn yet
  const line = f.getBoundingClientRect();
  offer(r.text, names, p.left - 14, { top: line.top, bottom: Math.max(p.bottom, line.bottom - 6) }, c => {
    const now = wordAt(f) || r; swap(f, now, c.own ? nameToLatex(c.name) : template(c), '', ''); forget(f); f.focus();
  });
}
