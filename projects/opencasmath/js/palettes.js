// Left panel contents. [label LaTeX, LaTeX to insert (default: label), tooltip]
// In inserted LaTeX, #@ is the current selection and #? an empty box to fill in.
import { mark as D } from './translate.js';
// What stands in an expression until something else is typed. #@{a} is what is selected, or else a
// The letters on the buttons have the same colors. Left black: numbers, the d of dx and unit vectors
const paint = latex => latex.replace(/\\\\|\\(?:begin|end)\{\w+\}|\\mathbf\{e\}_\{\w\}|\\[A-Za-z]+|\^\{d\}|[A-Za-z]/g, m => m === '^{d}' ? `^{${D('d')}}` : m === 'd' || m.length > 1 ? m : D(m));
const greek = s => s.split(' ').map(g => [`\\${g}`, `\\${g}`, g]);

export const PALETTES = [
  { id: 'expr', title: 'Expressions', items: [
    ['\\frac{a}{b}', `\\frac{#@{a}}{${D('b')}}`, 'Fraction  ( / )'],
    ['\\sqrt{a}', '\\sqrt{#@{a}}', 'Square root'], ['\\sqrt[n]{a}', `\\sqrt[${D('n')}]{#@{a}}`, 'nth root'], ['\\left|a\\right|', '\\left|#@{a}\\right|', 'Absolute value'],
    ['\\exponentialE^{x}', `\\exponentialE^{${D('x')}}`, 'Exponential'], ['\\ln x', `\\ln\\left(${D('x')}\\right)`, 'Natural logarithm'], ['\\log_{b}x', `\\log_{${D('b')}}\\left(${D('x')}\\right)`, 'Logarithm with a base'],
    ['\\sin x', `\\sin\\left(${D('x')}\\right)`, 'Sine'], ['\\cos x', `\\cos\\left(${D('x')}\\right)`, 'Cosine'], ['\\tan x', `\\tan\\left(${D('x')}\\right)`, 'Tangent'],
    ['n!', '#@{n}!', 'Factorial'], ['\\binom{n}{k}', `\\binom{${D('n')}}{${D('k')}}`, 'Binomial coefficient'], ['\\left.f\\right|_{x=a}', `\\left.#@{f}\\right|_{${D('x')}=${D('a')}}`, 'Evaluate at a point'],
  ] },
  { id: 'calc', title: 'Calculus', items: [
    ['\\frac{d}{dx}f', `\\frac{d}{d${D('x')}}\\left(${D('f')}\\right)`, 'Derivative'], ['\\frac{d^2}{dx^2}f', `\\frac{d^2}{d${D('x')}^2}\\left(${D('f')}\\right)`, 'Second derivative'], ['\\frac{d^n}{dx^n}f', `\\frac{d^{${D('n')}}}{d${D('x')}^{${D('n')}}}\\left(${D('f')}\\right)`, 'Derivative of order n: a number, or a letter for the general formula'],
    ['\\frac{\\partial}{\\partial x}f', `\\frac{\\partial}{\\partial x}\\left(${D('f')}\\right)`, 'Partial derivative with respect to x'], ['\\frac{\\partial}{\\partial y}f', `\\frac{\\partial}{\\partial y}\\left(${D('f')}\\right)`, 'Partial derivative with respect to y'],
    ['\\frac{\\partial}{\\partial v}f', `\\frac{\\partial}{\\partial ${D('v')}}\\left(${D('f')}\\right)`, 'Partial derivative with respect to a variable you choose'],
    ['\\frac{\\partial^2}{\\partial x^2}f', `\\frac{\\partial^2}{\\partial ${D('x')}^2}\\left(${D('f')}\\right)`, 'Second partial derivative'], ['\\frac{\\partial^2}{\\partial x\\partial y}f', `\\frac{\\partial^2}{\\partial ${D('x')}\\partial ${D('y')}}\\left(${D('f')}\\right)`, 'Mixed second partial derivative'], ['\\frac{dy}{dx}', '\\frac{dy}{dx}', 'dy/dx'],
    ['\\int f\\,dx', `\\int ${D('f')}\\,d${D('x')}`, 'Indefinite integral'], ['\\int_{a}^{b}f\\,dx', `\\int_{${D('a')}}^{${D('b')}}${D('f')}\\,d${D('x')}`, 'Definite integral'], ['\\nabla f', `\\nabla\\left(${D('f')}\\right)`, 'Gradient: the derivatives with respect to x, y and z  ( nabla )'],
    ['\\iint f\\,dx\\,dy', `\\iint ${D('f')}\\,d${D('x')}\\,d${D('y')}`, 'Double integral without limits'], ['\\int_{c}^{d}\\!\\int_{a}^{b}f\\,dx\\,dy', `\\int_{${D('c')}}^{${D('d')}}\\int_{${D('a')}}^{${D('b')}}${D('f')}\\,d${D('x')}\\,d${D('y')}`, 'Double integral with limits', 'wide'],
    ['\\iiint f\\,dx\\,dy\\,dz', `\\iiint ${D('f')}\\,d${D('x')}\\,d${D('y')}\\,d${D('z')}`, 'Triple integral without limits', 'wide'], ['\\int_{g}^{h}\\!\\int_{c}^{d}\\!\\int_{a}^{b}f\\,dx\\,dy\\,dz', `\\int_{${D('g')}}^{${D('h')}}\\int_{${D('c')}}^{${D('d')}}\\int_{${D('a')}}^{${D('b')}}${D('f')}\\,d${D('x')}\\,d${D('y')}\\,d${D('z')}`, 'Triple integral with limits', 'full'],
    ['\\sum_{i=1}^{n}f', `\\sum_{${D('i')}=${D('1')}}^{${D('n')}}${D('f')}`, 'Sum'], ['\\prod_{i=1}^{n}f', `\\prod_{${D('i')}=${D('1')}}^{${D('n')}}${D('f')}`, 'Product'], ['\\lim_{x\\to a}f', `\\lim_{${D('x')}\\to ${D('a')}}${D('f')}`, 'Limit'],
    ["f'(x)", `${D('f')}'\\left(${D('x')}\\right)`, 'First derivative of a function'], ["f''(x)", `${D('f')}''\\left(${D('x')}\\right)`, 'Second derivative of a function'], ['f^{(n)}(x)', `${D('f')}^{\\left(${D('n')}\\right)}\\left(${D('x')}\\right)`, 'Derivative of order n of a function: a number, or a letter for the general formula'],
  ] },
  { id: 'layout', title: 'Layout', items: [
    ['a^{n}', `#@{a}^{${D('n')}}`, 'Power  ( ^ )'], ['a_{n}', `#@{a}_{${D('n')}}`, 'Subscript  ( _ )'], ['a_{n}^{m}', `#@{a}_{${D('n')}}^{${D('m')}}`, 'Subscript and power'],
    ['{}^{n}a', `{}^{${D('n')}}#@{a}`, 'Superscript on the left'], ['{}_{n}a', `{}_{${D('n')}}#@{a}`, 'Subscript on the left'], ['{}_{n}^{m}a', `{}_{${D('n')}}^{${D('m')}}#@{a}`, 'Both on the left'],
    ['{}_{k}^{l}a_{n}^{m}', `{}_{${D('k')}}^{${D('l')}}#@{a}_{${D('n')}}^{${D('m')}}`, 'In all four corners'], ['\\overset{b}{a}', `\\overset{${D('b')}}{#@{a}}`, 'Something small above'], ['\\underset{b}{a}', `\\underset{${D('b')}}{#@{a}}`, 'Something small below'],
    ['\\overset{b}{\\underset{c}{a}}', `\\overset{${D('b')}}{\\underset{${D('c')}}{#@{a}}}`, 'Something small above and below'], ['\\hat{a}', '\\hat{#@{a}}', 'Hat'], ['\\bar{a}', '\\bar{#@{a}}', 'Bar'],
    ['\\vec{a}', '\\vec{#@{a}}', 'Arrow'], ['\\tilde{a}', '\\tilde{#@{a}}', 'Tilde'],
  ] },
  { id: 'logic', title: 'Logic and sets', items: [
    ['\\land', '\\land ', 'And  ( and )'], ['\\lor', '\\lor ', 'Or  ( or )'], ['\\neg', '\\neg ', 'Not  ( not )'], ['\\cup', '\\cup ', 'Union  ( union )'], ['\\cap', '\\cap ', 'Intersection  ( intersect )'], ['\\in', '\\in ', 'Is in  ( in )'],
    ['\\Rightarrow', '\\Rightarrow ', 'If … then  ( => )'], ['\\Leftrightarrow', '\\Leftrightarrow ', 'If and only if  ( <=> )'], ['\\setminus', '\\setminus ', 'Without  ( minus )'], ['\\subseteq', '\\subseteq ', 'Is part of  ( subset )'], ['\\varnothing', '\\varnothing ', 'Empty set'], ['\\exists', '\\exists ', 'There is. Only to show: a line with it is not computed'], ['\\forall', '\\forall ', 'For all. Only to show: a line with it is not computed'],
    ['\\mathbb{N}', '\\mathbb{N}', 'Natural numbers 1, 2, 3, …'], ['\\mathbb{Z}', '\\mathbb{Z}', 'Whole numbers'], ['\\mathbb{Q}', '\\mathbb{Q}', 'Rational numbers'], ['\\mathbb{R}', '\\mathbb{R}', 'Real numbers'], ['\\mathbb{C}', '\\mathbb{C}', 'Complex numbers'],
  ] },
  { id: 'sym', title: 'Constants and relations', items: [
    ['\\pi', '\\pi', 'Pi'], ['\\exponentialE', '\\exponentialE', 'Euler’s number'], ['\\imaginaryI', '\\imaginaryI', 'Imaginary unit'], ['\\infty', '\\infty', 'Infinity  ( oo )'],
    [':=', '\\coloneq', 'Assign a name'], ['=', '=', 'Equation'], ['\\ne', '\\ne', 'Not equal'], ['<', '<', 'Less than'], ['>', '>', 'Greater than'], ['\\le', '\\le', 'At most  ( <= )'], ['\\ge', '\\ge', 'At least  ( >= )'], ['\\cdot', '\\cdot', 'Times  ( * )'], ['\\propto', '\\propto ', 'Proportional to. Only to show: a line with it is not computed'],
  ] },
  { id: 'greek', title: 'Greek', small: true, items: greek('alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigma tau upsilon phi chi psi omega Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu Nu Xi Omicron Pi Rho Sigma Tau Upsilon Phi Chi Psi Omega') },
  { id: 'matrix', title: 'Matrices and vectors', size: 'matrix', items: [
    ['A^{-1}', '#@{A}^{-1}', 'Inverse'], ['A^{\\top}', '#@{A}^{\\top}', 'Transpose'], ['\\det A', `\\det\\left(${D('A')}\\right)`, 'Determinant'],
    ['\\bullet', '\\bullet ', 'Dot product: put it between two vectors'], ['\\times', '\\times ', 'Cross product: put it between two vectors'], ['\\langle u,v\\rangle', `\\left\\langle ${D('u')},${D('v')}\\right\\rangle`, 'Inner product, of vectors or matrices  ( inner(u, v) )'],
    ['\\otimes', '\\otimes ', 'Outer product: put it between two vectors. Between matrices it is the Kronecker product'], ['\\left\\Vert v\\right\\Vert', `\\left\\Vert ${D('v')}\\right\\Vert`, 'Length of a vector  ( norm(v) )'], ['\\cdot', '\\cdot ', 'Matrix product: put it between two matrices  ( * )'],
    ['\\begin{cases}a&x<0\\\\b&x\\ge0\\end{cases}', `\\begin{cases}${D('a')}&${D('x<0')}\\\\${D('b')}&${D('x\\ge0')}\\end{cases}`, 'Piecewise', 'wide'],
    ['a\\mathbf{e}_{x}+b\\mathbf{e}_{y}+c\\mathbf{e}_{z}', `${D('a')}\\cdot\\mathbf{e}_{x}+${D('b')}\\cdot\\mathbf{e}_{y}+${D('c')}\\cdot\\mathbf{e}_{z}`, 'Vector written with the unit vectors ex, ey and ez', 'full'],
  ] },
  { id: 'table', title: 'Tables', size: 'table', items: [] },
  { id: 'units', title: 'Units', units: [
    ['Length', 'km m dm cm mm µm nm in ft yd mi'], ['Area', 'km^2 ha m^2 dm^2 cm^2 mm^2 ft^2 acre'], ['Volume', 'm^3 dm^3 cm^3 L dL cL mL µL gal cup'], ['Mass and weight', 't kg g mg µg lb oz N'],
    ['Amount and concentration', 'mol mmol µmol mol/L mmol/L µmol/L mol/m^3 g/mol g/L mg/mL % ppm'], ['Time', 'yr wk d h min s ms Hz'], ['Speed and acceleration', 'm/s km/h mph kn m/s^2'], ['Temperature', 'K °C °F'], ['Density', 'kg/m^3 g/cm^3 g/mL'],
    ['Force and pressure', 'N kN lbf Pa kPa bar atm mmHg psi'], ['Energy and power', 'J kJ kWh cal kcal eV W kW hp kJ/mol J/(mol*K) J/(kg*K)'], ['Electricity', 'A mA V mV Ω kΩ C F µF H S T Wb'], ['Angles and data', 'deg rad rev bit B kB MB GB'],
  ] },
  // Where there is nothing to compute, a line with an arrow is only shown
  { id: 'arrows', title: 'Arrows', small: true, items: [
    ['\\rightarrow', '\\rightarrow ', 'Arrow to the right: a reaction, or “goes to”  ( -> )'], ['\\leftarrow', '\\leftarrow ', 'Arrow to the left'], ['\\leftrightarrow', '\\leftrightarrow ', 'Arrow both ways: resonance'], ['\\Rightarrow', '\\Rightarrow ', 'If … then  ( => )'], ['\\Leftarrow', '\\Leftarrow ', 'Follows from'], ['\\Leftrightarrow', '\\Leftrightarrow ', 'If and only if  ( <=> )'],
    ['\\rightleftharpoons', '\\rightleftharpoons ', 'Equilibrium'], ['\\leftrightharpoons', '\\leftrightharpoons ', 'Equilibrium, the other way round'], ['\\rightleftarrows', '\\rightleftarrows ', 'Reaction both ways'], ['\\leftrightarrows', '\\leftrightarrows ', 'Reaction both ways, the other way round'], ['\\mapsto', '\\mapsto ', 'Is sent to: f := x ↦ x² makes a function'], ['\\hookrightarrow', '\\hookrightarrow ', 'Arrow with a hook'],
    ['\\uparrow', '\\uparrow ', 'Up: a gas that escapes'], ['\\downarrow', '\\downarrow ', 'Down: a solid that settles'], ['\\updownarrow', '\\updownarrow ', 'Up and down'], ['\\Uparrow', '\\Uparrow ', 'Double arrow up'], ['\\Downarrow', '\\Downarrow ', 'Double arrow down'], ['\\rightsquigarrow', '\\rightsquigarrow ', 'Wavy arrow'],
    ['\\nearrow', '\\nearrow ', 'Increasing'], ['\\searrow', '\\searrow ', 'Decreasing'], ['\\nwarrow', '\\nwarrow ', 'Up to the left'], ['\\swarrow', '\\swarrow ', 'Down to the left'], ['\\nrightarrow', '\\nrightarrow ', 'Does not go to'], ['\\nRightarrow', '\\nRightarrow ', 'Does not imply'],
    ['\\rightharpoonup', '\\rightharpoonup ', 'Half arrow above'], ['\\rightharpoondown', '\\rightharpoondown ', 'Half arrow below'], ['\\circlearrowleft', '\\circlearrowleft ', 'Turning left'], ['\\circlearrowright', '\\circlearrowright ', 'Turning right'], ['\\curvearrowleft', '\\curvearrowleft ', 'Curved to the left'], ['\\curvearrowright', '\\curvearrowright ', 'Curved to the right'],
    ['\\xrightarrow{a}', `\\xrightarrow{${D('a')}}`, 'Arrow with something above it', 'wide'], ['\\xrightarrow[b]{a}', `\\xrightarrow[${D('b')}]{${D('a')}}`, 'Arrow with something above and below it', 'wide'], ['\\xleftarrow{a}', `\\xleftarrow{${D('a')}}`, 'Arrow to the left with something above it', 'wide'],
    ['\\xrightleftharpoons{a}', `\\xrightleftharpoons{${D('a')}}`, 'Equilibrium with something above it', 'wide'], ['\\xrightleftharpoons[b]{a}', `\\xrightleftharpoons[${D('b')}]{${D('a')}}`, 'Equilibrium with something above and below it', 'wide'], ['\\xRightarrow{a}', `\\xRightarrow{${D('a')}}`, 'Double arrow with something above it', 'wide'],
  ] },
  { id: 'py', title: 'Python', words: true, items: [
    { word: 'for', math: 'for n in range(1,6):\n    n^2', code: 'for i in range(1, 6):\n    print(i)' }, { word: 'while', math: 'n:=0\nwhile n<5:\n    n=n+1\n    n^2', code: 'n = 0\nwhile n < 5:\n    n += 1\nn' }, { word: 'if', math: 'n:=5\nif n>0:\n    print("positive")\nelse:\n    print("not positive")', code: 'if n > 0:\n    print("positive")\nelse:\n    print("not positive")' },
    { word: 'def', math: 'def g(x):\n    return x^2\ng(3)', code: 'def f(x):\n    return x**2\n\nf(3)' }, { word: 'list', code: '[k**2 for k in range(10)]' }, { word: 'numpy', code: 'a = np.linspace(0, 1, 5)\na' }, { word: 'scipy', code: 'from scipy import optimize\noptimize.brentq(lambda t: t**3 - 2, 0, 2)' },
    { word: 'pyplot', code: 'xs = np.linspace(0, 10, 200)\nplt.plot(xs, np.sin(xs))\nplt.show()' },
  ] },
];

// Every entry starts as its own name, m with its row and column, until something is typed there
export const matrix = (rows, columns, name = 'm') => `\\begin{bmatrix}${Array.from({ length: rows }, (_, i) => Array.from({ length: columns }, (_, j) => D(`${name}_{${i + 1},${j + 1}}`)).join('&')).join('\\\\')}\\end{bmatrix}`;
for (const p of PALETTES) if (['expr', 'calc', 'layout', 'matrix', 'arrows'].includes(p.id)) for (const it of p.items) it[0] = paint(it[0]);
