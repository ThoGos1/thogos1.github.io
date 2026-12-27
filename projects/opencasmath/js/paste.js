// Math written as plain text, such as a line copied from proprietary math software, to typeset LaTeX: fractions, roots, exponents and matrices
import { unitLatex } from './translate.js';
import { typeset, word } from './functions.js';
const GREEK = /^(alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|omicron|pi|rho|sigma|tau|upsilon|phi|chi|psi|omega|Alpha|Beta|Gamma|Delta|Epsilon|Zeta|Eta|Theta|Iota|Kappa|Lambda|Mu|Nu|Xi|Omicron|Pi|Rho|Sigma|Tau|Upsilon|Phi|Psi|Omega)$/;
const TOKEN = /\s*(?:(\d+(?:\.(?!\.)\d*)?(?:[eE][-+]?\d+)?|\.\d+)|([A-Za-z\u00c0-\u024f_][\w\u00c0-\u024f]*)|("[^"]*")|(:=|&x|->|<=|>=|<>|!=|==|\.\.+|\*\*|@@|[-+*/^().,[\]{}<>|=!';:]))/y;
function tokens(text) {
  const out = []; TOKEN.lastIndex = 0; text = text.trimEnd();
  while (TOKEN.lastIndex < text.length) {
    const from = TOKEN.lastIndex, m = TOKEN.exec(text); if (!m) throw new Error('not math');
    out.push({ kind: m[1] ? 'n' : m[2] ? 'id' : m[3] ? 'str' : 's', v: m[1] ?? m[2] ?? m[3] ?? m[4].replace(/^\.\.+$/, '..'), gap: /\s/.test(text[from]) });
  }
  return out;
}
const RELATION = { '=': '=', '==': '==', '<': '<', '>': '>', '<=': '\\le ', '>=': '\\ge ', '<>': '\\ne ', '!=': '\\ne ', ':=': '\\coloneq ', '->': '\\to ', '..': '..' };
class Reader {
  constructor(text) { this.t = tokens(text); this.i = 0; this.angle = 0; }
  at(v) { const t = this.t[this.i]; return t?.kind === 's' && t.v === v; }
  eat(v) { return this.at(v) && !!++this.i; }
  need(v) { if (!this.eat(v)) throw new Error('missing ' + v); }
  relation() {
    let s = this.sum().s, only = true;
    for (;;) {
      const t = this.t[this.i];
      if (t?.kind === 'id' && ['in', 'and', 'or', 'for', 'if', 'else', 'implies', 'iff', 'xor', 'nand', 'nor', 'union', 'intersect', 'minus', 'subset'].includes(t.v)) { this.i++; s += `\\:${word(t.v)}\\:${this.sum().s}`; }
      else if (t?.kind === 's' && t.v in RELATION && !(this.angle && t.v === '>')) { this.i++; s += RELATION[t.v] + this.sum().s; }
      else return { s, only };
      only = false;
    }
  }
  sum() {
    let s = '', first = true;
    for (;;) {
      if (this.eat('-')) s += '-'; else if (this.eat('+')) s += first ? '' : '+'; else if (!first) return { s };
      s += this.product().s; first = false;
    }
  }
  product() {
    let a = this.power();
    for (;;) {
      if (this.eat('&x')) a = { s: `${a.s}\\times ${this.signed()}` };
      else if (this.eat('*')) a = { s: `${a.s}\\cdot ${this.signed()}` };
      else if (this.eat('/')) { // only the last factor is divided by: a*b/c is a*(b/c), the same value
        const b = this.power(), cut = a.s.lastIndexOf('\\cdot ');
        const whole = this.depthOk(a.s, cut) ? cut + 6 : 0; a = { s: `${a.s.slice(0, whole)}\\frac{${this.bare(a.s.slice(whole))}}{${this.bare(b.s)}}` };
      }
      else if (this.starts()) a = { s: `${a.s}${this.t[this.i].gap || /[A-Za-z]$/.test(a.s) && this.t[this.i].kind === 'id' ? '\\:' : ''}${this.power().s}` }; // 2x, 3f(t), (x+1)(x-1)
      else if (this.at('.')) { this.i++; a = { s: `${a.s}.${this.signed()}` }; }
      else return a;
    }
  }
  starts() {
    const t = this.t[this.i]; if (!t) return false;
    return t.kind === 'id' ? !/^(in|and|or|not|for|if|else|implies|iff|xor|nand|nor|union|intersect|minus|subset)$/.test(t.v) : t.kind === 's' && t.v === '(' || t.kind === 'n' && t.gap && this.t[this.i - 1]?.kind === 'id' ;
  }
  signed() { return this.eat('-') ? '-' + this.signed() : this.power().s; }
  depthOk(s, k) { if (k < 0) return false; const part = s.slice(k); let d = 0; for (const m of part.matchAll(/\\left|\\right|\\begin|\\end|[{}]/g)) { d += ['\\left', '\\begin', '{'].includes(m[0]) ? 1 : -1; if (d < 0) return false; } return !d; }
  // (x+1) without its brackets, when they surround all of it
  bare(s) {
    if (!s.startsWith('\\left(') || !s.endsWith('\\right)')) return s;
    let d = 0; for (const m of s.matchAll(/\\left|\\right/g)) { d += m[0] === '\\left' ? 1 : -1; if (!d && m.index + 7 < s.length) return s; }
    return s.slice(6, -7);
  }
  power() {
    if (this.eat('-')) return { s: '-' + this.power().s };
    let a = this.postfix();
    if (this.eat('^') || this.eat('**')) { const e = this.power().s; a = { s: `${/^\\(frac|sqrt)|\^/.test(a.s) && !a.s.endsWith('\\right)') ? `\\left(${a.s}\\right)` : a.s}^{${this.bare(e)}}` }; }
    return a;
  }
  list(close) { const out = []; if (this.eat(close)) return out; do out.push(this.relation()); while (this.eat(',')); this.need(close); return out; }
  inside(open, close, l, r) { const was = this.angle; this.angle = 0; this.need(open); const items = this.list(close); this.angle = was; return { items, s: `\\left${l}${items.map(x => x.s).join(',')}\\right${r}` }; }
  postfix() {
    let a = this.atom();
    for (;;) {
      if (this.at('(')) a = { s: a.s + this.inside('(', ')', '(', ')').s };
      else if (this.at('[') && !this.t[this.i].gap) a = { s: a.s + this.inside('[', ']', '\\lbrack ', '\\rbrack ').s };
      else if (this.eat('!')) a = { s: a.s + '!' };
      else if (this.eat("'")) a = { s: a.s + "'" };
      else return a;
    }
  }
  grid(rows) { return { rows, s: `\\begin{bmatrix}${rows.map(r => r.join('&')).join('\\\\')}\\end{bmatrix}` }; }
  atom() {
    const t = this.t[this.i]; if (!t) throw new Error('ends too soon');
    if (t.kind === 'n') { this.i++; const e = /^(.*?)[eE]([-+]?\d+)$/.exec(t.v); return { s: e ? `${e[1]}\\cdot 10^{${e[2].replace('+', '')}}` : t.v.replace(/\.$/, '') }; }
    if (t.kind === 'str') { this.i++; return { s: t.v.replace(/ /g, '\\:') }; }
    if (t.kind === 'id') return this.name(t.v);
    if (t.v === '(') { const p = this.inside('(', ')', '(', ')'); return p.items.length === 1 && /^\\begin\{bmatrix\}(?:(?!\\begin).)*\\end\{bmatrix\}$/.test(p.items[0].s) ? p.items[0] : p; }
    if (t.v === '[') { const p = this.inside('[', ']', '\\lbrack ', '\\rbrack '); return p; }
    if (t.v === '{') return this.inside('{', '}', '\\lbrace ', '\\rbrace ');
    if (t.v === '|') { this.i++; const s = this.sum().s; this.need('|'); return { s: `\\left|${s}\\right|` }; }
    if (t.v === '<') { // <1, 2, 3>, <1 | 2 | 3>, and of these <<1 | 2>, <3 | 4>> and <<1, 3> | <2, 4>>: commas go down, bars across
      this.i++; this.angle++; const down = [];
      do {
        let row = null;
        do { const m = this.at('<') ? this.atom().rows : [[this.sum().s]]; if (row && row.length !== m.length) throw new Error('uneven'); row = row ? row.map((r, k) => [...r, ...m[k]]) : m; } while (this.eat('|'));
        down.push(...row);
      } while (this.eat(','));
      this.need('>'); this.angle--; if (down.some(r => r.length !== down[0].length)) throw new Error('uneven');
      return this.grid(down);
    }
    throw new Error('unexpected ' + t.v);
  }
  // Rows of [[1, 2], [3, 4]] or entries of [1, 2]
  entries() {
    this.need('['); const out = []; if (this.eat(']')) throw new Error('empty');
    do { if (this.at('[')) { this.i++; out.push(this.list(']').map(x => x.s)); } else out.push(this.relation().s); } while (this.eat(','));
    this.need(']'); return out;
  }
  name(n) {
    this.i++;
    if (n === 'Matrix' || n === 'Vector') { // drawn as a matrix when all its entries are written out
      const save = this.i;
      try {
        let row = false; if (n === 'Vector' && this.eat('[')) { row = this.t[this.i++].v === 'row'; this.need(']'); }
        this.need('('); while (this.t[this.i]?.kind === 'n') { this.i++; this.need(','); }
        const e = this.entries(); this.need(')');
        const rows = e.every(Array.isArray) ? e : e.some(Array.isArray) ? null : row ? [e] : e.map(x => [x]);
        if (!rows || rows.some(r => r.length !== rows[0].length)) throw new Error('uneven');
        return this.grid(rows);
      } catch { this.i = save; }
    }
    if (n === 'sqrt' && this.at('(')) { const p = this.inside('(', ')', '(', ')'); return { s: `\\sqrt{${p.items.map(x => x.s).join(',')}}` }; }
    if (n === 'exp' && this.at('(')) { const p = this.inside('(', ')', '(', ')'); if (p.items.length === 1) return { s: `\\exponentialE^{${p.items[0].s}}` }; throw new Error('exp'); }
    if (n === 'Eq' && this.at('(')) { const p = this.inside('(', ')', '(', ')'); if (p.items.length === 2) return { s: `${p.items[0].s}=${p.items[1].s}` }; throw new Error('Eq'); }
    if (n === 'Unit' && this.at('(') && this.t[this.i + 1]?.kind === 'str') { const u = this.t[this.i + 1].v.slice(1, -1); this.i += 2; this.need(')'); return { s: unitLatex(u) }; }
    if (!this.at('(') && (n === 'e' || n === 'E')) return { s: '\\exponentialE ' };
    if (n === 'I') return { s: '\\imaginaryI ' };
    if (/^e_?[xyz]$/.test(n)) return { s: `\\mathbf{e}_{${n.at(-1)}}` };
    if (n === 'infinity' || n === 'oo') return { s: '\\infty ' };
    if (GREEK.test(n) && !this.at('(')) return { s: n === 'Pi' ? '\\pi ' : `\\${n} ` };
    const tail = /^([A-Za-z])_(\d+)$/.exec(n); if (tail) return { s: `${tail[1]}_{${tail[2]}}` };
    return { s: n.length > 1 && !/^[A-Za-z]\d+$/.test(n) ? word(n) : n };
  }
}
const PYTHON = /^\s*(for|while|if|elif|else|def|return|break|continue|pass|print|import|from)\b/;
export function plainToLatex(text) {
  if (PYTHON.test(text)) return typeset(text.trim());
  const r = new Reader(text), end = () => { while (r.eat(';') || r.eat(':')); };
  const parts = []; do parts.push(r.relation().s); while (r.eat(',')); end();
  if (r.i < r.t.length) throw new Error('more'); return parts.join(',');
}
// The commands in a pasted text, one for each line of the worksheet; null when it isn't plain math
export function readPaste(text) {
  text = text.replace(/\r/g, '').replace(/[\u00a0\u2009]/g, ' ').replace(/[−–]/g, '-').replace(/^\s*>\s?/gm, '').replace(/\bUnit\('([^']*)'\)/g, 'Unit("$1")'); // a prompt
  if (/\\[a-zA-Z]/.test(text) || !text.trim()) return null;
  const lines = [], indents = []; let open = '';
  for (const line of text.split('\n')) { // a command goes on until its brackets are closed
    const all = open ? `${open} ${line.trim()}` : line; if (!all.trim() || /^\s*#/.test(all)) continue;
    const plain = all.replace(/"[^"]*"/g, ''), n = c => plain.split(c).length;
    if (n('(') > n(')') || n('[') > n(']') || n('{') > n('}')) { open = all; continue; }
    open = '';
    let depth = 0, from = 0; const parts = []; // a; b; on one line
    [...all].forEach((c, i) => { if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--; else if (c === ';' && !depth) { parts.push(all.slice(from, i)); from = i + 1; } }); parts.push(all.slice(from));
    for (const p of parts) if (p.trim()) { lines.push(p); indents.push(p.length - p.trimStart().length); }
  }
  if (open) return null;
  try { const steps = [...new Set(indents)].filter(Boolean).sort((a, b) => a - b); return lines.map((l, i) => ({ latex: plainToLatex(l), indent: indents[i] ? Math.max(1, Math.round(indents[i] / steps[0])) : 0 })); } catch { return null; }
}
