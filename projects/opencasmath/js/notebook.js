// The worksheet as a Jupyter notebook, and back. Sections become headings, text and math text Markdown,
// and everything that is computed a code cell with its results. Each cell also remembers the part of the
// worksheet it came from, so that a notebook that is opened here again looks the way it did.
import { toPython, fromPython, formulas } from './worksheet.js';
import { LATIN } from './markdown.js';

const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = h * 33 + s.charCodeAt(i) >>> 0; return h.toString(36); };
const lines = s => s.split(/(?<=\n)/);
const text = source => Array.isArray(source) ? source.join('') : source || '';

// Jupyter draws math with MathJax, which doesn't know the names that the math editor has for some signs
const SIGNS = { ...LATIN, coloneqq: '\\mathrel{:=}', coloneq: '\\mathrel{:=}', exponentialE: '\\mathrm{e}', imaginaryI: '\\mathrm{i}', imaginaryJ: '\\mathrm{j}', differentialD: '\\mathrm{d}', infin: '\\infty', degree: '^{\\circ}', placeholder: '\\square', mleft: '\\left', mright: '\\right' };
const primes = s => { for (let was = ''; was !== s;) { was = s; s = s.replace(/\^\{(\\prime[^{}]*)\}\s*\^\{?(\\prime|[^{}\\\s])\}?/g, '^{$1 $2}'); } return s; }; // f'' has one exponent
export const forJupyter = latex => primes(latex)
  .replace(/\\xrightleftharpoons(?:\[([^\]]*)\])?\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g, (m, below, above) => below ? `\\underset{${below}}{\\overset{${above}}{\\rightleftharpoons}}` : `\\overset{${above}}{\\rightleftharpoons}`)
  .replace(/\\llbracket\s*([^]*?)\\rrbracket/g, '\\,\\mathrm{$1}').replace(/\\middle\{(\\vert|\|)\}/g, '\\middle|').replace(/\\placeholder(\[[^\]]*\])?\{[^{}]*\}/g, '\\square')
  .replace(/\\~/g, '\\neg ').replace(/\\([A-Za-z]+) ?(?=([A-Za-z])?)/g, (m, name, letter) => Object.hasOwn(SIGNS, name) ? SIGNS[name] + (letter && /[A-Za-z]$/.test(SIGNS[name]) ? ' ' : '') : m).trim();

// Text here has one paragraph on every line; Markdown needs two spaces at the end of a line for that
function markdown(md, depth) {
  const math = s => s.replace(/(?<!\\)(\$\$?)([^$\n]+)\1/g, (m, _, x) => `$${forJupyter(x)}$`), out = [], all = md.split('\n'), list = l => /^(- |\d+\. )/.test(l);
  all.forEach((l, i) => {
    const next = all[i + 1], head = /^(#{1,3}) (.*)$/.exec(l);
    if (head) { if (out.length && out.at(-1)) out.push(''); out.push(`${'#'.repeat(Math.min(6, head[1].length + depth + 1))} ${math(head[2])}`); if (next) out.push(''); return; }
    if (list(l) && i && all[i - 1].trim() && !list(all[i - 1])) out.push('');
    out.push(math(l) + (l.trim() && next?.trim() && !list(l) && !list(next) && !/^#{1,3} /.test(next) ? '  ' : ''));
    if (list(l) && next?.trim() && !list(next)) out.push('');
  });
  return out.join('\n').trim();
}

// In a notebook the last value of a cell is shown by itself, typeset
function show(code) {
  const all = code.split('\n').map(l => l.replace(/^(\s*)pprint\((.*)\)$/, '$1display($2)')), last = all.length - 1;
  all[last] = all[last].replace(/^(display|print)\((.*)\)$/, '$2').replace(/^((plot\w*|\w+\.plot\w*)\(.*\))$/, '$1;');
  return all.join('\n');
}

const escaped = s => String(s ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
function output(item) {
  const data = d => ({ output_type: 'display_data', metadata: {}, data: d });
  if (item.type === 'math') return data({ 'text/latex': lines(`$\\displaystyle ${forJupyter(item.latex)}$`), 'text/plain': lines(item.text || item.latex) });
  if (item.type === 'text') return { output_type: 'stream', name: 'stdout', text: lines(item.text) };
  if (item.type === 'image') { const [width, height] = item.plot?.look?.size || []; return { ...data({ 'image/png': item.data, 'text/plain': ['<Figure>'] }), metadata: width ? { 'image/png': { width, height } } : {} }; }
  if (item.type === 'movie') return data({ 'image/png': item.frames[0], 'text/plain': ['<Animation>'] });
  if (item.type === 'error') return { output_type: 'error', ename: /^\w+(?=:|$)/.exec(item.text)?.[0] || 'Error', evalue: item.text.replace(/^\w+: /, ''), traceback: [item.text] };
  if (item.type === 'table') {
    const row = (cells, tag) => cells.map(c => `<${tag}>${escaped(c)}</${tag}>`).join('');
    return data({ 'text/html': lines(`<table>\n<thead><tr>${row(['', ...item.columns], 'th')}</tr></thead>\n<tbody>\n${item.rows.map((r, i) => `<tr><th>${escaped(item.index[i])}</th>${row(r, 'td')}</tr>\n`).join('')}</tbody>\n</table>`), 'text/plain': lines([['', ...item.columns], ...item.rows.map((r, i) => [item.index[i], ...r])].map(r => r.join('\t')).join('\n')) });
  }
  return null;
}

// fresh(block) says whether the results of a block still belong to what it says
export function toNotebook(doc, infos, fresh = () => true) {
  const { parts, setup } = toPython(doc, infos, true), byId = new Map(doc.blocks.map(b => [b.id, b])), cells = []; let count = 0, open = null; // open: the text cell that more text can go into
  const cell = (type, source, own, extra = {}) => { cells.push({ cell_type: type, id: `cell-${cells.length + 1}`, metadata: { opencadmath: own, ...extra }, source, ...(type === 'code' ? { execution_count: null, outputs: [] } : {}) }); return cells.at(-1); };
  const compute = (source, py, b) => {
    open = null; const c = cell('code', source, { py }), done = b.ran && fresh(b) && b.outputs.map(output).filter(Boolean);
    if (done?.length) { c.outputs = done; c.execution_count = ++count; } return c;
  };
  cell('markdown', `# ${doc.title}`, { title: true });
  const long = setup.join('\n').split('\n').length > 15;
  cell('code', setup.join('\n'), { setup: true }, long ? { jupyter: { source_hidden: true }, tags: ['setup'] } : {});
  let program = null;
  for (const [id, py] of parts) {
    const b = byId.get(id), i = infos.get(id), all = py.split('\n');
    if (i?.group) { // the lines of a loop or function run together
      if (program?.group === i.group || program && program.group[0] === i.group[0]) { program.py += '\n\n' + py; program.code += '\n' + all.slice(2).join('\n'); } else program = { group: i.group, py, code: all.slice(2).join('\n') };
      if (!i.part) { compute(program.code.replace(/^(\s*)pprint\((.*)\)$/gm, '$1display($2)'), program.py, b); program = null; }
      continue;
    }
    program = null;
    if (b.type === 'section') { open = null; cell('markdown', `${'#'.repeat(Math.min(6, b.level + 1))} ${b.title.replace(/\s*\n\s*/g, ' ') || 'Section'}`, { py }); continue; }
    if (b.type === 'text' || b.plain) {
      const md = b.plain ? `$$${forJupyter(b.latex)}$$` : markdown(b.md, b.depth), live = i?.pieces;
      if (md) { if (open && !live) { open.source += '\n\n' + md; open.metadata.opencadmath.py += '\n\n' + py; } else open = cell('markdown', md, { py }); }
      if (live) { const c = compute(show(all.slice(1 + b.md.split('\n').length).join('\n')), '', b); c.metadata.opencadmath = { follows: true }; }
      continue;
    }
    if (b.type === 'code') compute(b.code.trimEnd(), py, b);
    else compute(show(all.slice(b.type === 'table' ? 1 : 2).join('\n')), py, b);
  }
  for (const c of cells) { const own = c.metadata.opencadmath; own.hash = hash(c.source); c.source = lines(c.source); }
  return { cells, metadata: { kernelspec: { display_name: 'Python 3', language: 'python', name: 'python3' }, language_info: { name: 'python' }, opencadmath: { title: doc.title } }, nbformat: 4, nbformat_minor: 5 };
}

// ---- opening one. Cells that were changed in Jupyter, or come from somewhere else, are read as they are
const comment = s => s.split('\n').map(l => l ? `# ${l}` : '#').join('\n');
function fromMarkdown(source, ours) {
  const out = [], put = md => { const t = md.replace(/ +$/gm, '').replace(/^#{4,6} /gm, '### ').replace(/^\* /gm, '- ').replace(/^\n+|\n+$/g, ''); if (t) out.push(`# @text@\n${comment(t)}`); };
  let rest = source.replace(/\r\n?/g, '\n').replace(/^```[^\n]*\n([^]*?)\n?^```[ \t]*$/gm, (_, x) => x.replace(/^.*\S.*$/gm, l => '`' + l.replace(/`/g, "'") + '`')).trim(); const head = /^(#{1,6}) +(.+?) *(?:\n+|$)/.exec(rest);
  if (head) { out.push(`# @section@ level=${Math.max(1, Math.min(9, head[1].length - (ours ? 1 : 0)))}\n${comment(head[2])}`); rest = rest.slice(head[0].length); }
  let at = 0; for (const m of rest.matchAll(/(?<!\\)\$\$([^$]+)\$\$/g)) {
    const alone = /(^|\n) *$/.test(rest.slice(0, m.index)) && /^ *(\n|$)/.test(rest.slice(m.index + m[0].length)), latex = m[1].trim().replace(/\s*\n\s*/g, ' ');
    if (alone) { put(rest.slice(at, m.index)); out.push(`# @mathtext@\n# $${latex}$`); at = m.index + m[0].length; }
  }
  put(rest.slice(at).replace(/(?<!\\)\$\$([^$]+)\$\$/g, (_, x) => `$${x.trim().replace(/\s*\n\s*/g, ' ')}$`)); // in the middle of a sentence
  return out;
}
export function fromNotebook(json, fallbackTitle) {
  let nb; try { nb = JSON.parse(json); } catch { nb = null; }
  if (!Array.isArray(nb?.cells)) throw new Error('This is not a Jupyter notebook that can be read');
  const ours = nb.metadata?.opencadmath, out = []; let title = ours?.title || fallbackTitle, dropped = false;
  for (const c of nb.cells) {
    const source = text(c.source), own = c.metadata?.opencadmath, same = own && own.hash === hash(source);
    if (own?.title && (same || /^# [^\n]+$/.test(source.trim()))) { title = source.trim().slice(2).trim() || title; continue; }
    if (own?.setup) { out.push(`# @setup@\n${source}`); continue; }
    if (own?.follows && same && !dropped) continue; // comes back with the text before it
    dropped = false;
    if (same && own.py) { out.push(own.py); continue; }
    if (c.cell_type === 'code') { const code = source.replace(/^(\s*)([%!].*)$/gm, '$1# $2').trimEnd(); if (code) out.push(`# @code@\n${code}`); }
    else { dropped = !!own?.py && /labels=|\$\$/.test(own.py) && formulas(own.py).length > 0; if (dropped) out.push(...fromMarkdown(source, true)); else out.push(...fromMarkdown(source, !!ours)); }
  }
  return fromPython(`# OpenCADMath worksheet: ${title.replace(/\s+/g, ' ')}\n\n${out.join('\n\n')}\n`, fallbackTitle);
}
