// LaTeX (as produced by MathLive) -> SymPy source code.
//
// translate(latex, ctx) returns
//   { code, expr, target, symbols: [[pyName, symbolName]], ref, defines }
// ctx describes what earlier blocks defined; see newContext().
//
// Names: adjacent letters are ONE name (`xy`), products need a
// space or `*`; `:=` assigns, `=` makes an equation; `I` is the imaginary unit.
import { SYMPY, BUILTINS, KEYWORDS } from './sympy-names.js';

export class MathError extends Error {}
// Every error starts with the kind it is, named as in Python
export const titled = text => /^[A-Z][A-Za-z]*(Error|Exception|Interrupt|Warning|Exit|Iteration)\b/.test(text) ? text
  : `${text === 'Stopped' ? 'KeyboardInterrupt' : /^Python isn’t loaded/.test(text) ? 'ConnectionError' : /isn’t supported|^± gives/.test(text) ? 'NotImplementedError'
    : /^Every (matrix )?row needs|^Empty matrix|^The name of a unit/.test(text) ? 'ValueError' : /^\S+ needs .*(brackets|values?\b|argument|range|something to draw)/.test(text) ? 'TypeError' : 'SyntaxError'}: ${text}`;

export const newContext = () => ({
  defined: new Map(), // name as written -> python name
  funcs: new Set(), tables: new Set(), matrices: new Set(), columns: new Set(), // python names; columns are the matrices known to be a column vector
  progs: new Set(), // functions written as def in math lines: they expect exact numbers
  syms: new Set(), // names that merely hold a symbol, as in x = symbols('x')
});

const BASIS = /^e_?[xyz]$/; // the unit vectors along the axes
const GREEK = new Set(('alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi omicron ' +
  'rho varrho sigma varsigma tau upsilon phi varphi chi psi omega Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu Nu Xi Omicron Pi Rho Sigma Tau Upsilon Phi Chi Psi Omega').split(' '));
const FN = {
  sin: 'sin', cos: 'cos', tan: 'tan', cot: 'cot', sec: 'sec', csc: 'csc', sinh: 'sinh', cosh: 'cosh', tanh: 'tanh', coth: 'coth',
  arcsin: 'asin', arccos: 'acos', arctan: 'atan', arccot: 'acot', arcsec: 'asec', arccsc: 'acsc',
  arsinh: 'asinh', arcosh: 'acosh', artanh: 'atanh', arcsinh: 'asinh', arccosh: 'acosh', arctanh: 'atanh',
  ln: 'log', log: 'log', lg: 'lg', lb: 'lb', exp: 'exp', det: 'det', min: 'Min', max: 'Max', gcd: 'gcd', lcm: 'lcm', arg: 'arg', Re: 're', Im: 'im', ker: 'ker',
};
const INVERSE = { sin: 'asin', cos: 'acos', tan: 'atan', cot: 'acot', sec: 'asec', csc: 'acsc', sinh: 'asinh', cosh: 'acosh', tanh: 'atanh' };
const { lg: _lg, lb: _lb, ker: _ker, ...PLAIN_FN } = FN;
// Other spellings, many of them from proprietary math software -> the function used here
const WORD_FN = {
  ...PLAIN_FN, mod: 'Mod', nCr: 'binomial', nPr: 'ff', sort: 'sorted', fourier: 'fourier_transform', Fit: 'fit', LeastSquares: 'fit', Median: 'median', Variance: 'variance', StandardDeviation: 'std', stdev: 'std', Correlation: 'correlation', Quantile: 'quantile', Mode: 'mode', average: 'mean', Mean: 'mean', abs: 'Abs', sum: 'summation', add: 'summation', mul: 'product', int: 'integrate', evalf: 'N', fsolve: 'nsolve', arctan2: 'atan2', signum: 'sign', ceil: 'ceiling', taylor: 'series',
  normal: 'cancel', combine: 'simplify', ifactor: 'factorint', ithprime: 'prime', laplace: 'laplace_transform', invlaplace: 'inverse_laplace_transform', GAMMA: 'gamma', Zeta: 'zeta', Beta: 'beta',
  Transpose: 'transpose', Determinant: 'det', Trace: 'trace', Inverse: 'inverse', MatrixInverse: 'inverse', inv: 'inverse', Eigenvalues: 'eigenvals', eigenvalues: 'eigenvals', Eigenvectors: 'eigenvects', eigenvectors: 'eigenvects',
  Rank: 'rank', NullSpace: 'nullspace', kernel: 'nullspace', ker: 'nullspace', ColumnSpace: 'columnspace', RowSpace: 'rowspace', CrossProduct: 'cross', DotProduct: 'dot', Norm: 'norm',
  CharacteristicPolynomial: 'charpoly', LinearSolve: 'linear_solve', Gradient: 'gradient', Hessian: 'hessian', Curl: 'curl', Divergence: 'divergence', completesquare: 'complete_square', CompleteSquare: 'complete_square', Dot: 'dot', Cross: 'cross', DotProduct: 'dot', CrossProduct: 'cross', InnerProduct: 'inner', OuterProduct: 'outer', OuterProductMatrix: 'outer', KroneckerProduct: 'kronecker_product', Jacobian: 'jacobian', MatrixRank: 'rank', RowReduce: 'ReducedRowEchelonForm', IdentityMatrix: 'eye', ZeroMatrix: 'zeros', DiagonalMatrix: 'diag', SVD: 'singular_value_decomposition', SingularValues: 'singular_values', maximize: 'maximum', minimize: 'minimum', Row: 'row', Column: 'col', Adjoint: 'adjoint', JordanForm: 'jordan_form',
  RowOperation: 'row_operation', Submatrix: 'submatrix', Minor: 'minor', GaussianElimination: 'echelon_form', RowEchelonForm: 'echelon_form', Basis: 'basis_of', image: 'columnspace', Image: 'columnspace', Kernel: 'nullspace', Nullity: 'nullity', VandermondeMatrix: 'vandermonde', GenerateMatrix: 'linear_eq_to_matrix',
  TruthTable: 'truth_table', evalc: 'rectangular', argument: 'arg', lcoeff: 'LC',
};
// Written like functions here, but methods of a matrix in SymPy. m is the matrix; other arguments follow.
const MATRIX_FN = {
  transpose: m => `${m}.T`, inverse: m => `${m}.inv()`, det: m => `${m}.det()`, trace: m => `${m}.trace()`, adjoint: m => `${m}.H`, adjugate: m => `${m}.adjugate()`, cofactor_matrix: m => `${m}.cofactor_matrix()`,
  rank: m => `${m}.rank()`, eigenvals: m => `${m}.eigenvals()`, eigenvects: m => `${m}.eigenvects()`, rref: m => `${m}.rref()`, nullspace: m => `${m}.nullspace()`, columnspace: m => `${m}.columnspace()`, rowspace: m => `${m}.rowspace()`,
  norm: (m, ...a) => `${m}.norm(${a.join(', ')})`, normalize: m => `${m}.normalized()`, diagonalize: (m, ...o) => `${m}.diagonalize(${o.join(', ')})`, singular_value_decomposition: m => `${m}.singular_value_decomposition()`, jordan_form: m => `${m}.jordan_form()`,
  LUdecomposition: m => `${m}.LUdecomposition()`, QRdecomposition: m => `${m}.QRdecomposition()`, cholesky: m => `${m}.cholesky()`, singular_values: m => `${m}.singular_values()`,
  charpoly: (m, x) => `${m}.charpoly(${x || "Symbol('lambda')"}).as_expr()`, row: (m, i) => `${m}.row(${i})`, col: (m, i) => `${m}.col(${i})`, jacobian: (m, v) => `${m}.jacobian(${v})`,
  dot: (m, n) => `${m}.dot(${n})`, cross: (m, n) => `${m}.cross(${n})`, LUsolve: (m, n) => `${m}.LUsolve(${n})`, kronecker_product: (m, n) => `kronecker_product(${m}, ${n})`,
};
MATRIX_FN.ReducedRowEchelonForm = m => `${m}.rref()[0]`;
for (const w of ['positive_definite', 'positive_semidefinite', 'negative_definite', 'negative_semidefinite', 'indefinite', 'hermitian']) MATRIX_FN[`is_${w}`] = m => `${m}.is_${w}`;
MATRIX_FN.is_symmetric = m => `${m}.is_symmetric()`;
Object.assign(MATRIX_FN, { nullity: m => `len(${m}.nullspace())`, echelon_form: m => `${m}.echelon_form()`, is_diagonalizable: m => `${m}.is_diagonalizable()`, minor: (m, i, j) => `submatrix(${m}, ${i}, ${j}).det()`, DeleteRow: (m, i) => `submatrix(${m}, ${i})`, DeleteColumn: (m, j) => `submatrix(${m}, (), ${j})` });
const PLOTS = { plot: 'plot2d', plot3d: 'surface3d', animate3d: 'animate3d', contourplot: 'contourplot', implicitplot: 'implicitplot', fieldplot: 'fieldplot', fieldplot3d: 'fieldplot3d', gradplot: 'gradplot', pointplot: 'pointplot', pointplot3d: 'pointplot3d', polygonplot: 'polygonplot', spacecurve: 'spacecurve', arrow: 'arrow', inequal: 'implicitplot', regionplot: 'implicitplot', implicitregion: 'implicitplot', polarplot: 'polarplot', logplot: 'logplot', semilogplot: 'semilogplot', loglogplot: 'loglogplot', densityplot: 'densityplot', odeplot: 'odeplot', phaseplot: 'phaseplot', phaseportrait: 'phaseplot', sdeplot: 'sdeplot', slopefield: 'slopefield', dfieldplot: 'slopefield', DEplot: 'slopefield', implicitplot3d: 'implicitplot3d', histogram: 'histogram', Histogram: 'histogram', barplot: 'barplot', plot3d_parametric_line: 'spacecurve', plot3d_parametric_surface: 'surface3d', plot3d_parametric_volume: 'plot3d_parametric_volume' };
export const DRAWS = /^(\w*plot\w*|surface3d|animate3d|spacecurve|arrow|overlay|slopefield|histogram)\(/;
const PLOT_OPTIONS = new Set('thickness axes view orientation scaling frames grid arrows color colour title labels legend linestyle style numpoints symbolsize symbol connect contours filled filledregions gridlines transparency xlim ylim zlim xlabel ylabel show line_color shading lightmodel glossiness font size tickmarks discont adaptive resolution coloring aspect_ratio'.split(' '));
const PACKAGES = new Set('plots plottools LinearAlgebra Student student VectorCalculus MultivariateCalculus Calculus1 DEtools VectorCalculus'.split(' '));
const TWO_MATRICES = new Set(['dot', 'cross', 'LUsolve', 'kronecker_product']);
const ARITY = { charpoly: [1, 2], row: [2, 2], col: [2, 2], jacobian: [2, 2], norm: [1, 2], dot: [2, 2], cross: [2, 2], LUsolve: [2, 2], kronecker_product: [2, 2], minor: [3, 3], DeleteRow: [2, 2], DeleteColumn: [2, 2], diagonalize: [1, 3] };
const GIVES_MATRIX = new Set('echelon_form DeleteRow DeleteColumn row_operation submatrix vandermonde vec mapping_matrix ReducedRowEchelonForm linear_solve curl Vector transpose inverse adjoint adjugate cofactor_matrix normalize cholesky row col jacobian cross LUsolve kronecker_product gradient Matrix eye zeros ones diag hessian randMatrix MatrixSymbol Identity ZeroMatrix OneMatrix ImmutableMatrix SparseMatrix'.split(' '));
const KEEPS_MATRIX = new Set('simplify expand factor cancel together trigsimp N approx conjugate diff integrate subs exp'.split(' '));
const EACH = new Set('simplify expand factor cancel together trigsimp N diff subs rewrite integrate'.split(' ')); // done to everything in a list
const WITH_N = new Set('N nroots series taylor evalf approx plot'.split(' ')); // the functions where n = … is an option
const WORDS = new Set('and or not in if else for implies iff xor nand nor union intersect intersection minus subset'.split(' '));
const NEW_WORDS = new Set('implies iff xor nand nor union intersect intersection minus subset'.split(' '));
// After a dot these belong to what stands before it; any other single letter or known name is something to multiply by
const OWN_METHOD = new Set('subs row col dot cross jacobian norm applyfunc rewrite series limit coeff diff integrate has replace evalf charpoly LUsolve get_diag_blocks'.split(' '));
const METHOD_OR_PRODUCT = new Set('diag transpose adjoint inverse eye zeros ones exp'.split(' '));
const LISTS = new Set('primerange subsets variations cartes ordered'.split(' ')); // Python hands these out one at a time; show them all
const OTHER_FN = new Set('inner outer subs lhs rhs coeff coeffs rewrite gradient mean log10 log2'.split(' '));
const CONSTANTS = { pi: 'pi', oo: 'oo', infinity: 'oo', e: 'E', I: 'I', EulerGamma: 'EulerGamma', GoldenRatio: 'GoldenRatio', Catalan: 'Catalan', Pi: 'pi', True: 'True', False: 'False', true: 'True', false: 'False', None: 'None' };
const PROTECTED = new Set(['pi', 'oo', 'infinity', 'I', 'True', 'False', 'None', 'true', 'false']);
const KWARGS = new Set('normalize reals_only sort inner ics domain dir title xlabel ylabel xlim ylim show line_color evaluate force deep method hint axis positive real integer dict verify legend aspect_ratio adaptive noconds extension modulus gens n prec paths seed steps terms'.split(' '));
const REL = { '=': 'Eq', '==': 'Eq', '\\eq': 'Eq', '<': '<', '\\lt': '<', '>': '>', '\\gt': '>', '\\le': '<=', '\\leq': '<=', '\\leqslant': '<=', '\\ge': '>=', '\\geq': '>=', '\\geqslant': '>=', '\\ne': 'Ne', '\\neq': 'Ne' };
const ASSIGN = new Set([':=', '\\coloneq', '\\coloneqq', '\\colonequals']);
const SPACES = new Set(['\\,', '\\:', '\\;', '\\!', '\\ ', '\\>', '\\quad', '\\qquad', '\\enspace', '\\enskip', '\\thinspace', '\\displaystyle', '\\textstyle', '\\limits', '\\nolimits', '\\hfill']);
const ALIAS = {
  '\\lparen': '(', '\\rparen': ')', '\\lbrack': '[', '\\rbrack': ']', '\\lbrace': '\\{', '\\rbrace': '\\}',
  '\\cdot': '*', '\\ast': '*', '\\cdotp': '*', '\\div': '/', '\\slash': '/', '\\dfrac': '\\frac', '\\tfrac': '\\frac', '\\cfrac': '\\frac',
  '\\lvert': '|', '\\rvert': '|', '\\vert': '|', '\\mid': '|', '\\ldots': '..', '\\dots': '..', '\\colon': ':', '\\rightarrow': '\\to', '\\mapsto': '\\to', '\\longrightarrow': '\\to', '→': '\\to', '↦': '\\to',
  '\\differentialD': 'D!', '\\partial': 'D!', '\\infin': '\\infty', '\\lnot': '\\neg',
  '−': '-', '⋅': '*', '·': '*', '×': '\\times', '•': '\\bullet', '⟨': '\\langle', '⟩': '\\rangle', '⊗': '\\otimes', '\\|': '‖', '\\Vert': '‖', '\\lVert': '‖', '\\rVert': '‖', 'π': '\\pi', '∇': '\\nabla', '∞': '\\infty', '\\dag': '\\dagger', '\\varnothing': '\\emptyset', 'Ø': '\\emptyset', '∅': '\\emptyset', '∧': '\\land', '∨': '\\lor', '¬': '\\neg', '⇒': '\\implies', '\\Rightarrow': '\\implies', '\\Longrightarrow': '\\implies', '⇔': '\\iff', '\\Leftrightarrow': '\\iff', '\\Longleftrightarrow': '\\iff', '∪': '\\cup', '∩': '\\cap', '∖': '\\setminus', '\\smallsetminus': '\\setminus', '\\backslash': '\\setminus', '⊆': '\\subseteq', '\\subset': '\\subseteq', '∈': '\\in', '≠': '\\ne', '≤': '\\le', '≥': '\\ge', '\\&': '\\land', '\\sim': '\\neg', '\\varnothing': '\\emptyset',
};

// ---- units. In math lines they stand in double brackets, ⟦km/h⟧; in Python they are Unit('km/h')
const UNIT_GREEK = { '\\mu': 'µ', 'μ': 'µ', '\\Omega': 'Ω', 'Ω': 'Ω', '\\circ': '°', '\\degree': '°', '\\%': '%', 'D!': 'd', 'E!': 'e', '\\AA': 'Å', '\\cdot': '*', '\\times': '*' };
export function unitLatex(text) { // km/h -> ⟦km/h⟧, upright
  const s = text.replace(/\*\*/g, '^').replace(/\s*([*/^])\s*/g, '$1').trim().replace(/\s+/g, '*');
  return `\\llbracket ${s.replace(/\^\(?(-?\d+)\)?|°([CF])|[\p{L}_][\p{L}\d_]*|[*%]/gu, (m, power, deg) => power ? `^{${power}}` : deg ? `{}^{\\circ}\\mathrm{${deg}}` : m === '*' ? '\\cdot ' : m === '%' ? '\\%'
    : [...m.matchAll(/[µμ]|Ω|Å|[^µμΩÅ]+/g)].map(([x]) => /[µμ]/.test(x) ? '\\mu ' : x === 'Ω' ? '\\Omega ' : `\\mathrm{${x.replace(/_/g, '\\_')}}`).join(''))}\\rrbracket `;
}
function unitText(toks) {
  let i = 0;
  const group = () => { if (toks[i]?.v !== '{') return read(i, ++i); let d = 0; const s = i + 1; for (; i < toks.length; i++) if (toks[i].v === '{') d++; else if (toks[i].v === '}' && !--d) return read(s, i++); return ''; };
  const read = (from, to) => {
    const was = i; let s = ''; i = from;
    while (i < to) {
      const t = toks[i++], v = UNIT_GREEK[t.v] || t.v, letter = v.length === 1 && /[^\x00-\x7f]/.test(v);
      const glue = !t.sp && (letter && /[\p{L}]$/u.test(s) || /[^\x00-\x7f]$/.test(s) && t.t === 'id');
      const put = x => { s += (s && !glue && !/[*/^(-]$/.test(s) ? '*' : '') + x; };
      if (v === '\\frac') { const a = group(), b = group(); put(`(${a})/(${b})`); }
      else if (v === '^') { const p = group(); if (p === '°') put('°'); else s += `^(${p})`; }
      else if (v === '{') { i--; const g = group(); if (g) put(`(${g})`); }
      else if (/^[*/)-]$/.test(v)) s += v;
      else if (t.t === 'id' || t.t === 'n' || t.t === 'str' || /^[(°%\p{L}]$/u.test(v)) put(v);
      else if (/^\\[A-Za-z]+$/.test(v)) put(v.slice(1)); // \min
      else throw new MathError(`Didn’t expect “${v}” in a unit`);
    }
    i = was; return s;
  };
  const s = read(0, toks.length).replace(/(?<![\p{L}\d])\(([\p{L}\d°%_]+)\)/gu, '$1').replace(/\^\((\d+|-\d+)\)/g, '^$1');
  if (!s) throw new MathError('Write a unit between the brackets, such as km/h');
  return s;
}

// Values that a palette filled in and nobody has changed yet are pink or green. They mean what they say, so the color goes
export const PINK = '#d81b84', GREEN = '#0b6b2e', MARKED = new RegExp(`\\{(${PINK}|${GREEN})\\}`);
export const mark = x => `\\textcolor{${x === 'f' ? GREEN : PINK}}{${x}}`;
export function uncolor(latex) {
  for (;;) {
    const m = /\\textcolor\{[^{}]*\}\{/.exec(latex); if (!m) return latex;
    let d = 1, i = m.index + m[0].length; const from = i; for (; i < latex.length && d; i++) { if (latex[i] === '\\') i++; else if (latex[i] === '{') d++; else if (latex[i] === '}') d--; }
    const before = latex.slice(0, m.index), inside = latex.slice(from, d ? i : i - 1), after = latex.slice(i), gap = (a, b) => /\\[A-Za-z]+$/.test(a) && /^[A-Za-z]/.test(b) ? ' ' : '';
    latex = before + gap(before, inside) + inside + gap(inside, after) + after;
  }
}

// Letters with something around them: {}^{14}C, \\overset{b}{a}. Each is a name of its own, such as C_upleft14 and
// a_above_b in Python, and LOOKS says how it is written
const LOOKS = new Map();
const AROUND = { '+': 'plus', '-': 'minus', '−': 'minus', '*': 'star', '\\ast': 'star', '\\prime': 'prime', "'": 'prime', '\\infty': 'inf', '\\to': 'to', '\\rightarrow': 'to', '\\circ': 'circ', '\\pi': 'pi', ',': '_', '=': 'is' };
export function lookOfName(raw) {
  for (let cut = raw.length; cut > 0; cut = raw.lastIndexOf('_', cut - 1)) { const s = LOOKS.get(raw.slice(0, cut)); if (s) return cut === raw.length ? s : `${s}_{${raw.slice(cut + 1).split('_').join(',')}}`; }
  return null;
}
function decorated(src, i) {
  const skip = () => { while (src[i] === ' ') i++; };
  const arg = () => { skip(); if (src[i] === '\\') { const m = /^\\([A-Za-z]+|.)/.exec(src.slice(i)); i += m[0].length; return m[0]; } if (src[i] !== '{') return src[i++] || ''; let d = 0; const s = i + 1; for (; i < src.length; i++) { if (src[i] === '\\') i++; else if (src[i] === '{') d++; else if (src[i] === '}' && !--d) return src.slice(s, i++); } throw new MathError('Unbalanced braces'); };
  const small = text => {
    let name = '', tex = ''; const t = text.replace(/\\(?:mathrm|operatorname|text|mathit)\{([^{}]*)\}/g, '$1').replace(/\\[,;: !]/g, '');
    if (!t.trim() || t.includes('placeholder')) throw new MathError('Fill in the empty box');
    for (const [m] of t.matchAll(/\\[A-Za-z]+|[^\s{}]/g)) { const n = AROUND[m] ?? (GREEK.has(m.slice(1)) && m[0] === '\\' ? m.slice(1) : /^[A-Za-z0-9]$/.test(m) ? m : null); if (n === null) throw new MathError('Write only letters and numbers around another letter'); name += n; tex += m[0] === '\\' ? `{${m}}` : m; }
    return { name, tex };
  };
  const letter = text => { // { name, tex } when this is one letter or word, perhaps with something around it
    const s = text.trim(), whole = s[0] === '{' && !s.startsWith('{}') && s.at(-1) === '}' ? s.slice(1, -1) : s, m = /^(?:\\(?:mathrm|operatorname|mathbf|mathit)\{([A-Za-z]\w*)\}|([A-Za-z])|\\([A-Za-z]+))$/.exec(whole);
    if (m) return m[3] && !GREEK.has(m[3]) ? null : { name: m[1] || m[2] || m[3], tex: m[1]?.length > 1 ? `\\mathrm{${m[1]}}` : m[1] || m[2] || `{${whole}}` };
    const d = START.test(whole) && decorated(whole, 0); return d?.name && d.end === whole.length ? d : null;
  };
  const START = /^(\{\} *[_^]|\\(overset|underset|stackrel|underoverset)(?![A-Za-z]))/;
  const how = START.exec(src.slice(i)); if (!how) return null;
  if (how[2]) {
    i += how[2].length + 1; const under = how[2] === 'underset' || how[2] === 'underoverset' ? arg() : null, over = how[2] !== 'underset' ? arg() : null, base = arg(), b = letter(base);
    if (!b) return { instead: under && /^\s*\\(lim|max|min|sum|prod)\s*$/.test(base) ? `${base}_{${under}}${over ? `^{${over}}` : ''} ` : `${base} `, end: i }; // = with something above it is still =
    const u = under === null ? null : small(under), o = over === null ? null : small(over); let { name, tex } = b;
    if (u) { name += `_below_${u.name}`; tex = `\\underset{${u.tex}}{${tex}}`; } if (o) { name += `_above_${o.name}`; tex = `\\overset{${o.tex}}{${tex}}`; }
    LOOKS.set(name, tex); return { name, tex, end: i };
  }
  const from = i; i += 2; skip(); const at = {};
  while (/[_^]/.test(src[i] || '') && !at[src[i]]) { const k = src[i++], a = arg(); if (/^\s*\\(circ|degree)\s*$/.test(a)) return null; at[k] = small(a); skip(); } // {}^{\\circ} is a degree
  const s = i, inner = START.test(src.slice(i)) && decorated(src, i); let b;
  if (inner?.name) { b = inner; i = inner.end; } else { const m = /^(\\(?:mathrm|operatorname|mathbf|mathit)\{[A-Za-z]\w*\}|\\[A-Za-z]+|[A-Za-z])/.exec(src.slice(i)); b = m && letter(m[0]); if (src[i] === '{') b = letter(`{${arg()}}`); else if (m) i += m[0].length; }
  if (!b) throw new MathError(s >= src.length ? 'Write a letter after the small one on the left' : 'What stands small on the left needs a letter after it');
  const name = b.name + (at['^'] ? `_upleft${at['^'].name}` : '') + (at._ ? `_lowleft${at._.name}` : ''), tex = `{}${at._ ? `_{${at._.tex}}` : ''}${at['^'] ? `^{${at['^'].tex}}` : ''}${b.tex}`;
  LOOKS.set(name, tex); return from < i ? { name, tex, end: i } : null;
}

function tokenize(src, unit = false) {
  src = uncolor(src);
  src = src.replace(/\\ll(?![a-zA-Z])/g, '<<').replace(/\\gg(?![a-zA-Z])/g, '>>').replace(/\\(?:left|mleft)\s*\\llbracket|⟦/g, '\\llbracket ').replace(/\\(?:right|mright)\s*\\rrbracket|⟧/g, '\\rrbracket ');
  const toks = []; let i = 0, space = false;
  const push = (t, v) => { toks.push({ t, v, sp: space }); space = false; };
  const group = () => { // raw {...} contents
    while (src[i] === ' ') i++;
    if (src[i] !== '{') return src[i++] || '';
    let d = 0, s = i + 1;
    for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}' && --d === 0) return src.slice(s, i++); }
    throw new MathError('Unbalanced braces');
  };
  while (i < src.length) {
    const c = src[i];
    if (src.startsWith('@@', i)) { i += 2; push('s', '@@'); continue; }
    if (/\s/.test(c) || c === '~') { i++; continue; }
    let m;
    if (!unit && (c === '{' || c === '\\')) { const d = decorated(src, i); if (d) { if (d.name) { i = d.end; push('id', d.name); toks.at(-1).look = true; } else { src = d.instead + src.slice(d.end); i = 0; } continue; } }
    if (src.startsWith('..', i)) { i += 2; while (src[i] === '.') i++; push('s', '..'); continue; }
    if (!/[_^]/.test(toks.at(-1)?.t === 's' ? toks.at(-1).v : '') && (m = /^(\d+(?:\.\d+)?|\.\d+)(?:e|E|\\exponentialE ?)([-+]?)(\d+)(?![\d.]*\s*[\^A-Za-z_(\\])/.exec(src.slice(i)))) { i += m[0].length; push('n', `${m[1]}e${m[2]}${m[3]}`); continue; }
    if ((m = /[_^]/.test(toks.at(-1)?.t === 's' ? toks.at(-1).v : '') && /^\d(?=\.)/.exec(src.slice(i)) || /^(\d+(\.(?!\.)\d*)?|\.\d+)/.exec(src.slice(i)))) {
      i += m[0].length;
      // group MathLive-style thousands separators: 1{,}000 / 0{,}5 is a decimal comma
      push('n', m[0]); continue;
    }
    if ((m = /^[A-Za-z](?:[A-Za-z0-9]|\\_)*/.exec(src.slice(i)))) { i += m[0].length; push('id', m[0].replace(/\\_/g, '_')); continue; } // \_ joins, _ is an index
    if (c === '\\') {
      m = /^\\([A-Za-z]+|.)/s.exec(src.slice(i));
      if (!m) throw new MathError('Stray backslash');
      let v = m[0]; i += v.length;
      if (SPACES.has(v)) { space = true; continue; }
      if (/^\\(left|right|mleft|mright|bigl?|bigr?|Bigl?|Bigr?|biggl?|biggr?|Biggl?|Biggr?)$/.test(v)) {
        const side = /left|l$/.test(v) ? 'L' : 'R';
        while (src[i] === ' ') i++;
        m = /^(\\[A-Za-z]+|\\.|.)/s.exec(src.slice(i)); if (!m) throw new MathError('Missing bracket');
        i += m[0].length; let d = ALIAS[m[0]] || m[0];
        if (d === '‖') d = side === 'L' ? '‖(' : '‖)';
        else if (d === '|') d = side === 'L' ? '|(' : '|)';
        else if (d === '.') d = side === 'L' ? '.(' : '.)';
        push('s', d); continue;
      }
      if (/^\\(mathrm|operatorname|mathit|mathbf|mathsf|boldsymbol|mathnormal|mathtt|bm|mathbfit)$/.test(v)) {
        if (src[i] === '*') i++;
        const g = group().trim();
        if (g === 'd') push('s', 'D!');
        else if (g === 'e' && v === '\\mathrm') push('s', 'E!');
        else if (g === 'i' && v === '\\mathrm') push('s', 'I!');
        else if (/^[A-Za-z][A-Za-z0-9]*$/.test(g)) push('id', g);
        else if (/^[A-Za-z][\w\\]*$/.test(g)) push('id', g.replace(/\\_/g, '_'));
        else { const sub = tokenize(g); if (sub.length) sub[0].sp = space; space = false; toks.push(...sub); }
        continue;
      }
      if (/^\\(text|textrm|textit|textbf|mbox)$/.test(v)) { push('str', group()); continue; }
      if (v === '\\mathbb') { const g = group(); push('raw', { R: 'S.Reals', C: 'S.Complexes', Z: 'S.Integers', N: 'S.Naturals', Q: 'S.Rationals' }[g] || g); continue; }
      if (v === '\\llbracket') { const end = src.indexOf('\\rrbracket', i); if (end < 0) throw new MathError('Missing “⟧”'); push('unit', unitText(tokenize(src.slice(i, end), true))); i = end + 10; continue; }
      if (v === '\\placeholder') { if (src[i] === '[') while (src[i++] !== ']'); group(); throw new MathError('Fill in the empty box'); }
      if (v === '\\begin' || v === '\\end') { const g = group(); if (v === '\\begin' && g === 'array') group(); push(v.slice(1), g); continue; }
      if (v === '\\exponentialE' || v === '\\imaginaryI' || v === '\\imaginaryJ') { push('id', v === '\\exponentialE' ? 'e' : 'I'); continue; }
      if (v === '\\middle') { const m = /^\s*(\{\s*(\\vert|\\mid|\|)\s*\}|\\vert|\\mid|\|)/.exec(src.slice(i)); if (m) { i += m[0].length; push('s', '|'); } continue; }
      if (v === '\\~') { push('s', '\\neg'); continue; }
      v = ALIAS[v] || v;
      push('s', v); continue;
    }
    if (c === '"') { // a string, as in print("n is", n)
      const end = src.indexOf('"', i + 1); if (end < 0) throw new MathError('Missing “"” at the end of the text');
      push('str', src.slice(i + 1, end).replace(/\\exponentialE ?/g, 'e').replace(/\\imaginaryI ?/g, 'I').replace(/\\(?:operatorname|mathrm)\{([^}]*)\}/g, '$1').replace(/\\[:;, !]|~/g, ' ').replace(/\\([A-Za-z]+) ?/g, '$1').replace(/\\_/g, '_').replace(/[{}]/g, '')); i = end + 1; continue;
    }
    if (src.startsWith(':=', i)) { i += 2; push('s', ':='); continue; }
    const pair = { '<=': '\\le', '>=': '\\ge', '!=': '\\ne', '->': '\\to', '==': '==' }[src.slice(i, i + 2)];
    if (pair) { i += 2; push('s', pair); continue; }
    if (src.startsWith('**', i)) { i += 2; push('s', '^'); continue; }
    if (src.startsWith('{,}', i)) { i += 3; const p = toks[toks.length - 1]; if (p?.t === 'n' && (m = /^\d+/.exec(src.slice(i)))) { i += m[0].length; p.v += '.' + m[0]; } else push('s', ','); continue; }
    i += 1; push('s', ALIAS[c] || c);
  }
  for (let k = 0, depth = 0, value = true; k < toks.length; k++) { // <x, y>=<1, 2>: the end of a vector and an equals sign
    const { t, v } = toks[k]; if (t !== 's') { value = false; continue; }
    if (v === '<' || v === '\\lt') { if (value) depth++; value = true; continue; }
    if (depth && ['\\ge', '\\geq'].includes(v)) toks.splice(k, 1, { t: 's', v: '>' }, { t: 's', v: '=' });
    if (depth && v === ';' && toks.slice(k).some(t => ['>', '\\gt', '\\ge', '\\geq'].includes(t.v))) { toks[k].row = true; value = true; continue; } // <1, 2; 3, 4>
    if (depth && ['>', '\\gt'].includes(toks[k].v)) { depth--; value = false; continue; }
    value = !/^([)\]}!']|\\}|\|\)|\|)$/.test(v) && !GREEK.has(v.slice(1)) || depth > 0 && v === '|';
  }
  // Inside an integral, "xdx" is x·dx.
  let open = 0;
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (t.t === 's' && /^\\(i*int|oint)$/.test(t.v)) open += t.v === '\\iint' ? 2 : t.v === '\\iiint' ? 3 : 1;
    else if (t.v === 'D!') { if (open) open--; }
    else if (open && t.t === 'id' && !t.look) {
      let m = /^(.*?)d([A-Za-z]\d*)$/.exec(t.v);
      const isWord = SYMPY.has(t.v) || t.v in FN;
      if (m && !isWord) {
        const r = [{ t: 's', v: 'D!' }, { t: 'id', v: m[2] }];
        if (m[1]) r.unshift({ t: 'id', v: m[1], sp: t.sp });
        toks.splice(k, 1, ...r); k += r.length - 1; open--;
      } else if (/d$/.test(t.v) && GREEK.has(toks[k + 1]?.v?.slice?.(1))) {
        const r = [{ t: 's', v: 'D!' }]; if (t.v.length > 1) r.unshift({ t: 'id', v: t.v.slice(0, -1), sp: t.sp });
        toks.splice(k, 1, ...r); k += r.length - 1; open--;
      }
    }
  }
  return toks;
}

// Expression fragments: s = source, p = precedence, int = value is a Python int literal expression
const ATOM = 6, POW = 5, NEG = 4, MUL = 3, ADD = 2, LOW = 1;
const E = (s, p = ATOM, extra) => ({ s, p, ...extra });
const wrap = (e, min) => (e.p < min ? `(${e.s})` : e.s);
const parts = e => e.parts || [[e.s, 1]]; // what a product was made of, to show which units cancel
const factorsOf = e => e.parts?.length > 1 ? e.parts.map(([s, k]) => k > 0 ? s : `(${s}, -1)`) : null;
const div = (a, b) => b.matrix ? a.s === '1' ? pow(b, E('-1', NEG)) : mul(a, pow(b, E('-1', NEG))) : a.int && b.int ? E(`Rational(${a.s}, ${b.s})`, ATOM, { parts: [[a.s, 1], [b.s, -1]] }) : E(`${wrap(a, MUL)}/${wrap(b, NEG)}`, MUL, { matrix: a.matrix, parts: [...parts(a), ...parts(b).map(([s, k]) => [s, -k])] });
const pair = a => a.items && a.s[0] === '(' ? E(`Matrix([[${a.s.slice(1, -1)}]])`, ATOM, { matrix: true }) : null; // (a, b) ex: two values along x, so a matrix with a column for each
const mul = (a, b) => a.axis && pair(b) ? mul(E(a.s, ATOM, { matrix: true }), pair(b)) : b.axis && pair(a) ? mul(E(b.s, ATOM, { matrix: true }), pair(a)) : E(`${wrap(a, MUL)}*${wrap(b, NEG)}`, MUL, { parts: [...parts(a), ...parts(b)], int: a.int && b.int, matrix: a.matrix || b.matrix, col: a.col && !b.matrix || !a.matrix && b.col || a.matrix && b.col });
const pow = (a, b) => {
  if (a.e) return E(`exp(${b.s})`);
  if (a.int && b.int) return b.lit ? E(`${wrap(a, ATOM)}**${b.s}`, POW, { int: true }) : E(`Integer(${a.s})**${wrap(b, NEG)}`, POW);
  return E(`${wrap(a, ATOM)}**${wrap(b, NEG)}`, POW, { matrix: a.matrix });
};

class Parser {
  constructor(toks, ctx, implicit, symbols, info) {
    Object.assign(this, { toks, ctx, implicit, symbols, info, i: 0, bars: 0 });
  }
  sub(toks) { return new Parser(toks, this.ctx, this.implicit, this.symbols, this.info); }
  peek(o = 0) { return this.toks[this.i + o]; }
  is(v, o = 0) { const t = this.toks[this.i + o]; return t && t.t === 's' && t.v === v; }
  eat(v) { if (this.is(v)) { this.i++; return true; } return false; }
  need(v, what) { if (!this.eat(v)) throw new MathError(what || `Expected “${v.replace(/^\\/, '')}”`); }
  end() { return this.i >= this.toks.length; }

  // ---- names
  name(raw, applied = false) {
    const { ctx } = this;
    if (ctx.defined.has(raw)) return ctx.defined.get(raw);
    if (applied) { return WORD_FN[raw] || raw; }
    if (raw in CONSTANTS) return CONSTANTS[raw];
    if (BASIS.test(raw)) { this.info.basis = true; return ctx.defined.get(raw.replace('_', '')) || raw.replace('_', ''); }
    const py = safeName(raw);
    if (/^[A-Z]\w+$/.test(raw) && SYMPY.has(raw)) return raw; // classes and sets such as Reals
    this.symbols.set(py, lookOfName(raw) || raw);
    return py;
  }
  // The variable after d in dx, or below sum/lim
  variable() {
    const t = this.peek();
    if (t?.t === 'id') { this.i++; return this.name(t.v + this.subscriptName()); }
    if (t?.t === 's' && GREEK.has(t.v.slice(1))) { this.i++; return this.name(t.v.slice(1) + this.subscriptName()); }
    throw new MathError('Expected a variable name');
  }
  subscriptName() {
    if (!this.is('_')) return '';
    const save = this.i; this.i++;
    const g = this.groupTokens();
    if (g.length && g.every(t => t.t === 'id' || t.t === 'n' && /^\d+$/.test(t.v) || t.t === 's' && GREEK.has(t.v.slice(1)))) return '_' + g.map(t => t.t === 's' ? t.v.slice(1) : t.v).join('');
    // m_{1,2} is a name of its own, unless m is something that has entries
    const of = this.toks[save - 1], base = of?.t === 's' ? of.v.slice(1) : of?.v;
    if (g.length > 2 && g.length % 2 && g.every((t, k) => k % 2 ? t.v === ',' : t.t === 'n' && /^\d+$/.test(t.v)) && !(this.ctx.defined.has(base) && !this.ctx.syms.has(base))) return '_' + g.filter((_, k) => k % 2 === 0).map(t => t.v).join('_');
    this.i = save; return '';
  }
  // Tokens of the next {...} group or the single next token
  groupTokens() {
    if (!this.is('{')) {
      const t = this.toks[this.i];
      if (!t) throw new MathError('Something is missing at the end');
      // x^23 is x^2 followed by 3 in LaTeX
      if ((t.t === 'n' || t.t === 'id') && t.v.length > 1 && !t.look) {
        this.toks.splice(this.i, 1, { ...t, v: t.v[0] }, { t: /\d/.test(t.v[1]) ? 'n' : 'id', v: t.v.slice(1) });
      }
      this.i++;
      return [this.toks[this.i - 1]];
    }
    let d = 0; const s = this.i + 1;
    for (; this.i < this.toks.length; this.i++) {
      if (this.is('{')) d++; else if (this.is('}') && --d === 0) return this.toks.slice(s, this.i++);
    }
    throw new MathError('Unbalanced braces');
  }
  group(parse = p => p.expr()) {
    const g = this.groupTokens();
    if (!g.length) throw new MathError('Fill in the empty box');
    return this.sub(g).all(parse);
  }
  all(parse) {
    const r = parse(this);
    if (!this.end()) {
      const v = String(this.peek().v);
      throw new MathError(`Didn’t expect “${v.replace(/^\\/, '').replace(/^\|\)$/, '|')}” here`);
    }
    return r;
  }

  // ---- grammar
  list() { // comma separated; a tuple when more than one
    const a = [this.expr()];
    while (this.eat(',')) a.push(this.expr());
    return a.length === 1 ? a[0] : E(`(${a.map(x => x.s).join(', ')})`);
  }
  expr() {
    let left = this.or();
    if (this.eat('\\implies') || this.said('implies') || this.is('=') && this.is('>', 1) && (this.i += 2)) left = E(`Implies(${left.s}, ${this.or().s})`);
    while (this.eat('\\iff') || this.said('iff') || this.is('\\le') && this.is('>', 1) && (this.i += 2)) { let b = this.or(); if (this.eat('\\implies') || this.said('implies')) b = E(`Implies(${b.s}, ${this.or().s})`); left = E(`Equivalent(${left.s}, ${b.s})`); }
    return left;
  }
  said(w) { return !this.ctx.defined.has(w) && !this.is('(', 1) && this.word(w); }
  or() {
    let a = this.and();
    while (this.word('or')) { const b = this.and(); a = this.py ? E(`${a.s} or ${b.s}`, 0) : E(`Or(${a.s}, ${b.s})`); }
    for (;;) {
      if (this.eat('\\lor') || this.eat('\\vee')) a = E(`Or(${a.s}, ${this.and().s})`);
      else if (this.said('xor')) a = E(`Xor(${a.s}, ${this.and().s})`); else if (this.said('nor')) a = E(`Nor(${a.s}, ${this.and().s})`);
      else break;
    }
    return a;
  }
  and() {
    let a = this.not();
    while (this.word('and')) { const b = this.not(); a = this.py ? E(`${wrap(a, .5)} and ${wrap(b, .5)}`, .5) : E(`And(${a.s}, ${b.s})`); }
    while (this.eat('\\land') || this.eat('\\wedge')) a = E(`And(${a.s}, ${this.not().s})`);
    while (this.said('nand')) a = E(`Nand(${a.s}, ${this.not().s})`);
    return a;
  }
  word(w) { if (this.peek()?.t === 'id' && this.peek().v === w) { this.i++; return true; } return false; }
  not() { if (!this.word('not')) return this.rel(); const a = this.not(); return this.py ? E(`not ${wrap(a, LOW)}`, .5) : E(`Not(${a.s})`); }
  // A union B, A intersect B, A minus B
  setOp() {
    let a = this.sum();
    for (;;) {
      const f = this.eat('\\cup') || this.said('union') ? 'union' : this.eat('\\cap') || this.said('intersect') || this.said('intersection') ? 'intersection' : this.eat('\\setminus') || this.said('minus') ? 'set_minus' : null;
      if (!f) return a;
      a = E(`${f}(${a.s}, ${this.sum().s})`, ATOM, { sort: 'set', indexable: true });
    }
  }
  rel() {
    const parts = [this.setOp()], ops = [], arrow = () => this.is('=') && this.is('>', 1) || this.is('\\le') && this.is('>', 1); // => and <=>
    while (this.peek()?.t === 's' && REL[this.peek().v] && !arrow()) { const ne = this.is('<') && this.is('>', 1); ops.push(ne ? 'Ne' : REL[this.peek().v]); this.i += ne ? 2 : 1; parts.push(this.setOp()); }
    if (!ops.length) {
      if (this.py && (this.eat('\\in') || this.word('in'))) return E(`${wrap(parts[0], ADD)} in ${wrap(this.sum(), ADD)}`, LOW);
      if (this.eat('\\in') || this.said('in')) { const x = parts[0], b = this.setOp(); return E(`${b.sort || b.items ? 'is_in' : 'Contains'}(${x.s}, ${b.s})`, ATOM, { member: [x.s, b.items ? `FiniteSet(*${b.s})` : b.s] }); }
      if (this.eat('\\subseteq') || this.said('subset')) return E(`is_subset(${parts[0].s}, ${this.setOp().s})`);
      return parts[0];
    }
    if (ops.length === 1 && ops[0] === 'Eq' && this.eat('..')) { const hi = this.sum(); return E(`(${parts[0].s}, ${parts[1].s}, ${hi.s})`, ATOM, { range: [parts[0], parts[1], hi] }); }
    const one = (a, op, b) => this.py && /^[EN]/.test(op) ? E(`${wrap(a, ADD)} ${op === 'Eq' ? '==' : '!='} ${wrap(b, ADD)}`, LOW) : /^[EN]/.test(op) ? E(`${op}(${a.s}, ${b.s})`, ATOM, { eq: op === 'Eq' && [a, b] })
      : a.int && b.int ? E(`${op === '<' ? 'Lt' : op === '>' ? 'Gt' : op === '<=' ? 'Le' : 'Ge'}(${a.s}, ${b.s})`) : E(`${wrap(a, ADD)} ${op} ${wrap(b, ADD)}`, LOW);
    const rels = ops.map((op, k) => one(parts[k], op, parts[k + 1]));
    return rels.length === 1 ? rels[0] : E(`And(${rels.map(r => r.s).join(', ')})`);
  }
  sum() {
    let a;
    if (this.eat('-')) { const t = this.term(); a = E(`-${wrap(t, MUL)}`, t.p <= MUL ? MUL : NEG, { int: t.int, matrix: t.matrix, col: t.col }); }
    else { this.eat('+'); a = this.term(); }
    for (;;) {
      if (this.eat('+')) { const b = this.term(); a = E(`${a.s} + ${wrap(b, MUL)}`, ADD, { int: a.int && b.int, matrix: a.matrix || b.matrix, col: a.col && b.col }); }
      else if (this.eat('-')) { const b = this.term(); a = E(`${a.s} - ${wrap(b, MUL)}`, ADD, { int: a.int && b.int, matrix: a.matrix || b.matrix, col: a.col && b.col }); }
      else return a;
    }
  }
  startsAtom(o = 0) {
    const t = this.peek(o);
    if (!t) return false;
    if (t.t === 'id' && WORDS.has(t.v) && !(NEW_WORDS.has(t.v) && (this.ctx.defined.has(t.v) || this.is('(', o + 1)))) return false;
    if (t.t !== 's') return t.t !== 'end';
    if (o && (t.v === '<' || t.v === '\\lt' || t.v === '-')) return true; // after a dot
    if (t.v === '|') return !this.bars;
    if (t.v === '‖') return !this.norms;
    if (['‖(', '\\langle', '(', '[', '{', '\\{', '|(', '.(', 'I!', 'E!', '\\frac', '\\sqrt', '\\infty', '\\pi', '\\lfloor', '\\lceil', '\\lim', '\\sum', '\\prod', '\\binom', '\\dot', '\\ddot', '\\emptyset', '\\nabla', '\\neg', '\\hat', '\\bar', '\\vec', '\\tilde', '\\overline', '\\degree', '\\hbar', '\\ell'].includes(t.v)) return true;
    if (/^\\(i*int|oint)$/.test(t.v)) return true;
    const n = t.v.slice(1);
    return t.v[0] === '\\' && (GREEK.has(n) || n in FN);
  }
  // Two vectors or matrices. What the names stand for is known when they were made in the worksheet
  dot(a, b) { return a.col && b.col ? E(`${wrap(a, ATOM)}.dot(${b.s})`) : E(`matdot(${a.s}, ${b.s})`, ATOM, { matrix: true, indexable: true }); }
  cross(a, b) { return a.col && b.col ? E(`${wrap(a, ATOM)}.cross(${b.s})`, ATOM, { matrix: true, col: true, indexable: true }) : a.matrix && b.matrix ? E(`matcross(${a.s}, ${b.s})`, ATOM, { matrix: true, indexable: true }) : mul(a, b); }
  // |x|, the length |v| of a vector, and |A| for the determinant of a matrix
  bar(e) { return e.sort || e.items && /^[[{]/.test(e.s) ? E(`len(${e.s})`) : e.col ? E(`${wrap(e, ATOM)}.norm()`) : e.matrix ? E(`${wrap(e, ATOM)}.det()`) : E(`Abs(${e.s})`); }
  term() {
    let a = this.signed();
    for (;;) {
      if (this.eat('*')) { const b = this.signed(); a = a.col && b.col ? this.dot(a, b) : mul(a, b); }
      else if (this.eat('\\times')) a = this.cross(a, this.signed());
      else if (this.eat('\\bullet')) a = this.dot(a, this.signed());
      else if (this.eat('\\otimes')) a = E(`outer(${a.s}, ${this.signed().s})`, ATOM, { matrix: true, indexable: true });
      else if (this.is('.') && this.startsAtom(1)) { this.i++; a = this.dot(a, this.power()); }
      else if (this.eat('/')) a = div(a, this.signed());
      else if (this.eat('\\bmod') || this.peek()?.v === 'mod' && this.peek().t === 'id' && !this.ctx.defined.has('mod') && this.peek(1) && this.startsAtom(1) && ++this.i) a = E(`Mod(${a.s}, ${this.signed().s})`);
      else if (this.startsAtom() || this.vectorAhead(a)) a = mul(a, this.power());
      else return a;
    }
  }
  // 1/3 <1, 2>: a number and then a vector, not a comparison
  vectorAhead(a) {
    if (!this.is('<') || !/^(\d+|Rational\(\d+, \d+\)|(\d+\/)?sqrt\(\d+\)|1\/sqrt\(\d+\))$/.test(a.s)) return false;
    let d = 0, comma = false; for (let k = 0; k < this.i; k++) { const v = this.toks[k].v; if (this.toks[k].t === 's') d += /^(\(|\[|\\?\{)$/.test(v) ? 1 : /^(\)|\]|\\?\})$/.test(v) ? -1 : 0; }
    if (d > 0) return false;
    for (let k = this.i + 1; k < this.toks.length; k++) { const { t, v } = this.toks[k]; if (t !== 's') continue; if (/^(\(|\[|\\?\{)$/.test(v)) d++; else if (/^(\)|\]|\\?\})$/.test(v)) d--; else if (!d && v === ',') comma = true; else if (!d && v === '>') return comma; }
    return false;
  }
  signed() {
    if (this.eat('-')) { const t = this.signed(); return E(`-${wrap(t, NEG)}`, NEG, { int: t.int, matrix: t.matrix, col: t.col }); }
    if (this.eat('+')) return this.signed();
    return this.power();
  }
  power() {
    let a = this.postfix(this.atom());
    while (this.is('^')) {
      this.i++;
      const save = this.i, g = this.groupTokens();
      if (g.length === 1 && (['\\top', '\\intercal'].includes(g[0].v) || g[0].v === 'T' && (a.matrix || a.items || !a.int && !a.e && !this.ctx.defined.has('T') && !this.symbols.has('T')))) a = this.matrixCall('transpose', [a.s], [a]);
      else if (g.length === 1 && ['*', '\\dagger', 'H'].includes(g[0].v) && (g[0].v !== 'H' || a.matrix)) a = g[0].v !== '*' || a.matrix ? this.matrixCall('adjoint', [a.s], [a]) : E(`conjugate(${a.s})`);
      else if (g.length === 1 && ['\\circ', '\\degree'].includes(g[0].v)) a = mul(a, E('pi/180', MUL));
      else { this.i = save; a = pow(a, this.group()); }
      a = this.postfix(a);
    }
    return a;
  }
  // Is .name a part of a, such as A.T, rather than a product with something called name?
  belongs(a) {
    const name = this.peek(1).v, table = this.ctx.tables.has(/^\w+/.exec(a.s)?.[0]); if (table) return true;
    if (this.ctx.defined.has(name) || this.ctx.params?.has(name) || METHOD_OR_PRODUCT.has(name) && this.is('(', 2) && !this.is(')', 3)) return false;
    if ((SYMPY.has(name) || name in WORD_FN || name in MATRIX_FN) && this.is('(', 2) && !this.is(')', 3) && !OWN_METHOD.has(name)) return false;
    return !this.is("'", 2) && !(this.is('^', 2) && this.is('{', 3) && this.is('\\prime', 4)) && (name.length > 1 || name === 'T' || name === 'H');
  }
  postfix(a) {
    for (;;) {
      if ((this.is('\\%') || this.is('%')) && !/^(n|str)$/.test(this.peek(1)?.t) && !this.is('(', 1)) { this.i++; a = div(a, E('100', ATOM, { int: true, lit: true })); } // 20% of a number
      else if (this.is('!')) { this.i++; a = this.eat('!') ? E(`factorial2(${a.s})`) : E(`factorial(${a.s})`); }
      else if (a.indexable && this.is('[') && !this.peek().sp) a = E(`${a.s}[${this.args(']').join(', ')}]`, ATOM, { indexable: true });
      else if (this.is('\\degree')) { this.i++; a = mul(a, E('pi/180', MUL)); }
      else if (a.indexable && this.is('.') && this.peek(1)?.t === 'id' && !this.peek().sp && !this.peek(1).sp && this.belongs(a)) {
        const attr = this.peek(1).v; this.i += 2;
        let s = `${a.s}.${attr}${this.subscriptName()}`;
        if (this.is('(')) s += `(${this.args(')').join(', ')})`;
        a = E(s, ATOM, { indexable: true });
      } else return a;
    }
  }
  // Bracketed arguments, starting at the opening bracket
  args(close, callee) {
    this.i++;
    const out = [];
    this.lastArgs = [];
    if (this.eat(close)) return out;
    const bars = this.bars, py = this.py; this.bars = 0; this.py = false; // in solve(x^2 = 4, x) the = is an equation
    const nodes = [];
    do {
      const t = this.peek(), save = this.i;
      if (t?.t === 'str') { this.i++; out.push(JSON.stringify(t.v)); nodes.push(null); continue; }
      if (t?.t === 'id' && callee) {
        this.i++; const kw = t.v + this.subscriptName();
        if (callee === 'plot' && PLOT_OPTIONS.has(kw) && this.eat('=')) { out.push(`${kw}=${this.option()}`); nodes.push(null); continue; }
        if (KWARGS.has(kw) && (kw !== 'n' || WITH_N.has(callee)) && this.eat('=')) { const s = this.peek(); if (s?.t === 'str') { this.i++; out.push(`${kw}=${JSON.stringify(s.v)}`); } else out.push(`${kw}=${this.or().s}`); nodes.push(null); continue; }
        this.i = save;
      }
      if (t?.t === 'id' && this.is('\\to', 1)) { // x -> x^2, a function without a name
        this.i += 2; const py = safeName(t.v), had = this.symbols.has(py), was = this.ctx; this.ctx = { ...was, defined: new Map(was.defined), params: new Set(was.params).add(t.v) }; this.ctx.defined.delete(t.v);
        const f = this.expr(); this.ctx = was; if (!had) this.symbols.delete(py); out.push(`lambda ${py}: ${f.s}`); nodes.push({ ...E(`(lambda ${py}: ${f.s})`), lambda: true }); continue;
      }
      if (close === ']' && this.eat(':')) { out.push(':' + (this.is(',') || this.is(close) ? '' : this.expr().s)); nodes.push(null); continue; }
      const e = this.expr(); let s = e.s;
      if (this.eat(':')) s += close === ']' ? ':' + (this.is(',') || this.is(close) ? '' : this.expr().s) : ': ' + this.expr().s;
      out.push(s); nodes.push(e);
    } while (this.eat(','));
    this.need(close, `Missing “${close.replace('\\', '')}”`);
    this.bars = bars; this.py = py; this.lastArgs = nodes;
    return out;
  }
  primes() {
    let n = 0;
    for (;;) {
      if (this.eat("'") || this.eat('\\prime')) n++;
      else if (this.is('^')) {
        const save = this.i; this.i++;
        const g = this.is('{') || this.is('\\prime') || this.is('\\doubleprime') ? this.groupTokens() : [];
        if (g.length && g.every(t => ['\\prime', '\\doubleprime', "'"].includes(t.v))) g.forEach(t => { n += t.v === '\\doubleprime' ? 2 : 1; });
        else { this.i = save; return n; }
      } else return n;
    }
  }
  // Is "name(" a function call rather than a product?
  isCall(raw) {
    if (!this.is('(')) return false;
    if (this.ctx.defined.has(raw)) return this.ctx.funcs.has(this.ctx.defined.get(raw));
    if (raw === 'N') { // N(sqrt(2)) and N(x, 5) work out a number, N(K - N) is a product
      let d = 0, k = 0, letters = false, comma = false; for (; this.peek(k); k++) { const { t, v } = this.peek(k); if (t === 's' && ['(', '[', '{'].includes(v)) d++; else if (t === 's' && [')', ']', '}'].includes(v)) { if (!--d) break; } else if (v === ',' && d === 1) comma = true; else if (t === 'id' && !(v in CONSTANTS) && !this.ctx.defined.has(v) && !(this.is('(', k + 1) && v.length > 1)) letters = true; else if (t === 's' && GREEK.has(v.slice(1)) && v !== '\\pi') letters = true; }
      return k > 1 && (comma || !letters);
    }
    if (raw in CONSTANTS) return false;
    if (this.startValue()) return true;
    if (this.info.argOf.has(raw)) return true; // y(n) elsewhere in the line makes y(n+1) a call too
    if (this.peek().sp && !(raw.length > 2 && !GREEK.has(raw) && (SYMPY.has(raw) || raw in WORD_FN || raw in MATRIX_FN || OTHER_FN.has(raw)))) return false;
    if (/^[fgh]$/i.test(raw) || /^[A-Za-z]{2}\w*$/.test(raw) || raw.includes('_')) return true;
    // y(x), y(0), u(x,t) are applications; x(x+1) is a product
    let k = 1, atoms = true;
    while (this.peek(k) && !this.is(')', k)) {
      const t = this.peek(k);
      if (k % 2 === 1 ? !(t.t === 'id' && t.v !== raw || t.t === 'n' || t.t === 's' && (t.v === '\\pi' || GREEK.has(t.v.slice(1)))) : t.v !== ',') atoms = false;
      k++;
    }
    return atoms && k > 1;
  }
  unknownFn(raw) {
    if (this.ctx.defined.has(raw) || raw === 'N') return null; // N(expr, digits) is SymPy's
    if (raw.length > 1 && !/^[A-Za-z]_?\d*$/.test(raw) && !GREEK.has(raw)) return null;
    if (raw === 'gamma' || raw === 'zeta' || raw === 'beta' || raw === 'Gamma') return null;
    return `Function('${raw}')`;
  }
  identifier(raw) {
    if (PACKAGES.has(raw) && !this.ctx.defined.has(raw) && this.is('[')) { // plots[animate3d](…): only the last name matters
      const names = []; while (this.eat('[')) { const t = this.peek(); if (t?.t !== 'id') throw new MathError('Expected a name'); names.push(t.v); this.i++; this.need(']'); }
      return this.identifier(names.at(-1));
    }
    if (raw === 'Pi' && !this.ctx.defined.has(raw) && this.toks[this.i - 1]?.t === 'id') return E('pi');
    if ((raw === 'Vector' || raw === 'Matrix') && !this.ctx.defined.has(raw)) { const m = this.maker(raw); if (m) return m; }
    if (raw === 'D' && !this.ctx.defined.has(raw) && this.is('(') && this.peek(1)?.t === 'id' && this.is(')', 2)) { const f = this.peek(1).v; this.i += 3; return this.derivative(f, 1); } // D(x)(t)
    if (raw === 'S' && !this.ctx.defined.has(raw) && this.is('.') && /^[A-Z][a-z]\w+$/.test(this.peek(1)?.v)) { this.i += 2; return E(`S.${this.toks[this.i - 1].v}`, ATOM, { sort: 'set', indexable: true }); }
    raw += this.subscriptName();
    // T_{1,2} indexes; so does T_{i} for something known to be a table or matrix
    if (this.is('_')) {
      this.i++; const g = this.groupTokens();
      const inner = this.sub([{ t: 's', v: '[' }, ...g, { t: 's', v: ']' }]).args(']');
      return E(`${this.name(raw)}[${inner.join(', ')}]`, ATOM, { indexable: true });
    }
    const base = /^(.+?)_(\w+)$/.exec(raw);
    if (base && !lookOfName(raw) && !this.ctx.defined.has(raw) && this.ctx.defined.has(base[1])) {
      const py = this.ctx.defined.get(base[1]);
      if (this.ctx.tables.has(py) || this.ctx.matrices.has(py)) return E(`${py}[${/^\d+$/.test(base[2]) ? base[2] : this.name(base[2])}]`, ATOM, { indexable: true });
    }
    const n = this.primes() || this.raisedOrder(raw);
    if (n) return this.derivative(raw, n);
    if (this.implicit.has(raw) && !this.is('(')) return E(`Function('${raw}')(${this.name(this.implicit.get(raw))})`);
    if ((raw === 'P' || raw === 'E') && this.is('(') && !this.ctx.defined.has(raw)) { // P(X > 1) and E(X) of a random variable
      let d = 0, relation = false, random = false;
      for (let k = 0; this.peek(k); k++) { const { t, v } = this.peek(k); if (v === '(') d++; else if (v === ')') { if (!--d) break; } else if (t === 's' && REL[v]) relation = true; else if (t === 'id' && this.ctx.sorts?.get(this.ctx.defined.get(v)) === 'random') random = true; }
      if (raw === 'P' ? relation : random) { const [a] = this.args(')'); return E(`${raw === 'P' ? 'probability' : 'mean'}(${a})`, ATOM, { indexable: true }); }
    }
    if (this.isCall(raw)) return this.call(raw);
    const s = this.name(raw), axis = BASIS.test(raw) && /^e[xyz]$/.test(s) && !this.ctx.defined.has(s) && !this.ctx.defined.has(raw);
    if (axis) return E(s, ATOM, { matrix: true, col: true, axis: true, indexable: true });
    return E(s, ATOM, { indexable: true, e: s === 'E' && raw === 'e', name: raw, matrix: this.ctx.defined.has(raw) && this.ctx.matrices.has(s), col: this.ctx.defined.has(raw) && this.ctx.columns.has(s), sort: this.ctx.defined.has(raw) ? this.ctx.sorts?.get(s) : undefined, unset: !this.ctx.defined.has(raw) });
  }
  // Vector([1, 2]), Vector[row](2, [1, 2]), Matrix(2, 2, [[1, 2], [3, 4]]): the sizes are clear from the entries
  maker(raw) {
    const save = this.i; let row = false;
    if (raw === 'Vector' && this.eat('[')) { const t = this.peek(); this.i++; if (!this.eat(']') || !['row', 'column'].includes(t?.v)) { this.i = save; return null; } row = t.v === 'row'; }
    if (!this.is('(')) { this.i = save; return null; }
    const args = this.args(')'), nodes = this.lastArgs, last = nodes.at(-1);
    if (raw === 'Vector') {
      const inside = last?.items ? args.at(-1) : nodes.length === 1 && !last?.int ? args[0] : `[0]*${args[0]}`;
      return E(row ? `Matrix([${inside}])` : `Matrix(${inside})`, ATOM, { matrix: true, indexable: true, col: !row });
    }
    const whole = args.length > 1 && last?.items && (last.items.every(x => x?.items) || args.length === 2 && nodes[0]?.items);
    return E(`Matrix(${whole ? args.at(-1) : args.join(', ')})`, ATOM, { matrix: true, indexable: true, col: whole || args.length === 1 ? !!last?.items && !last.items.some(x => x?.items) : false });
  }
  // The value of a plot option: a number, a range, a list, or a word such as red or constrained
  option() {
    const t = this.peek(), next = this.peek(1);
    if (t?.t === 'str') { this.i++; return JSON.stringify(t.v); }
    if (t?.t === 'id' && (!next || [',', ')', ']'].includes(next.v)) && !this.ctx.defined.has(t.v) && !(t.v in CONSTANTS)) { this.i++; return JSON.stringify(t.v); }
    if (this.eat('[')) { const out = []; do out.push(this.option()); while (this.eat(',')); this.need(']', 'Missing “]”'); return `[${out.join(', ')}]`; }
    const a = this.sum(); return this.eat('..') ? `(${a.s}, ${this.sum().s})` : a.s;
  }
  plotCall(raw) {
    this.need('('); const args = [], nodes = [], options = [];
    const bars = this.bars; this.bars = 0;
    if (!this.is(')')) do {
      const save = this.i, name = this.peek()?.t === 'id' ? this.toks[this.i++].v + this.subscriptName() : '';
      if ((PLOT_OPTIONS.has(name) || KWARGS.has(name)) && this.eat('=')) { options.push(`${name}=${this.option()}`); continue; }
      this.i = save; const e = this.sumOrRange(); args.push(this.listed(e)); nodes.push(e);
    } while (this.eat(','));
    this.need(')', 'Missing “)”'); this.bars = bars;
    if (!args.length) throw new MathError(`${raw} needs something to draw`);
    if (raw.startsWith('plot3d_parametric_')) { // x, y and z one by one, or as [x, y, z] or a vector
      const own = nodes.filter(n => !n.range).length, want = { line: 1, surface: 2, volume: 3 }[raw.slice(18)], ranges = nodes.length - own;
      if (own === 3 && nodes.slice(0, 3).every(n => !n.range && !n.items)) args.splice(0, 3, `[${args.slice(0, 3).join(', ')}]`);
      if (ranges !== want) throw new MathError(`${raw} needs ${['', 'one range, such as t=0..6', 'two ranges, such as u=0..1, v=0..2', 'three ranges, such as u=0..1, v=0..1, w=0..pi'][want]}`);
    }
    const letters = n => n.range?.slice(1).some(x => x && /[A-Za-z]/.test(x.s.replace(/\b(pi|E|sqrt|exp|log|Rational)\b/g, ''))); // y = 0..x
    const simple = !this.drawn && !nodes[0].s.startsWith('Eq(') && !(raw === 'plot3d' && nodes.slice(1).some(letters)) && !(raw === 'plot3d' && this.ctx.defined.has(nodes[0].app)) && !options.length && !nodes[0].items && !nodes[0].seq && !nodes[0].matrix && nodes.slice(1).every(n => n.range && !n.bare && !/\boo\b/.test(n.s)) && nodes.length === { plot: 2, plot3d: 3 }[raw];
    return E(`${simple ? raw : PLOTS[raw]}(${[...args, ...options].join(', ')})`);
  }
  sumOrRange() { const a = this.expr(); return this.eat('..') ? E(`(${a.s}, ${this.sum().s})`, ATOM, { range: [null, a], bare: true }) : a; }
  // {a, b} as a list: order matters, and matrices can't be in a Python set
  listed(e) { return e?.items && e.s[0] === '{' ? `[${e.items.map(x => this.listed(x)).join(', ')}]` : e.s; }
  // u_t = k u_xx is short for the derivatives of u(x, t), and u_x(0, t) is one at x = 0
  shortDerivatives() {
    let d = 0, end = this.i; for (; end < this.toks.length; end++) if (this.is('(', end - this.i)) d++; else if (this.is(')', end - this.i) && !--d) break;
    const all = this.toks.slice(this.i, end).flatMap(t => { const m = t.t === 'id' && !this.ctx.defined.has(t.v) && /^([a-z])_([a-z]{1,4})$/.exec(t.v); return m ? [{ ...t, v: m[1] }, { t: 's', v: '_' }, { t: 'id', v: m[2] }] : [t]; }), id = t => t?.t === 'id' ? t.v : null, is = (t, v) => t?.t !== 'str' && t?.v === v;
    const index = k => is(all[k + 1], '_') ? is(all[k + 2], '{') && id(all[k + 3]) && is(all[k + 4], '}') ? [all[k + 3].v, 5] : id(all[k + 2]) ? [all[k + 2].v, 3] : null : null;
    const letters = new Set(); let u = null, given = null;
    all.forEach((t, k) => { const x = id(t) && !this.ctx.defined.has(t.v) && index(k); if (x && /^[a-z]{1,4}$/.test(x[0]) && (!u || u === t.v)) { u = t.v; [...x[0]].forEach(v => letters.add(v)); } });
    const partial = t => is(t, '\\partial') || is(t, 'D!');
    all.forEach((t, k) => { if (is(t, '\\frac') && partial(all[k + 2])) { let n = 0, j = k + 1; for (; j < all.length; j++) if (is(all[j], '{')) n++; else if (is(all[j], '}') && !--n) break; if (!partial(all[j - 2]) && !is(all[j - 1], '}') && !/^[A-Za-z]$/.test(id(all[j - 1]) || '')) return; if (id(all[j - 1])?.length === 1 && !this.ctx.defined.has(all[j - 1].v)) u ||= all[j - 1].v; } }); // ∂u/∂t
    if (!u) return;
    all.forEach((t, k) => { if (partial(t) && id(all[k + 1])?.length === 1 && all[k + 1].v !== u) letters.add(all[k + 1].v); });
    all.forEach((t, k) => { if (id(t) === u && is(all[k + 1], '(') && id(all[k + 2]) && is(all[k + 3], ',') && id(all[k + 4]) && is(all[k + 5], ')') && [all[k + 2].v, all[k + 4].v].every(v => letters.has(v) || v === 't' || v === 'x')) given ||= [all[k + 2].v, all[k + 4].v]; });
    if (letters.size === 1) letters.add(letters.has('t') ? 'x' : 't');
    const vars = given || [...letters].sort((a, b) => (a === 't') - (b === 't') || (a < b ? -1 : 1)), whole = `${u}(${vars.join(',')})`, out = [];
    for (let k = 0; k < all.length; k++) {
      const x = id(all[k]) === u && index(k);
      if (!x) { if (id(all[k]) === u && !is(all[k + 1], '(') && !is(all[k + 1], '_')) out.push(...tokenize(whole)); else out.push(all[k]); continue; }
      k += x[1] - 1; let text = `\\operatorname{diff}(${whole},${[...x[0]].join(',')})`; const at = [];
      if (is(all[k + 1], '(')) { let n = 0, from = k + 2; for (k++; k < all.length; k++) { if (['(', '{', '['].includes(all[k].v)) n++; else if ([')', '}', ']'].includes(all[k].v)) n--; if (!n || n === 1 && is(all[k], ',')) { at.push(all.slice(from, k)); from = k + 1; } if (!n) break; } }
      out.push(...tokenize(text)); at.forEach((a, n) => { if (vars[n] && !(a.length === 1 && a[0].v === vars[n])) out.push(...tokenize(`.subs(${vars[n]},`), ...a, { t: 's', v: ')' }); });
    }
    this.toks = [...this.toks.slice(0, this.i), ...out, ...this.toks.slice(end)];
  }
  // y(0) in dsolve(…, y(0) = 1): a place where a value is given
  startValue() {
    if (!this.info.de || !['(', '[', '{', ',', '\\lbrack', '\\lbrace'].includes(this.toks[this.i - 2]?.v)) return false;
    let d = 0, k = 0; for (; this.peek(k); k++) if (this.is('(', k)) d++; else if (this.is(')', k) && !--d) break;
    return this.is('=', k + 1);
  }
  call(raw) {
    if (/^(n?dsolve|pdsolve|solve_pde|sdesolve|odeplot|phaseplot|phaseportrait|sdeplot)$/.test(raw) && !this.ctx.defined.has(raw)) {
      this.info.de = true;
      if (/pd/.test(raw) && this.is('(')) this.shortDerivatives();
      if (/^sde/.test(raw)) this.toks = this.toks.filter((t, k, all) => { for (let i = k; i > k - 3 && i > 0; i--) if (all[i].v === '(' && all[i + 1]?.v === 't' && all[i + 2]?.v === ')' && /^d?[A-Z]$|^d[a-z]$|^\d+$/.test(all[i - 1].v) && i >= this.i) return false; return true; }); // X(t) is X
    }
    if (Object.hasOwn(PLOTS, raw) && !this.ctx.defined.has(raw)) return this.plotCall(raw);
    if ((raw === 'lg' || raw === 'lb') && !this.ctx.defined.has(raw)) return this.func(raw);
    const units = ['Unit', 'convert', 'new_unit'].includes(raw) && !this.ctx.defined.has(raw);
    if (raw === 'Unit' && units) { // Unit(km/h) is typed ⟦km/h⟧
      let d = 0; const s = this.i + 1; for (; this.i < this.toks.length; this.i++) if (this.is('(')) d++; else if (this.is(')') && !--d) break;
      if (d) throw new MathError('Missing “)”'); const u = unitText(this.toks.slice(s, this.i++)); return E(`Unit('${u}')`, ATOM, { unit: u });
    }
    if (raw === 'piecewise' && !this.ctx.defined.has(raw)) return this.piecewise();
    if (raw === 'display' && !this.ctx.defined.has(raw)) { // several plots in one picture
      const save = this.i; this.drawn = true; const args = this.args(')', 'plot'), nodes = this.lastArgs; this.drawn = false;
      const all = nodes[0]?.items || nodes, texts = nodes[0]?.items ? nodes[0].items.map(n => n.s) : args, draws = (n, s) => this.ctx.pictures?.has(s) ? s : DRAWS.test(s) ? `lambda: ${s}` : null;
      if (all.some((n, k) => n && draws(n, texts[k]))) {
        const own = texts.map((s, k) => all[k] ? draws(all[k], s) : s); if (own.includes(null)) throw new MathError('display puts plots in one picture, as in display(plot(sin(x)), plot(cos(x)))');
        return E(`overlay(${[...own, ...(nodes[0]?.items ? args.slice(1) : [])].join(', ')})`);
      }
      this.i = save;
    }
    const known = units && new Set(this.symbols.keys());
    const start = this.startValue();
    let fn = this.unknownFn(raw) || (raw === 'Gamma' ? 'gamma' : this.name(raw, true));
    const args = this.args(')', raw), nodes = this.lastArgs;
    if (units) {
      const forget = () => [...this.symbols.keys()].forEach(k => known.has(k) || this.symbols.delete(k)), unit = n => n?.unit ? n.s : `Unit('${n?.s.replace(/\*\*/g, '^').replace(/(\w)_\b/g, '$1')}')`;
      if (raw === 'new_unit') { if (!nodes[0]?.unit && !nodes[0]?.name) throw new MathError('Write it as new_unit(Unit(name), size)'); const name = nodes[0].unit || nodes[0].name; if (!nodes[0].unit) this.symbols.delete(safeName(name)); args[0] = `'${name}'`; return E(`new_unit(${args.join(', ')})`); }
      if (raw === 'convert' && nodes[1]?.name && !this.ctx.defined.has(nodes[1].name)) {
        const way = nodes[1].name, x = args[0], make = { parfrac: () => `apart(${[x, ...args.slice(2)].join(', ')})`, degrees: () => `${wrap(nodes[0], MUL)}*180/pi`, radians: () => `${wrap(nodes[0], MUL)}*pi/180`, float: () => `N(${x})`, rational: () => `nsimplify(${x}, rational=True)`, fraction: () => `nsimplify(${x}, rational=True)`, binary: () => `bin(${x})`, octal: () => `oct(${x})`, hex: () => `hex(${x})`, factorial: () => `${wrap(nodes[0], ATOM)}.rewrite(factorial)`, exp: () => `${wrap(nodes[0], ATOM)}.rewrite(exp)`, trig: () => `${wrap(nodes[0], ATOM)}.rewrite(cos)`, ln: () => `${wrap(nodes[0], ATOM)}.rewrite(log)` }[way];
        if (make) { if (!known.has(safeName(way))) this.symbols.delete(safeName(way)); return E(make(), /^(degrees|radians)$/.test(way) ? MUL : ATOM); }
      }
      if (raw === 'convert' && ['polar', 'rectangular'].includes(nodes[1]?.name)) { forget(); return E(`${nodes[1].name}(${args[0]})`); }
      if (nodes[1]?.name === 'units') { forget(); if (args.length < 3) throw new MathError('Write it as convert(5, units, m, ft)'); return E(`convert(${[args[0], ...nodes.slice(2).map(unit)].join(', ')})`); } // the other way round
    }
    if (raw === 'cancel_units' && !this.ctx.defined.has(raw)) {
      if (nodes.length !== 1) throw new MathError('cancel_units needs one product between its brackets');
      const all = parts(nodes[0]); return E(`cancel_units(${all.map(([s, k]) => k > 0 ? s : `(${s}, -1)`).join(', ')})`, ATOM, { factors: all.length });
    }
    const over = nodes[0]; // simplify([a, b]) simplifies both
    if (!this.ctx.defined.has(raw) && EACH.has(fn) && over?.s && over.sort === 'list' && !(fn === 'subs' && over.eq)) {
      const one = this.applied(raw, fn, ['v', ...args.slice(1)], [E('v', ATOM, { indexable: true }), ...nodes.slice(1)]);
      return E(`[${one.s} for v in ${over.s}]`, ATOM, { sort: 'list', indexable: true });
    }
    return this.applied(raw, fn, args, nodes, start);
  }
  // piecewise(x < 0, -x, x >= 0, x) and piecewise(x < 0, -x, x)
  piecewise() {
    const args = this.args(')'), pairs = []; if (args.length < 2) throw new MathError('Write it as piecewise(x < 0, -x, x)');
    for (let k = 0; k + 1 < args.length; k += 2) pairs.push(`(${args[k + 1]}, ${args[k]})`);
    if (args.length % 2) pairs.push(`(${args.at(-1)}, True)`); return E(`Piecewise(${pairs.join(', ')})`);
  }
  applied(raw, fn, args, nodes, start) {
    if (!this.ctx.defined.has(raw)) {
      const sets = nodes.map(n => n?.items && n.s[0] === '{');
      if (['solve', 'nsolve', 'linsolve', 'nonlinsolve', 'dsolve', 'ndsolve', 'solve_pde', 'pdsolve', 'sdesolve', 'factor', 'expand', 'simplify'].includes(fn)) sets.forEach((is, k) => { if (is) args[k] = this.listed(nodes[k]); });
      const other = this.otherSyntax(raw, fn, args, nodes); if (other) return other;
      const special = fn in MATRIX_FN ? this.matrixCall(fn, args, nodes) : OTHER_FN.has(fn) ? this.otherCall(fn, args, nodes) : null;
      if (special) return special;
      // limit(f, x = 0) and series(f, x = 0, 5)
      if (fn === 'limit') { const side = nodes.findIndex(n => ['left', 'right'].includes(n?.name)); if (side > 0) { args[side] = nodes[side].name === 'left' ? "'-'" : "'+'"; this.symbols.delete(nodes[side].name); } }
      if (['maximum', 'minimum'].includes(fn) && nodes[1]?.range?.[0]) args.splice(1, 1, nodes[1].range[0].s, `Interval(${nodes[1].range[1].s}, ${nodes[1].range[2].s})`);
      if (fn === 'map' && args.length === 2) { const f = nodes[0]?.name ? this.name(nodes[0].name, true) : nodes[0]?.lambda ? nodes[0].s : args[0]; if (!this.ctx.defined.has(nodes[0]?.name)) this.symbols.delete(safeName(nodes[0]?.name || '')); return nodes[1]?.matrix ? E(`${wrap(nodes[1], ATOM)}.applyfunc(${f})`, ATOM, { matrix: true, col: nodes[1].col, indexable: true }) : E(`[${f}(v) for v in ${args[1]}]`, ATOM, { sort: 'list', indexable: true }); }
      if ((fn === 'limit' || fn === 'series') && nodes[1]?.eq) args.splice(1, 1, ...nodes[1].eq.map(e => e.s));
      if (fn === 'laplace_transform' && args.length === 3) args.push('noconds=True');
      if (['summation', 'Min', 'Max'].includes(fn) && args.length === 1 && (nodes[0]?.items || nodes[0]?.name || nodes[0]?.app)) { if (fn === 'summation') fn = 'sum'; else args[0] = `*${args[0]}`; }
      if (fn === 'product' && args.length === 1) fn = 'prod';
      if (fn === 'GramSchmidt' && nodes[0]?.items) args[0] = `[${nodes[0].items.map(e => this.asMatrix(e.s, e)).join(', ')}]`;
      if (fn === 'GramSchmidt' && nodes[0]?.matrix) args[0] = `[Matrix(v) for v in ${wrap(nodes[0], ATOM)}.tolist()]`;
      if (LISTS.has(fn)) return E(`list(${fn}(${args.join(', ')}))`, ATOM, { indexable: true });
    }
    if (this.ctx.defined.has(raw) && this.ctx.progs.has(fn)) nodes.forEach((n, k) => { if (n?.int) args[k] = `Integer(${args[k]})`; });
    if (fn === 'dsolve') { const d = this.dsolve(args, nodes); return E(d, ATOM, { sort: d[0] === '[' ? 'list' : undefined, indexable: true }); }
    if (fn === 'summation' && args.length === 2 && nodes[1]?.range?.[0] && !this.ctx.defined.has(raw)) return this.addUp('summation', nodes[0], ...nodes[1].range);
    if (fn === 'rewrite' && nodes[0]?.matrix) return E(`${wrap(nodes[0], ATOM)}.applyfunc(lambda v: v.rewrite(${args[1]}))`, ATOM, { matrix: true, indexable: true });
    if (fn.startsWith('Function(')) { const v = nodes[0]?.name; if (v && !start) this.info.argOf.set(raw, v); }
    const sort = this.ctx.defined.has(raw) ? undefined : /^(Normal|Binomial|Poisson|Geometric|Exponential|Uniform|StudentT|ChiSquared)$/.test(fn) ? 'random' : fn === 'solve' && !nodes[1]?.items && nodes.length > 1 || ['nroots', 'real_roots', 'basis_of', 'nullspace', 'columnspace'].includes(fn) ? 'list' : ['union', 'intersection', 'set_minus', 'FiniteSet', 'Union', 'Intersection', 'Interval', 'Complement', 'solveset'].includes(fn) ? 'set' : undefined;
    return E(`${fn}(${args.join(', ')})`, ATOM, { sort, indexable: true, app: raw, args: nodes, col: !this.ctx.defined.has(raw) && KEEPS_MATRIX.has(fn) && !!nodes[0]?.col, matrix: !this.ctx.defined.has(raw) && (GIVES_MATRIX.has(fn) || KEEPS_MATRIX.has(fn) && !!nodes[0]?.matrix) });
  }
  // A sum or product. Between two numbers it is written out when its terms come from a list or a function with steps
  addUp(fn, e, v, lo, hi) {
    const k = v.s ?? v, own = [...this.ctx.progs].some(f => new RegExp(`\\b${f}\\(`).test(e.s)) || new RegExp(`\\[[^\\]]*\\b${k}\\b[^\\]]*\\]`).test(e.s);
    if (own && lo.int && hi.int) { this.symbols.delete(k); return E(`${fn === 'summation' ? 'Add' : 'Mul'}(*[${e.s} for ${k} in map(Integer, range(${lo.s}, ${wrap(hi, ADD)} + 1))])`, ATOM, { indexable: true }); }
    if (fn === 'summation' && !hi.int && /\(-(\d+|Rational\([^)]*\)|\w+)\)\*\*|Integer\(-\d+\)\*\*/.test(e.s)) return E(`alternating_sum(${e.s}, (${k}, ${lo.s}, ${hi.s}))`);
    return E(`${fn}(${e.s}, (${k}, ${lo.s}, ${hi.s}))`);
  }
  // A word used as an option, such as normalized: drop it and the symbol it made
  flag(args, nodes, words) {
    const k = nodes.findIndex(n => n?.unset && words.includes(n.name)); if (k < 0) return false;
    this.symbols.delete(safeName(nodes[k].name)); args.splice(k, 1); nodes.splice(k, 1); return true;
  }
  otherSyntax(raw, fn, args, nodes) {
    if (['pdsolve', 'ndsolve', 'solve_pde', 'sdesolve'].includes(fn)) { // the unknown, as in u(x, t), is clear from the equation
      const own = args.filter((a, k) => !nodes[k]?.app && !(nodes[k]?.items?.length && nodes[k].items.every(x => x?.app)));
      return E(`${fn === 'pdsolve' ? 'solve_pde' : fn}(${own.join(', ')})`, ATOM, { indexable: true });
    }
    const point = n => n?.eq?.[0].items && n.eq[1].items ? n.eq.map(e => e.items.map(x => x.s)) : null; // [x, y] = [1, 1]
    const vars = () => ['x', 'y', 'z'].map(v => { this.symbols.set(v, v); return v; });
    if (fn === 'solve') {
      this.flag(args, nodes, ['explicit', 'useassumptions']); const real = this.flag(args, nodes, ['real']); let a = nodes[1];
      const zero = n => n?.eq && n.eq[0].matrix && n.eq[1].s === '0' ? n.eq[0].s : n?.s; // u x + v y = 0 with vectors
      if (nodes[0]?.eq) args[0] = zero(nodes[0]); else if (nodes[0]?.items?.some(n => n?.eq)) args[0] = `[${nodes[0].items.map(zero).join(', ')}]`;
      if (a?.range?.[0]) return E(`solveset(${args[0]}, ${a.range[0].s}, Interval(${a.range[1].s}, ${a.range[2].s}))`, ATOM, { sort: 'set', indexable: true }); // x = 0..2 pi
      if (nodes.length > 1 && a?.items?.length === 1) { args[1] = a.items[0].s; a = a.items[0]; }
      const of = args[0], signs = /[<>]|\b(Lt|Gt|Le|Ge)\(/.test(of);
      if (a?.name && !signs && (/\b(re|im|conjugate)\(/.test(of) || /\bAbs\(/.test(of) && (/\bI\b/.test(of) || /^[zw]/.test(a.name)))) return E(`solve_complex(${of}, ${args[1]})`, ATOM, { sort: 'list', indexable: true });
      if (real || /\bAbs\(/.test(of) && !signs && a) return E(`solve_real(${[of, ...args.slice(1)].join(', ')})`, ATOM, { sort: a?.items ? undefined : 'list', indexable: true });
      return null;
    }
    if (fn === 'rsolve') { // rsolve({y(n) = 2 y(n - 1) + 1, y(1) = 0}, y(n))
      const all = nodes[0]?.items || [nodes[0]], start = e => e?.eq?.[0].app && (e.eq[0].args[0]?.int || /^-?\d+$/.test(e.eq[0].args[0]?.s)), rule = all.filter(e => !start(e)); if (!all.some(e => e?.eq)) return null;
      if (rule.length !== 1) throw new MathError('Write it as rsolve([y(n) = 2y(n-1), y(0) = 1], y(n))');
      const given = all.filter(start).map(e => `${e.eq[0].s}: ${e.eq[1].s}`);
      return E(`rsolve(${rule[0].eq ? `${rule[0].eq[0].s} - ${wrap(rule[0].eq[1], MUL)}` : rule[0].s}, ${args[1] ?? rule[0].eq?.[0].s}${given.length ? `, {${given.join(', ')}}` : args[2] ? `, ${args[2]}` : ''})`);
    }
    if (fn === 'factor' && (['real', 'complex'].includes(nodes[1]?.name) || args[1] === 'I')) { const f = nodes[1].name; this.symbols.delete(f); return E(`factor_over(${args[0]}, '${f === 'real' ? 'real' : 'complex'}')`); }
    if (fn === 'linear_eq_to_matrix' && nodes[0]?.items) return null;
    if (['row_operation', 'submatrix', 'vec'].includes(fn)) args[0] = this.asMatrix(args[0], nodes[0]);
    if (fn === 'mapping_matrix' && nodes[0]?.name && !this.ctx.defined.has(nodes[0].name)) { args[0] = this.name(nodes[0].name, true); this.symbols.delete(safeName(nodes[0].name)); }
    if (raw === 'fsolve') { if (nodes[1]?.range?.[0]) args.splice(1, 1, nodes[1].range[0].s, `(${nodes[1].range[1].s}, ${nodes[1].range[2].s})`, "solver='bisect'"); else if (nodes[1]?.eq) args.splice(1, 1, ...nodes[1].eq.map(e => e.s)); else if (args.length === 2) args.push(nodes[1].items ? `[${nodes[1].items.map(() => 1).join(', ')}]` : '1'); return null; }
    if (fn === 'GramSchmidt' && args.some(a => a.startsWith('inner='))) { const norm = this.flag(args, nodes, ['normalized', 'normalised']), k = args.findIndex(a => a.startsWith('inner=')); return E(`orthogonalize(${args[0]}, ${args[k].slice(6)}${norm ? ', normalized=True' : ''})`, ATOM, { sort: 'list', indexable: true }); }
    if (fn === 'GramSchmidt') { if (this.flag(args, nodes, ['normalized', 'normalised'])) { args[1] = 'True'; nodes[1] = null; } return null; }
    if (fn === 'seq') {
      const among = nodes[1]?.eq?.[1].sort || nodes[1]?.eq?.[1].items ? nodes[1].eq : nodes[1]?.member?.map(x => ({ s: x })); // seq(p^2, p = [2, 3, 5])
      if (among) { this.symbols.delete(among[0].s); return E(`[${args[0]} for ${among[0].s} in ${among[1].s}]`, ATOM, { seq: true, sort: 'list', indexable: true }); }
      const [v, lo, hi] = nodes[1]?.range || []; if (!v) throw new MathError('Write it as seq(k^2, k = 0..10)');
      const top = hi.int ? E(`${hi.s}`, hi.p, { int: true }) : hi;
      this.symbols.delete(v.s); return E(`[${args[0]} for ${v.s} in map(Integer, range(${lo.s}, ${wrap(top, ADD)} + 1))]`, ATOM, { seq: true, sort: 'list', indexable: true });
    }
    if (fn === 'gradient' || fn === 'hessian') {
      const at = point(nodes[1]); if (at) args[1] = `[${at[0].join(', ')}]`;
      const base = fn === 'gradient' ? this.otherCall(fn, args.slice(0, 2), nodes).s : `hessian(${args.slice(0, 2).join(', ')})`;
      return E(at ? `${base}.subs({${at[0].map((v, k) => `${v}: ${at[1][k]}`).join(', ')}})` : base, ATOM, { matrix: true, indexable: true, col: fn === 'gradient' });
    }
    if (fn === 'VectorField' || raw === 'VectorField') return E(args[0], nodes[0].p, { ...nodes[0], over: nodes[1]?.items && nodes[1].items.map(x => x.s) });
    if (fn === 'curl' || fn === 'divergence') {
      const over = nodes[1]?.items ? nodes[1].items.map(x => x.s) : nodes[0]?.over || vars();
      return E(`${fn}(${args[0]}, (${over.join(', ')}))`, ATOM, { matrix: fn === 'curl', col: fn === 'curl', indexable: true });
    }
    if (fn === 'inner' || fn === 'outer') {
      if (args.length !== 2) throw new MathError(`${fn} needs 2 values between its brackets, such as ${fn}(u, v)`);
      return E(`${fn}(${args.join(', ')})`, ATOM, { matrix: fn === 'outer', indexable: fn === 'outer' });
    }
    if (fn === 'mtaylor') {
      const at = nodes[1]?.eq ? [nodes[1].eq.map(e => e.s)] : (nodes[1]?.items || [nodes[1]]).filter(Boolean).map(n => n.eq ? n.eq.map(e => e.s) : [n.s, '0']);
      if (!at.length) throw new MathError('Write it as mtaylor(f, [x = 1, y = 2], 3)');
      return E(`mtaylor(${[args[0], `[${at.map(p => `(${p.join(', ')})`).join(', ')}]`, ...args.slice(2)].join(', ')})`);
    }
    if (fn === 'linear_solve') {
      const f = nodes.findIndex(n => n?.eq && n.eq[0].name === 'free'); let free = '';
      if (f >= 0) { free = nodes[f].eq[1].name; this.symbols.delete('free'); if (nodes[f].eq[1].unset) this.symbols.delete(safeName(free)); args.splice(f, 1); }
      return E(`linear_solve(${args.join(', ')}${free ? `, free='${free}'` : ''})`, ATOM, { matrix: true, col: true, indexable: true });
    }
    return null;
  }
  // Something that may be a list of rows, as a matrix
  asMatrix(s, node) { return node?.matrix ? wrap({ s, p: node.p }, ATOM) : `Matrix(${s})`; }
  matrixCall(fn, args, nodes) {
    const [least, most] = ARITY[fn] || [1, 1];
    if (args.length < least || args.length > most) throw new MathError(`${fn} needs ${least === most ? least : `${least} or ${most}`} ${most === 1 ? 'value' : 'values'} between its brackets`);
    // Transposing a letter that stands for a number, or for a matrix that isn't given, stays symbolic
    if (['transpose', 'adjoint'].includes(fn) && !nodes[0]?.matrix && !nodes[0]?.items && (nodes[0]?.unset || !nodes[0]?.indexable)) return E(`${fn}(${args[0]})`, ATOM, { matrix: this.ctx.params?.has(nodes[0]?.name), indexable: true });
    if (nodes[0]?.items?.length && nodes[0].items.every(n => n?.col)) nodes = [E(args[0] = `Matrix.hstack(${nodes[0].items.map(n => n.s).join(', ')})`, ATOM, { matrix: true }), ...nodes.slice(1)]; // columns
    if (fn === 'jacobian' && !nodes[0]?.matrix && !nodes[0]?.items && !(nodes[0]?.indexable && !nodes[0].unset && !nodes[0].app)) { args[0] = `Matrix([${args[0]}])`; nodes = [E(args[0], ATOM, { matrix: true }), ...nodes.slice(1)]; }
    if (fn === 'jacobian' && nodes[1] && !nodes[1].items && nodes[1].name && !this.ctx.defined.has(nodes[1].name)) args[1] = `[${args[1]}]`;
    const m = this.asMatrix(args[0], nodes[0]);
    const rest = args.slice(1); if (TWO_MATRICES.has(fn)) rest[0] = this.asMatrix(args[1], nodes[1]);
    return E(MATRIX_FN[fn](m, ...rest), ATOM, { indexable: true, matrix: GIVES_MATRIX.has(fn), col: fn === 'col' || ['cross', 'normalize'].includes(fn) && (nodes[0].col || !!nodes[0].items && !nodes[0].items.some(x => x?.items)) });
  }
  otherCall(fn, args, nodes) {
    const count = (a, b = a) => { if (args.length < a || args.length > b) throw new MathError(`${fn} needs ${a === b ? a : `${a} or ${b}`} ${b === 1 ? 'value' : 'values'} between its brackets`); };
    const part = k => nodes[k] ? wrap(nodes[k].int ? E(`Integer(${args[k]})`) : nodes[k], ATOM) : args[k];
    if (fn === 'subs') { // subs(expr, x, 2), subs(expr, x = 2) and subs(x = 2, expr)
      const eqs = nodes.filter(n => n?.eq), at = nodes.findLastIndex(n => n && !n.eq);
      if (eqs.length && at < 0) { count(2, 99); const k = nodes.length - 1; return E(`${part(k)}.subs(${this.pairs(nodes.slice(0, k))})`, ATOM, { indexable: true }); }
      if (eqs.length === nodes.length - 1 && eqs.length) return E(`${part(at)}.subs(${this.pairs(eqs)})`, ATOM, { indexable: true, matrix: nodes[at].matrix });
      if (args.length === 2) return E(`${part(0)}.subs(${args[1]})`, ATOM, { indexable: true, matrix: nodes[0]?.matrix });
      count(3); return E(`${part(0)}.subs(${args[1]}, ${args[2]})`, ATOM, { indexable: true, matrix: nodes[0]?.matrix });
    }
    if (fn === 'lhs' || fn === 'rhs') { count(1); return E(`${part(0)}.${fn}`, ATOM, { indexable: true }); }
    if (fn === 'coeff') { count(2, 3); return E(`expand(${args[0]}).coeff(${args.slice(1).join(', ')})`); }
    if (fn === 'coeffs') { count(1, 2); return E(`Poly(${args.join(', ')}).all_coeffs()`, ATOM, { indexable: true }); }
    if (fn === 'rewrite') { count(2); const w = nodes[1]?.name; if (w && !this.ctx.defined.has(w)) this.symbols.delete(safeName(w)); return E(`${part(0)}.rewrite(${w ? this.name(w, true) : args[1]})`); }
    if (fn === 'gradient') { count(2); return E(`Matrix([${args[0]}]).jacobian(${args[1]}).T`, ATOM, { indexable: true, matrix: true }); }
    if (fn === 'mean') { count(1); if (args[0][0] !== '[') return E(`mean(${args[0]})`); return E(`Add(*${args[0]})/len(${args[0]})`, MUL); }
    count(1); return E(`log(${args[0]}, ${fn.slice(3)})`);
  }
  pairs(eqs) { const p = eqs.map(e => e.eq.map(x => x.s)); return p.length === 1 ? p[0].join(', ') : `{${p.map(x => x.join(': ')).join(', ')}}`; }
  // dsolve([ode, y(0) = 1, y'(0) = 0]): conditions become ics={...}
  dsolve(args, nodes) {
    let first = nodes[0];
    const more = nodes.slice(1).filter(n => n?.eq || n?.items?.some(e => e?.eq)); // dsolve(y' = 2y, y(0) = 3) and dsolve([...], [x(0) = 1, y(0) = 0])
    if (more.length) {
      first = { items: [first, ...more].flatMap(n => n.items && !n.matrix ? n.items : [n]) };
      const rest = nodes.map((n, k) => [n, args[k]]).slice(1).filter(([n]) => !more.includes(n));
      nodes = [first, ...rest.map(r => r[0])]; args = [`[${first.items.map(e => e.s).join(', ')}]`, ...rest.map(r => r[1])];
    }
    if (first?.eq && (first.eq[0].matrix || first.eq[1].matrix)) first = { items: [first] }; // <x'(t), y'(t)> = A.<x(t), y(t)>
    if (first?.items) {
      const cells = e => /^Matrix\(\[(.*)\]\)$/s.exec(e.s) && e.cells, both = e => cells(e.eq[0]) ? e.eq[0].cells.map((c, k) => [c.s, e.eq[1].cells ? e.eq[1].cells[k].s : `${e.eq[1].s}[${k}]`]) : [[e.eq[0].s, e.eq[1].s]]; // <x(0), y(0)> = <1, 2>
      const by = new Set([...first.items.map(e => e.s || '').join(' ').matchAll(/\)\((\w+)\), \1\b/g)].map(m => m[1])), place = n => !n?.name || by.size > 0 && !by.has(this.name(n.name)); // y(x_0) is a start, y(x) is not
      const begins = n => n.at || n.app && n.args.length === 1 && place(n.args[0]);
      const isIC = e => e?.eq && (e.eq[0].cells?.every(begins) || e.eq[0].at || e.eq[0].app && e.eq[0].args.length === 1 && place(e.eq[0].args[0]));
      const system = e => e.eq && (e.eq[0].matrix || e.eq[1].matrix) ? `*[Eq(a, b) for a, b in zip(${e.eq[0].s}, ${e.eq[1].s})]` : e.s; // one equation for each row
      const ics = first.items.filter(isIC), odes = first.items.filter(e => !isIC(e));
      if (!ics.length && (odes.length === 1 || odes.some(e => e.eq?.[0].matrix))) args[0] = odes.length === 1 && !odes[0].eq?.[0].matrix ? odes[0].s : `[${odes.map(system).join(', ')}]`;
      if (nodes[1]?.items) args[1] = `[${nodes[1].items.map(e => e.s).join(', ')}]`;
      if (ics.length) {
        args = [odes.length === 1 && !odes[0].eq?.[0].matrix ? odes[0].s : `[${odes.map(system).join(', ')}]`, ...args.slice(1), `ics={${ics.flatMap(both).map(([a, b]) => `${a}: ${b}`).join(', ')}}`];
        if (odes.length > 1 || odes[0]?.eq?.[0].matrix) return `[expand(simplify(s)) for s in dsolve(${args.join(', ')})]`;
      }
    }
    return `dsolve(${args.join(', ')})`;
  }
  // f^(n)(x) is the derivative of order n when f is a function, or a letter that usually is one
  raisedOrder(raw) {
    if (!(this.ctx.defined.has(raw) ? this.ctx.funcs.has(this.ctx.defined.get(raw)) : /^[fghuyFGH]$/.test(raw)) || !this.is('^') || !this.is('{', 1) || !this.is('(', 2)) return null;
    let d = 0, k = 2; for (; k < this.toks.length - this.i; k++) if (this.is('(', k)) d++; else if (this.is(')', k) && !--d) break;
    if (!this.is('}', k + 1) || !this.is('(', k + 2)) return null;
    const inside = this.toks.slice(this.i + 3, this.i + k); if (!inside.length) return null;
    this.i += k + 2; return inside.length === 1 && inside[0].t === 'n' ? +inside[0].v : this.sub(inside).all(p => p.expr()).s;
  }
  derivative(raw, n, v) {
    const fn = this.ctx.defined.has(raw) ? this.name(raw) : this.unknownFn(raw) || `Function('${raw}')`;
    const count = n > 1 || typeof n === 'string' ? `, ${n}` : '', diff = typeof n === 'string' ? 'nth_derivative' : 'diff';
    if (!this.is('(') || this.peek().sp) {
      v ||= this.info.argOf.get(raw) || 'x';
      if (!this.ctx.defined.has(raw)) this.implicit.set(raw, v);
      const x = this.name(v);
      return E(`${diff}(${fn}(${x}), ${x}${count})`);
    }
    const args = this.args(')'), arg = this.lastArgs[0];
    if (args.length !== 1) throw new MathError('Prime notation needs a single argument');
    if (arg?.name) { this.info.argOf.set(raw, arg.name); return E(`${diff}(${fn}(${args[0]}), ${args[0]}${count})`); }
    const x = this.name(this.info.argOf.get(raw) || 'x');
    return E(`${diff}(${fn}(${x}), ${x}${count}).subs(${x}, ${args[0]})`, ATOM, { at: true });
  }
  // Recognise d/dx, d²y/dx², ∂²/∂x∂y. Returns null for an ordinary fraction.
  leibniz(num, den) {
    const isD = t => t && (t.v === 'D!' || t.t === 'id' && t.v[0] === 'd');
    if (!isD(num[0]) || !isD(den[0])) return null;
    const split = ts => ts.flatMap(t => t.t === 'id' && t.v[0] === 'd' ? [{ t: 's', v: 'D!' }, ...(t.v.length > 1 ? [{ t: 'id', v: t.v.slice(1) }] : [])] : [t]);
    const order = p => { if (!p.eat('^')) return 1; const g = p.groupTokens(); return g.length === 1 && g[0].t === 'n' ? +g[0].v : g.length ? this.sub(g).all(q => q.expr()).s : 1; };
    const d = this.sub(split(den)), vars = [];
    while (!d.end()) {
      if (!d.eat('D!') || d.end()) return null;
      const t = d.peek(), raw = t.t === 'id' ? t.v : String(t.v).slice(1);
      vars.push([d.variable(), order(d), raw]);
    }
    const p = this.sub(split(num)); p.eat('D!'); const written = p.is('^'), top = order(p);
    if (written && vars.length === 1 && top !== vars[0][1]) throw new MathError('Write the same order above and below in the derivative');
    const symbolic = vars.some(([, n]) => typeof n === 'string'); // d^n/dx^n
    if (symbolic && vars.length > 1) throw new MathError('With more than one variable, the orders must be numbers');
    const by = symbolic ? vars[0].slice(0, 2).join(', ') : vars.map(([v, n]) => n > 1 ? `${v}, ${n}` : v).join(', '), diff = symbolic ? 'nth_derivative' : 'diff';
    if (p.end()) return { by, diff };
    const rest = p.toks.slice(p.i);
    if (rest.length === 1 && (rest[0].t === 'id' || GREEK.has(rest[0].v.slice?.(1)))) {
      const raw = rest[0].t === 'id' ? rest[0].v : rest[0].v.slice(1), v = vars[0][0];
      if (!this.ctx.defined.has(raw)) { this.implicit.set(raw, vars[0][2]); return { done: E(`${diff}(Function('${raw}')(${v}), ${by})`) }; }
      if (this.ctx.funcs.has(this.ctx.defined.get(raw))) return { done: E(`${diff}(${this.name(raw)}(${v}), ${by})`) };
    }
    return { done: E(`${diff}(${this.sub(rest).all(q => q.expr()).s}, ${by})`) };
  }
  bounds() {
    let lo, hi;
    for (let k = 0; k < 2; k++) {
      if (this.eat('_')) lo = this.group(p => p.expr());
      else if (this.eat('^')) hi = this.group(p => p.expr());
    }
    return [lo, hi];
  }
  // Argument of \sin etc. without brackets: \sin 2x
  bareArg() {
    let a = this.eat('-') ? (() => { const t = this.power(); return E(`-${wrap(t, NEG)}`, NEG, { int: t.int }); })() : this.power();
    while (this.startsAtom() && !(this.peek().t === 's' && (this.peek().v.slice(1) in FN || /^\\(i*int|sum|prod|lim|frac)$/.test(this.peek().v))) && !this.is('(')) a = mul(a, this.power());
    return a;
  }
  func(cmd) {
    let fn = FN[cmd], exp = null, base = null;
    if (cmd === 'log' || cmd === 'ln') { if (this.eat('_')) base = this.group(); }
    if (this.is('^')) {
      this.i++; exp = this.group();
      if (exp.s === '-1' && INVERSE[cmd]) { fn = INVERSE[cmd]; exp = null; }
      if (cmd === 'log' && this.eat('_')) base = this.group();
    }
    if (!exp && !base && (this.is(')') || this.is(','))) return E(fn, ATOM, { name: cmd }); // the function itself, as in rewrite(f, exp)
    if (this.end()) throw new MathError(`${cmd} needs an argument`);
    let args, nodes;
    if (this.is('(')) { args = this.args(')'); nodes = this.lastArgs; } else { nodes = [this.bareArg()]; args = [nodes[0].s]; }
    if (cmd === 'det' || cmd === 'ker') { const m = this.matrixCall(cmd === 'det' ? 'det' : 'nullspace', args, nodes); return exp ? pow(m, exp) : m; }
    if ((fn === 'Min' || fn === 'Max') && args.length === 1 && (nodes[0]?.items || nodes[0]?.name)) args[0] = `*${args[0]}`;
    if (cmd === 'lg') { fn = 'log'; base = E('10'); } if (cmd === 'lb') { fn = 'log'; base = E('2'); }
    if (base) args.push(base.s);
    const r = E(`${fn}(${args.join(', ')})`);
    return exp ? pow(r, exp) : r;
  }
  integral(count) {
    if (count === 1 && this.is('(')) { // int(x, x = 0..1) + 3
      let d = 0, k = this.i, commas = false; for (; k < this.toks.length; k++) { const { t, v } = this.toks[k]; if (t !== 's') continue; if (['(', '[', '{', '\\{', '|('].includes(v)) d++; else if ([')', ']', '}', '\\}', '|)'].includes(v)) { if (!--d) break; } else if (v === ',' && d === 1) commas = true; }
      if (commas) return this.call('int');
    }
    const [lo, hi] = this.bounds();
    if (!!lo !== !!hi) throw new MathError('An integral needs both limits, or none');
    let f = this.is('D!') ? E('1', ATOM, { int: true }) : this.sum();
    if (!lo && count === 1 && f.items?.length > 1 && !this.is('D!')) return E(`integrate(${f.items.map(e => e.s).join(', ')})`); // int(x^2, x)
    const vars = [];
    for (let k = 0; k < count; k++) {
      if (!this.eat('D!')) throw new MathError('The integral needs a “dx” at the end');
      vars.push(this.variable());
    }
    const specs = vars.map(v => lo ? `(${v}, ${lo.s}, ${hi.s})` : v);
    return E(`integrate(${f.s}, ${specs.join(', ')})`);
  }
  // {2m | m in Integers} and {x in Reals | x^2 < 4}
  setRule() {
    let d = 0, bar = -1, end = -1;
    for (let k = this.i; k < this.toks.length; k++) {
      const { t, v } = this.toks[k]; if (t !== 's') continue;
      if (['(', '[', '{', '\\{', '|('].includes(v)) d++; else if ([')', ']', '}', '\\}', '|)'].includes(v)) { if (!--d) { end = k; break; } }
      else if (d === 1 && (v === '|' || v === ':')) { if (bar >= 0) return null; bar = k; }
    }
    if (bar < 0 || end < 0) return null;
    const left = this.sub(this.toks.slice(this.i + 1, bar)).all(p => p.expr()), right = this.sub(this.toks.slice(bar + 1, end)), says = [right.expr()]; while (right.eat(',')) says.push(right.expr()); right.all(() => 0);
    const made = s => { this.i = end + 1; return E(s, ATOM, { sort: 'set', indexable: true }); }, all = a => a.length > 1 ? `And(${a.map(e => e.s).join(', ')})` : a[0].s;
    if (left.member) return made(`ConditionSet(${left.member[0]}, ${all(says)}, ${left.member[1]})`);
    const from = says.find(e => e.member); if (!from) return null;
    const rest = says.filter(e => e !== from), [x, base] = from.member;
    return made(`ImageSet(Lambda(${x}, ${left.s}), ${rest.length ? `ConditionSet(${x}, ${all(rest)}, ${base})` : base})`);
  }
  environment(name) {
    const rows = [[]];
    if (this.peek()?.t === 'end') throw new MathError('Empty matrix');
    for (;;) {
      if (this.peek()?.t === 'end') { this.i++; break; }
      if (this.eat('\\\\')) { if (this.peek()?.t !== 'end') rows.push([]); continue; }
      if (this.eat('&')) continue;
      if (this.end()) throw new MathError('Unfinished matrix');
      if (name.includes('cases')) {
        let words = '';
        while (this.peek()?.t === 'str') { words += this.peek().v; this.i++; }
        if (/otherwise|else|true/i.test(words) || this.peek()?.t === 'id' && /^(otherwise|else)$/.test(this.peek().v) && ++this.i) { rows.at(-1).push(E('True')); continue; }
        if (this.is('&') || this.is('\\\\') || this.peek()?.t === 'end') continue;
      }
      rows.at(-1).push(this.expr()); this.eat(',');
    }
    if (name.includes('cases')) return E(`Piecewise(${rows.map(r => `(${r[0].s}, ${r[1]?.s ?? 'True'})`).join(', ')})`);
    if (rows.some(r => r.length !== rows[0].length)) throw new MathError('Every matrix row needs the same number of entries');
    const m = E(`Matrix([${rows.map(r => `[${r.map(x => x.s).join(', ')}]`).join(', ')}])`, ATOM, { indexable: true, matrix: true, col: rows[0].length === 1 });
    return name === 'vmatrix' ? E(`${m.s}.det()`) : m;
  }
  atom() {
    const t = this.peek();
    if (!t) throw new MathError('Something is missing at the end');
    this.i++;
    if (t.t === 'n') return /^\d+$/.test(t.v) ? E(t.v.replace(/^0+(?=\d)/, ''), ATOM, { int: true, lit: true }) : E(t.v.replace(/^0+(?=\d)/, '').replace(/\.$/, '.0').replace(/^\./, '0.'));
    if (t.t === 'str') return E(JSON.stringify(t.v));
    if (t.t === 'raw') return E(t.v);
    if (t.t === 'unit') return E(`Unit('${t.v}')`, ATOM, { unit: t.v });
    if (t.t === 'id') {
      if (t.v in FN && !this.ctx.defined.has(t.v) && !this.is('(') && this.startsAtom()) return this.func(t.v);
      return this.identifier(t.v);
    }
    if (t.t === 'begin') return this.environment(t.v);
    const v = t.v, cmd = v.slice(1);
    const inside = close => { const b = this.bars; this.bars = 0; const e = this.expr(); this.need(close, `Missing “${close.replace('\\', '')}”`); this.bars = b; return e; };
    switch (v) {
      case '(': {
        if (this.is('@@', 1) && this.peek()?.v === 'D' && this.peek(2)?.t === 'n' && this.is(')', 3) && this.is('(', 4) && this.peek(5)?.t === 'id' && this.is(')', 6)) { const n = +this.peek(2).v, f = this.peek(5).v; this.i += 7; return this.derivative(f, n); } // (D@@2)(x)(t)
        const b = this.bars; this.bars = 0; const items = [this.expr()];
        while (this.eat(',')) items.push(this.expr());
        this.need(')', 'Missing “)”'); this.bars = b;
        if (items.length > 1) return E(`(${items.map(x => x.s).join(', ')})`, ATOM, { items, indexable: true });
        return E(items[0].s, items[0].p, { int: items[0].int, eq: items[0].eq, col: items[0].col, matrix: items[0].matrix, unset: items[0].unset, indexable: items[0].p === ATOM });
      }
      case '{': { this.i--; return this.group(); }
      case '[': case '\\{': {
        this.i--; const rule = v !== '[' && this.setRule(); if (rule) return rule;
        const close = v === '[' ? ']' : '\\}', a = this.args(close), made = this.lastArgs;
        if (a.length === 1 && made[0]?.seq) return made[0]; // [seq(…)]
        made.forEach((n, k) => { if (n?.seq) a[k] = `*${n.s}`; });
        return E(v === '[' ? `[${a.join(', ')}]` : a.length ? `{${a.join(', ')}}` : 'S.EmptySet', ATOM, { items: made, indexable: true, sort: v === '[' ? 'list' : 'set' });
      }
      case '<': case '\\lt': { // <1, 2, 3> is a column, <1 | 2 | 3> a row, <<1, 2> | <3, 4>> a matrix by columns
        const bars = this.bars, items = [], ends = []; let across = false; this.bars = 1;
        do { items.push(this.sum()); if (this.is('|')) across = true; if (this.is(';')) ends.push(items.length); } while (this.eat(',') || this.eat('|') || this.eat(';'));
        this.bars = bars; if (!this.eat('>') && !this.eat('\\gt')) throw new MathError('A vector is written <1, 2, 3>. Its “>” is missing');
        if (ends.length) { // <1, 2; 3, 4> by rows
          const rows = [...ends, items.length].map((z, k) => items.slice(ends[k - 1] || 0, z)); if (rows.some(r => r.length !== rows[0].length)) throw new MathError('Every row needs as many entries as the first one');
          return E(`Matrix([${rows.map(r => `[${r.map(x => x.s).join(', ')}]`).join(', ')}])`, ATOM, { matrix: true, indexable: true, col: rows[0].length === 1 });
        }
        const all = items.map(x => x.s).join(', ');
        if (items.every(x => x.col)) return E(across ? `Matrix.hstack(${all})` : `Matrix.vstack(${all})`, ATOM, { matrix: true, indexable: true });
        return E(across ? `Matrix([[${all}]])` : `Matrix([${all}])`, ATOM, { matrix: true, col: !across && !items.some(x => x.matrix), indexable: true, items: null, cells: across ? null : items });
      }
      case '\\langle': {
        const got = []; do got.push(this.sum().s); while (this.eat(',') || this.eat('|')); this.need('\\rangle', 'Missing “⟩”');
        if (got.length !== 2) throw new MathError('An inner product is written ⟨u, v⟩. For a vector write <1, 2, 3>'); return E(`inner(${got.join(', ')})`);
      }
      case '‖(': case '‖': { this.norms = v === '‖'; const e = this.expr(); this.norms = false; this.need(v === '‖' ? '‖' : '‖)', 'Missing “‖”'); return this.matrixCall('norm', [e.s], [e]); }
      case '|(': return this.bar(inside('|)'));
      case '|': { const b = this.bars; this.bars = 1; const e = this.expr(); this.need('|', 'Missing “|”'); this.bars = b; return this.bar(e); }
      case '.(': {
        const b = this.bars; this.bars = 0; const e = this.expr();
        this.need('|)', 'Missing evaluation bar'); this.bars = b; this.need('_', 'Say where to evaluate, e.g. x = 2');
        const g = this.sub(this.groupTokens()), subs = [];
        do { const x = g.variable(); g.need('=', 'Say where to evaluate, e.g. x = 2'); subs.push([x, g.sum().s]); } while (g.eat(','));
        return E(`${wrap(e.int ? E(`Integer(${e.s})`) : e, ATOM)}.subs(${subs.length === 1 ? subs[0].join(', ') : `{${subs.map(s => s.join(': ')).join(', ')}}`})`, ATOM, { indexable: true });
      }
      case '\\lfloor': return E(`floor(${inside('\\rfloor').s})`);
      case '\\lceil': return E(`ceiling(${inside('\\rceil').s})`);
      case 'I!': return E('I');
      case 'E!': return E('E', ATOM, { e: true });
      case '\\pi': return E('pi');
      case '\\infty': return E('oo');
      case '\\emptyset': return E('S.EmptySet');
      case '\\neg': return E(`Not(${this.power().s})`);
      case '\\nabla': { // gradient, and with a sign after it divergence, curl or Laplacian
        if (this.eat('^')) { if (this.group().s !== '2') throw new MathError('Write ∇²f for the Laplacian'); return E(`laplacian(${this.is('(') ? this.power().s : this.bareArg().s})`); }
        const fn = this.eat('*') || this.eat('\\bullet') ? 'nabla_dot' : this.eat('\\times') ? 'nabla_cross' : 'nabla';
        if (this.end()) throw new MathError('Write what ∇ works on after it, such as ∇(x²y)');
        const f = this.is('(') ? this.power() : this.bareArg();
        return E(`${fn}(${f.s})`, ATOM, fn === 'nabla_dot' ? { indexable: true } : { matrix: true, col: true, indexable: true });
      }
      case '\\frac': {
        const num = this.groupTokens(), den = this.groupTokens();
        const d = num.length && den.length && this.leibniz(num, den);
        if (d?.done) return d.done;
        if (d) { if (this.end()) throw new MathError('The derivative needs an expression after it'); return E(`${d.diff}(${this.term().s}, ${d.by})`); }
        if (!num.length || !den.length) throw new MathError('Fill in the empty box');
        return div(this.sub(num).all(p => p.expr()), this.sub(den).all(p => p.expr()));
      }
      case '\\binom': { const a = this.group(), b = this.group(); return E(`binomial(${a.s}, ${b.s})`); }
      case '\\sqrt': {
        let n = null;
        if (this.is('[')) { const s = ++this.i; while (!this.end() && !this.is(']')) this.i++; n = this.sub(this.toks.slice(s, this.i)).all(p => p.expr()); this.i++; }
        const a = this.group(); return E(n ? `root(${a.s}, ${n.s})` : `sqrt(${a.s})`);
      }
      case '\\sum': case '\\prod': {
        let v, lo, hi;
        for (let k = 0; k < 2; k++) {
          if (this.eat('_')) this.group(p => { v = p.variable(); p.need('=', 'Write the start as i = 1'); lo = p.expr(); return lo; });
          else if (this.eat('^')) hi = this.group();
        }
        if (!v || !hi) throw new MathError('A sum needs both limits, e.g. i = 1 to n');
        return this.addUp(t.v === '\\sum' ? 'summation' : 'product', this.term(), v, lo, hi);
      }
      case '\\lim': {
        this.need('_', 'A limit needs x → a below it');
        const g = this.sub(this.groupTokens()), v = g.variable(); g.need('\\to', 'Write the limit as x → a');
        let dir = '+-';
        const last = g.toks.length - 1;
        if (['+', '-'].includes(g.toks[last]?.v)) { dir = g.toks[last].v; g.toks = g.toks.slice(0, g.toks[last - 1]?.v === '^' ? -2 : -1); }
        else if (g.toks[last]?.v === '}' && ['+', '-'].includes(g.toks[last - 1]?.v) && g.toks[last - 2]?.v === '{') { dir = g.toks[last - 1].v; g.toks = g.toks.slice(0, -4); }
        const a = g.all(p => p.expr());
        return E(`limit(${this.term().s}, ${v}, ${a.s}${/^-?oo$/.test(a.s) ? '' : `, '${dir}'`})`);
      }
      case '\\dot': case '\\ddot': {
        const g = this.groupTokens(), raw = g[0]?.t === 'id' ? g[0].v : g[0]?.v?.slice(1);
        if (g.length !== 1) throw new MathError('Dots go over a single name');
        return this.derivative(raw, v === '\\dot' ? 1 : 2, 't');
      }
      case '\\hat': case '\\bar': case '\\vec': case '\\tilde': case '\\overline': {
        const g = this.groupTokens(), raw = g[0]?.t === 'id' ? g[0].v : g[0]?.v?.slice(1);
        if (g.length !== 1 || !raw) { if (v === '\\overline') return E(`conjugate(${this.sub(g).all(p => p.expr()).s})`); throw new MathError('Accents go over a single name'); }
        return this.identifier(raw + { hat: 'hat', bar: 'bar', overline: 'bar', vec: 'vec', tilde: 'tilde' }[cmd]);
      }
      case '\\hbar': case '\\ell': return this.identifier(cmd);
      case 'D!': throw new MathError('“d” of a derivative or integral is in an unexpected place');
    }
    if (/^\\(i*int|oint)$/.test(v)) return this.integral(v === '\\iint' ? 2 : v === '\\iiint' ? 3 : 1);
    if (v[0] === '\\' && cmd in FN) return this.func(cmd);
    if ((v === '\\Pi' || v === '\\Chi' && !this.is('(')) && !this.ctx.defined.has(cmd)) { const n = cmd + this.subscriptName(), py = safeName(n); if (this.ctx.defined.has(n)) return E(this.ctx.defined.get(n)); this.symbols.set(py, n); return E(py); } // the letters, not the number π or the function Chi
    if (v[0] === '\\' && GREEK.has(cmd)) return this.identifier(cmd.replace(/^var(?=[a-z])/, m => cmd === 'varphi' || cmd === 'varepsilon' ? m : ''));
    throw new MathError(`Didn’t expect “${v.replace(/^\\/, '').replace(/^\|\)$/, '|')}” here`);
  }
}

// A Python variable for a mathematical name, avoiding SymPy functions, builtins and keywords
export function safeName(raw) {
  if (raw === 'lambda') return 'lamda';
  return SYMPY.has(raw) || BUILTINS.has(raw) || KEYWORDS.has(raw) ? raw + '_' : raw;
}

// These say something, but there is nothing to compute: ∝, ∃, ∀, and arrows other than ⇒ and ⇔. An arrow → belongs to
// a limit or a function when it is between brackets or after :=, and otherwise to a reaction such as 2H₂ + O₂ → 2H₂O
function onlySays(latex) {
  if (/\\(propto|exists|nexists|forall|leadsto)(?![A-Za-z])|[∝∃∄∀←↔⇐↑↓⇌⇋⇄⇆]/.test(latex)) return true;
  if ((latex.match(/\\[A-Za-z]*(arrow|harpoon)[a-z]*/g) || []).some(a => !/^\\((long)?rightarrow|(Long)?rightarrow|Rightarrow|Leftrightarrow|Longleftrightarrow|over\w+)$/.test(a))) return true;
  if (!/\\(to|mapsto|(long)?rightarrow)(?![A-Za-z])|->|[→↦]/.test(latex)) return false;
  let toks, depth = 0; try { toks = tokenize(latex); } catch { return false; }
  if (/:=|\\coloneqq?(?![A-Za-z])|\\colonequals/.test(latex)) return false;
  for (const { t, v } of toks) if (t === 's') { if (/^(\(|\[|\\?\{|\|\(|\.\()$/.test(v)) depth++; else if (/^(\)|\]|\\?\}|\|\)|\.\))$/.test(v)) depth--; else if (v === '\\to' && !depth) return true; }
  return false;
}

// a ± b is both a + b and a - b; every ± in a line has the same sign, and ∓ the other one
function bothSigns(toks, read) {
  const [up, down] = ['+', '-'].map(s => read(toks.map(t => t.v === '\\pm' ? { ...t, v: s } : t.v === '\\mp' ? { ...t, v: s === '+' ? '-' : '+' } : t)));
  if (up.stmt || up.defines?.kind === 'func') throw new MathError('± gives two values, so it can’t stand in a function. Write one function for each sign');
  if (DRAWS.test(up.expr)) return { ...up, expr: `overlay(${[up, down].map(o => `lambda: ${o.expr.replace(/^plot\(/, 'plot2d(').replace(/^plot3d\(/, 'surface3d(')}`).join(', ')})` };
  return { ...up, expr: `[${up.expr}, ${down.expr}]`, factors: undefined, matrix: false, col: false, sort: 'list', ...(up.defines ? { defines: { ...up.defines, kind: 'value', col: false, sort: 'list' } } : {}) };
}

export function translate(latex, ctx = newContext()) {
  if (!latex.trim()) return null;
  if (onlySays(latex)) return { expr: `pass  # ${uncolor(latex).replace(/\s+/g, ' ').trim()}`, target: null, symbols: [], ref: null }; // these say something, but there is nothing to compute
  const said = /^\s*(?:\\operatorname\{)?(with|restart)\b/.exec(latex)?.[1];
  if (said && !ctx.defined.has(said)) { // packages of proprietary math software are always loaded here
    const all = tokenize(latex), end = all.findIndex(t => t.v === ';' || t.v === ':');
    const taken = said === 'restart' ? [...ctx.defined].filter(([raw, py]) => /^\w+$/.test(raw) && /^\w+$/.test(py) && !/^r\d+$/.test(raw)) : [];
    if (taken.length) { // every name is a plain letter again, here and in Python
      if (end >= 0 && end < all.length - 1) throw new MathError('Put restart on a line of its own');
      for (const [raw, py] of taken) { ctx.defined.delete(raw); ctx.syms.delete(raw); for (const set of [ctx.funcs, ctx.matrices, ctx.tables, ctx.columns, ctx.progs, ctx.sorts, ctx.united, ctx.axes, ctx.complex, ctx.pictures, ctx.recursive]) set?.delete(py); }
      const one = [...new Map(taken.map(([raw, py]) => [py, raw]))]; return { stmt: `${one.map(([py]) => py).join(', ')} = symbols('${one.map(([, raw]) => raw).join(' ')}')  # restart`, target: null, symbols: [], ref: null };
    }
    if (end < 0 || end === all.length - 1) return { expr: `pass  # ${all.slice(0, end < 0 ? undefined : end).map(t => t.v).join('')}`, target: null, symbols: [], ref: null };
    latex = latex.slice(latex.search(/[;:]/) + 1);
  }
  let implicit = new Map(), argOf = new Map(), out;
  for (let pass = 0; pass < 2; pass++) { // the second pass knows which names were used as unknown functions
    const symbols = new Map(), before = implicit.size;
    const toks = tokenize(latex); while (toks.length > 1 && [';', ':'].includes(toks.at(-1).v)) toks.pop(); // proprietary math software ends its lines with ; or :
    if (toks.some((t, k) => t.v === ';' && !t.row)) throw new MathError('Put each command on a line of its own');
    out = toks.some(t => t.v === '\\pm' || t.v === '\\mp') ? bothSigns(toks, x => statement(x, ctx, implicit, symbols, { argOf })) : statement(toks, ctx, implicit, symbols, { argOf });
    if (pass === 0 && implicit.size === before && !argOf.size) break;
  }
  out.ref ??= null; out.basis = /(?<![\w.])e[xyz]\b/.test((out.expr || out.stmt || '')) && ['ex', 'ey', 'ez'].some(n => !ctx.defined.has(n));
  return out;
}

// ---------------------------------------------------------------- Python in math lines
const setName = (ctx, raw, py, kind, col) => {
  ctx.columns[col ? 'add' : 'delete'](py);
  ctx.defined.set(raw, py); ctx.syms.delete(raw); ctx.progs.delete(py);
  for (const [k, set] of [['func', ctx.funcs], ['matrix', ctx.matrices], ['table', ctx.tables]]) kind === k ? set.add(py) : set.delete(py);
};
const ACTS = /\.(append|extend|insert|remove|pop|sort|reverse|update|add|discard|clear)\([^]*\)$/; // methods called for what they do
// One line of a loop, condition or function. inDef: is it inside a def? inLoop: inside a loop?
// Returns { code, symbols }, and records in ctx the names it introduces.
export function translateLine(latex, ctx, { inDef = false, inLoop = false, indent = 0 } = {}) {
  const toks = tokenize(latex), symbols = new Map(), first = toks[0]?.t === 'id' ? toks[0].v : '';
  const mk = t => Object.assign(new Parser(t, ctx, new Map(), symbols, { argOf: new Map() }), { py: true });
  const top = e => e.int ? `Integer(${e.s})` : e.s, done = code => ({ code, symbols: [...symbols] });
  if (['for', 'while', 'if', 'elif', 'else', 'def'].includes(first)) {
    if (toks.at(-1).v !== ':') throw new MathError(toks.some(t => t.v === ':') ? 'Put what follows the “:” on a line of its own' : 'This line needs a “:” at the end');
    const p = mk(toks.slice(1, -1));
    if (first === 'else') { if (!p.end()) throw new MathError('Nothing can stand between else and “:”. Use elif for another condition'); return done('else:'); }
    if (p.end()) throw new MathError({ for: 'Write it as for n in range(1, 5):', def: 'Write it as def f(x):' }[first] || `${first} needs a condition, e.g. ${first} n > 2:`);
    const ident = () => { const t = p.peek(), raw = t?.t === 'id' ? t.v : t?.t === 's' && GREEK.has(t.v.slice(1)) ? t.v.slice(1) : null; if (!raw) throw new MathError('Expected a name'); p.i++; return raw + p.subscriptName(); };
    if (first === 'for') {
      const names = [ident()]; while (p.eat(',')) names.push(ident());
      if (!p.word('in') && !p.eat('\\in')) throw new MathError('Write it as for n in range(1, 5):');
      const over = p.all(q => q.list()).s; names.forEach(n => setName(ctx, n, safeName(n), 'value'));
      return done(`for ${names.map(n => safeName(n)).join(', ')} in ${/^range\(/.test(over) ? `map(Integer, ${over})` : over}:`); // exact numbers, so that 1/n stays a fraction
    }
    if (first === 'def') {
      const raw = ident(), py = safeName(raw); p.need('(', 'Write it as def f(x):'); const params = [];
      if (!p.eat(')')) { do { const n = ident(); params.push([n, p.eat('=') ? top(p.sum()) : null]); } while (p.eat(',')); p.need(')', 'Missing “)”'); }
      if (!p.end()) throw new MathError('Write it as def f(x):');
      setName(ctx, raw, py, 'func'); ctx.progs.add(py); ctx.inside?.(raw, py); // what follows is local to the function
      params.forEach(([n]) => { setName(ctx, n, safeName(n), 'value'); symbols.delete(safeName(n)); });
      return done(`def ${py}(${params.map(([n, v]) => safeName(n) + (v === null ? '' : `=${v}`)).join(', ')}):`);
    }
    return done(`${first} ${p.all(q => q.expr()).s}:`);
  }
  if (!indent) throw new MathError(`${first} belongs inside a loop or function`);
  if (first === 'return') { if (!inDef) throw new MathError('return belongs inside a function (def)'); return done(toks.length > 1 ? `return ${top(mk(toks.slice(1)).all(q => q.list()))}` : 'return'); }
  if (['break', 'continue', 'pass'].includes(first)) { if (toks.length > 1) throw new MathError(`${first} stands alone on its line`); if (first !== 'pass' && !inLoop) throw new MathError(`${first} belongs inside a loop`); return done(first); }
  // name = value, name := value, name += value
  let d = 0, at = -1;
  toks.some((t, k) => { if (t.t !== 's') return false; if (['(', '[', '{', '\\{'].includes(t.v)) d++; else if ([')', ']', '}', '\\}'].includes(t.v)) d--; else if (!d && (t.v === '=' || ASSIGN.has(t.v))) { at = k; return true; } return false; });
  if (at >= 0) {
    const op = toks[at].v === '=' && ['+', '-', '*'].includes(toks[at - 1]?.v) ? toks[at - 1].v : '', lhs = toks.slice(0, op ? at - 1 : at), rhs = toks.slice(at + 1);
    if (!op) { const s = statement([...lhs, { t: 's', v: ':=' }, ...rhs], ctx, new Map(), symbols, { argOf: new Map() }); if (s.defines) { setName(ctx, s.defines.raw, s.defines.py, s.defines.kind, s.defines.col); return { code: s.stmt?.replace(/\n/g, `\n${'    '.repeat(indent)}`) ?? `${s.target} = ${s.expr}`, symbols: s.symbols }; } return { code: s.stmt, symbols: s.symbols }; }
    if (!lhs.length || !rhs.length) throw new MathError('Write it as s += n');
    return done(`${mk(lhs).all(q => q.power()).s} ${op}= ${top(mk(rhs).all(q => q.list()))}`);
  }
  const e = mk(toks).all(q => q.list());
  if (/^(print|display|\w*plot\w*|surface3d|animate3d|slopefield|histogram)\(/.test(e.s) || ACTS.test(e.s)) return done(e.s);
  if (inDef) throw new MathError('Write return before the value the function should give, or print(…) to show it');
  return done(`pprint(${top(e)})`);
}

// Does a function treat what it is given as a matrix or a function? Then its rule can't be worked out beforehand
function worksOn(code, names, ctx) {
  const has = s => names.some(n => new RegExp(`(?<![\\w.])${n}\\b`).test(s));
  if (!has(code)) return false;
  if (/\b(matdot|matcross|transpose|adjoint|inner|outer|vec|submatrix|row_operation)\(/.test(code) || names.some(n => new RegExp(`(?<![\\w.])${n}\\.(T|H|inv|det|trace|rank|norm)\\b|(?<![\\w.])Matrix\\(${n}\\)|\\b${n}\\.subs`).test(code))) return true;
  if ((code.match(/(?<![\w.])[A-Za-z]\w*/g) || []).some(n => ctx.matrices.has(n) && !ctx.columns.has(n)) && !/\bMatrix\(/.test(code)) return true;
  return [...code.matchAll(/\b(?:diff|integrate)\(((?:[^(),]|\([^()]*(?:\([^()]*\)[^()]*)*\))*), \(?(\w+)/g)].some(m => has(m[1]) && !names.includes(m[2]));
}
function statement(toks, ctx, implicit, symbols, info) {
  if (!toks.length) throw new MathError('Nothing to compute');
  const mk = t => new Parser(t, ctx, implicit, symbols, info);
  const top = e => e.int ? `Integer(${e.s})` : e.s;
  const done = o => ({ ...o, symbols: [...symbols].filter(([py]) => py !== o.skip) });
  let d = 0, at = -1;
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k]; if (t.t !== 's') continue;
    if (['(', '[', '{', '\\{'].includes(t.v)) d++; else if ([')', ']', '}', '\\}'].includes(t.v)) d--;
    else if (d === 0 && ASSIGN.has(t.v)) { at = k; break; }
  }
  if (at < 0) {
    if (toks[0].v === 'assume' && !ctx.defined.has('assume')) { // assume(x > 0) and assume(x, real)
      const q = mk(toks); q.i = 1; const given = q.args(')'), nodes = q.lastArgs, facts = new Map(); q.all(() => 0);
      const add = (n, fact) => facts.set(n, [...(facts.get(n) || []), fact]), IS = { real: 'real', positive: 'positive', negative: 'negative', nonnegative: 'nonnegative', integer: 'integer', Integers: 'integer', 'S.Reals': 'real', 'S.Integers': 'integer', 'S.Naturals': 'positive', rational: 'rational', complex: 'complex' };
      const kinds = nodes.filter((n, k) => IS[given[k]]).map(n => IS[n.s]), names = [];
      given.forEach((g, k) => { const m = /^(\w+) (>=|>|<=|<) 0$/.exec(g), i = nodes[k]?.member; if (IS[g]) return; if (m) add(m[1], { '>': 'positive', '>=': 'nonnegative', '<': 'negative', '<=': 'nonpositive' }[m[2]]); else if (i && IS[i[1]]) { add(i[0], IS[i[1]]); if (i[1] === 'S.Naturals') add(i[0], 'integer'); } else if (nodes[k]?.name || nodes[k]?.items?.every(n => n?.name)) (nodes[k].items || [nodes[k]]).forEach(n => names.push(n.s)); else throw new MathError('Write it as assume(x > 0) or assume(x, real)'); });
      names.forEach(n => (kinds.length ? kinds : ['real']).forEach(f => add(n, f))); if (!facts.size) throw new MathError('Write it as assume(x > 0) or assume(x, real)');
      const raws = new Map([...symbols, ...[...ctx.defined].map(([a, b]) => [b, a])]); symbols.clear();
      return done({ stmt: [...facts].map(([n, f]) => `${n} = symbols('${raws.get(n) || n}', ${[...new Set(f)].map(x => `${x}=True`).join(', ')})`).join('\n'), target: null, also: [...facts.keys()].map(n => ({ raw: raws.get(n) || n, py: n, kind: 'symbol' })) });
    }
    const e = mk(toks).all(p => p.list());
    if (ctx.pictures?.has(e.s)) return done({ expr: `${e.s}()`, target: null });
    return done({ expr: top(e), target: null, matrix: e.matrix, col: e.col, sort: e.sort, factors: factorsOf(e) });
  }
  let lhs = toks.slice(0, at), rhs = toks.slice(at + 1);
  const arrow = rhs.findIndex(t => t.t === 's' && t.v === '\\to'); // f := x -> x^2 is f(x) := x^2
  if (arrow > 0 && rhs.slice(0, arrow).every(t => t.t === 'id' || ['(', ')', ','].includes(t.v) || GREEK.has(t.v.slice(1)))) {
    const names = rhs.slice(0, arrow).filter(t => !['(', ')'].includes(t.v)); lhs = [...lhs, { t: 's', v: '(' }, ...names, { t: 's', v: ')' }]; rhs = rhs.slice(arrow + 1);
  }
  if (!lhs.length) throw new MathError('Write a name before :=');
  if (!rhs.length) throw new MathError('Write a value after :=');
  if (lhs.length === 1 && lhs[0].t === 'unit') { // a unit of your own
    if (!/^[\p{L}_][\p{L}\d_]*$/u.test(lhs[0].v)) throw new MathError('The name of a unit can only have letters, digits and _');
    return done({ expr: `new_unit('${lhs[0].v}', ${mk(rhs).all(q => q.expr()).s})`, target: null });
  }
  if (lhs.some(t => t.v === ',') && !lhs.some(t => ['(', '[', '{'].includes(t.v) && t !== lhs[0])) { // P, D := diagonalize(A)
    const q = mk(lhs[0].v === '(' ? lhs.slice(1, -1) : lhs), names = [];
    do { const t = q.peek(), n = t?.t === 'id' ? t.v : GREEK.has(t?.v?.slice?.(1)) ? t.v.slice(1) : null; if (!n) throw new MathError('Only names can be assigned together, as in P, D := diagonalize(A)'); q.i++; names.push(n + q.subscriptName()); } while (q.eat(','));
    const e = mk(rhs).all(x => x.list()), pys = names.map(n => ctx.defined.get(n) ?? safeName(n)), matrix = /\.(diagonalize|jordan_form|QRdecomposition|LUdecomposition|singular_value_decomposition)\([^()]*\)$/.test(e.s);
    return done({ stmt: `${pys.join(', ')} = ${e.s}\npprint((${pys.join(', ')}))`, target: null, also: names.map((raw, k) => ({ raw, py: pys[k], kind: matrix && !(k === 2 && /LU/.test(e.s)) ? 'matrix' : 'value' })) });
  }
  const p = mk(lhs), t = lhs[0];
  const raw0 = t.t === 'id' ? t.v : t.t === 's' && (GREEK.has(t.v.slice(1)) || t.v === '\\pi') ? t.v.slice(1) : null;
  if (!raw0) throw new MathError('Only a name, f(x) or T[i, j] can be assigned');
  p.i = 1; const raw = raw0 + p.subscriptName();
  if (PROTECTED.has(raw)) throw new MathError(`${raw} is a built-in constant and can’t be assigned`);
  if (p.end()) {
    const py = ctx.defined.get(raw) ?? safeName(raw);
    const q = mk(rhs); q.drawn = Object.hasOwn(PLOTS, rhs[0].v); const e = q.all(q => q.list());
    if (DRAWS.test(e.s) && e.s.endsWith(')')) return done({ stmt: `${py} = lambda: ${e.s}\n${py}()`, target: py, defines: { raw, py, kind: 'picture' } }); // drawn again by display(p, q)
    return done({ expr: top(e), target: py, factors: factorsOf(e), defines: { raw, py, col: e.col, sort: e.sort, kind: e.matrix ? 'matrix' : /^(Lambda|Function)\(/.test(e.s) ? 'func' : 'value' } });
  }
  if (p.is('(')) { // f(x) := ...
    const params = []; p.i++;
    const calls = rhs.some((t, k) => (t.v === raw0 || t.v === '\\' + raw0) && (rhs[k + 1]?.v === '(' || rhs[k + 1]?.v === '_')), number = lhs.slice(1).some(t => t.t === 'n' && lhs[lhs.indexOf(t) - 1]?.v !== '_') && !lhs.slice(lhs.findIndex(t => t.v === '(')).some(t => t.t === 'id');
    if (number || calls) { // given step by step: f(1) := 1 and f(n) := 2 f(n-1)
      const py = ctx.defined.get(raw) ?? safeName(raw), earlier = ctx.recursive?.has(py) ? `globals().get('${py}')` : 'None', defines = { raw, py, kind: 'func', recursive: true };
      if (number) { p.i--; const at = p.args(')'); if (!p.end()) throw new MathError('Unexpected text before :='); const v = mk(rhs).all(q => q.list()); return done({ expr: `recursion('${raw}', ${earlier}, {${at.length > 1 ? `(${at.join(', ')})` : at[0]}: ${v.s}})`, target: py, defines, skip: py }); }
      const names = []; do { const t = p.peek(); if (t?.t !== 'id') throw new MathError('Write a rule as f(n) := 2f(n-1), with a letter between the brackets'); p.i++; names.push(t.v + p.subscriptName()); } while (p.eat(',')); p.need(')', 'Missing “)”');
      const local = { ...ctx, defined: new Map(ctx.defined).set(raw, py), funcs: new Set(ctx.funcs).add(py) }; names.forEach(n => local.defined.delete(n));
      const e = new Parser(rhs, local, implicit, symbols, info).all(q => q.list()); names.forEach(n => symbols.delete(safeName(n)));
      return done({ expr: `recursion('${raw}', ${earlier}, rule=lambda ${names.map(n => safeName(n)).join(', ')}: ${top(e)})`, target: py, defines, skip: py });
    }
    do params.push(p.peek()?.t === 'id' ? (() => { const n = p.peek().v; p.i++; return n + p.subscriptName(); })() : GREEK.has(p.peek()?.v?.slice?.(1)) ? p.toks[p.i++].v.slice(1) : (() => { throw new MathError('Function parameters must be names'); })()); while (p.eat(','));
    p.need(')', 'Missing “)”'); if (!p.end()) throw new MathError('Unexpected text before :=');
    const py = ctx.defined.get(raw) ?? safeName(raw);
    let taken = params.some(n => ctx.defined.has(n) && !ctx.syms.has(n));
    const local = { ...ctx, defined: new Map(ctx.defined), params: new Set(params) };
    params.forEach(n => local.defined.delete(n));
    const e = new Parser(rhs, local, implicit, symbols, info).all(q => q.list());
    taken ||= worksOn(e.s, params.map(n => safeName(n)), ctx); // L(M) := A.M - M.A and D(f) := diff(f, t) need the real thing, not a letter
    const names = params.map(n => { const s = safeName(n); if (!taken && !ctx.syms.has(n)) symbols.set(s, n); else symbols.delete(s); return s; });
    const defines = { raw, py, kind: 'func' };
    const app = `${py}(${names.join(', ')})`;
    // A parameter that already has a value can't be a Lambda variable: use an ordinary function.
    if (taken) return done({ stmt: `def ${app}:\n    return ${top(e)}`, target: py, defines });
    return done({ expr: `Lambda(${names.length === 1 ? names[0] : `(${names.join(', ')})`}, ${top(e)})`, target: py, defines });
  }
  p.i = 0; const l = p.all(q => q.power());
  if (!/\]$/.test(l.s)) throw new MathError('Only a name, f(x) or T[i, j] can be assigned');
  return done({ stmt: `${l.s} = ${mk(rhs).all(q => q.list()).s}\npprint(${/^\w+/.exec(l.s)[0]})`, target: null });
}
