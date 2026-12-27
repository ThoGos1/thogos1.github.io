// The worksheet model and its file format. A worksheet is saved as an ordinary Python script
// whose blocks are marked with "# @text@", "# @math@", "# @mathtext@" (a formula that is only shown), "# @code@", "# @table@" and "# @section@".
import { DRAWS, translate, translateLine, newContext, MathError, safeName, lookOfName } from './translate.js';
import { SYMPY, BUILTINS, KEYWORDS } from './sympy-names.js';

export const uid = () => Math.random().toString(36).slice(2, 10);
export const newBlock = (type, props = {}) => ({
  id: uid(), type, outputs: [], ran: false,
  ...{ math: { latex: '' }, text: { md: '' }, code: { code: '' }, section: { title: '', collapsed: false }, table: { name: 'T', columns: ['A', 'B', 'C'], rows: [[null, null, null], [null, null, null], [null, null, null]] } }[type], ...props,
});
// Sections nest. A section has a level (1 = outermost); any other block has a depth, the level of the section
// it is in (0 = none). outer() is the depth around a block, inner() the depth that follows it.
export const outer = b => b.type === 'section' ? b.level - 1 : b.depth, inner = b => b.type === 'section' ? b.level : b.depth;
export function nest(blocks) { // place new blocks in the section they follow, and close gaps left by deleted ones
  let open = 0;
  for (const b of blocks) {
    if (b.type === 'section') b.level = Math.max(1, Math.min(b.level ?? open + 1, open + 1, 9)); else b.depth = Math.min(b.depth ?? open, open);
    open = inner(b);
  }
}
export const newDoc = (title, blocks = [newBlock('math')]) => ({ id: uid(), title, blocks });

let helpers = {};
export function setHelpers(src) {
  for (const part of src.split(/^# --- /m).slice(1)) { const n = part.indexOf('\n'); helpers[part.slice(0, n).trim()] = part.slice(n + 1).trim(); }
}

const PLOT3D = 'from sympy.plotting import plot3d, plot3d_parametric_line, plot3d_parametric_surface'; // not part of sympy's *
const strip = code => code.replace(/#.*$/gm, '').replace(/("""|''')[\s\S]*?\1/g, '""').replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g, '""');
// Functions that SymPy lacks -> the part of py/helpers.py that has them
export const HELPERS = { matdot: 'matdot', matcross: 'matcross', inner: 'inner', outer: 'outer', linear_solve: 'linear_solve', curl: 'curl', divergence: 'divergence', mtaylor: 'mtaylor', complete_square: 'complete_square' };
for (const f of 'plot2d surface3d animate3d contourplot implicitplot fieldplot fieldplot3d gradplot pointplot pointplot3d'.split(' ')) HELPERS[f] = 'plots';
for (const f of ['combine_units', 'convert', 'dimension', 'base_units', 'new_unit', 'cancel_units', 'strip_units']) HELPERS[f] = 'units';
HELPERS.row_operation = 'rows'; HELPERS.nth_derivative = 'nth_derivative'; for (const f of ['nabla', 'nabla_dot', 'nabla_cross', 'laplacian']) HELPERS[f] = 'nabla';
for (const f of ['submatrix', 'basis_of', 'vandermonde', 'vec', 'mapping_matrix', 'truth_table', 'equivalent', 'tautology', 'rectangular', 'polar', 'solve_real', 'solve_complex', 'factor_over', 'recursion', 'alternating_sum']) HELPERS[f] = f;
for (const f of ['union', 'intersection', 'set_minus', 'is_subset', 'is_in']) HELPERS[f] = 'sets';
for (const f of ['plot3d_parametric_volume', 'polygonplot', 'overlay', 'spacecurve', 'arrow']) HELPERS[f] = 'plots';
HELPERS.orthogonalize = 'orthogonalize';
HELPERS._tell = 'facts'; for (const f of 'mean variance std pvariance pstd quantile median quartiles mode covariance correlation Normal Binomial Poisson Geometric Exponential Uniform StudentT ChiSquared probability density cdf'.split(' ')) HELPERS[f] = 'stats';
HELPERS.fit = HELPERS.linreg = 'fit'; HELPERS.conic = 'conic'; HELPERS.solve_pde = 'pde'; for (const f of ['ndsolve', 'odeplot', 'phaseplot']) HELPERS[f] = 'ode'; for (const f of ['sdesolve', 'sdeplot']) HELPERS[f] = 'sde'; for (const f of 'polarplot logplot semilogplot loglogplot densityplot slopefield implicitplot3d histogram barplot'.split(' ')) HELPERS[f] = 'moreplots';
export function needs(code) {
  const c = strip(code), n = [];
  for (const m of c.matchAll(/(?<![\w.])([A-Za-z]\w+)\(/g)) if (Object.hasOwn(HELPERS, m[1]) && !n.includes(HELPERS[m[1]]) && !new RegExp(`\\bdef ${m[1]}\\b`).test(c)) n.push(HELPERS[m[1]]);
  if (/(?<![\w.])Unit\(/.test(c) && !n.includes('units')) n.push('units');
  const with_ = (part, ...more) => { if (n.includes(part)) for (const m of more) if (!n.includes(m)) n.push(m); };
  with_('ode', 'plots', 'scipy'); with_('sde', 'plots', 'facts'); with_('moreplots', 'plots', 'stats'); with_('fit', 'stats', 'facts', 'np'); with_('stats', 'facts'); with_('conic', 'facts');
  if (n.includes('plots')) n.push('np', 'plt');
  if (/\bnp\./.test(c) && !n.includes('np')) n.push('np');
  if (/\bpd\.|\bTable\(|\btruth_table\(/.test(c)) n.push('pd');
  if (/\bplt\.|\bplot(3d|_\w+|3d_\w+)?\(/.test(c) && !n.includes('plt')) n.push('plt');
  if (/\bTable\(/.test(c)) n.push('Table');
  if (/\bplot3d\w*\(/.test(c)) n.push('plot3d');
  return n;
}

// ---- units: a line that uses them, itself or through a name, has its units worked out
const OWN_WAY = /^(convert|dimension|base_units|new_unit|cancel_units|combine_units|Lambda|strip_units)\(/;
const whole = s => { let d = 0; for (let i = 0; i < s.length; i++) { if (s[i] === '(') d++; else if (s[i] === ')' && !--d) return i === s.length - 1; } return false; };
const unitful = (code, ctx) => { const c = strip(code); return /(?<![\w.])Unit\(/.test(c) || ctx.united?.size > 0 && (c.match(/(?<![\w.])[A-Za-z_]\w*/g) || []).some(n => ctx.united.has(n)); };
// Does a result belong to vectors written with ex, ey and ez? It is then shown that way too
const onAxes = (expr, ctx) => { const c = strip(expr); return ctx.axes?.size > 0 && (c.match(/(?<![\w.])[A-Za-z_]\w*/g) || []).some(n => ctx.axes.has(n)); };
function workOut(expr, ctx) {
  if (!unitful(expr, ctx) || OWN_WAY.test(expr) && whole(expr)) return expr;
  const plot = /^(\w*plot\w*|surface3d|animate3d|slopefield|histogram)\(/.exec(expr);
  if (!plot) return `combine_units(${expr})`;
  let d = 0, i = plot[0].length; for (; i < expr.length; i++) { if ('([{'.includes(expr[i])) d++; else if (')]}'.includes(expr[i])) { if (!d--) break; } else if (expr[i] === ',' && !d) break; }
  const what = expr.slice(plot[0].length, i); return /^[[(]/.test(what) ? expr : `${plot[0]}strip_units(${what})${expr.slice(i)}`; // drawn in base units
}
// Numbers with I are shown as a + b I
const PLAIN_COMPLEX = /^-?((\d+|Rational\(\d+, \d+\)|\d*\.\d+)( [-+] ))?((\d+|Rational\(\d+, \d+\)|\d*\.\d+)\*)?I$/;
const NOT_NUMBERS = /^(polar|rectangular|factor\w*|solveset|solve_complex|Contains|is_\w+|ConditionSet|ImageSet|Eq|Ne|Poly|Lambda|recursion|truth_table|roots|\w*plot\w*|surface3d|animate3d|slopefield|histogram|conic|fit|linreg|probability|new_unit|N|n?dsolve|solve_pde|sdesolve|print|And|Or|Not|abs|Abs|arg|re|im|len)\(/;
const complexIn = (code, ctx) => { const c = strip(code); return /(?<![\w.])I\b/.test(c) || ctx.complex?.size > 0 && (c.match(/(?<![\w.])[A-Za-z_]\w*/g) || []).some(n => ctx.complex.has(n)); };
const asRectangular = (t, ctx) => complexIn(t.expr, ctx) && !(NOT_NUMBERS.test(t.expr) && whole(t.expr)) && !PLAIN_COMPLEX.test(t.expr) && !/^\w+$/.test(t.expr) && !unitful(t.expr, ctx) && !/(?<![=<>!])=(?!=)/.test(strip(t.expr).replace(/\w+=/g, '')) && !/ [<>]=? /.test(t.expr) && (t.expr.startsWith('solve(') || !t.symbols.some(([py]) => !ctx.complex?.has(py)) || t.symbols.length === 0) ? `rectangular(${t.expr})` : t.expr;
const noteUnits = (name, code, ctx) => { ctx.united ??= new Set(); ctx.united[unitful(code, ctx) && !/^dimension\(/.test(code) ? 'add' : 'delete'](name); };

// Names a code block defines, so later math knows what they are
function learn(code, ctx) {
  const define = (name, kind, column = false) => {
    ctx.defined.set(name, name); ctx.columns[column ? 'add' : 'delete'](name);
    for (const [k, set] of [['func', ctx.funcs], ['table', ctx.tables], ['matrix', ctx.matrices], ['symbol', ctx.syms]]) kind === k ? set.add(name) : set.delete(name);
  };
  for (const line of code.split('\n')) {
    let m; if ((m = /^\s*(\w+)\s*[-+*/]?=(?!=)\s*(.*)$/.exec(line)) || (m = /^\s*for (\w+) in\b(.*)$/.exec(line))) noteUnits(m[1], /^\s/.test(line) && ctx.united?.has(m[1]) ? `Unit()` : m[2], ctx);
    if ((m = /^(?:async )?(?:def|class) (\w+)/.exec(line))) define(m[1], 'func');
    else if ((m = /^for ([\w, ]+) in\b/.exec(line))) m[1].split(',').forEach(n => define(n.trim(), 'value'));
    else if ((m = /^(\w+(?:\s*,\s*\w+)*)\s*=(?!=)\s*(.*)$/.exec(line))) {
      const r = m[2], kind = /^(symbols|Symbol|var)\(/.test(r) ? 'symbol' : /^(Lambda|lambda|Function|lambdify)\b/.test(r) ? 'func' : /^(Table|pd\.\w+)\(/.test(r) ? 'table' : /^(Matrix|eye|zeros|ones|diag)\(/.test(r) ? 'matrix' : 'value';
      m[1].split(',').forEach(n => define(n.trim(), kind, /^Matrix\(\[\s*[^[\s][^[]*\]\)$/.test(r.trim())));
    }
  }
  return define;
}

// Single letters and Greek names that a code block uses without giving them a value are symbols, as in math
const LETTER = /^([A-Za-z]\d*|alpha|beta|gamma|delta|epsilon|theta|lamda|mu|nu|rho|sigma|tau|phi|chi|psi|omega)$/;
function freeSymbols(code, ctx) {
  const c = strip(code), bound = new Set(), add = t => (t.match(/[A-Za-z_]\w*/g) || []).forEach(n => bound.add(n));
  for (const m of c.matchAll(/\bfor\s+([\w\s,()*]+?)\s+in\b|\blambda\b([^:]*):|\bdef\s+\w+\s*\(([^)]*)\)|\b(?:as|import|global|nonlocal|class|def)\s+(\w+)|((?:\w+\s*,\s*)*\w+)\s*(?::=|[-+*/%]?=(?!=))/g)) add(m.slice(1).filter(Boolean).join(' '));
  const used = new Set([...c.matchAll(/(?<![\w.])[A-Za-z_]\w*/g)].map(m => m[0]));
  return [...used].filter(n => LETTER.test(n) && !bound.has(n) && !ctx.defined.has(n) && !SYMPY.has(n) && !BUILTINS.has(n) && !KEYWORDS.has(n)).map(n => [n, n === 'lamda' ? 'lambda' : n]);
}

// ---- Python in math lines. "for n in range(1,5):" opens a loop; the lines in it have an indent.
const plainWords = latex => latex.replace(/\\(operatorname|mathbf|mathrm)\{([^}]*)\}/g, ' $2 ').replace(/\\[:;, ]|~/g, ' ').trim();
export const keyword = latex => /^(for|while|if|elif|else|def|return|break|continue|pass)(?![A-Za-z0-9_])/.exec(plainWords(latex))?.[1];
const OPENS = new Set(['for', 'while', 'if', 'elif', 'else', 'def']);
export const opens = latex => OPENS.has(keyword(latex));
export function indentLines(blocks) { // a line can be at most one step further in than the line that opens it
  let most = 0;
  for (const b of blocks) {
    if (b.type !== 'math' || b.plain) { most = 0; b.indent = 0; continue; }
    b.indent = Math.min(b.indent || 0, most);
    if (b.latex.trim()) most = b.indent + (opens(b.latex) ? 1 : 0);
  }
}
// The lines that run together: from the one that opens to the last one inside, with any elif and else
function programs(blocks) {
  indentLines(blocks); const out = []; let g = null;
  for (const b of blocks) {
    if (b.type !== 'math' || b.plain) { g = null; continue; }
    if (!b.latex.trim()) continue;
    if (g && (b.indent || ['elif', 'else'].includes(keyword(b.latex)))) g.push(b);
    else if (keyword(b.latex)) out.push(g = [b]); else g = null;
  }
  return out;
}
function analyseProgram(lines, ctx, out) {
  const copy = c => ({ defined: new Map(c.defined), funcs: new Set(c.funcs), tables: new Set(c.tables), matrices: new Set(c.matrices), columns: new Set(c.columns), syms: new Set(c.syms), progs: new Set(c.progs), united: new Set(c.united), sorts: new Map(c.sorts), recursive: new Set(c.recursive), complex: new Set(c.complex), pictures: new Set(c.pictures) });
  const stack = [], symbols = new Map(), code = []; let error = null; // stack: the lines we are inside of
  lines.forEach((b, k) => {
    const word = keyword(b.latex), pad = '    '.repeat(b.indent);
    while (stack.length > b.indent) { const s = stack.pop(); if (s.outside) Object.assign(ctx, s.outside); }
    const frame = { word, outside: null }; ctx.inside = () => { frame.outside = copy(ctx); };
    const info = { symbols: [], group: lines.map(x => x.id), part: k < lines.length - 1, mode: 'code' };
    try {
      if (word === 'elif' || word === 'else') { let j = k - 1; while (j >= 0 && lines[j].indent > b.indent) j--; if (j < 0 || lines[j].indent < b.indent || !['if', 'elif', ...(word === 'else' ? ['for', 'while'] : [])].includes(keyword(lines[j].latex))) throw new MathError(`${word} needs an if before it, at the same distance from the edge`); }
      const deepest = stack.findLastIndex(s => s.word === 'def');
      const t = translateLine(b.latex, ctx, { inDef: deepest >= 0, inLoop: stack.slice(deepest + 1).some(s => s.word === 'for' || s.word === 'while'), indent: b.indent });
      let m; if ((m = /^pprint\((.*)\)$/s.exec(t.code))) t.code = `pprint(${workOut(m[1], ctx)})`; else if ((m = /^return (.*)$/s.exec(t.code))) { t.code = `return ${workOut(m[1], ctx)}`; if (unitful(m[1], ctx)) stack.forEach(s => s.name && (ctx.united.add(s.name))); }
      else if ((m = /^(\w+) [-+*]?= (.*)$/s.exec(t.code)) || (m = /^for (\w+) in (.*)$/s.exec(t.code))) { if (unitful(m[2], ctx)) noteUnits(m[1], m[2], ctx); }
      if ((m = /^def (\w+)/.exec(t.code))) { frame.name = m[1]; ctx.united ??= new Set(); ctx.united.delete(m[1]); }
      info.symbols = t.symbols; info.own = pad + t.code;
      if (opens(b.latex) && !(lines[k + 1]?.indent > b.indent)) info.own += `\n${pad}    pass`;
      t.symbols.forEach(([py, n]) => symbols.set(py, n)); code.push(info.own);
    } catch (e) {
      if (!(e instanceof MathError)) console.error(e);
      info.error = e instanceof MathError ? e.message : 'This line could not be read'; error ??= info.error;
    }
    if (opens(b.latex)) stack[b.indent] = frame;
    info.needs = info.own ? needs(info.own) : [];
    out.set(b.id, info);
  });
  while (stack.length) { const s = stack.pop(); if (s.outside) Object.assign(ctx, s.outside); }
  delete ctx.inside;
  const last = out.get(lines.at(-1).id); last.own ??= ''; last.failed = error; last.code = code.join('\n'); last.symbols = [...symbols]; last.needs = needs(last.code);
}

const lhsOf = latex => /^([\s\S]*?)(?:\\coloneqq?|\\colonequals|:=)/.exec(latex)?.[1].trim();
const csvArgs = b => Object.entries(b.csv || (/\.(tsv|tab)$/i.test(b.file) ? { sep: '\t' } : {})).map(([k, v]) => `, ${k}=${JSON.stringify(v)}`).join('');
const tableCode = b => {
  if (b.file) return `${b.name} = Table(pd.read_csv(${JSON.stringify(b.file)}${csvArgs(b)}))`;
  const cell = v => v === null || v === '' ? 'None' : JSON.stringify(v);
  return `${b.name} = Table([\n${b.rows.map(r => `    [${r.map(cell).join(', ')}],\n`).join('')}], columns=[${b.columns.map(c => JSON.stringify(c)).join(', ')}])`;
};

export const nextLabel = doc => Math.max(0, ...doc.blocks.flatMap(b => [b.label || 0, ...(b.labels || [])])) + 1;
// Formulas in a text that are computed: between double dollar signs
export const formulas = md => [...md.replace(/`[^`\n]*`/g, '').matchAll(/(?<!\\)\$\$([^$\n]+)\$\$/g)].map(m => m[1]);

// Translate every block in order. Returns Map(blockId -> { code, target, symbols, needs, mode, ref, shownAs, error })
export function analyse(doc) {
  const ctx = newContext(), out = Object.assign(new Map(), { units: new Set() }), groups = new Map(programs(doc.blocks).map(g => [g[0].id, g]));
  const line = (latex, label) => { // one formula
  try {
    const t = translate(latex, ctx), info = { symbols: t.symbols, mode: 'math', target: t.target };
    if (!t.stmt) { const own = /^new_unit\('([^']+)'/.exec(t.expr); if (own) out.units.add(own[1]); const name = t.target || (label ? `r${label}` : null), expr = t.expr; t.expr = workOut(expr, ctx); if (t.expr === expr && t.defines?.kind !== 'func') { const own = complexIn(expr, ctx) && !/^(Lambda|abs|Abs|arg|re|im|N)\(/.test(expr); t.expr = asRectangular(t, ctx); if (name) (ctx.complex ??= new Set())[own ? 'add' : 'delete'](name); } if (t.factors && t.expr !== expr) info.factors = t.factors; /* its units may cancel */ if (name) noteUnits(name, expr, ctx); }
    else { const m = /^def (\w+)/.exec(t.stmt); if (m) noteUnits(m[1], t.stmt.slice(t.stmt.indexOf('return')), ctx); }
    if (t.stmt) info.code = t.stmt;
    else if (t.target) info.code = `${t.target} = ${t.expr}`;
    else if (DRAWS.test(t.expr) || /^\w+\.plot\w*\(|^pass\b/.test(t.expr) || ctx.pictures?.has(t.expr.slice(0, -2))) Object.assign(info, { code: t.expr, mode: 'code' });
    else { info.wantsLabel = true; if (label) { info.target = `r${label}`; info.code = `${info.target} = ${t.expr}`; info.ref = `r${label}`; } else { info.code = t.expr; info.mode = 'code'; } }
    for (const { raw, py, kind } of t.also || []) { ctx.defined.set(raw, py); ctx.syms[kind === 'symbol' ? 'add' : 'delete'](raw); ctx.columns.delete(py); for (const [k, set] of [['func', ctx.funcs], ['matrix', ctx.matrices], ['table', ctx.tables]]) kind === k ? set.add(py) : set.delete(py); }
    if (t.defines) {
      const { raw, py, kind, col, recursive } = t.defines; ctx.sorts ??= new Map(); // 2X + 1 is random when X is
      const sort = t.defines.sort ?? (kind === 'value' && t.expr && !/^(probability|mean|variance|std|density|cdf|quantile)\(/.test(t.expr) && (strip(t.expr).match(/(?<![\w.])[A-Za-z_]\w*/g) || []).some(x => ctx.sorts.get(x) === 'random') ? 'random' : undefined); sort ? ctx.sorts.set(py, sort) : ctx.sorts.delete(py); (ctx.pictures ??= new Set())[kind === 'picture' ? 'add' : 'delete'](py); (ctx.recursive ??= new Set())[recursive ? 'add' : 'delete'](py); ctx.progs[recursive ? 'add' : 'delete'](py); ctx.columns[col ? 'add' : 'delete'](py);
      ctx.defined.set(raw, py); ctx.syms.delete(raw);
      for (const [k, set] of [['func', ctx.funcs], ['matrix', ctx.matrices], ['table', ctx.tables]]) kind === k ? set.add(py) : set.delete(py);
      info.ref = lhsOf(latex); info.shownAs = kind === 'func' ? info.ref.replace(/(\\left|\\mleft)?\(.*$/s, '') : info.ref;
      info.isDef = !!t.stmt; if (recursive) info.shownAs = undefined; if (kind === 'picture') info.mode = 'code';
    } else if (/^r\d+$/.test(info.target || '')) { ctx.defined.set(info.target, info.target); ctx.matrices[t.matrix ? 'add' : 'delete'](info.target); ctx.columns[t.col ? 'add' : 'delete'](info.target); ctx.sorts ??= new Map(); t.sort ? ctx.sorts.set(info.target, t.sort) : ctx.sorts.delete(info.target); }
    info.needs = needs(info.code); if (t.basis) info.needs.push('basis');
      ctx.axes ??= new Set(); const on = t.basis || onAxes(t.expr || t.stmt, ctx); info.axes = on; if (info.target) ctx.axes[on ? 'add' : 'delete'](info.target);
    return info;
  } catch (e) {
    if (!(e instanceof MathError)) console.error(e);
    return { error: e instanceof MathError ? e.message : 'This expression could not be read' };
  }
  };
  for (const b of doc.blocks) {
    if (groups.has(b.id)) { analyseProgram(groups.get(b.id), ctx, out); continue; }
    if (out.has(b.id)) continue;
    if (b.type === 'math') out.set(b.id, b.latex.trim() && !b.plain ? line(b.latex, b.label) : { empty: true });
    else if (b.type === 'text' && b.md.includes('$$')) {
      let k = 0; const pieces = formulas(b.md).map(latex => { const p = line(latex, b.labels?.[k]); if (p.wantsLabel) k++; return p; });
      if (pieces.length) out.set(b.id, { pieces, ref: pieces.at(-1).ref, target: pieces.at(-1).target, code: pieces.map(p => p.code || '').join('\n'), symbols: pieces.flatMap(p => p.symbols || []), needs: [...new Set(pieces.flatMap(p => p.needs || []))] });
    } else if (b.type === 'code') {
      const symbols = freeSymbols(b.code, ctx); learn(b.code, ctx);
      out.set(b.id, b.code.trim() ? { code: b.code, symbols, needs: needs(b.code), mode: 'code' } : { empty: true });
    } else if (b.type === 'table') {
      learn(`${b.name} = Table()`, ctx);
      out.set(b.id, { code: tableCode(b), target: b.name, ref: b.name, symbols: [], needs: ['pd', 'Table'], mode: 'math' });
    }
  }
  out.raw = new Map([...ctx.defined].map(([raw, py]) => [py, raw]));
  out.names = new Set([...ctx.defined.keys()].filter(n => !/^r\d+$/.test(n)));
  return out;
}

// The Python for one formula: the assignment, then what shows it
function written(i, b, bare, symbols) {
  i.symbols.forEach(([py, n]) => symbols.set(py, n));
  const show = v => b.format ? `pprint(number_format(${v}, '${b.format}'${b.format === 'scientific' ? `, ${b.digits || 6}` : ''}))` : b.digits ? `pprint(approx(${v}, ${b.digits}))` : `pprint(${v})`;
  return bare ? `\n${show(i.code)}` : `\n${i.code}${i.target && !i.isDef ? `\n${show(i.target)}` : ''}`;
}
const comment = s => s.split('\n').map(l => l ? `# ${l}` : '#').join('\n');

// How somebody turned, zoomed or changed the plots of a block. It only matters to OpenCADMath
const looks = b => { const of = Object.fromEntries(Object.entries(b.looks?.of || {}).map(([n, l]) => [n, Object.fromEntries(Object.entries(l).filter(([, a]) => Object.keys(a).length))]).filter(([, l]) => Object.keys(l).length)); return Object.keys(of).length ? ` plots=${JSON.stringify(of).replace(/[\s%=]/g, encodeURIComponent)}` : ''; };
// from, to and step of the slider below a line such as a := 5
const readSlider = attrs => { const m = /\bslider=(-?[\d.]+),(-?[\d.]+),([\d.]+)/.exec(attrs)?.slice(1).map(Number); return m && m.every(Number.isFinite) && m[0] < m[1] && m[2] > 0 ? m : undefined; };
// How the numbers of a result are written: 'scientific', or the code of a currency. The signs are in py/helpers.py
export const CURRENCIES = { USD: '$ US dollar', EUR: '€ Euro', GBP: '£ Pound', JPY: '¥ Yen', CNY: 'CN¥ Yuan', KRW: '₩ Won', INR: '₹ Rupee', CHF: 'CHF Franc', DKK: 'kr Danish', NOK: 'kr Norwegian', SEK: 'kr Swedish' };
const readFormat = attrs => { const f = /\bformat=(\w+)/.exec(attrs)?.[1]; return f === 'scientific' || Object.hasOwn(CURRENCIES, f ?? '') ? f : undefined; };
const readLooks = attrs => { // only what belongs there: a file may have been changed by hand
  try {
    const pair = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite), of = JSON.parse(decodeURIComponent(/\bplots=(\S+)/.exec(attrs)[1]));
    for (const look of Object.values(of)) for (const a of Object.values(look)) for (const [k, v] of Object.entries(a)) if (/^([xyz]|size)$/.test(k) ? !pair(v) || k !== 'size' && v[0] >= v[1] || k === 'size' && v.some(n => n < 50 || n > 4000) : /^(azim|elev)$/.test(k) ? !Number.isFinite(v) : v !== null && typeof v === 'object') delete a[k];
    return { of };
  } catch { return undefined; }
};

// The whole worksheet as a Python script. ranges maps block ids to [first, last] line (0-based).
export function toPython(doc, infos = analyse(doc), notebook = false) {
  const parts = [], symbols = new Map(); let open = 0;
  nest(doc.blocks);
  for (const b of doc.blocks) {
    const i = infos.get(b.id); let s;
    if (b.type === 'math' && !b.latex.trim()) continue; // blank lines aren't worth saving
    const depth = b.type !== 'section' && b.depth < open ? ` depth=${b.depth}` : ''; open = inner(b); // written where a section ends
    if (b.type === 'section') s = `# @section@ level=${b.level}${b.collapsed ? ' collapsed' : ''}\n${comment(b.title)}`;
    else if (b.type === 'text' && i?.pieces) {
      s = `# @text@${b.labels?.length ? ` labels=${b.labels}` : ''}${b.digits ? ` digits=${b.digits}` : ''}${b.format ? ` format=${b.format}` : ''}${b.basis === undefined ? '' : ` axes=${+b.basis}`}${depth}\n${comment(b.md)}`;
      for (const p of i.pieces) s += p.error ? `\n# (not translated: ${p.error})` : written(p, b, p.wantsLabel && !p.target, symbols);
    }
    else if (b.type === 'text') s = `# @text@${depth}\n${comment(b.md)}`;
    else if (b.plain) s = `# @mathtext@${depth}\n# $${b.latex.replace(/\s*\n\s*/g, ' ')}$`;
    else if (b.type === 'code') { s = `# @code@${looks(b)}${depth}\n${b.code.trimEnd()}`; i.symbols?.forEach(([py, n]) => symbols.set(py, n)); }
    else if (b.type === 'table') s = `# @table@${depth}\n${i.code}\nprint(${b.name})`;
    else {
      const attrs = (b.label ? ` label=${b.label}` : '') + (b.digits ? ` digits=${b.digits}` : '') + (b.format ? ` format=${b.format}` : '') + (b.indent ? ` indent=${b.indent}` : '') + (b.basis === undefined ? '' : ` axes=${+b.basis}`) + (b.slider ? ` slider=${b.slider}` : '') + looks(b) + depth;
      s = `# @math@${attrs}\n# $${b.latex.replace(/\s*\n\s*/g, ' ')}$`;
      if (i.error) s += `\n# (not translated: ${i.error})`;
      else if (i.group) { i.symbols.forEach(([py, n]) => symbols.set(py, n)); s += `\n${i.own}`; }
      else if (i.code) s += written(i, b, i.wantsLabel && !b.label, symbols);
    }
    parts.push([b.id, s]);
  }
  const all = parts.map(p => p[1]).join('\n'), n = needs(all), setup = ['from sympy import *']; if (notebook) setup.push('init_printing()');
  if (n.includes('plot3d')) setup.push(PLOT3D);
  if (n.includes('np')) setup.push('import numpy as np');
  if (n.includes('pd')) setup.push('import pandas as pd');
  if (/\bplt\./.test(strip(all))) setup.push('import matplotlib.pyplot as plt');
  if ([...infos.values()].some(i => i.needs?.includes('basis'))) setup.push('', helpers.basis);
  if (n.includes('Table')) setup.push('', helpers.table);
  for (const h of new Set(Object.values(HELPERS))) if (n.includes(h)) setup.push('', helpers[h]);
  if (/\bapprox\(/.test(strip(all))) setup.push('', helpers.approx);
  if (/\bnumber_format\(/.test(strip(all))) setup.push('', helpers.format);
  if (!notebook && /\bdisplay\(/.test(strip(all))) setup.push('', helpers.display);
  if (symbols.size) setup.push(...(setup.length > 1 && setup.some(s => s.includes('\n')) ? [''] : []), `${[...symbols.keys()].join(', ')} = symbols(${[...symbols.values()].some(n => n.includes('\\')) ? 'r' : ''}'${[...symbols.values()].map(n => n.replace(/,/g, '\\,')).join(' ')}')`);
  if (notebook) return { parts, setup };
  let text = `# OpenCADMath worksheet: ${doc.title.replace(/\s+/g, ' ')}\n# An ordinary Python script. Open it in OpenCADMath to edit it as a worksheet.\n\n# @setup@\n${setup.join('\n')}\n`;
  const ranges = new Map();
  for (const [id, s] of parts) {
    text += '\n'; const start = text.split('\n').length - 1; text += s + '\n';
    ranges.set(id, [start, start + s.split('\n').length - 1]);
  }
  return { text, ranges };
}

const uncomment = lines => lines.map(l => l.replace(/^# ?/, '')).join('\n');

// Read any .py file: tagged ones become the original worksheet, untagged ones a single code block.
export function fromPython(text, fallbackTitle = 'worksheet') {
  const lines = text.replace(/\r\n?/g, '\n').split('\n'), segs = [{ tag: null, attrs: '', lines: [] }];
  for (const l of lines) {
    const m = /^# @(setup|section|text|mathtext|math|code|table)@(.*)$/.exec(l);
    if (m) segs.push({ tag: m[1], attrs: m[2], lines: [] }); else segs.at(-1).lines.push(l);
  }
  const title = /^# (?:OpenCADMath|OpenLeaf) worksheet: (.+)$/im.exec(segs[0].lines.join('\n'))?.[1].trim() || fallbackTitle;
  const doc = newDoc(title, []), trim = a => a.join('\n').replace(/^\s*\n/, '').trimEnd();
  const lead = segs[0].lines.filter((l, i) => !(i < 2 && /^# (\w+ worksheet:|An ordinary Python script\.)/i.test(l)));
  const originals = new Map(), add = (type, props, seg) => { const b = newBlock(type, { ran: type !== 'text' && type !== 'section', ...props }); doc.blocks.push(b); if (seg) originals.set(b.id, trim(seg.lines)); };
  if (trim(lead)) add('code', { code: trim(lead) });
  let setup = null; const axes = s => { const m = /\baxes=([01])/.exec(s.attrs); return m ? m[1] === '1' : undefined; };
  for (const s of segs.slice(1)) {
    const at = doc.blocks.length;
    // Leading comment lines belong to the block; anything after them that isn't a comment is code.
    let n = 0; while (n < s.lines.length && /^#( |$)/.test(s.lines[n])) n++;
    const head = s.lines.slice(0, n), rest = trim(s.lines.slice(n));
    if (s.tag === 'setup') setup = s;
    else if (s.tag === 'code') add('code', { code: trim(s.lines), looks: readLooks(s.attrs) });
    else if (s.tag === 'text') {
      const labels = /labels=([\d,]+)/.exec(s.attrs)?.[1].split(',').map(Number), md = uncomment(head.filter(l => !l.startsWith('# (not translated: ')));
      if (formulas(md).length) add('text', { md, labels, ran: true, digits: +/digits=(\d+)/.exec(s.attrs)?.[1] || undefined, format: readFormat(s.attrs), basis: axes(s) }, s);
      else { add('text', { md }); if (rest) add('code', { code: rest }); }
    }
    else if (s.tag === 'section') { add('section', { title: uncomment(head), level: +/level=(\d)/.exec(s.attrs)?.[1] || 1, collapsed: /\bcollapsed\b/.test(s.attrs) }); if (rest) add('code', { code: rest }); }
    else if (s.tag === 'mathtext') { const latex = /^# \$(.*)\$\s*$/.exec(s.lines[0] || '')?.[1]; if (latex !== undefined) add('math', { latex, plain: true, ran: false }); const more = latex === undefined ? trim(s.lines) : rest; if (more) add('code', { code: more }); }
    else if (s.tag === 'math') {
      const latex = /^# \$(.*)\$\s*$/.exec(s.lines[0] || '')?.[1];
      if (latex === undefined) add('code', { code: trim(s.lines) });
      else add('math', { latex, label: +/label=(\d+)/.exec(s.attrs)?.[1] || undefined, digits: +/digits=(\d+)/.exec(s.attrs)?.[1] || undefined, format: readFormat(s.attrs), indent: +/indent=(\d+)/.exec(s.attrs)?.[1] || 0, basis: axes(s), slider: readSlider(s.attrs), looks: readLooks(s.attrs) }, s);
    } else if (s.tag === 'table') {
      const t = readTable(trim(s.lines)); t ? add('table', t) : add('code', { code: trim(s.lines) });
    }
    const depth = /\bdepth=(\d)/.exec(s.attrs)?.[1]; if (depth && s.tag !== 'section' && doc.blocks[at]) doc.blocks[at].depth = +depth;
  }
  // Python edited by hand no longer matches its formula: keep the edit, as a code block.
  const regenerated = toPython(doc), out = regenerated.text.split('\n');
  doc.blocks = doc.blocks.flatMap(b => {
    if (!originals.has(b.id)) return b;
    if (!regenerated.ranges.has(b.id)) return b;
    const [from, to] = regenerated.ranges.get(b.id);
    if (out.slice(from + 1, to + 1).join('\n').trimEnd() === originals.get(b.id)) return b;
    if (b.type === 'text') return [{ ...b, md: b.md.replaceAll('$$', '$'), labels: undefined }, newBlock('code', { ran: true, depth: b.depth, code: originals.get(b.id).split('\n').filter((l, k, all) => all.slice(0, k + 1).some(x => !/^#( |$)/.test(x))).join('\n') })];
    return newBlock('code', { ran: true, depth: b.depth, code: originals.get(b.id).split('\n').slice(1).join('\n') });
  });
  if (setup) {
    const extra = setup.lines.filter(l => /^(import|from) /.test(l) && !out.includes(l) && l !== PLOT3D && !/^(from sympy import \*|import (numpy as np|pandas as pd|matplotlib\.pyplot as plt))$/.test(l));
    if (extra.length) doc.blocks.unshift(newBlock('code', { ran: true, depth: 0, code: extra.join('\n') }));
  }
  if (!doc.blocks.length) doc.blocks.push(newBlock('math'));
  return doc;
}

function readTable(src) {
  let m = /^([^\W\d]\w*) = Table\(pd\.read_csv\(("(?:\\.|[^"\\])*")((?:, (?:sep|decimal|encoding)="[^"]*")*)\)\)(?:\nprint\(\w+\))?$/.exec(src);
  if (m) return { name: m[1], file: JSON.parse(m[2]), csv: m[3] ? Object.fromEntries([...m[3].matchAll(/(\w+)=("[^"]*")/g)].map(x => [x[1], JSON.parse(x[2])])) : undefined, columns: undefined, rows: undefined };
  m = /^([^\W\d]\w*) = Table\(\[\n([\s\S]*)\], columns=(\[.*\])\)(?:\nprint\(\w+\))?$/.exec(src);
  if (!m) return null;
  try {
    const json = s => JSON.parse(s.replace(/"(?:\\.|[^"\\])*"|None/g, x => x === 'None' ? 'null' : x));
    const columns = json(m[3]), rows = m[2].trim() ? json(`[${m[2].trim().replace(/,$/, '')}]`) : [];
    return rows.every(r => Array.isArray(r) && r.length === columns.length) ? { name: m[1], columns, rows } : null;
  } catch { return null; }
}

export const validName = s => /^[^\W\d]\w*$/.test(s) && safeName(s) === s;

// A symbol name from Python, written as LaTeX that translates back to the same name
const GREEK = /^(alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|omicron|rho|sigma|tau|upsilon|phi|chi|psi|omega|Alpha|Beta|Gamma|Delta|Epsilon|Zeta|Eta|Theta|Iota|Kappa|Lambda|Mu|Nu|Xi|Omicron|Pi|Rho|Sigma|Tau|Upsilon|Phi|Chi|Psi|Omega)$/;
export function nameToLatex(name) {
  const look = lookOfName(name); if (look) return look;
  const [base, ...sub] = name.split('_');
  const b = GREEK.test(base) ? `\\${base} ` : base.length === 1 ? base : `\\operatorname{${base}}`;
  return sub.length ? `${b.trim()}_{${sub.join(sub.length > 1 && sub.every(x => /^\d+$/.test(x)) ? ',' : '')}}` : b;
}
