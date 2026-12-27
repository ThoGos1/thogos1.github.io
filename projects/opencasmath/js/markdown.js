// The small Markdown dialect used by text blocks, in both directions:
//   # Heading   **bold**   _italic_   <u>underline</u>   `code`   $math$
//   ~~strikethrough~~   - list   1. list
//   <span style="font-size:20px;color:#c0392b;background-color:#fff176">size, color and highlight</span>
// Everything else is escaped, so opening someone else's file can't inject HTML.
import { convertLatexToMarkup } from '../vendor/mathlive/mathlive.min.mjs';

export const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// The constants look different from letters: upright, as they are not names
const ASSIGN = { def: '\\mathrel{:=}', captureSelection: true }; // as large as =, with the same room around it
// Capital Greek letters that look like Latin ones, which TeX has no commands for
export const LATIN = { Alpha: '\\mathrm{A}', Beta: '\\mathrm{B}', Epsilon: '\\mathrm{E}', Zeta: '\\mathrm{Z}', Eta: '\\mathrm{H}', Iota: '\\mathrm{I}', Kappa: '\\mathrm{K}', Mu: '\\mathrm{M}', Nu: '\\mathrm{N}', Omicron: '\\mathrm{O}', Rho: '\\mathrm{P}', Tau: '\\mathrm{T}', Chi: '\\mathrm{X}' };
export const MACROS = { ...Object.fromEntries(Object.entries(LATIN).map(([k, def]) => [k, { def, captureSelection: true }])), coloneq: ASSIGN, coloneqq: ASSIGN, differentialD: '\\mathrm{d}', imaginaryJ: '\\mathrm{j}', typedPi: { def: '\\mathrm{Pi}', captureSelection: true }, imaginaryI: { def: '\\mathrm{I}', captureSelection: true }, exponentialE: { def: '\\mathrm{e}', captureSelection: true } };
// \typedPi is Pi while it is being typed. It is saved as \pi, and becomes π when the line is computed
// live: computed when the line runs, and saved between $$; otherwise only shown
export const chip = (latex, live) => `<span class="chip" contenteditable="false" data-latex="${esc(latex)}"${live ? ' data-live="1"' : ''}>${convertLatexToMarkup(latex || '\\square', { defaultMode: 'inline-math', macros: MACROS })}</span>`;

function closer(s, from, mark) {
  for (let i = from; i < s.length; i++) {
    if (s[i] === '\\') { i++; continue; }
    if (s.startsWith(mark, i)) return i;
  }
  return -1;
}
function inline(s) {
  let out = '';
  for (let i = 0; i < s.length;) {
    let e, m;
    if (s[i] === '\\' && i + 1 < s.length && /[\\*_`$<#~\-.\d]/.test(s[i + 1])) { out += esc(s[i + 1]); i += 2; continue; }
    if (s.startsWith('$$', i) && (e = s.indexOf('$$', i + 2)) > i + 2) { out += chip(s.slice(i + 2, e), true); i = e + 2; continue; }
    if (s[i] === '$' && (e = s.indexOf('$', i + 1)) > i + 1) { out += chip(s.slice(i + 1, e)); i = e + 1; continue; }
    if (s[i] === '`' && (e = s.indexOf('`', i + 1)) > i) { out += `<code>${esc(s.slice(i + 1, e))}</code>`; i = e + 1; continue; }
    if (s.startsWith('**', i) && (e = closer(s, i + 2, '**')) > i + 2) { out += `<b>${inline(s.slice(i + 2, e))}</b>`; i = e + 2; continue; }
    if ((s[i] === '_' && !/\w/.test(s[i - 1] || ' ') || s[i] === '*' && s[i + 1] !== '*') && (e = closer(s, i + 1, s[i])) > i + 1) { out += `<i>${inline(s.slice(i + 1, e))}</i>`; i = e + 1; continue; }
    if (s.startsWith('~~', i) && (e = closer(s, i + 2, '~~')) > i + 2) { out += `<s>${inline(s.slice(i + 2, e))}</s>`; i = e + 2; continue; }
    if (s.startsWith('<i>', i) && (e = closer(s, i + 3, '</i>')) > 0) { out += `<i>${inline(s.slice(i + 3, e))}</i>`; i = e + 4; continue; }
    if (s.startsWith('<u>', i) && (e = closer(s, i + 3, '</u>')) > 0) { out += `<u>${inline(s.slice(i + 3, e))}</u>`; i = e + 4; continue; }
    if ((m = /^<span style="((?:(?:font-size:\d{1,3}px|(?:background-)?color:#[\da-f]{6})(?:;(?=\w)|(?=")))+)">/.exec(s.slice(i)))) {
      let d = 1, k = i + m[0].length; const start = k;
      for (; k < s.length && d; k++) { if (s.startsWith('<span', k)) d++; else if (s.startsWith('</span>', k)) d--; }
      if (!d) { out += `<span style="${m[1]}">${inline(s.slice(start, k - 1))}</span>`; i = k + 6; continue; }
    }
    out += esc(s[i++]);
  }
  return out;
}

export function toHTML(md) {
  let out = '', list = null;
  const close = () => { if (list) out += `</${list}>`; list = null; };
  for (const line of md.split('\n')) {
    let m;
    if ((m = /^(-|\d+\.) (.*)$/.exec(line))) {
      const kind = m[1] === '-' ? 'ul' : 'ol';
      if (list !== kind) { close(); out += `<${kind}>`; list = kind; }
      out += `<li>${inline(m[2]) || '<br>'}</li>`; continue;
    }
    close();
    if ((m = /^(#{1,3}) (.*)$/.exec(line))) out += `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`;
    else out += `<div>${inline(line) || '<br>'}</div>`;
  }
  close();
  return out;
}

export const INK = '#111111'; // the ordinary text color
function hex(color) { // "rgb(192, 57, 43)" or "#c0392b" -> "#c0392b"; nothing for transparent
  if (/^#[\da-f]{6}$/i.test(color)) return color.toLowerCase();
  const m = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(color); return m && m[4] !== '0' ? '#' + m.slice(1, 4).map(x => (+x).toString(16).padStart(2, '0')).join('') : '';
}
function styleOf(n, root) {
  const px = parseInt(n.style.fontSize), back = hex(n.style.backgroundColor); let color = hex(n.style.color || n.getAttribute('color') || '');
  if (color === INK) { let p = n.parentElement; while (p && p !== root && !(p.style.color || p.getAttribute('color'))) p = p.parentElement; if (!p || p === root) color = ''; }
  return [px && `font-size:${px}px`, color && `color:${color}`, back && `background-color:${back}`].filter(Boolean).join(';');
}
export function toMarkdown(root) {
  const lines = []; let cur = '';
  const flush = force => { if (cur || force) lines.push(cur); cur = ''; };
  const mark = (node, a, b = a) => { // keep outer spaces outside the markers
    const before = cur; cur = ''; walk(node); const inner = cur;
    const [, l, mid, r] = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner);
    cur = before + (mid ? l + a + mid + b + r : inner);
  };
  const walk = node => node.childNodes.forEach(visit);
  const block = (node, prefix = '') => {
    flush(); const n = lines.length; cur = ''; walk(node);
    if (cur || lines.length === n) flush(true);
    if (prefix && lines[n] !== undefined) lines[n] = prefix + lines[n];
  };
  function visit(n) {
    if (n.nodeType === 3) {
      let t = n.data.replace(/\u00a0/g, ' ').replace(/\n/g, ' ').replace(/[\\*`$]|~(?=~)|(?<=~)~|<(?=\/?(?:[ui]>|span))|(?<!\w)_|_(?!\w)/g, '\\$&');
      if (!cur) t = t.replace(/^(#{1,3} |- |\d+\. )/, m => m.replace(/^\d+(?=\.)|^[#-]/, x => /\d/.test(x) ? x.slice(0, -1) + '\\' + x.slice(-1) : '\\' + x));
      cur += t; return;
    }
    if (n.nodeType !== 1) return;
    const tag = n.tagName;
    if (n.classList.contains('chip')) { const m = n.dataset.live ? '$$' : '$'; if (n.dataset.latex) cur += m + n.dataset.latex + m; return; }
    if (tag === 'BR') { if (n.nextSibling || n.previousSibling && !/^(DIV|P|UL|OL|H\d)$/.test(n.previousSibling.nodeName)) { if (n.nextSibling) flush(true); } return; }
    if (/^H[1-3]$/.test(tag)) return block(n, '#'.repeat(+tag[1]) + ' ');
    if (/^(DIV|P|H[4-6]|BLOCKQUOTE)$/.test(tag)) return block(n);
    if (/^(UL|OL)$/.test(tag)) { flush(); [...n.children].forEach((li, i) => block(li, tag === 'UL' ? '- ' : `${i + 1}. `)); return; }
    if (tag === 'B' || tag === 'STRONG') return mark(n, '**');
    if (tag === 'I' || tag === 'EM') return /[_*]/.test(n.textContent) || /\w$/.test(cur) || /^\w/.test(n.nextSibling?.textContent || '') ? mark(n, '<i>', '</i>') : mark(n, '_');
    if (/^(S|STRIKE|DEL)$/.test(tag)) return mark(n, '~~');
    if (tag === 'U') return mark(n, '<u>', '</u>');
    if (tag === 'CODE') { cur += '`' + n.textContent.replace(/`/g, "'") + '`'; return; }
    const style = /^(SPAN|FONT)$/.test(tag) && styleOf(n, root);
    if (style) return mark(n, `<span style="${style}">`, '</span>');
    walk(n);
  }
  walk(root); flush();
  return lines.join('\n');
}
