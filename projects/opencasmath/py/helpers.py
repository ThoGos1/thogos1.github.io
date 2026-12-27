# --- table
class Table(pd.DataFrame):
    """A DataFrame where T[row, column] picks a cell by position, counting from 0."""
    @property
    def _constructor(self):
        return Table

    @staticmethod
    def _by_position(key):
        return isinstance(key, tuple) and len(key) == 2 and all(isinstance(k, (int, slice, Integer)) for k in key)

    def __getitem__(self, key):
        if self._by_position(key):
            value = self.iloc[tuple(k if isinstance(k, slice) else int(k) for k in key)]
            return value.item() if hasattr(value, 'item') and not hasattr(value, 'index') else value
        return super().__getitem__(int(key) if isinstance(key, Integer) else key)

    def __setitem__(self, key, value):
        if self._by_position(key):
            row, column = (k if isinstance(k, slice) else int(k) for k in key)
            if isinstance(value, Basic):
                value = int(value) if value.is_Integer else float(value) if value.is_number else value
            if isinstance(column, int) and not isinstance(value, int):
                name = self.columns[column]
                if self.dtypes.iloc[column] != object:
                    super().__setitem__(name, self[name].astype(float if isinstance(value, float) else object))
            self.iloc[row, column] = value
        else:
            super().__setitem__(key, value)

# --- approx
def approx(value, digits=10):
    """Numerical value of an expression, or of everything inside a list or dict."""
    if isinstance(value, dict):
        return {approx(k, digits): approx(v, digits) for k, v in value.items()}
    if isinstance(value, (list, tuple, set)):
        return type(value)(approx(v, digits) for v in value)
    if hasattr(value, 'round') and hasattr(value, 'columns'):
        return value.round(digits)
    try:
        return N(value, digits)
    except Exception:
        return value

# --- format
from sympy.printing.latex import LatexPrinter
from sympy.printing.precedence import PRECEDENCE
from sympy.printing.str import StrPrinter

# code -> (sign, decimals)
CURRENCIES = {'USD': ('$', 2), 'EUR': ('€', 2), 'GBP': ('£', 2), 'JPY': ('¥', 0), 'CNY': ('CN¥', 2), 'KRW': ('₩', 0), 'INR': ('₹', 2), 'CHF': ('CHF', 2), 'DKK': ('kr', 2), 'NOK': ('kr', 2), 'SEK': ('kr', 2)}

def _written(x, style, digits=6, form='text'):
    """A number as text, as LaTeX, or as 'plain' text that can be calculated with"""
    from decimal import Context, Decimal, ROUND_HALF_UP
    context, d = Context(prec=2000, rounding=ROUND_HALF_UP), Decimal(str(x))
    if not d.is_finite():
        return str(x)
    if style == 'scientific':
        if d == 0:
            return '0'
        number, power = f'{Context(prec=digits, rounding=ROUND_HALF_UP).plus(d):.{digits - 1}E}'.split('E')
        return rf'{number} \cdot 10^{{{int(power)}}}' if form == 'latex' else f'{number}e{int(power):+d}'
    sign, places = CURRENCIES[style]
    if d.adjusted() > 60:
        return _written(x, 'scientific', 6, form)
    d = d.quantize(Decimal(1).scaleb(-12), context=context)  # 1.005 is stored as 1.00499999999999989…
    d = d.quantize(Decimal(1).scaleb(-places), context=context)
    if form == 'plain':
        return f'{abs(d) if d == 0 else d:f}'
    minus, number, space = '-' if d < 0 else '', f'{abs(d):,f}', ' '
    after, apart = sign == 'kr', sign == 'CHF'
    if form == 'latex':
        number, sign, space = number.replace(',', '{,}'), r'\$' if sign == '$' else rf'\text{{{sign}}}', r'\,'
    return f'{minus}{number}{space}{sign}' if after else f'{minus}{sign}{space if apart else ""}{number}'

class _FormattedLatex:
    def _print_Float(self, x):
        return _written(x, self.style, self.digits, 'latex')
    _print_Zero = _print_Float
    def parenthesize(self, item, level, *args, **kwargs):
        tex = super().parenthesize(item, level, *args, **kwargs)
        return rf'\left({tex}\right)' if isinstance(item, Float) and item >= 0 and level >= PRECEDENCE['Pow'] else tex

class _FormattedText:
    def _print_Float(self, x):
        return _written(x, self.style, self.digits, self.form)
    _print_Zero = _print_Float

def _formatted(printer, style, digits, form='text'):
    """This printer, but with its numbers in a format"""
    mixin = _FormattedLatex if issubclass(printer, LatexPrinter) else _FormattedText
    return type('_Formatted', (mixin, printer), {'style': style, 'digits': digits, 'form': form})

def _to_format(value, precision):
    """Decimals for every number. Those in an exponent keep their usual look: x^0.5, not x^$0.50"""
    if isinstance(value, dict):
        return {_to_format(k, precision): _to_format(v, precision) for k, v in value.items()}
    if isinstance(value, (list, tuple, set)):
        return type(value)(_to_format(v, precision) for v in value)
    if isinstance(value, (bool, str)):
        return value
    try:
        value = N(value, precision)
        if value.has(Float):
            usual = lambda f: Symbol(f'{abs(float(f)):.6g}') * (-1 if f < 0 else 1)
            power = lambda e: isinstance(e, (Pow, exp)) and e.exp.has(Float)
            value = value.replace(power, lambda e: e.func(*e.args[:-1], e.args[-1].xreplace({f: usual(f) for f in e.args[-1].atoms(Float)})))
    except Exception:
        pass
    return value

class NumberFormat:
    """A value that shows its numbers in a format"""
    def __init__(self, value, style, digits):
        self.style, self.digits = style, digits
        self.value = _to_format(value, digits + 10 if style == 'scientific' else 40)
    def __repr__(self):
        return _formatted(StrPrinter, self.style, self.digits)().doprint(self.value)
    def _latex(self, printer=None):
        return _formatted(type(printer) if isinstance(printer, LatexPrinter) else LatexPrinter, self.style, self.digits)().doprint(self.value)

def number_format(value, style='scientific', digits=6):
    """Show numbers as 1.23e+5 (style 'scientific') or as money (style 'USD', 'EUR', 'KRW', ...)."""
    if hasattr(value, 'columns') and hasattr(value, 'iloc'):  # a table
        number = lambda x: hasattr(x, '__float__') and not isinstance(x, (bool, str)) and type(x).__name__ != 'bool' and x == x and (not hasattr(x, 'is_number') or x.is_number)
        return value.apply(lambda column: column.astype(object).map(lambda x: _written(N(x, 40) if hasattr(x, 'is_number') else x, style, digits) if number(x) else x))
    return NumberFormat(value, style, digits)

# --- orthogonalize
def orthogonalize(vectors, inner, normalized=False):
    """Gram-Schmidt with an inner product of your own, such as an integral for polynomials."""
    found = []
    for v in vectors:
        w = expand(v - Add(*[inner(v, q) / inner(q, q) * q for q in found]))
        if w != 0:
            found.append(w)
    return [expand(simplify(q / sqrt(inner(q, q)))) for q in found] if normalized else found

# --- display
def display(*values):
    for value in values:
        pprint(value)

# --- matdot
def matdot(a, b):
    """a . b: the dot product of two vectors, otherwise the matrix product."""
    a, b = (Matrix(m) if isinstance(m, (list, tuple)) else m for m in (a, b))
    if isinstance(a, MatrixBase) and isinstance(b, MatrixBase):
        if 1 in a.shape and 1 in b.shape and a.shape == b.shape:
            return a.dot(b)
        product = a * b
        return product[0] if product.shape == (1, 1) else product
    return a * b

# --- matcross
def matcross(a, b):
    """The cross product of two vectors with 3 parts, otherwise the matrix product."""
    return a.cross(b) if len(a) == 3 == len(b) and 1 in a.shape and 1 in b.shape else a * b

# --- inner
def inner(u, v):
    """Inner product: the sum of u_i conjugate(v_i), also for matrices. Letters count as real numbers."""
    if isinstance(u, (list, tuple)) or isinstance(v, (list, tuple)):
        u, v = Matrix(u), Matrix(v)
    if isinstance(u, MatrixBase) and isinstance(v, MatrixBase):
        if u.shape != v.shape and not (1 in u.shape and 1 in v.shape and len(u) == len(v)):
            raise ValueError(f'The sizes {u.rows} × {u.cols} and {v.rows} × {v.cols} do not fit together')
        return Add(*[inner(a, b) for a, b in zip(u, v)])
    v = conjugate(v)
    return u * v.subs({conjugate(s): s for s in v.free_symbols})

# --- outer
def outer(u, v):
    """Outer product of two vectors, a matrix with every u_i v_j. For matrices the Kronecker product."""
    u, v = (Matrix(m) if isinstance(m, (list, tuple)) else m for m in (u, v))
    if isinstance(u, MatrixBase) and isinstance(v, MatrixBase):
        return Matrix(len(u), len(v), lambda i, j: u[i] * v[j]) if 1 in u.shape and 1 in v.shape else kronecker_product(u, v)
    return u * v

# --- linear_solve
def linear_solve(A, b=None, free='t'):
    """Solve A x = b, for each column of b. Unknowns that can be chosen freely are called t_1, t_2, ... after their column."""
    A = Matrix(A)
    if b is None:
        A, b = A[:, :-1], A[:, -1]
    b, columns = Matrix(b), []
    for k in range(b.cols):
        names = symbols(f"{free if b.cols == 1 else f'{free}_{k + 1}'}_1:{A.cols + 1}")
        solutions = linsolve((A, b[:, k]), *names)
        if not solutions:
            raise ValueError('The equations contradict each other, so there is no solution')
        columns.append(Matrix(list(solutions)[0]))
    return Matrix.hstack(*columns)

# --- rows
def row_operation(A, rows, factor=None):
    """Row operations, with rows counted from 1. [i, j]: swap the two. i, c: multiply row i by c. [i, j], c: add c times row j to row i."""
    A = Matrix(A)
    i, j = rows if isinstance(rows, (list, tuple)) else (rows, None)
    if not all(1 <= r <= A.rows for r in (i, j) if r is not None):
        raise ValueError(f'The rows are numbered from 1 to {A.rows}')
    if j is None:
        A[i - 1, :] = factor * A[i - 1, :]
    elif factor is None:
        A[i - 1, :], A[j - 1, :] = A[j - 1, :], A[i - 1, :]
    else:
        A[i - 1, :] = A[i - 1, :] + factor * A[j - 1, :]
    return A.applyfunc(expand)

# --- submatrix
def submatrix(A, rows=(), columns=()):
    """A without these rows and columns, counted from 1."""
    A = Matrix(A)
    rows, columns = (list(k) if isinstance(k, (list, tuple)) else [k] for k in (rows, columns))
    return A[[r for r in range(A.rows) if r + 1 not in rows], [c for c in range(A.cols) if c + 1 not in columns]]

# --- basis_of
def basis_of(vectors):
    """The vectors that are left when those that depend on earlier ones are taken out."""
    A = Matrix.hstack(*[Matrix(v) for v in vectors])
    return [A[:, k] for k in A.rref()[1]]

# --- vandermonde
def vandermonde(numbers):
    """The matrix with rows 1, a, a**2, ... for each number a."""
    return Matrix(len(numbers), len(numbers), lambda i, j: numbers[i]**j)

# --- vec
def vec(value):
    """The entries of a matrix below each other in one column, column by column."""
    return Matrix([value[i, j] for j in range(value.cols) for i in range(value.rows)])

# --- mapping_matrix
def mapping_matrix(f, basis, target=None):
    """The matrix of a linear map f with respect to a basis, and another one for what comes out. Vectors, matrices or polynomials."""
    images = [f(b) for b in basis]
    target = list(target or basis)
    unknowns = [Dummy(f'c{k}') for k in range(len(target))]
    combined = target[0] * unknowns[0]
    for b, c in zip(target[1:], unknowns[1:]):
        combined += b * c
    columns = []
    for image in images:
        difference = combined - image
        if isinstance(difference, MatrixBase):
            equations = list(difference)
        else:
            letters = sorted(set().union(*[sympify(b).free_symbols for b in target]), key=str)
            equations = Poly(expand(difference), *letters).coeffs() if letters else [difference]
        found = solve(equations, unknowns, dict=True)
        if not found:
            raise ValueError('What comes out is not a combination of the basis')
        columns.append(Matrix([found[0].get(c, 0) for c in unknowns]))
    return Matrix.hstack(*columns)

# --- truth_table
def truth_table(*statements):
    """T or F for every statement, for all values of its letters."""
    import pandas as pd
    from itertools import product as every
    letters = sorted(set().union(*[sympify(s).free_symbols for s in statements]), key=str)
    show = lambda v: 'T' if v == True else 'F' if v == False else str(v)
    marks = {'And': ' ∧ ', 'Or': ' ∨ ', 'Implies': ' ⇒ ', 'Equivalent': ' ⇔ ', 'Xor': ' ⊕ '}
    def name(s, outer=True):
        kind = type(s).__name__
        if kind == 'Not':
            return '¬' + name(s.args[0], False)
        if kind in marks:
            parts = s.args if kind == 'Implies' else sorted(s.args, key=default_sort_key)
            text = marks[kind].join(name(a, False) for a in parts)
            return text if outer else f'({text})'
        return str(s)
    table = pd.DataFrame([[show(v) for v in values] + [show(sympify(s).subs(dict(zip(letters, values)))) for s in statements] for values in every([True, False], repeat=len(letters))],
                         columns=[str(x) for x in letters] + [name(sympify(s)) for s in statements])
    table.index += 1
    return table

# --- equivalent
def equivalent(a, b):
    """Whether two logical statements are always both true or both false."""
    return not satisfiable(Xor(a, b))

# --- tautology
def tautology(statement):
    """Whether a logical statement is always true."""
    return not satisfiable(Not(statement))

# --- sets
def _as_set(s):
    return s if isinstance(s, Set) else FiniteSet(*s)

def union(*sets):
    """Everything that is in at least one of the sets."""
    return Union(*map(_as_set, sets))

def intersection(*sets):
    """Everything that is in all of the sets."""
    return Intersection(*map(_as_set, sets))

def set_minus(a, b):
    """Everything in a that is not in b."""
    return Complement(_as_set(a), _as_set(b))

def is_subset(a, b):
    """Whether everything in a is also in b."""
    return _as_set(a).is_subset(_as_set(b))

def is_in(x, s):
    """Whether x is one of the things in s."""
    return Contains(x, _as_set(s))

# --- rectangular
def rectangular(value):
    """Complex numbers as a + b I, also inside lists and matrices. Anything else stays as it is."""
    if isinstance(value, (list, tuple)):
        return type(value)(rectangular(v) for v in value)
    if isinstance(value, dict):
        return {rectangular(k): v for k, v in value.items()}
    if isinstance(value, MatrixBase):
        return value.applyfunc(rectangular)
    if not isinstance(value, Expr) or not value.has(I) or value.free_symbols or not value.is_number:
        return value
    parts = [simplify(p) for p in expand_complex(expand(value)).as_real_imag()]
    return value if any(p.has(atan, atan2, re, im, arg) for p in parts) else parts[0] + parts[1] * I

# --- polar
def polar(value):
    """A complex number as r e^(i v), with v between -pi and pi. A list is done one by one."""
    if isinstance(value, (list, tuple, set)):
        return [polar(v) for v in value]
    a, b = (simplify(p) for p in expand_complex(value).as_real_imag())
    size, angle = sqrtdenest(simplify(sqrt(a**2 + b**2))), simplify(atan2(b, a)) if (a, b) != (0, 0) else 0
    if angle == 0:
        return size
    return Mul(size, exp(I * angle, evaluate=False), evaluate=False) if size != 1 else exp(I * angle, evaluate=False)

# --- solve_real
def solve_real(equations, *unknowns):
    """Real solutions only. This also works with absolute values."""
    names = list(unknowns[0]) if unknowns and isinstance(unknowns[0], (list, tuple)) else list(unknowns)
    names = names or sorted(sympify(equations).free_symbols, key=str)
    real = {v: Symbol(v.name, real=True) for v in names}
    back = {r: v for v, r in real.items()}
    system = [sympify(e).subs(real) for e in (equations if isinstance(equations, (list, tuple)) else [equations])]
    try:
        found = solve(system if len(system) > 1 else system[0], *real.values())
    except NotImplementedError:
        found = solveset(system[0], *real.values(), S.Reals)
        found = sorted(found) if isinstance(found, FiniteSet) else found
    undo = lambda v: {undo(k): undo(w) for k, w in v.items()} if isinstance(v, dict) else type(v)(undo(w) for w in v) if isinstance(v, (list, tuple)) else v.subs(back)
    return undo(found)

# --- solve_complex
def solve_complex(equations, z):
    """Complex solutions of equations with |z|, Re z, Im z or the conjugate of z. If there is a whole curve of them, its equation for z = x + y I."""
    x, y = symbols('x y', real=True)
    length = lambda w: sqrt(expand(Add(*[p**2 for p in expand(w).as_real_imag()])))
    system = []
    for e in equations if isinstance(equations, (list, tuple)) else [equations]:
        left, right = (e.lhs, e.rhs) if isinstance(e, Equality) else (e, Integer(0))
        left, right = (sympify(side).subs(z, x + I * y).replace(Abs, length) for side in (left, right))
        if all(side.is_number or side.as_coeff_Mul()[1].is_Pow for side in (left, right)) and any(side.is_Pow or side.as_coeff_Mul()[1].is_Pow for side in (left, right)):
            left, right = left**2, right**2  # |z - a| = r
        system += [p for p in expand(left - right).as_real_imag() if simplify(p) != 0]
    found = [s for s in solve(system, [x, y], dict=True) if all(v.is_real is not False for v in s.values())]
    if any(len(s) < 2 or any(v.free_symbols for v in s.values()) for s in found):
        return [Eq(expand(p), 0).subs({x: Symbol('x'), y: Symbol('y')}) for p in system]
    return [simplify(s[x]) + simplify(s[y]) * I for s in found]

# --- factor_over
def factor_over(expression, field='complex'):
    """Factor a polynomial in one letter completely, over the complex or the real numbers."""
    x = sorted(expression.free_symbols, key=str)[0]
    p = Poly(expression, x)
    found = roots(p)
    if sum(found.values()) < p.degree():
        found = {r: p.nroots().count(r) for r in p.nroots()}
    result, left = [p.LC()] if p.LC() != 1 else [], dict(found)
    for r, times in found.items():
        if r not in left:
            continue
        del left[r]
        r = expand_complex(r)
        if field == 'real' and simplify(im(r)) != 0:
            pair = next(s for s in left if simplify(expand_complex(s) - conjugate(r)) == 0 or abs(N(s - conjugate(r))) < 1e-9)
            del left[pair]
            result.append((x**2 - simplify(2 * re(r)) * x + simplify(expand(re(r)**2 + im(r)**2)))**times)
        else:
            result.append((x - r)**times)
    return Mul(*result, evaluate=False)

# --- recursion
class Recursion:
    """A function given by start values and a rule, such as f(1) = 1 and f(n) = 2 f(n - 1) + 1"""
    def __init__(self, name):
        self.name, self.start, self.rule, self.known = name, {}, None, {}

    def __call__(self, *at):
        at = tuple(map(sympify, at))
        if at in self.start:
            return self.start[at]
        if self.rule is None or not all(a.is_Integer for a in at):
            return Function(self.name)(*at)
        first = min((k[0] for k in self.start), default=at[0])
        if at[0] < first:
            raise ValueError(f'{self.name}({at[0]}) is not defined: the start values begin at {self.name}({first})')
        if at not in self.known:
            if len(at) == 1 and at[0] - first > 50:  # from the bottom up, so that large numbers work too
                for k in range(first, at[0]):
                    self(k)
            self.known[at] = expand(self.rule(*at))
        return self.known[at]

    def _repr_latex_(self):
        return f'$\\displaystyle {self._latex()}$'

    def __repr__(self):
        return ', '.join(f"{self.name}({', '.join(map(str, k)) if isinstance(k, tuple) else k}) = {v}" for k, v in self.start.items()) or self.name

    def _latex(self, printer=None):
        lines = [f'{latex(Function(self.name)(*k))} = {latex(v)}' for k, v in self.start.items()]
        if self.rule:
            letters = symbols(self.rule.__code__.co_varnames[:self.rule.__code__.co_argcount])
            lines.append(f'{latex(Function(self.name)(*letters))} = {latex(self.rule(*letters))}')
        return r',\quad '.join(lines)

def recursion(name, earlier, start=None, rule=None):
    """Add a start value or the rule to a function that is given step by step."""
    f = Recursion(name)
    if isinstance(earlier, Recursion):
        f.start, f.rule = dict(earlier.start), earlier.rule
    for at, value in (start or {}).items():
        f.start[tuple(map(sympify, at if isinstance(at, tuple) else (at,)))] = sympify(value)
    f.rule = rule or f.rule
    return f

# --- alternating_sum
def alternating_sum(term, *ranges):
    """A sum whose sign changes. SymPy needs to know that k is a whole number."""
    whole = {k: Dummy(str(k), integer=True) for k, _, _ in ranges}
    total = summation(sympify(term).subs(whole), *[(whole[k], a, b) for k, a, b in ranges])
    return simplify(total).subs({d: k for k, d in whole.items()})

# --- curl
def curl(F, variables):
    """Curl (rotation) of a vector field with three parts."""
    (P, Q, R), (x, y, z) = Matrix(F), variables
    return Matrix([diff(R, y) - diff(Q, z), diff(P, z) - diff(R, x), diff(Q, x) - diff(P, y)])

# --- divergence
def divergence(F, variables):
    """Divergence of a vector field."""
    return Add(*[diff(part, v) for part, v in zip(Matrix(F), variables)])

# --- nabla
def _field(f):
    """An expression or vector, and the variables that nabla goes through: x, y, z if they are in it, or else all of them."""
    if callable(f) and not isinstance(f, (Basic, MatrixBase)):  # f instead of f(x, y)
        f = f(*symbols(list(f.__code__.co_varnames[:f.__code__.co_argcount])))
    elif isinstance(f, Lambda):
        f = f(*f.variables)
    f = Matrix(f) if isinstance(f, (list, tuple, MatrixBase)) else sympify(f)
    names = {v.name: v for v in f.free_symbols}
    if isinstance(f, Symbol) and f.name not in ('x', 'y', 'z'):
        raise ValueError(f'{f} has no value yet. Give it one first, such as {f} := x^2*y')
    if isinstance(f, MatrixBase) or any(n in names for n in 'xyz'):
        last = max([i + 1 for i, n in enumerate('xyz') if n in names] + ([len(f)] if isinstance(f, MatrixBase) else []))
        return f, [names.get(n, Symbol(n)) for n in 'xyz'[:last]]
    return f, sorted(f.free_symbols, key=str)

def nabla(f):
    """The gradient."""
    f, variables = _field(f)
    if isinstance(f, MatrixBase):
        raise ValueError('The gradient needs a function, not a vector. For a vector, write a dot or a cross after nabla')
    return Matrix([diff(f, v) for v in variables])

def nabla_dot(F):
    """The divergence of a vector field. A function has a gradient instead."""
    F, variables = _field(F)
    if not isinstance(F, MatrixBase):
        return nabla(F)
    if len(F) != len(variables):
        raise ValueError(f'The divergence needs a vector with {len(variables)} parts')
    return Add(*[diff(part, v) for part, v in zip(F, variables)])

def nabla_cross(F):
    """The curl of a vector field with three parts."""
    F, variables = _field(F)
    if isinstance(F, MatrixBase) and len(F) == 2:  # flat
        F, variables = Matrix([*F, 0]), (variables + [Symbol('z')])[:3]
    if not isinstance(F, MatrixBase) or len(F) != 3:
        raise ValueError('The curl needs a vector with 3 parts')
    (P, Q, R), (x, y, z) = F, variables
    return Matrix([diff(R, y) - diff(Q, z), diff(P, z) - diff(R, x), diff(Q, x) - diff(P, y)])

def laplacian(f):
    """The sum of the second derivatives."""
    f, variables = _field(f)
    return sum((diff(f, v, 2) for v in variables), zeros(*f.shape) if isinstance(f, MatrixBase) else Integer(0))

# --- nth_derivative
def nth_derivative(f, x, n):
    """The derivative of order n. When n is a letter it is a whole number from 1, and a formula is given if there is a known one."""
    f, n = sympify(f), sympify(n)
    if n.is_number:
        return diff(f, x, n)
    def one(g):  # the formula for g, or None
        base, power = g.as_base_exp()
        inner = g.args[0] if isinstance(g, (sin, cos, log)) else power if not base.has(x) else base
        a = diff(inner, x)
        if a.has(x):
            return None
        if isinstance(g, (sin, cos)):
            return a**n * g.func(inner + n * pi / 2)
        if isinstance(g, log):
            return (-1)**(n - 1) * factorial(n - 1) * a**n / inner**n
        if not base.has(x):
            return (a * log(base))**n * g
        if power.has(x):
            return None
        if power.is_integer and power.is_negative:
            return (-a)**n * factorial(n - power - 1) / factorial(-power - 1) * base**(power - n)
        return a**n * (factorial(power) / factorial(power - n) if power.is_integer else ff(power, n)) * base**(power - n)
    total = 0
    for term in Add.make_args(expand_mul(f) if f.is_polynomial(x) or not f.is_rational_function(x) else apart(f, x)):
        c, g = term.as_independent(x, as_Add=False)
        if g == 1:
            continue
        r = one(g)
        if r is None:  # a polynomial times something with a known formula
            p, h = Mul(*[q for q in Mul.make_args(g) if q.is_polynomial(x)]), Mul(*[q for q in Mul.make_args(g) if not q.is_polynomial(x)])
            if p == 1 or not (isinstance(h, (sin, cos)) or not h.as_base_exp()[0].has(x)) or one(h) is None:
                return Derivative(f, (x, n))
            r = sum(expand_func(binomial(n, k)) * diff(p, x, k) * one(h).subs(n, n - k) for k in range(degree(p, x) + 1))
        total += c * r
    return sympify(total)

# --- mtaylor
def mtaylor(expression, at, n=6):
    """Taylor polynomial around a point, keeping terms of total degree below n."""
    if not getattr(sympify(n), 'is_Integer', False):
        raise ValueError(f'The order {n} has to be a whole number. Give the names in it a value first')
    h, steps = Dummy('h'), {v: Dummy(str(v)) for v, _ in at}
    moved = sympify(expression).subs({v: a + h * steps[v] for v, a in at}, simultaneous=True)
    terms = expand(Add(*[diff(moved, h, k).subs(h, 0).doit() / factorial(k) for k in range(int(n))]))
    return collect(terms, list(steps.values())).subs({steps[v]: v - a for v, a in at}) if len(at) == 1 else terms.subs({steps[v]: v - a for v, a in at})

# --- complete_square
def complete_square(expression, variable=None):
    """Write x**2 + 2*x as (x + 1)**2 - 1, for every variable that is squared."""
    if isinstance(expression, Equality):
        return Eq(complete_square(expression.lhs, variable), complete_square(expression.rhs, variable))
    done, rest = Integer(0), expand(expression)
    for v in [variable] if variable is not None else sorted(rest.free_symbols, key=str):
        if rest.is_polynomial(v) and degree(rest, v) == 2:
            a, b, c = Poly(rest, v).all_coeffs()
            done, rest = done + a * (v + b / (2 * a))**2, expand(c - b**2 / (4 * a))
    return done + rest

# --- plots
import matplotlib.pyplot as plt
import numpy as np
from sympy.logic.boolalg import Boolean

def _listed(value):
    return list(value) if isinstance(value, (list, tuple, set, frozenset, Tuple, FiniteSet, MatrixBase)) else [value]

def _isrange(value):
    return isinstance(value, (tuple, Tuple)) and len(value) == 3 and isinstance(value[0], Symbol)

def _numbers(expression, variables, arrays):
    """Values of an expression; places where it is not a real number are left out."""
    expression = sympify(expression)
    unknown = sorted(str(s) for s in expression.free_symbols - set(variables))
    unknown += sorted({str(f.func) for f in expression.atoms(Function) if isinstance(f.func, type(Function('f'))) and f.func.__module__ is None})
    if unknown:
        raise ValueError(f"Can't draw this yet: give {' and '.join(unknown)} a value first, for example with :=")
    arrays = [np.asarray(a, dtype=float) for a in arrays]
    with np.errstate(all='ignore'):
        try:
            values = lambdify(variables, expression, 'numpy')(*[a.astype(complex) for a in arrays])
            values = np.asarray(values, dtype=complex) * np.ones(arrays[0].shape)
        except Exception:  # not in numpy: one value at a time
            flat = [complex(expression.subs(dict(zip(variables, map(Float, p)))).evalf()) for p in zip(*[a.ravel() for a in arrays])]
            values = np.array(flat).reshape(arrays[0].shape)
        values = np.where(np.isfinite(values) & (np.abs(values.imag) <= 1e-9 * (1 + np.abs(values.real))), values.real, np.nan)
        if np.isfinite(values).mean() < .1:  # v*sqrt(-1) is still real where v = 0
            global _reason
            try:
                _reason = _why(expression, variables, arrays) or _reason
            except Exception:  # then without a reason
                pass
        return values

def _ranges(ranges, expressions, count, default=(-10, 10)):
    """[(symbol, from, to)], filling in the variables that were given no range"""
    found = [(r[0], float(r[1]), float(r[2])) for r in ranges]
    names = sorted(set().union(*[sympify(e).free_symbols for e in expressions]) - {r[0] for r in found}, key=str)
    for spare in symbols('x y z'):
        if spare not in names and spare not in [r[0] for r in found]:
            names.append(spare)
    while len(found) < count:
        found.append((names.pop(0), *default))
    return found

def _straight(solids, ranges):
    """Limits that depend on the other variables, as in v = 0..u: those variables run from 0 to 1 instead"""
    ranges = [(r[0], sympify(r[1]), sympify(r[2])) for r in ranges]
    names = {r[0] for r in ranges}
    change = {v: a + (b - a) * Dummy(v.name) for v, a, b in ranges if (a.free_symbols | b.free_symbols) & names}
    if not change:
        return solids, ranges
    ranges = [(next(iter(change[v].atoms(Dummy))), 0, 1) if v in change else (v, a, b) for v, a, b in ranges]
    for _ in range(3):
        now = {v: e.subs(change, simultaneous=True) for v, e in change.items()}
        change = now
    if any(e.free_symbols & set(change) for e in change.values()):
        raise ValueError('These limits depend on each other in a circle. At least one variable needs numbers as limits')
    return [[sympify(e).subs(change, simultaneous=True) for e in s] for s in solids], ranges

def _grid(options, size, count):
    grid = options.get('grid') or options.get('numpoints') or size
    return [int(n) for n in (grid if isinstance(grid, (list, tuple)) else [grid] * count)]

_COLORS = ['#c0392b', '#1d3bd1', '#1e8e4a', '#c98a00', '#7a1fa2', '#0b7285', '#d6336c', '#555555']

_scene = None  # the picture that several plots are drawn in, while overlay() is busy
_reason = ''  # why the last expression has no real values

def _finish():
    global _reason
    _reason = ''
    if _scene is None:
        plt.show()

def overlay(*pictures, **options):
    """Several plots in one picture. Each is a function that draws, such as lambda: plot2d(sin(x))"""
    global _scene
    _scene, limits = {'ax': {}, 'used': 0, 'options': options}, {}
    try:
        for picture in pictures:
            picture()
            for kind, ax in _scene['ax'].items():
                for axis in 'xyz' if kind == 'space' else 'xy':
                    limits.setdefault((kind, axis), []).append(getattr(ax, f'get_{axis}lim')())
        for (kind, axis), found in limits.items():
            if not options.get('view'):
                getattr(_scene['ax'][kind], f'set_{axis}lim')(min(a for a, _ in found), max(b for _, b in found))
        if 'space' in _scene['ax']:
            _equal(_scene['ax']['space'], options)
    finally:
        _scene = None
    plt.show()

def _shared(kind, make, options, names, limits):
    """The axes of the common picture"""
    if kind not in _scene['ax']:
        _scene['ax'][kind] = make({**options, **_scene['options']}, names, limits)
    elif any(limits) or options.get('view'):
        _labels(_scene['ax'][kind], options, [getattr(_scene['ax'][kind], f'get_{a}label')() for a in ('xyz' if kind == 'space' else 'xy')], limits)
    return _scene['ax'][kind]

def _again(ax, draw):
    """Remember how to draw this for other limits, which is what zooming in OpenCADMath asks for"""
    ax.redraws = getattr(ax, 'redraws', []) + [draw]

def _redrawn(ax, draw):
    """For things that are drawn as a whole: take the old ones away and draw new ones"""
    now = draw(None, None)
    def again(x, y):
        nonlocal now
        for artist in now:
            artist.remove()
        now = draw(x, y)
    _again(ax, again)

def _colors(options, count):
    chosen = _listed(options.get('color', options.get('colour', options.get('line_color', []))))
    first = 0
    if _scene is not None and not chosen:  # go on with the next colours
        first, _scene['used'] = _scene['used'], _scene['used'] + count
    return [str(chosen[i % len(chosen)]).lower() if chosen else _COLORS[(first + i) % len(_COLORS)] for i in range(count)]

def _width(options, usual=1.6):
    return float(options.get('thickness', usual))

def _labels(ax, options, names, limits=()):
    for axis, name, limit in zip('xyz', _listed(options.get('labels', names)), list(limits) + [None] * 3):
        getattr(ax, f'set_{axis}label')(str(name))
        limit = limit or options.get(f'{axis}lim')
        if limit:
            getattr(ax, f'set_{axis}lim')(float(limit[0]), float(limit[1]))
    if options.get('title'):
        ax.set_title(str(options['title']))

def _flat(options, names, limits=()):
    """Axes for a plot in the plane"""
    if _scene is not None and not _scene.get('new'):
        _scene['new'] = True
        try:
            return _shared('flat', _flat, options, names, limits)
        finally:
            _scene['new'] = False
    ax = plt.figure(figsize=(6.4, 4.8)).add_subplot()
    view = options.get('view')
    if view:
        limits = view if isinstance(view, list) else [None, view]
    _labels(ax, options, names, limits)
    for axis in options.get('log', ''):
        getattr(ax, f'set_{axis}scale')('log')
    style = options.get('axes', 'frame' if options.get('log') else 'normal')
    if style == 'none':
        ax.set_axis_off()
    elif style not in ('frame', 'framed', 'boxed', 'box'):
        ax.spines[['top', 'right']].set_visible(False)
        ax.axhline(0, color='#888', lw=.7, zorder=0), ax.axvline(0, color='#888', lw=.7, zorder=0)
    if options.get('scaling') == 'constrained':
        ax.set_aspect('equal', adjustable='box')
    if options.get('gridlines'):
        ax.grid(alpha=.4)
    return ax

def _space(options, names=('', '', ''), limits=(), figure=None):
    """Axes for a plot in space"""
    if _scene is not None and figure is None and not _scene.get('new'):
        _scene['new'] = True
        try:
            return _shared('space', _space, options, names, limits)
        finally:
            _scene['new'] = False
    ax = (figure or plt.figure(figsize=(6.4, 5.2))).add_subplot(projection='3d')
    if 'orientation' in options:  # turn, and angle down from the z-axis
        turn, down = [float(a) for a in options['orientation']][:2]
        ax.view_init(elev=90 - down, azim=turn)
    view = options.get('view')
    if view:
        limits = view if isinstance(view, list) else [None, None, view]
    _labels(ax, options, names, limits)
    for axis in (ax.xaxis, ax.yaxis, ax.zaxis):
        axis.set_major_locator(plt.MaxNLocator(5))
    if options.get('axes') == 'none':
        ax.set_axis_off()
    ax.boxed = options.get('axes') in ('box', 'boxed')  # OpenCADMath draws the edges in front too
    return ax

def _surfaces(value):
    """Every surface in [x, y, z], <x, y, z>, a height, an equation with z, or a list or set of these"""
    if isinstance(value, Eq):
        z = Symbol('z')
        if z not in value.free_symbols:
            raise ValueError('An equation for a surface needs a z in it, as in z = x^2 + 5y')
        return [[None, None, height] for height in solve(value, z)]
    if isinstance(value, MatrixBase):
        return [list(value)]
    if isinstance(value, (set, frozenset, FiniteSet)):
        return [s for part in value for s in _surfaces(part)]
    if isinstance(value, (list, tuple, Tuple)):
        if len(value) == 3 and not any(isinstance(p, (list, tuple, set, MatrixBase)) for p in value):
            return [list(value)]
        return [s for part in value for s in _surfaces(part)]
    return [[None, None, value]]

def _draw_surfaces(ax, surfaces, u, v, options, size, extra=()):
    nu, nv = _grid(options, size, 2)
    U, V = np.meshgrid(np.linspace(*u[1:], nu), np.linspace(*v[1:], nv), indexing='ij')
    names, arrays = [u[0], v[0]] + [e[0] for e in extra], [U, V] + [np.full(U.shape, float(e[1])) for e in extra]
    plain, drawn = 'color' in options or 'colour' in options, []
    for i, (X, Y, Z) in enumerate(surfaces):
        if X is not None and not any(sympify(e).free_symbols for e in (X, Y, Z)):  # a point
            ax.scatter(float(X), float(Y), float(Z), color=_COLORS[0], s=50, depthshade=False)
            drawn.append([np.array([float(e)]) for e in (X, Y, Z)])
            continue
        X, Y = (U, V) if X is None else (_numbers(X, names, arrays), _numbers(Y, names, arrays))
        Z = _numbers(Z, names, arrays)
        points = [np.where(np.isfinite(X + Y + Z), a, np.nan) for a in (X, Y, Z)]
        real = np.isfinite(points[2])
        if (real[1:, 1:] & real[:-1, 1:] & real[1:, :-1] & real[:-1, :-1]).any():  # more than an edge
            flat = np.nanmax(points[2]) - np.nanmin(points[2]) < 1e-12
            colour = dict(color=_colors(options, len(surfaces))[i]) if plain else dict(color='#2a9d8f') if flat else dict(cmap='viridis')
            ax.plot_surface(*points, rcount=nu, ccount=nv, linewidth=.15 * _width(options), edgecolor='#0005', alpha=1 - float(options.get('transparency', .35 if _scene or len(surfaces) > 1 and any(X is not None and not any(sympify(e).free_symbols for e in s) for s in surfaces for X in s[:1]) else 0)), **colour)
            drawn.append(points)
    return drawn

def _limits(drawn):
    return [(float(np.nanmin(np.concatenate([p[k].ravel() for p in drawn]))), float(np.nanmax(np.concatenate([p[k].ravel() for p in drawn])))) for k in range(3)]

def _equal(ax, options):
    if options.get('scaling') == 'constrained':
        spans = [max(b - a, 1e-9) for a, b in (ax.get_xlim(), ax.get_ylim(), ax.get_zlim())]
        ax.set_box_aspect([max(s, max(spans) / 12) for s in spans])

def _nothing(ax):
    global _reason
    print('Nothing to draw: ' + (_reason or 'the expression is not a real number anywhere in these ranges (for example the root of something negative)'))
    _reason = ''
    if ax is not None and _scene is None:
        plt.close(ax.figure)  # no empty axes

def _why(expression, variables, arrays):
    """Which root or logarithm makes it impossible, in words"""
    write = lambda e: str(e).replace('**', '^').replace('*', '·')
    for part in sorted(expression.atoms(Pow, log), key=str):
        inside = part.args[0]
        if isinstance(part, Pow) and not (part.exp.is_Rational and part.exp.q % 2 == 0) or not inside.free_symbols:
            continue
        values = lambdify(variables, inside, 'numpy')(*arrays) * np.ones(arrays[0].shape)
        if np.isrealobj(values) and (values < 0).all():
            shown = write(part if isinstance(part, log) or part.exp > 0 else 1 / part)
            where = ' and '.join(f'{v} from {a.min():.6g} to {a.max():.6g}' for v, a in zip(variables, arrays) if v in inside.free_symbols)
            return f'{shown} is not a real number for {where}, because {write(inside)} is negative there. Try other ranges, or check the signs: {write(-inside)} is positive there'
    return ''

def plot2d(curves, *ranges, **options):
    """Curves y(x), curves [x(t), y(t), t=a..b], lists of points, or several of these together."""
    parametric = isinstance(curves, (list, tuple)) and len(curves) == 3 and _isrange(curves[2])
    curves = [curves] if parametric else _listed(curves)
    if curves and all(isinstance(c, (list, tuple)) and len(c) == 2 and not any(isinstance(e, (list, tuple)) for e in c) for c in curves):
        curves = [curves]  # a list of points
    curved = lambda c: isinstance(c, (list, tuple))
    x, *more = _ranges([r for r in ranges if _isrange(r)], [c for c in curves if not curved(c)], 1)
    spare = [r for r in ranges if not _isrange(r) and isinstance(r, (tuple, list, Tuple))]
    given = [r for r in ranges if _isrange(r)]
    infinite = not np.isfinite(x[1] + x[2]) and not all(map(curved, curves))
    if 'x' in options.get('log', '') and x[1] <= 0 < x[2]:
        x = (x[0], x[2] * 1e-3, x[2])  # there is no 0 on a logarithmic axis
    limits = [x[1:] if given and not infinite and (len(given) > 1 or not parametric) and all(map(np.isfinite, x[1:])) else None, more[0][1:] if more else spare[0] if spare else None]
    ax = _flat(options, [str(x[0]) if not parametric or given else 'x', str(more[0][0]) if more else 'y' if parametric else ''], limits)
    count, drawn, heights = int(options.get('numpoints', 2000)), 0, []
    squeeze = lambda a: 2 / np.pi * np.arctan(a / 3)  # fits all numbers between -1 and 1
    shared, lines = _scene is not None, []
    def trace(curve, low, high, squeezed):
        if squeezed:
            ends = [squeeze(e) if np.isfinite(e) else np.sign(e) * .9999 for e in (low, high)]
            X = 3 * np.tan(np.pi / 2 * np.linspace(*ends, count))
        else:
            X = np.geomspace(max(low, high * 1e-6), high, count) if 'x' in options.get('log', '') and high > 0 else np.linspace(low, high, count)
        Y = _numbers(curve, [x[0]], [X])
        if 'y' in options.get('log', ''):
            Y = np.where(Y > 0, Y, np.nan)
        size = np.nanmedian(np.abs(Y)) if np.isfinite(Y).any() else 0
        jump = np.abs(np.diff(Y)) > 20 * (size + 1e-9)
        Y = Y.copy()
        Y[1:][jump & (np.sign(Y[1:]) != np.sign(Y[:-1]))] = np.nan  # don't join the two sides of an asymptote
        return X, Y
    def height(heights):  # limits, when an asymptote would flatten everything else
        if options.get('log'):
            return None
        Y = np.concatenate([h[np.isfinite(h)] for h in heights])
        low, high = np.percentile(Y, [3, 97]) if Y.size else (0, 0)
        return (low - (high - low), high + (high - low)) if Y.size and Y.max() - Y.min() > 25 * (high - low) > 0 else None
    def marks(squeezed):
        ax.squeezed = squeezed
        ticks = [-np.inf, -10, -3, -1, 0, 1, 3, 10, np.inf]
        for axis in (ax.xaxis, ax.yaxis):
            if squeezed:
                axis.set_ticks([squeeze(m) for m in ticks], ['−∞', '−10', '−3', '−1', '0', '1', '3', '10', '∞'])
            else:
                axis.set_major_locator(plt.AutoLocator()), axis.set_major_formatter(plt.ScalarFormatter())
    legend = _listed(options.get('legend', []))
    for i, (curve, colour) in enumerate(zip(curves, _colors(options, len(curves)))):
        if curved(curve) and _isrange(curve[-1]):
            t, a, b = curve[2][0], float(curve[2][1]), float(curve[2][2])
            T = np.linspace(a, b, count)
            X, Y = _numbers(curve[0], [t], [T]), _numbers(curve[1], [t], [T])
        elif curved(curve):
            X, Y = np.array([[float(c) for c in p] for p in curve]).T
        else:
            X, Y = trace(curve, x[1], x[2], infinite)
        if infinite:
            X, Y = squeeze(X), squeeze(Y)
        heights.append(Y)
        drawn += np.isfinite(X + Y).any()
        kind = dict(linestyle='none', marker='o', ms=4) if options.get('style') == 'point' else dict(linestyle={'dash': '--', 'dot': ':'}.get(options.get('linestyle'), '-'))
        line, = ax.plot(X, Y, color=colour, lw=_width(options), label=str(legend[i]) if i < len(legend) else None, **kind)
        if not curved(curve):
            lines.append((line, curve))
    def again(new, _):
        squeezed, heights = infinite and new is None, []
        for line, curve in lines:
            low, high = new or x[1:]
            if shared and new:  # in overlay() a curve keeps to its own range
                low, high = max(low, x[1]), min(high, x[2])
            X, Y = trace(curve, low, max(high, low), squeezed)
            heights.append(Y)
            line.set_data(*(map(squeeze, (X, Y)) if squeezed else (X, Y)))
        if infinite:
            marks(squeezed)
        if shared or options.get('log'):
            return None
        Y = np.concatenate([h[np.isfinite(h)] for h in heights])
        return height(heights) or (Y.min() - .05 * np.ptp(Y), Y.max() + .05 * np.ptp(Y)) if Y.size and np.ptp(Y) > 0 else None
    if lines:
        _again(ax, again)
    if infinite:
        ax.set_xlim(-1.02 if x[1] == -np.inf else squeeze(x[1]), 1.02 if x[2] == np.inf else squeeze(x[2])), ax.set_ylim(-1.02, 1.02)
        marks(True)
    elif drawn and not limits[1] and not options.get('view') and not options.get('ylim'):
        if not all(map(curved, curves)) and height(heights):
            ax.set_ylim(height(heights))
    if legend:
        ax.legend()
    drawn or _nothing(ax)
    _finish()

def surface3d(surfaces, *ranges, **options):
    """Heights z(x, y) or parametric surfaces [x, y, z], one or several."""
    surfaces = _surfaces(surfaces)
    if len(ranges) == 1 and all(s[0] is not None for s in surfaces):
        return spacecurve(surfaces, *ranges, **options)
    if len(ranges) == 2 and any(sympify(limit).free_symbols for r in ranges for limit in r[1:]):
        surfaces, ranges = _straight([[ranges[0][0], ranges[1][0], s[2]] if s[0] is None else s for s in surfaces], ranges)
    u, v = _ranges(ranges, [e for s in surfaces for e in s if e is not None], 2)[:2]
    ax = _space(options, (u[0], v[0], '') if all(s[0] is None for s in surfaces) else ('x', 'y', 'z'))
    before = len(ax.collections)
    _draw_surfaces(ax, surfaces, u, v, options, 45) or _nothing(ax)
    if _scene is None and all(s[0] is None for s in surfaces):  # heights: they can be drawn for other x and y
        now = ax.collections[before:]
        def again(x, y):
            nonlocal now
            for artist in now:
                artist.remove()
            before = len(ax.collections)
            drawn = _draw_surfaces(ax, surfaces, (u[0], *(x or u[1:])), (v[0], *(y or v[1:])), options, 45)
            now = ax.collections[before:]
            return _limits(drawn)[2] if drawn else None
        _again(ax, again)
    _equal(ax, options)
    _finish()

def plot3d_parametric_volume(*volume, **options):
    """A solid [x, y, z] for u, v and w in their ranges: its skin, where one of the three is at an end of its range.

    plot3d_parametric_volume([v*cos(w), v*sin(w), u], (u, 0, 1), (v, 0, 1), (w, 0, pi))"""
    ranges, solids = [r for r in volume if _isrange(r)], [e for e in volume if not _isrange(e)]
    solids = _surfaces(solids[0] if len(solids) == 1 else solids)
    if len(ranges) != 3 or any(s[0] is None for s in solids):
        raise ValueError('A volume needs x, y and z, and three ranges: plot3d_parametric_volume([v*cos(w), v*sin(w), u], u=0..1, v=0..1, w=0..pi)')
    solids, ranges = _straight(solids, ranges)
    ranges = _ranges(ranges, [], 3)
    names, ax, counts, drawn = [r[0] for r in ranges], _space(options, ('x', 'y', 'z')), _grid(options, 32, 3), 0
    one = 'color' in options or 'colour' in options or len(solids) > 1 or _scene is not None
    for solid, colour in zip(solids, _colors(options, len(solids)) if one else [None]):
        faces = []
        for k in range(3):  # two sides for each of u, v and w
            i, j = [m for m in range(3) if m != k]
            grid = np.meshgrid(np.linspace(*ranges[i][1:], counts[i]), np.linspace(*ranges[j][1:], counts[j]), indexing='ij')
            ends = []
            for end in ranges[k][1:]:
                arrays = [None] * 3
                arrays[i], arrays[j], arrays[k] = *grid, np.full(grid[0].shape, end)
                side = np.stack([_numbers(e, names, arrays) for e in solid])
                ends.append(np.where(np.isfinite(side.sum(axis=0)), side, np.nan))
            faces.append((k, ends))
        every = np.concatenate([side.reshape(3, -1) for _, ends in faces for side in ends], axis=1)
        every = every[:, np.isfinite(every[0])]
        if not every.size:
            continue
        size, middle = np.ptp(every, axis=1).max() or 1, every.mean(axis=1)
        for k, (low, high) in faces:
            if np.allclose(low, high, atol=1e-7 * size, equal_nan=True):
                continue  # all the way round, as from 0 to 2 pi: the two sides meet inside the solid
            for side in (low, high):
                across = np.cross(side[:, 1:, 1:] - side[:, :-1, :-1], side[:, 1:, :-1] - side[:, :-1, 1:], axis=0)
                if not np.nansum(np.abs(across)) > 1e-7 * size ** 2:
                    continue  # shrunk to a line or a point, such as the axis of a cylinder
                away = np.nansum(across * ((side[:, 1:, 1:] + side[:, :-1, :-1]) / 2 - middle[:, None, None]))
                ax.plot_surface(*(side if away > 0 else side[:, ::-1]), rcount=99, ccount=99, linewidth=.12 * _width(options), edgecolor='#0003', color=colour or ['#4a7fc1', '#e0893a', '#4fa36b'][k], alpha=1 - float(options.get('transparency', .35 if _scene or len(solids) > 1 else 0)))
                drawn += 1
    drawn or _nothing(ax)
    _equal(ax, options)
    _finish()

def spacecurve(curves, *ranges, **options):
    """Curves [x(t), y(t), z(t)] in space, one or several."""
    curves = _surfaces(curves)
    t, a, b = _ranges(ranges, [e for c in curves for e in c], 1)[0]
    T, ax, drawn = np.linspace(a, b, int(options.get('numpoints', 1000))), _space(options, ('x', 'y', 'z')), 0
    for curve, colour in zip(curves, _colors(options, len(curves))):
        points = [_numbers(e, [t], [T]) for e in curve]
        drawn += np.isfinite(sum(points)).any()
        ax.plot(*points, color=colour, lw=_width(options, 2))
    drawn or _nothing(ax)
    _equal(ax, options)
    _finish()

def arrow(start, direction, **options):
    """An arrow, or several with lists of starts and directions, in the plane or in space."""
    size = len(direction) if not isinstance(direction, (list, tuple)) or not isinstance(direction[0], (list, tuple, MatrixBase)) else len(direction[0])
    A, D = _points(start, size), _points(direction, size)
    colour = _colors(options, 1)[0]
    ends = np.concatenate([A, A + D], axis=1)
    if size == 3:
        ax = _space(options, ('x', 'y', 'z'))
        ax.quiver(*A, *D, color=colour, linewidth=_width(options, 2), arrow_length_ratio=.2)
        ax.scatter(*ends, alpha=0)
    else:
        ax = _flat(options, ('', ''))
        ax.quiver(*A, *D, color=colour, angles='xy', scale_units='xy', scale=1, width=max(_arrows(options), .005), zorder=5)
        ax.plot(*ends, alpha=0)
        ax.margins(.15)
    _finish()

def animate3d(surfaces, *ranges, frames=20, **options):
    """A surface that changes with the last variable."""
    surfaces = _surfaces(surfaces)
    u, v, t = _ranges(ranges, [e for s in surfaces for e in s if e is not None], 3)[:3]
    times, figure = np.linspace(t[1], t[2], int(frames)), plt.figure(figsize=(5.6, 4.6))
    scratch = plt.figure()
    every = [p for T in times[::max(1, len(times) // 5)].tolist() + [t[2]] for p in _draw_surfaces(_space({}, figure=scratch), surfaces, u, v, {'grid': 12}, 12, [(t[0], T)])]
    plt.close(scratch)
    limits = _limits(every) if every else ()  # the same axes in every frame
    def draw(i):
        figure.clear()
        ax = _space(options, ('x', 'y', 'z'), limits, figure)
        _draw_surfaces(ax, surfaces, u, v, options, 25, [(t[0], times[i])])
        _equal(ax, options)
        ax.set_title(f'{t[0]} = {times[i]:.4g}', fontsize=10)
        return []
    if not every:
        _nothing(None)
    show_frames(figure, draw, len(times))

def show_frames(figure, draw, count):
    from matplotlib.animation import FuncAnimation
    figure.frame, figure.frames = draw, count
    figure.movie = FuncAnimation(figure, draw, frames=count, init_func=lambda: [], interval=120)
    try:
        get_ipython  # in Jupyter: with buttons to play it
    except NameError:
        plt.show()
        return
    from IPython.display import HTML, display
    display(HTML(figure.movie.to_jshtml()))
    plt.close(figure)

def contourplot(expression, *ranges, **options):
    """Curves along which the expression is constant."""
    x, y = _ranges(ranges, [expression], 2)[:2]
    ax = _flat({'axes': 'frame', **options}, (x[0], y[0]), (x[1:], y[1:]))
    nx, ny = _grid(options, 200, 2)
    levels, bar = options.get('contours', 10), None
    def draw(across, up):
        nonlocal bar
        X, Y = np.meshgrid(np.linspace(*(across or x[1:]), nx), np.linspace(*(up or y[1:]), ny))
        Z = _numbers(expression, [x[0], y[0]], [X, Y])
        if not np.isfinite(Z).any():
            return []
        chosen = sorted(map(float, levels)) if isinstance(levels, list) else int(levels)
        if options.get('filled') or options.get('filledregions'):
            areas = ax.contourf(X, Y, Z, levels=chosen)
            if bar is None:
                bar = plt.colorbar(areas, ax=ax)
            else:
                bar.ax.clear()
                bar = ax.figure.colorbar(areas, cax=bar.ax)
            return [areas]
        lines = ax.contour(X, Y, Z, levels=chosen, linewidths=_width(options, 1.3), **({'colors': _colors(options, 1)} if 'color' in options else {}))
        return [*ax.clabel(lines, fontsize=8), lines]
    _redrawn(ax, draw)
    ax.collections or _nothing(ax)
    _finish()

def implicitplot(equations, *ranges, **options):
    """Curves given by equations in two variables. With < or > the region is filled."""
    regions = [e for e in _listed(equations) if isinstance(e, Boolean) and not isinstance(e, Equality)]
    equations = [e for e in _listed(equations) if e not in regions]
    equations = [e.lhs - e.rhs if isinstance(e, Equality) else sympify(e) for e in _listed(equations)]
    x, y = _ranges(ranges, equations + regions, 2)[:2]
    ax = _flat(options, (x[0], y[0]), (x[1:], y[1:]))
    nx, ny = _grid(options, 400, 2)
    shades, colours = _colors(options, len(regions)), _colors(options, len(equations))
    def draw(across, up):
        X, Y = np.meshgrid(np.linspace(*(across or x[1:]), nx), np.linspace(*(up or y[1:]), ny))
        found = []
        def depth(e):  # above 0 inside the region
            if isinstance(e, And):
                return np.minimum.reduce([depth(a) for a in e.args])
            if isinstance(e, Or):
                return np.maximum.reduce([depth(a) for a in e.args])
            if isinstance(e, Not):
                return -depth(e.args[0])
            return np.nan_to_num(_numbers(e.gts - e.lts, [x[0], y[0]], [X, Y]), nan=-1)
        for e, colour in zip(regions, shades):
            D = depth(e)
            if (D >= 0).any():
                found.append(ax.contourf(X, Y, D, levels=[0, max(D.max(), 1e-9) * 1.01], colors=[colour], alpha=.3))
                if (D < 0).any():
                    found.append(ax.contour(X, Y, D, levels=[0], colors=[colour], linewidths=_width(options)))
        for e, colour in zip(equations, colours):
            Z = _numbers(e, [x[0], y[0]], [X, Y])
            if np.isfinite(Z).any() and np.nanmin(Z) <= 0 <= np.nanmax(Z):
                found.append(ax.contour(X, Y, Z, levels=[0], colors=[colour], linewidths=_width(options)))
        return found
    before = len(ax.collections)
    _redrawn(ax, draw)
    found = len(ax.collections) > before
    if not found:
        print('No points in these ranges satisfy the equation')
    _finish()

def _arrows(options):
    return {'thick': .008, 'large': .008, 'slim': .004, 'small': .004, 'medium': .005}.get(str(options.get('arrows', '')).lower(), .003)

def fieldplot(field, *ranges, **options):
    """Arrows of a vector field in the plane."""
    P, Q = _listed(field)
    x, y = _ranges(ranges, [P, Q], 2)[:2]
    ax = _flat({'axes': 'frame', **options}, (x[0], y[0]))
    nx, ny = _grid(options, 20, 2)
    colour, wide = _colors(options, 1)[0], _arrows(options)
    apart = lambda across, up: min((across[1] - across[0]) / max(nx - 1, 1), (up[1] - up[0]) / max(ny - 1, 1))
    def draw(across, up):
        edge = apart(across or x[1:], up or y[1:]) / 2 if across or up else 0
        (a, b), (c, d) = across or x[1:], up or y[1:]
        X, Y = np.meshgrid(np.linspace(a + edge, b - edge, nx), np.linspace(c + edge, d - edge, ny))
        U, V = (_numbers(e, [x[0], y[0]], [X, Y]) for e in (P, Q))
        if not np.isfinite(U + V).any():
            return []
        longest = np.nanmax(np.hypot(U, V))
        return [ax.quiver(X, Y, U, V, color=colour, angles='xy', scale_units='xy', scale=(longest or 1) / apart((a, b), (c, d)), width=wide, pivot='mid')]
    _redrawn(ax, draw)
    ax.collections or _nothing(ax)
    cell = apart(x[1:], y[1:])
    ax.set_xlim(x[1] - cell / 2, x[2] + cell / 2), ax.set_ylim(y[1] - cell / 2, y[2] + cell / 2)
    _finish()

def gradplot(expression, *ranges, **options):
    """Arrows of the gradient of an expression in two variables."""
    x, y = _ranges(ranges, [expression], 2)[:2]
    fieldplot([diff(expression, x[0]), diff(expression, y[0])], x, y, **options)

def fieldplot3d(field, *ranges, **options):
    """Arrows of a vector field in space."""
    parts = _listed(field)
    spans = _ranges(ranges, parts, 3)[:3]
    names = [s[0] for s in spans]
    ax = _space(options, names)
    points = np.meshgrid(*[np.linspace(a, b, n) for (_, a, b), n in zip(spans, _grid(options, 7, 3))], indexing='ij')
    arrows = [_numbers(e, names, points) for e in parts]
    size = np.sqrt(sum(a**2 for a in arrows))
    longest = np.nanmax(size) if np.isfinite(size).any() else 0
    cell = min((b - a) / max(n - 1, 1) for (_, a, b), n in zip(spans, _grid(options, 7, 3)))
    keep = np.isfinite(size)
    scale = cell * 1.1 / (longest or 1)
    paint = dict(color=_colors(options, 1)[0]) if 'color' in options else dict(color=plt.cm.viridis(np.repeat((size[keep] / (longest or 1)).ravel(), 1)))
    ax.quiver(*[p[keep] for p in points], *[a[keep] * scale for a in arrows], linewidth=_width(options, 1.2), arrow_length_ratio=.35, **paint)
    _equal(ax, options)
    _finish()

def _points(points, size):
    points = [list(p) for p in points] if isinstance(points, MatrixBase) and size not in points.shape else points
    if isinstance(points, MatrixBase):
        points = points.tolist() if points.cols == size else [list(points)]
    points = _listed(points)
    if not isinstance(points[0], (list, tuple, set, Tuple, MatrixBase)):
        points = [points]
    return np.array([[float(c) for c in p] for p in points]).T

def re_im(z):
    return [float(N(p)) for p in expand_complex(z).as_real_imag()]

def polygonplot(points, **options):
    """The figure with these corners."""
    X, Y = _points(points, 2)
    ax = _flat(options, ('', ''))
    ax.fill(X, Y, facecolor=_colors(options, 1)[0], alpha=.3, edgecolor='k')
    ax.set_aspect('equal')
    _finish()

def pointplot(points, **options):
    """One point [x, y] or a list of them."""
    points = points if isinstance(points, (list, tuple, set)) and any(getattr(p, 'has', lambda _: False)(I) for p in points) else [points] if getattr(points, 'has', lambda _: False)(I) and not isinstance(points, MatrixBase) else points
    if isinstance(points, (list, tuple, set)) and points and not any(isinstance(p, (list, tuple, MatrixBase, Tuple)) for p in points) and any(sympify(p).has(I) for p in points):
        points = [re_im(p) for p in points]  # complex numbers
        options.setdefault('labels', ['Re', 'Im'])
    X, Y = _points(points, 2)
    ax = _flat(options, ('', ''))
    ax.plot(X, Y, 'o', color=_colors(options, 1)[0], ms=float(options.get('symbolsize', 7)), linestyle='-' if options.get('connect') or options.get('style') == 'line' else 'none')
    if len(X) == 1:
        ax.margins(.6), ax.annotate(f'({X[0]:.4g}, {Y[0]:.4g})', (X[0], Y[0]), textcoords='offset points', xytext=(8, 8))
        ax.set_xlim(min(0, 1.4 * X[0]) - .5, max(0, 1.4 * X[0]) + .5), ax.set_ylim(min(0, 1.4 * Y[0]) - .5, max(0, 1.4 * Y[0]) + .5)
    _finish()

def pointplot3d(points, **options):
    """One point [x, y, z] or a list of them."""
    X, Y, Z = _points(points, 3)
    ax = _space(options, ('x', 'y', 'z'))
    ax.scatter(X, Y, Z, color=_colors(options, 1)[0], s=float(options.get('symbolsize', 7))**2, depthshade=False)
    if len(X) == 1:
        ax.text(X[0], Y[0], Z[0], f'  ({X[0]:.4g}, {Y[0]:.4g}, {Z[0]:.4g})')
        for axis, c in zip('xyz', (X[0], Y[0], Z[0])):
            getattr(ax, f'set_{axis}lim')(min(0, 1.4 * c) - .5, max(0, 1.4 * c) + .5)
    _finish()

# --- facts
def _tell(*facts):
    """Says something about a result: a heading, or a name with its value. OpenCADMath typesets it below the result"""
    print('\n'.join(f'{f[0]}: {f[1]}' if isinstance(f, tuple) else f for f in facts))

# --- conic
def conic(equation, *variables):
    """The standard form of a conic section such as x^2 + 4y^2 - 2x = 3, and says which one it is with its center, axes, foci and so on"""
    e = equation.lhs - equation.rhs if isinstance(equation, Eq) else sympify(equation)
    x, y = variables or (sorted(e.free_symbols, key=str) if len(e.free_symbols) == 2 else symbols('x y'))
    e = expand(nsimplify(e, rational=True) if e.has(Float) else e)
    if not e.is_polynomial(x, y) or e.free_symbols - {x, y} or Poly(e, x, y).total_degree() > 2:
        raise ValueError(f'A conic section is an equation of degree 2 in {x} and {y}, with numbers for everything else')
    p = Poly(e, x, y)
    A, B, C, D, E_, F = [p.coeff_monomial(m) for m in (x**2, x*y, y**2, x, y, 1)]
    if A == B == C == 0:
        raise ValueError('This has no squares in it, so it is a straight line and not a conic section' if D != 0 or E_ != 0 else 'There is no equation in this')
    tidy = lambda v: radsimp(simplify(sqrtdenest(v)))
    nested = lambda v: any(not q.exp.is_Integer and (q.exp.q > 2 or q.base.has(Pow)) for q in v.atoms(Pow))
    short = lambda v: N(v, 6) if count_ops(v) > 15 or nested(v) else v  # exact while that is readable
    def point(a, b):
        a, b = tidy(a), tidy(b)
        return Tuple(a, b) if (short(a), short(b)) == (a, b) else Tuple(N(a, 6), N(b, 6))
    shown = lambda *made: Mul(*made, evaluate=False) if made[0] != 1 else made[1]
    # the directions in which it is straight, each with the number in front of its square
    if B == 0:
        ways = [(A, (Integer(1), Integer(0))), (C, (Integer(0), Integer(1)))]
    else:
        root = sqrt((A - C)**2 + B**2)
        ways = []
        for l in ((A + C - root) / 2, (A + C + root) / 2):
            v = B / 2, tidy(l - A)
            v = (Integer(1), tidy(v[1] / v[0]))
            if v[1].is_Rational:
                v = v[0] * v[1].q, Integer(v[1].p)
            ways.append((tidy(l), v))
    unit = lambda v: [c / sqrt(v[0]**2 + v[1]**2) for c in v]
    def along(v, c):  # how far from c in the direction v, times the length of v
        return expand(v[0] * (x - c[0]) + v[1] * (y - c[1])) if v[0] and v[1] else x - c[0] if v[0] else y - c[1]
    def line(v, d):  # v . (x, y) = d
        return Eq(v[0] * x + v[1] * y, tidy(d)) if v[0] and v[1] else Eq(x if v[0] else y, tidy(d / (v[0] or v[1])))
    even = lambda v: all(g.is_Rational for g in v)
    square = lambda v, c, size: along(v, c)**2 / tidy(size * (v[0]**2 + v[1]**2)) if even(v) else Mul(N(along(unit(v), c), 6)**2, Pow(N(size, 6), -1, evaluate=False), evaluate=False)
    turned = lambda v: [('angle to the ' + str(x) + '-axis', short(tidy(atan(v[1] / v[0]) * 180 / pi)) if atan(v[1] / v[0]).is_Rational else f'{float(atan(v[1] / v[0]) * 180 / pi):.6g}°')] if B != 0 else []
    if B**2 - 4 * A * C != 0:
        c = solve([2 * A * x + B * y + D, B * x + 2 * C * y + E_], [x, y])
        c = c[x], c[y]
        k = tidy(-e.subs({x: c[0], y: c[1]}, simultaneous=True))
        if k == 0:
            if B**2 - 4 * A * C < 0:
                _tell('A single point', ('point', point(*c)))
                return Eq(e, 0)
            slopes = [(tidy(sqrt(abs(ways[0][0])) * unit(ways[0][1])[0] + s * sqrt(abs(ways[1][0])) * unit(ways[1][1])[0]), tidy(sqrt(abs(ways[0][0])) * unit(ways[0][1])[1] + s * sqrt(abs(ways[1][0])) * unit(ways[1][1])[1])) for s in (1, -1)]
            _tell('Two lines that cross', ('they meet in', point(*c)), *[('line', line(v, v[0] * c[0] + v[1] * c[1])) for v in slopes])
            return Eq(e, 0)
        (s, v), (t, w) = [(tidy(k / l), v) for l, v in ways]
        if s < 0 and t < 0:
            _tell('No points', ('reason', 'no real numbers satisfy this equation'))
            return Eq(e, 0)
        if s == t:
            _tell('Circle', ('center', point(*c)), ('radius', short(tidy(sqrt(s)))), ('area', short(pi * s)))
            return Eq((x - c[0])**2 + (y - c[1])**2, s, evaluate=False)
        if s < 0 or t > 0 and t > s:
            (s, v), (t, w) = (t, w), (s, v)
        a, b, f = tidy(sqrt(s)), tidy(sqrt(abs(t))), tidy(sqrt(s - t))
        ends = lambda d, way: Tuple(*[point(*[c[n] + q * d * unit(way)[n] for n in (0, 1)]) for q in (-1, 1)])
        facts = [('center', point(*c)), ('a', short(a)), ('b', short(b)), ('c', short(f)), ('eccentricity', short(tidy(f / a))), ('foci', ends(f, v)), ('vertices', ends(a, v))]
        if t > 0:
            _tell('Ellipse', *facts, ('co-vertices', ends(b, w)), ('area', short(pi * a * b)), *turned(v))
            pair = sorted([(v, s), (w, t)], key=lambda way: way[0][0] == 0)
            return Eq(Add(*[square(way, c, size) for way, size in pair], evaluate=even(v)), 1, evaluate=False)
        def asymptote(sign):
            d = [a * p + sign * b * q for p, q in zip(unit(v), unit(w))]
            if tidy(d[0]) == 0:
                return Eq(x, tidy(c[0]))
            m = tidy(d[1] / d[0])
            return Eq(y, short(m) * x + short(tidy(c[1] - m * c[0])))
        _tell('Hyperbola', *facts, ('asymptote', asymptote(1)), ('asymptote', asymptote(-1)), *turned(v))
        return Eq(square(v, c, s) - square(w, c, -t) if even(v) else Add(square(v, c, s), Mul(-1, square(w, c, -t), evaluate=False), evaluate=False), 1, evaluate=False)
    (l, v), (_, w) = sorted(ways, key=lambda way: tidy(way[0]) == 0)
    d, f = [tidy(D * g[0] + E_ * g[1]) for g in (unit(v), unit(w))]
    middle = tidy(-d / (2 * l))
    if f == 0:
        gap = tidy(middle**2 - F / l)
        size = sqrt(v[0]**2 + v[1]**2)
        if gap < 0:
            _tell('No points', ('reason', 'no real numbers satisfy this equation'))
        elif gap == 0:
            _tell('One line, counted twice', ('line', line(v, middle * size)))
        else:
            _tell('Two parallel lines', *[('line', line(v, (middle + q * sqrt(gap)) * size)) for q in (-1, 1)], ('distance between them', short(tidy(2 * sqrt(gap)))))
        return Eq(e, 0)
    height, q = tidy((l * middle**2 - F) / f), tidy(-f / (4 * l))  # (s - middle)^2 = 4 q (t - height), measured along v and w
    place = lambda s, t: [s * g + t * h for g, h in zip(unit(v), unit(w))]
    top, m = [tidy(g) for g in place(middle, height)], sqrt(w[0]**2 + w[1]**2)
    facts = [('vertex', point(*top)), ('focus', point(*place(middle, height + q))), ('directrix', line(w, (height - q) * m)), ('axis of symmetry', line(v, middle * sqrt(v[0]**2 + v[1]**2))), ('p, from vertex to focus', short(abs(q)))]
    way = [q * g for g in w]
    if B == 0:
        facts.insert(1, ('opens', ('to the right' if way[0] > 0 else 'to the left') if way[0] else 'upwards' if way[1] > 0 else 'downwards'))
    _tell('Parabola', *facts, *turned(w))
    if not even(v):
        return Eq(N(along(unit(v), top), 6)**2, N(4 * q * along(unit(w), top), 6), evaluate=False)
    return Eq(along(v, top)**2, shown(tidy(4 * q * (v[0]**2 + v[1]**2) / m), along(w, top)), evaluate=False)

# --- stats
def _data(values):
    """The numbers in a list, a matrix or a column of a table"""
    if hasattr(values, 'dropna'):
        values = values.dropna()
    if isinstance(values, MatrixBase):
        values = list(values)
    elif hasattr(values, 'tolist'):
        values = values.tolist()
    if not isinstance(values, (list, tuple, Tuple, set, FiniteSet)) or not values:
        raise ValueError('Statistics need a list of numbers, such as [2, 4, 4, 5], or a column of a table')
    return [sympify(v) for v in values]

def _random(value):
    from sympy.stats import random_symbols
    return isinstance(value, Basic) and bool(random_symbols(value))

def mean(values):
    """The average of a list, or the expected value of a random variable"""
    if _random(values):
        from sympy.stats import E as expected
        return simplify(expected(values))
    values = _data(values)
    return Add(*values) / len(values)

def variance(values):
    """Of a list: the sample variance, with n - 1. Also of a random variable"""
    if _random(values):
        from sympy.stats import variance as spread
        return simplify(spread(values))
    values = _data(values)
    if len(values) < 2:
        raise ValueError('The variance needs at least 2 numbers')
    return Add(*[(v - mean(values))**2 for v in values]) / (len(values) - 1)

def std(values):
    """The sample standard deviation of a list, with n - 1, or that of a random variable"""
    return sqrt(variance(values))

def pvariance(values):
    """The variance of a whole population, with n"""
    return variance(values) * (len(_data(values)) - 1) / len(_data(values))

def pstd(values):
    """The standard deviation of a whole population, with n"""
    return sqrt(pvariance(values))

def quantile(values, p):
    """The number that a part p of the values lies below, such as 0.25. Also for a random variable"""
    if _random(values):
        from sympy.stats import quantile as of
        found = of(values)(sympify(p))
        found = found.args[0] if isinstance(found, FiniteSet) and len(found) == 1 else found
        return N(found) if isinstance(found, Basic) and found.has(Float) else found
    values = sorted(_data(values))
    at = nsimplify(p, rational=True) * (len(values) - 1)
    low = int(floor(at))
    return values[low] + (at - low) * (values[min(low + 1, len(values) - 1)] - values[low])

def median(values):
    """The middle one of the values"""
    return quantile(values, Rational(1, 2))

def quartiles(values):
    """The smallest, the three quartiles and the largest"""
    return [quantile(values, Rational(k, 4)) for k in range(5)]

def mode(values):
    """The values that occur most often"""
    values = _data(values)
    most = max(values.count(v) for v in values)
    return sorted({v for v in values if values.count(v) == most})

def covariance(x, y):
    """The sample covariance of two lists, with n - 1"""
    x, y = _data(x), _data(y)
    if len(x) != len(y) or len(x) < 2:
        raise ValueError(f'These lists have {len(x)} and {len(y)} numbers. They need equally many, and at least 2')
    return Add(*[(a - mean(x)) * (b - mean(y)) for a, b in zip(x, y)]) / (len(x) - 1)

def correlation(x, y):
    """The correlation of two lists, between -1 and 1"""
    return simplify(covariance(x, y) / (std(x) * std(y)))

def _variable(kind, *numbers):
    from sympy import stats
    return getattr(stats, kind)(Dummy(f'{kind}({", ".join(str(n) for n in numbers)})'), *numbers)  # each one is independent of the others

def Normal(mean, std):
    """A random variable that is normally distributed. The second number is the standard deviation"""
    return _variable('Normal', sympify(mean), sympify(std))

def Binomial(n, p):
    """How many of n tries succeed, when each one does with probability p"""
    return _variable('Binomial', sympify(n), nsimplify(p, rational=True))

def Poisson(mean):
    return _variable('Poisson', sympify(mean))

def Geometric(p):
    """The number of tries up to and with the first success"""
    return _variable('Geometric', nsimplify(p, rational=True))

def Exponential(rate):
    """The mean is 1/rate"""
    return _variable('Exponential', sympify(rate))

def Uniform(a, b):
    """Any number from a to b, all equally likely"""
    return _variable('Uniform', sympify(a), sympify(b))

def StudentT(freedom):
    return _variable('StudentT', sympify(freedom))

def ChiSquared(freedom):
    return _variable('ChiSquared', sympify(freedom))

def probability(condition):
    """The probability of X > 1, X = 2, 1 < X < 3 and so on, for a random variable X"""
    from sympy.stats import P, density, random_symbols
    if not _random(condition):
        raise ValueError('A probability needs a random variable, as in X := Normal(0, 1) and then P(X > 1)')
    X = random_symbols(condition)
    if len(X) == 1 and type(X[0].pspace.distribution).__name__ in ('StudentTDistribution', 'ChiSquaredDistribution') and condition.is_Relational and X[0] in condition.args:
        v = Symbol('v', real=True)  # the exact answer is long and takes seconds
        return N(Integral(density(X[0])(v), (v, *_ends(condition.subs(X[0], v).as_set(), X[0]))))
    found = P(condition)
    if isinstance(found, Basic) and found.is_number and not found.is_Rational:
        value = N(found)
        if not value.is_real and abs(im(value)) < 1e-12:
            value = re(value)
        found = simplify(expand(found))
        _tell(('about', N(value, 6)))
        return found if count_ops(found) < 25 else value
    return found

def _ends(where, variable):
    low = 0 if type(variable.pspace.distribution).__name__ == 'ChiSquaredDistribution' else -oo
    return Max(where.inf, low), Max(where.sup, low)

def density(variable, x):
    """The density of a random variable at x, or the probability of x when it only takes whole numbers"""
    from sympy.stats import density as of
    found = of(variable)
    return found(x) if callable(found) else found.get(x, 0)

def cdf(variable, x):
    """The probability that a random variable is at most x"""
    from sympy.stats import P
    x = sympify(x)
    if x.is_number:
        return P(variable <= x)
    from sympy.stats import cdf as of
    return of(variable)(x)

# --- fit
def fit(model, X, Y, *variable):
    """The model that comes closest to the points (least squares): fit(a*x + b, [1, 2, 3], [2, 4, 7], x)"""
    X, Y = _data(X), _data(Y)
    if len(X) != len(Y):
        raise ValueError(f'There are {len(X)} x-values and {len(Y)} y-values. Each point needs one of both')
    model = sympify(model.rhs if isinstance(model, Eq) else model)
    x = variable[0] if variable else Symbol('x')
    names = sorted(model.free_symbols - {x}, key=str)
    if not names:
        raise ValueError(f'The model needs letters to find, such as a and b in a*{x} + b. They must not have a value already')
    if len(names) > len(X):
        raise ValueError(f'{len(names)} letters need at least {len(names)} points')
    exact = all(v.is_Rational for v in X + Y)
    slopes = [diff(model, n) for n in names]
    if not any(s.free_symbols & set(names) for s in slopes):
        rest = model.subs({n: 0 for n in names})
        if exact and not any(s.has(Function) for s in slopes + [rest]):
            M, b = Matrix([[s.subs(x, v) for s in slopes] for v in X]), Matrix([w - rest.subs(x, v) for v, w in zip(X, Y)])
            if (M.T * M).det() == 0:
                raise ValueError('These points do not settle all the letters. Use more points or a simpler model')
            found = list((M.T * M).LUsolve(M.T * b))
        else:
            M = np.array([[float(s.subs(x, v)) for s in slopes] for v in X])
            found, _, rank, _ = np.linalg.lstsq(M, np.array([float(w - rest.subs(x, v)) for v, w in zip(X, Y)]), rcond=None)
            if rank < len(names):
                raise ValueError('These points do not settle all the letters. Use more points or a simpler model')
    else:
        found = _search(model, slopes, names, x, np.array(X, dtype=float), np.array(Y, dtype=float))
    values = {n: sympify(v) if isinstance(v, Basic) else Float(f'{float(v):.12g}') for n, v in zip(names, found)}
    answer = model.subs(values)
    left, middle = [w - answer.subs(x, v) for v, w in zip(X, Y)], mean(Y)
    total = Add(*[(w - middle)**2 for w in Y])
    _tell(*[(str(n), N(v, 6) if not v.is_Rational else v) for n, v in values.items()], *([('R^2', N(1 - Add(*[N(r)**2 for r in left]) / total, 6))] if total != 0 else []))
    return answer

def _search(model, slopes, names, x, X, Y):
    """Levenberg-Marquardt, from several places at once"""
    from itertools import product
    f, g = lambdify([x, *names], model, 'numpy'), [lambdify([x, *names], s, 'numpy') for s in slopes]
    def error(p):
        r = Y - f(X, *p) * np.ones(X.shape)
        return r, float(r @ r) if np.isfinite(r).all() else np.inf
    starts, best, least = list(product([1, .1, -1, 5, -.1, float(np.mean(Y)) or 2], repeat=len(names))), None, np.inf
    with np.errstate(all='ignore'):
        starts = sorted(starts[:1300], key=lambda p: error(np.array(p, dtype=float))[1])[:12]
        for start in starts:
            p, damp = np.array(start, dtype=float), 1e-2
            r, size = error(p)
            for _ in range(300):
                if not np.isfinite(size):
                    break
                J = np.array([h(X, *p) * np.ones(X.shape) for h in g]).T
                H = J.T @ J
                try:
                    step = np.linalg.solve(H + damp * np.diag(np.diag(H) + 1e-12), J.T @ r)
                except np.linalg.LinAlgError:
                    break
                new, smaller = error(p + step)
                if smaller < size:
                    done = size - smaller < 1e-15 * size
                    p, r, size, damp = p + step, new, smaller, damp / 5
                    if done:
                        break
                elif (damp := damp * 4) > 1e12:
                    break
            if size < least * (1 - 1e-9):
                best, least = p, size
    if best is None:
        raise ValueError('No values were found that fit this model')
    return best

def linreg(X, Y):
    """The straight line a x + b that comes closest to the points"""
    return fit(Symbol('a') * Symbol('x') + Symbol('b'), X, Y, Symbol('x'))

# --- moreplots
def polarplot(curves, *ranges, **options):
    """r as an expression in an angle: polarplot(1 + cos(t), (t, 0, 2*pi))"""
    curves = _listed(curves)
    t, a, b = ranges[0] if ranges else (next(iter(set().union(*[sympify(c).free_symbols for c in curves])), Symbol('t')), 0, 2 * pi)
    plot2d([[r * cos(t), r * sin(t), (t, a, b)] for r in map(sympify, curves)], **{'scaling': 'constrained', 'labels': ['x', 'y'], **options})

def logplot(curves, *ranges, **options):
    """A plot with a logarithmic y-axis"""
    plot2d(curves, *ranges, log='y', **options)

def semilogplot(curves, *ranges, **options):
    """A plot with a logarithmic x-axis"""
    plot2d(curves, *ranges, log='x', **options)

def loglogplot(curves, *ranges, **options):
    """A plot with two logarithmic axes"""
    plot2d(curves, *ranges, log='xy', **options)

def densityplot(expression, *ranges, **options):
    """The value of an expression in two variables as a color"""
    x, y = _ranges(ranges, [expression], 2)[:2]
    ax = _flat({'axes': 'frame', **options}, (x[0], y[0]), (x[1:], y[1:]))
    nx, ny = _grid(options, 200, 2)
    bar = None
    def draw(across, up):
        nonlocal bar
        X, Y = np.meshgrid(np.linspace(*(across or x[1:]), nx), np.linspace(*(up or y[1:]), ny))
        Z = _numbers(expression, [x[0], y[0]], [X, Y])
        if not np.isfinite(Z).any():
            return []
        area = ax.pcolormesh(X, Y, Z, shading='gouraud' if np.isfinite(Z).all() else 'nearest', cmap='viridis')
        if bar is None:
            bar = ax.figure.colorbar(area, ax=ax)
        else:
            bar.update_normal(area)
        return [area]
    _redrawn(ax, draw)
    ax.collections or _nothing(ax)
    _finish()

def slopefield(equation, *ranges, **options):
    """Short lines with the slope that y' = f(x, y) asks for, and the solutions through the points given after the ranges"""
    from sympy.core.function import AppliedUndef
    e, y = equation, None
    if isinstance(e, Eq):
        slopes = list(e.atoms(Derivative))
        if len(slopes) != 1 or slopes[0].derivative_count != 1:
            raise ValueError("Write it as y' = f(x, y), with one derivative of the first order")
        e, y = solve(e, slopes[0]), slopes[0].expr
        if len(e) != 1:
            raise ValueError(f"This does not give one slope for {y.func}'")
        e = e[0]
    plain = lambda v: Symbol(str(v.func)) if isinstance(v, AppliedUndef) else v
    points = []
    for r in ranges:
        r = r.tolist() if isinstance(r, MatrixBase) else r
        if isinstance(r, Eq):  # y(0) = 1
            points.append((r.lhs.args[0], r.rhs))
        elif isinstance(r, (list, set)) or isinstance(r, tuple) and len(r) == 2:
            points += [tuple(p) for p in r] if any(isinstance(p, (list, tuple)) for p in r) else [tuple(r)]
    e = sympify(e)
    e = e.subs({f: plain(f) for f in e.atoms(AppliedUndef)})
    spans = [(plain(r[0]), *r[1:]) for r in ranges if isinstance(r, (tuple, Tuple)) and len(r) == 3]
    if y is not None and not spans:
        spans = [(y.args[0], -5, 5), (plain(y), -5, 5)]
    x, y = _ranges(spans, [e], 2, default=(-5, 5))[:2]
    ax = _flat({'axes': 'frame', **options}, (x[0], y[0]), (x[1:], y[1:]))
    nx, ny = _grid(options, 21, 2)
    names = [x[0], y[0]]
    def draw(across, up):
        (a, b), (c, d) = across or x[1:], up or y[1:]
        X, Y = np.meshgrid(np.linspace(a, b, nx + 2)[1:-1], np.linspace(c, d, ny + 2)[1:-1])
        slope = _numbers(e, names, [X, Y]) * (b - a) / (d - c)  # as it looks in the picture
        size = np.hypot(1, slope)
        U, V = (b - a) / nx * .38 / size, (d - c) / ny * .38 * (slope / size) * (ny / nx)
        lines = ax.quiver(X, Y, U * 2, V * 2, color='#8a93a6', angles='xy', scale_units='xy', scale=1, width=.0028, pivot='mid', headwidth=0, headlength=0, headaxislength=0)
        return [lines] if np.isfinite(slope).any() else []
    _redrawn(ax, draw)
    ax.collections or _nothing(ax)
    f = lambdify(names, e, 'numpy')
    for (p, q), colour in zip(points, _colors(options, len(points))):
        p, q, whole = float(p), float(q), []
        for end in (x[1], x[2]):  # Runge-Kutta, to both sides
            at, found, h = [p, q], [(p, q)], (end - p) / 600
            with np.errstate(all='ignore'):
                for _ in range(600 if h else 0):
                    u, v = at
                    try:
                        k1 = float(f(u, v)); k2 = float(f(u + h / 2, v + h / 2 * k1)); k3 = float(f(u + h / 2, v + h / 2 * k2)); k4 = float(f(u + h, v + h * k3))
                    except (ZeroDivisionError, OverflowError, ValueError, TypeError):
                        break
                    at = [u + h, v + h / 6 * (k1 + 2 * k2 + 2 * k3 + k4)]
                    if not np.isfinite(at[1]) or abs(at[1] - (y[1] + y[2]) / 2) > 3 * (y[2] - y[1]):
                        break
                    found.append(tuple(at))
            whole = found[::-1] + whole[1:] if not whole else whole + found[1:]
        ax.plot(*zip(*whole), color=colour, lw=_width(options, 2)), ax.plot([p], [q], 'o', color=colour, ms=5)
    ax.set_xlim(*x[1:]), ax.set_ylim(*y[1:])
    _finish()

def implicitplot3d(equations, *ranges, **options):
    """The surface of an equation in three variables, such as x^2 + y^2 + z^2 = 1"""
    from mpl_toolkits.mplot3d.art3d import Poly3DCollection
    equations = [e.lhs - e.rhs if isinstance(e, Eq) else sympify(e) for e in _listed(equations)]
    spans = _ranges(ranges, equations, 3, default=(-3, 3))[:3]
    ax, counts = _space(options, [s[0] for s in spans], [s[1:] for s in spans]), _grid(options, 26, 3)
    steps = [(b - a) / n for (_, a, b), n in zip(spans, counts)]
    axes = [np.linspace(a - .5 * h, b + .5 * h, n + 2) for (_, a, b), h, n in zip(spans, steps, counts)]
    cube, drawn = np.meshgrid(*axes, indexing='ij'), 0
    plain = 'color' in options or 'colour' in options or len(equations) > 1
    for e, colour in zip(equations, _colors(options, len(equations))):
        F = _numbers(e, [s[0] for s in spans], cube)
        F = np.where(F == 0, 1e-12, F)
        total, crossings = np.zeros((3, *[n - 1 for n in F.shape])), np.zeros([n - 1 for n in F.shape])
        crossed = []
        for k in range(3):  # where the edges along each axis pass through the surface
            low, high = [np.take(F, range(*r), axis=k) for r in ((0, F.shape[k] - 1), (1, F.shape[k]))]
            with np.errstate(all='ignore'):
                there, part = low * high < 0, low / (low - high)
            crossed.append(there)
            base = [np.take(c, range(F.shape[k] - 1), axis=k) for c in cube]
            others = [m for m in range(3) if m != k]
            for i in (0, 1):
                for j in (0, 1):
                    cut = [slice(None)] * 3
                    cut[others[0]], cut[others[1]] = slice(i, F.shape[others[0]] - 1 + i), slice(j, F.shape[others[1]] - 1 + j)
                    hit = there[tuple(cut)]
                    crossings += hit
                    for m in range(3):
                        value = base[m][tuple(cut)] + (np.nan_to_num(part[tuple(cut)]) * (axes[k][1] - axes[k][0]) if m == k else 0)
                        total[m] += np.where(hit, value, 0)
        with np.errstate(all='ignore'):
            middle = total / crossings  # one point in each cell that the surface passes through
        for m, (_, a, b) in enumerate(spans):
            middle[m] = np.clip(middle[m], a, b)
        faces = []
        for k in range(3):  # and one face around each edge that does
            i, j = [m for m in range(3) if m != k]
            inner = [slice(None)] * 3
            inner[i], inner[j] = slice(1, -1), slice(1, -1)
            where = np.argwhere(crossed[k][tuple(inner)])
            corners = []
            for di, dj in ((0, 0), (1, 0), (1, 1), (0, 1)):
                at = where.copy()
                at[:, i] += di
                at[:, j] += dj
                corners.append(middle[:, at[:, 0], at[:, 1], at[:, 2]].T)
            faces.append(np.stack(corners, axis=1))
        faces = np.concatenate(faces)
        faces = faces[np.isfinite(faces).all(axis=(1, 2))]
        across = np.cross(faces[:, 2] - faces[:, 0], faces[:, 3] - faces[:, 1])
        faces = faces[np.linalg.norm(across, axis=1) > 1e-9 * max(steps)**2]
        if not len(faces):
            continue
        height = faces[:, :, 2].mean(axis=1)
        paint = colour if plain else plt.cm.viridis((height - height.min()) / (np.ptp(height) or 1))
        ax.add_collection3d(Poly3DCollection(faces, facecolors=paint, edgecolors='#0003', linewidths=.12 * _width(options), shade=plain, alpha=1 - float(options.get('transparency', .35 if _scene or len(equations) > 1 else 0))))
        drawn += 1
    if drawn:
        for axis, (_, a, b) in zip('xyz', spans):
            getattr(ax, f'set_{axis}lim')(a, b)
    else:
        print('No points in these ranges satisfy the equation')
        if _scene is None:
            plt.close(ax.figure)
    _equal(ax, options)
    _finish()

def histogram(values, *bins, **options):
    """How many values lie in each part. The second number says how many parts there are"""
    values = [float(v) for v in _data(values)]
    ax = _flat({'axes': 'frame', **options}, ('', 'count'))
    ax.hist(values, bins=int(bins[0]) if bins else min(30, max(5, round(len(values)**.5 * 1.5))), color=_colors(options, 1)[0] if 'color' in options else '#4a7fc1', edgecolor='white', linewidth=.8)
    ax.yaxis.set_major_locator(plt.MaxNLocator(integer=True))
    _finish()

def barplot(names, *heights, **options):
    """Bars: barplot([3, 5, 2]) or barplot([a, b, c], [3, 5, 2])"""
    heights, names = (heights[0], names) if heights else (names, None)
    heights = [float(v) for v in _data(heights)]
    names = [str(n) for n in _listed(names.tolist() if hasattr(names, 'tolist') else names)] if names is not None else [str(k + 1) for k in range(len(heights))]
    if len(names) != len(heights):
        raise ValueError(f'There are {len(names)} names and {len(heights)} heights')
    ax = _flat({'axes': 'frame', **options}, ('', ''))
    ax.bar(range(len(heights)), heights, color=_colors(options, 1)[0] if 'color' in options else '#4a7fc1', width=.7)
    ax.set_xticks(range(len(heights)), names)
    ax.axhline(0, color='#888', lw=.7)
    _finish()

# --- ode
def _spread(parts):
    """All equations and ranges, also those in lists"""
    return [q for p in parts for q in (_spread(p) if isinstance(p, (list, set, frozenset, FiniteSet)) else [p])]

def _start(e):
    """(function, order, place) of a starting value such as y(0) = 1 or y'(0) = 2, or None for another equation"""
    from sympy.core.function import AppliedUndef
    left = e.lhs if isinstance(e, Eq) else None
    if isinstance(left, Subs) and isinstance(left.expr, Derivative) and len(left.point) == 1:
        return left.expr.expr.func, left.expr.derivative_count, left.point[0]
    if isinstance(left, AppliedUndef) and len(left.args) == 1 and left.args[0].is_number:
        return left.func, 0, left.args[0]
    return None

def _system(parts):
    """The equations as a first-order system: variable, functions, names of the parts, f(t, y), start, values at the start"""
    from sympy.core.function import AppliedUndef
    parts = [e for e in parts if not isinstance(e, (tuple, Tuple))]
    equations = [e.lhs - e.rhs if isinstance(e, Eq) else sympify(e) for e in parts if not (isinstance(e, Eq) and (_start(e) or e.lhs.is_Symbol and not e.has(Derivative)))]
    starts = {_start(e)[:2]: (_start(e)[2], e.rhs) for e in parts if _start(e)}
    functions = sorted(set().union(*[e.atoms(AppliedUndef) for e in equations]), key=str) if equations else []
    functions = [f for f in functions if any(d.expr == f for e in equations for d in e.atoms(Derivative))]
    if not functions or len({f.args for f in functions}) != 1 or not functions[0].args[0].is_Symbol:
        raise ValueError("Write differential equations and starting values, such as y' = x*y, y(0) = 1")
    t = functions[0].args[0]
    order = {f: max(d.derivative_count for e in equations for d in e.atoms(Derivative) if d.expr == f) for f in functions}
    tops = [Derivative(f, (t, n)) for f, n in order.items()]
    solved = solve(equations, tops, dict=True)
    if len(solved) != 1 or any(d not in solved[0] for d in tops):
        raise ValueError('These equations do not give one value for the highest derivatives')
    states, inner = [(f, k) for f in functions for k in range(order[f])], {}
    for f, k in states:
        inner[Derivative(f, (t, k)) if k else f] = Dummy(f'{f.func}{k}')
    slopes = [inner[Derivative(f, (t, k + 1))] if k + 1 < order[f] else solved[0][Derivative(f, (t, order[f]))] for f, k in states]
    slopes = [s.subs({d: v for d, v in inner.items() if d.has(Derivative)}).subs(inner) for s in slopes]
    names = [str(f.func) + "'" * k for f, k in states]
    missing = [f"{n}({'0' if not starts else next(iter(starts.values()))[0]})" for n, (f, k) in zip(names, states) if (f.func, k) not in starts]
    if missing:
        raise ValueError(f"A numerical solution needs a starting value for {' and '.join(missing)}")
    unknown = sorted({str(v) for e in [*slopes, *[v for _, v in starts.values()]] for v in e.free_symbols - {t, *inner.values()}})
    if unknown:
        raise ValueError(f"A numerical solution needs a value for {' and '.join(unknown)}, for example with :=")
    places = {p for p, _ in starts.values()}
    if len(places) > 1:
        raise ValueError('The starting values must all be at the same place. For values in two places try dsolve, which looks for a formula')
    f = lambdify([t, list(inner.values())], slopes, 'numpy')
    return t, functions, names, lambda s, y: np.array(f(s, y), dtype=float), float(places.pop()), [float(starts[g.func, k][1]) for g, k in states]

def _integrate(system, end, count=0):
    """Times and values from the start to the end"""
    from scipy.integrate import solve_ivp
    t, _, _, f, start, values = system
    if end == start:
        return np.array([start]), np.array(values)[:, None]
    far = lambda s, y: 1e9 * (1 + max(map(abs, values))) - np.abs(y).max()
    far.terminal = True
    with np.errstate(all='ignore'):
        found = solve_ivp(f, (start, end), values, method='LSODA', rtol=1e-9, atol=1e-11, events=far, t_eval=np.linspace(start, end, count) if count else None)
    if found.status != 0:
        print(f'The solution stops near {t} = {(found.t_events[0][0] if len(found.t_events[0]) else found.t[-1] if len(found.t) else start):.6g}: it grows without bound there, or the equation has no value')
    return found.t, found.y

def ndsolve(*parts):
    """The value of the solution somewhere: ndsolve(y' = x*y, y(0) = 1, x = 2)"""
    parts = _spread(parts)
    system = _system(parts)
    at = [e.rhs for e in parts if isinstance(e, Eq) and e.lhs == system[0]]
    if not at:
        raise ValueError(f'Say where: {system[0]} = 2 for the value there, or {system[0]} = 0..10 for a plot')
    T, Y = _integrate(system, float(at[0]))
    if abs(T[-1] - float(at[0])) > 1e-9 * (1 + abs(T[-1])):
        raise ValueError(f'The solution does not reach {system[0]} = {at[0]}')
    found = [Eq(Function(n)(at[0]), Float(f'{v:.10g}')) for n, v in zip(system[2], Y[:, -1]) if "'" not in n]
    return found[0] if len(found) == 1 else found

def _span(parts, system):
    span = next(((float(r[1]), float(r[2])) for r in parts if isinstance(r, (tuple, Tuple)) and len(r) == 3), None) or (system[4], system[4] + 10)
    runs = [_integrate(system, end, 1500) for end in span if end != system[4]]
    if len(runs) == 2 and span[0] < system[4] < span[1]:
        return span, np.concatenate([runs[0][0][::-1], runs[1][0]]), np.concatenate([runs[0][1][:, ::-1], runs[1][1]], axis=1)
    return span, *runs[-1]

def odeplot(*parts, **options):
    """The numerical solution as a curve: odeplot(y' = x*y, y(0) = 1, (x, 0, 2))"""
    parts = _spread(parts)
    system = _system(parts)
    span, T, Y = _span(parts, system)
    shown = [(n, y) for n, y in zip(system[2], Y) if "'" not in n]
    ax = _flat(options, (system[0], shown[0][0] if len(shown) == 1 else ''), (span,))
    for (name, y), colour in zip(shown, _colors(options, len(shown))):
        ax.plot(T, y, color=colour, lw=_width(options), label=name)
    every = np.concatenate([y for _, y in shown])
    low, high = np.percentile(every, [5, 95])
    if np.ptp(every) > 15 * (high - low) > 0:  # it runs off to infinity: show the rest
        ax.set_ylim(max(every.min(), low - (high - low)), min(every.max(), high + (high - low)))
    if len(shown) > 1:
        ax.legend(frameon=False)
    _finish()

def phaseplot(*parts, **options):
    """Two unknowns against each other, with the direction in which every point moves"""
    parts = _spread(parts)
    system = _system(parts)
    if len(system[2]) != 2:
        raise ValueError("A phase plot needs two unknowns: x' = ..., y' = ..., or one equation with y''")
    _, T, Y = _span(parts, system)
    ax = _flat({'axes': 'frame', **options}, system[2])
    ax.plot(*Y, color=_colors(options, 1)[0], lw=_width(options, 1.8)), ax.plot(*Y[:, np.argmin(np.abs(T - system[4]))], 'o', color='#111', ms=5)
    sides = [(a.min() - .15 * (np.ptp(a) or 1), a.max() + .15 * (np.ptp(a) or 1)) for a in Y]
    grid = np.meshgrid(*[np.linspace(a, b, 22)[1:-1] for a, b in sides])
    with np.errstate(all='ignore'):
        U, V = np.array([[system[3](system[4], (p, q)) for p, q in zip(*row)] for row in zip(*grid)]).transpose(2, 0, 1)
    size = np.hypot(U / np.ptp(sides[0]), V / np.ptp(sides[1]))
    size[size == 0] = np.nan
    ax.quiver(*grid, U / size / 28, V / size / 28, color='#9aa3b5', angles='xy', scale_units='xy', scale=1, width=.0028, pivot='mid', zorder=0)
    ax.set_xlim(sides[0]), ax.set_ylim(sides[1])
    _finish()

# --- pde
def solve_pde(equation, *conditions, terms=None):
    """Heat, wave and first-order equations with starting and boundary values.

    solve_pde(Eq(u_t, k*u_xx), Eq(u(x, 0), f), Eq(u(0, t), 0), Eq(u(L, t), 0)): the answer is a sum, or its first terms"""
    from sympy.core.function import AppliedUndef
    flat = lambda parts: [q for p in parts for q in (flat(p) if isinstance(p, (list, set, tuple, FiniteSet)) else [p])]
    conditions = flat(conditions)
    e = equation.lhs - equation.rhs if isinstance(equation, Eq) else equation
    variables = set().union(*[f.free_symbols for f in e.atoms(AppliedUndef)]) or set(symbols('x t'))
    letters = {v: Dummy(v.name, positive=True) for v in set().union(e.free_symbols, *[c.free_symbols for c in conditions]) - variables if '_' not in v.name and not v.is_positive and v.name != 'u'}
    if letters:  # a length or a speed is a positive number
        answer = solve_pde(Eq(e.subs(letters), 0), *[Eq(c.lhs.subs(letters), c.rhs.subs(letters), evaluate=False) for c in conditions], terms=terms)
        return answer.subs({d: v for v, d in letters.items()})
    short = {s: re_.groups() for s in e.free_symbols if (re_ := __import__('re').fullmatch(r'([A-Za-z]+)_([a-z]+)', s.name))}  # u_xx
    known = [f for f in e.atoms(AppliedUndef) if len(f.args) == 2]
    x, t = symbols('x t')
    u = known[0].func if known else Function(next(iter(short.values()))[0] if short else 'u')
    e = e.subs({s: Derivative(u(x, t), *symbols(' '.join(v)) if len(v) > 1 else [Symbol(v)]) for s, (n, v) in short.items() if n == str(u)}).subs(Symbol(str(u)), u(x, t))
    if known:
        x, t = sorted(known[0].args, key=lambda v: (str(v) == 't', known[0].args.index(v)))
    U = u(*known[0].args) if known else u(x, t)
    e = expand(e.doit())
    swap = known and known[0].args == (t, x)
    at = lambda a, b: u(b, a) if swap else u(a, b)
    first = {}  # what is given: (kind, place) -> value
    for c in conditions:
        left, value = c.lhs, c.rhs
        order, by = 0, None
        if isinstance(left, Subs):  # u_t(x, 0)
            d, places = left.expr, dict(zip(left.variables, left.point))
            by, order, args = d.variables[0], d.derivative_count, [a.subs(places) for a in d.expr.args]
        elif isinstance(left, Derivative):  # u_x(L, t)
            order, args = left.derivative_count, list(left.expr.args)
            by = t if left.variables[0] == t else x
        elif isinstance(left, AppliedUndef) and '_' in str(left.func):
            by, order, args = Symbol(str(left.func).split('_')[1]), len(str(left.func).split('_')[1]), list(left.args)
        elif isinstance(left, AppliedUndef):
            args = list(left.args)
        else:
            raise ValueError('Write the conditions as u(x, 0) = f(x) and u(0, t) = 0')
        a, b = args[::-1] if swap else args
        first['start' if b != t else 'side', order if by is None or by in (x, t) else -1, b if b != t else a] = value
    begins = {k[1]: (k[2], v) for k, v in first.items() if k[0] == 'start'}
    sides = {k[2]: (k[1], v) for k, v in first.items() if k[0] == 'side'}
    second, rate, twice = [e.coeff(Derivative(U, *d)) for d in (((x, 2),), (t,), ((t, 2),))]
    rest = simplify(e - second * Derivative(U, (x, 2)) - rate * Derivative(U, t) - twice * Derivative(U, (t, 2)))
    wave, heat = twice != 0 and rate == 0, rate != 0 and twice == 0
    if second != 0 and rest == 0 and (wave or heat) and not (second.has(U) or (rate + twice).has(U)):
        speed = simplify(-second / (twice if wave else rate))  # k, or c^2
        if speed.is_number and speed <= 0:
            raise ValueError('The two sides have opposite signs, so this is not a heat or wave equation')
        if speed.free_symbols & {x, t}:
            raise NotImplementedError('This only works when the numbers in the equation are constant')
        c = sqrt(speed)
        c = c if speed.is_number else powdenest(c, force=True)
        if not sides:
            if not wave:
                raise ValueError('The heat equation needs values at two ends as well, such as u(0,t) = 0 and u(1,t) = 0')
            if 0 not in begins:
                F, G = Function('F'), Function('G')
                return Eq(U, F(x - c * t) + G(x + c * t))
            f, g, s = begins[0][1], begins.get(1, (0, Integer(0)))[1], Dummy('s')
            return Eq(U, (f.subs(x, x - c * t) + f.subs(x, x + c * t)) / 2 + simplify(integrate(g.subs(x, s), (s, x - c * t, x + c * t)) / (2 * c)))  # d'Alembert
        if len(sides) != 2 or 0 not in begins or any(v != 0 for _, v in sides.values()) or any(p != 0 for p, _ in begins.values()):
            raise NotImplementedError('This needs a start at t = 0, such as u(x,0) = f(x), and two ends where u or its slope is 0: u(0,t) = 0 or u_x(0,t) = 0')
        a, b = sorted(sides, key=lambda v: v if v.is_number else oo) if any(v.is_number for v in sides) else sides
        L, y = b - a, x - a
        n = Symbol('n', integer=True, positive=True)
        kinds = sides[a][0], sides[b][0]
        def wavy(k):  # the shape of term k and its number
            m = (k * pi if kinds[0] == kinds[1] else (2 * k - 1) * pi / 2) / L
            return (sin if kinds[0] == 0 else cos)(m * y), m
        def coefficient(f, k):
            found = integrate(expand(f * wavy(k)[0]), (x, a, b)) * 2 / L
            usual = lambda v: next((p for p, c in v.args if c.subs(n, 10**6 + 1) == True), v)  # the value for all but a few terms
            return simplify(found.replace(lambda v: isinstance(v, Piecewise), usual) if k == n else found)
        def term(k, own=None):
            shape, m = wavy(k)
            A = own if own is not None else coefficient(begins[0][1], k)
            if heat:
                return A * exp(-speed * m**2 * t) * shape
            B = coefficient(begins[1][1], k) / (c * m) if begins.get(1, (0, 0))[1] != 0 else 0
            return (A * cos(c * m * t) + B * sin(c * m * t)) * shape
        still = 0
        if kinds == (1, 1):
            still = simplify(integrate(begins[0][1], (x, a, b)) / L) + (simplify(integrate(begins[1][1], (x, a, b)) / L) * t if wave and 1 in begins else 0)
        few = [term(Integer(k)) for k in range(1, 9)]
        if terms:
            return Eq(U, still + Add(*(few + [term(Integer(k)) for k in range(9, int(terms) + 1)])[:int(terms)]))
        if all(v == 0 for v in few[4:]):
            return Eq(U, still + Add(*few))  # the start is made of a few waves
        plain = term(n)
        extra = [Integer(k) for k in range(1, 9) if plain.subs(n, k).has(nan, zoo, oo) or simplify(plain.subs(n, k) - few[k - 1]) != 0]
        if len(extra) > 4:
            raise NotImplementedError('No formula was found for all terms. Add terms=10 for the first ten')
        if extra and extra != [Integer(k) for k in range(1, len(extra) + 1)]:
            raise NotImplementedError('No single formula was found for all terms. Add terms=10 for the first ten')
        return Eq(U, still + Add(*[few[int(k) - 1] for k in extra]) + Sum(plain, (n, len(extra) + 1, oo)))
    if not e.atoms(Derivative) or any(d.derivative_count > 1 for d in e.atoms(Derivative)):
        raise NotImplementedError('There is a method here for the heat equation u_t = k u_xx, the wave equation u_tt = c^2 u_xx and equations of the first order')
    found = pdsolve(Eq(e, 0), U)
    if 0 not in begins:
        return found
    free = [f for f in found.rhs.atoms(AppliedUndef)]
    place, f = begins[0]
    w, s = Dummy('w'), Dummy('s')
    if len(free) == 1:
        inside = free[0].args[0]
        value = solve(found.rhs.subs(free[0], w).subs(t, place) - f, w)
        back = solve(inside.subs(t, place) - s, x)
        for v in value:
            for r in back:
                answer = simplify(found.rhs.subs(free[0], v.subs(x, r).subs(s, inside)))
                if simplify(answer.subs(t, place) - f) == 0 and simplify(e.subs(U, answer).doit()) == 0:
                    return Eq(U, answer)
    raise NotImplementedError('No formula was found that fits this start')

# --- sde
def _noise(equations):
    """[(X, drift, {dW: strength})] and the starting values, from dX = mu*X*dt + sigma*X*dW and X(0) = 1"""
    from sympy.core.function import AppliedUndef
    flat = lambda parts: [q for p in parts for q in (flat(p) if isinstance(p, (list, set, FiniteSet)) else [p])]
    found, starts, dt = [], {}, Symbol('dt')
    for e in flat(equations):
        if not isinstance(e, Eq):
            continue
        if isinstance(e.lhs, AppliedUndef):
            starts[str(e.lhs.func)] = e.lhs.args[0], e.rhs
        elif e.lhs.is_Symbol and e.lhs.name[0] == 'd' and len(e.lhs.name) > 1:
            right = expand(e.rhs)
            noises = sorted((s for s in right.free_symbols if s.name.startswith('dW')), key=str)
            name = e.lhs.name[1:]
            right = right.replace(lambda f: isinstance(f, AppliedUndef) and str(f.func) == name and len(f.args) == 1 and f.args[0].is_Symbol, lambda f: Symbol(name))  # X(t) is X
            drift, sizes = right.coeff(dt), {w: right.coeff(w) for w in noises}
            if expand(right - drift * dt - Add(*[v * w for w, v in sizes.items()])) != 0:
                raise ValueError(f'Every part of {e.lhs} needs a dt or a dW, as in dX = mu*X*dt + sigma*X*dW')
            found.append((Symbol(name), drift, sizes))
    if not found:
        raise ValueError('Write it as dX = mu*X*dt + sigma*X*dW, with X(0) = 1')
    return found, starts

def sdesolve(*equations):
    """The solution of a linear stochastic differential equation (Itô), with its mean and variance"""
    found, starts = _noise(equations)
    if len(found) != 1 or len(found[0][2]) != 1:
        raise NotImplementedError('sdesolve takes one equation with one dW. sdeplot can simulate several')
    X, drift, sizes = found[0]
    t, s = symbols('t s')
    strength = next(iter(sizes.values()))
    a, b = simplify(diff(drift, X)), simplify(diff(strength, X))
    c, d = simplify(drift - a * X), simplify(strength - b * X)
    if (a.has(X) or b.has(X) or c.has(X) or d.has(X) or Tuple(a, b, c, d).has(t)):
        raise NotImplementedError('No formula is known here for this one: it only works when dt and dW have a constant times X plus a constant. sdeplot can simulate it')
    begin, x0 = starts.get(X.name, (Integer(0), Symbol(X.name + '_0')))
    if begin != 0:
        raise ValueError(f'Give the start at t = 0, as in {X}(0) = 1')
    W, ito, name = Function('W'), Function('ItoIntegral'), Function(X.name)
    grow = lambda k, u: exp(k * u) if k != 0 else Integer(1)
    total = lambda k, u: u if k == 0 else (1 - exp(k * u)) / -k if k.could_extract_minus_sign() else (exp(k * u) - 1) / k  # the integral of exp(k s) from 0 to u
    kind, law = 'Linear stochastic differential equation', None
    if b == 0:
        noise = d * W(t) if a == 0 else d * ito(exp(a * (t - s)), s, 0, t)
        answer = x0 * grow(a, t) + c * total(a, t) + noise
        kind = 'Brownian motion with drift' if a == 0 else 'Ornstein-Uhlenbeck process' if not a.is_positive else kind
        law = 'normal'
    else:
        inner = (a - b**2 / 2) * t + b * W(t)
        if c == 0 and d == 0:
            answer, kind, law = x0 * exp(inner), 'Geometric Brownian motion', 'lognormal'
        else:
            back = exp(-(a - b**2 / 2) * s - b * W(s))
            answer = exp(inner) * (x0 + (Integral((c - b * d) * back, (s, 0, t)) if simplify(c - b * d) != 0 else 0) + (d * ito(back, s, 0, t) if d != 0 else 0))
    m = lambda u: x0 * grow(a, u) + c * total(a, u)
    r = 2 * a + b**2  # E(X^2)' = r E(X^2) + 2 (c + b d) E(X) + d^2
    square = grow(r, t) * (x0**2 + integrate(expand(grow(-r, s) * (2 * (c + b * d) * m(s) + d**2)), (s, 0, t), conds='none'))
    square = square.replace(lambda v: isinstance(v, Piecewise), lambda v: v.args[0].expr)
    spread = simplify(expand(square - m(t)**2))
    if b == 0:
        spread = d**2 * total(2 * a, t)
    elif c == 0 and d == 0:
        spread = x0**2 * exp(2 * a * t) * (exp(b**2 * t) - 1)
    facts = [('mean', m(t))] + ([('variance', spread)] if count_ops(spread) < 60 else [])
    if a.is_negative and r.is_negative or b == 0 and a.is_negative:
        facts += [('mean in the long run', simplify(limit(m(t), t, oo))), ('variance in the long run', simplify(limit(spread, t, oo)))]
    _tell(kind, *facts, *([('distribution at time t', law)] if law else []))
    return Eq(name(t), answer)

def sdeplot(*equations, paths=10, seed=None, steps=1000, **options):
    """Random paths of stochastic differential equations, with their average (Euler-Maruyama)"""
    span = next(((r[0], float(r[1]), float(r[2])) for r in equations if isinstance(r, (tuple, Tuple)) and len(r) == 3), (Symbol('t'), 0., 1.))
    found, starts = _noise([e for e in equations if isinstance(e, (Eq, list, set, FiniteSet))])
    t, start, end = span
    names = [X for X, _, _ in found]
    missing = [f'{X}({start:g})' for X in names if X.name not in starts]
    if missing:
        raise ValueError(f"A simulation needs a starting value for {' and '.join(missing)}")
    noises = sorted({w for _, _, sizes in found for w in sizes}, key=str)
    everything = [e for _, drift, sizes in found for e in (drift, *sizes.values())] + [starts[X.name][1] for X in names]
    unknown = sorted({str(v) for e in everything for v in e.free_symbols - {t, *names}})
    if unknown:
        raise ValueError(f"A simulation needs a value for {' and '.join(unknown)}, for example with :=")
    count, steps = max(2, min(5000, int(paths))), max(10, min(20000, int(steps)))
    f = lambdify([t, *names], [[drift, *[sizes.get(w, Integer(0)) for w in noises]] for _, drift, sizes in found], 'numpy')
    chance, h = np.random.default_rng(None if seed is None else int(seed)), (end - start) / steps
    T, Y = np.linspace(start, end, steps + 1), np.empty((steps + 1, len(names), count))
    Y[0] = np.array([float(starts[X.name][1]) for X in names])[:, None]
    with np.errstate(all='ignore'):
        for k in range(steps):
            dW = chance.normal(0, np.sqrt(h), (len(noises), count))
            for i, (drift, *sizes) in enumerate(f(T[k], *Y[k])):
                Y[k + 1, i] = Y[k, i] + drift * h + sum((v * w for v, w in zip(sizes, dW)), 0)
    if not np.isfinite(Y).all():
        print('Some paths left the numbers where the equation has a value, or grew without bound. Smaller steps may help, such as steps=5000')
    ax = _flat({'axes': 'frame', **options}, (t, names[0] if len(names) == 1 else ''), ((start, end),))
    thin = max(1, steps // 1000)
    for i, (X, colour) in enumerate(zip(names, _colors(options, len(names)))):
        ax.plot(T[::thin], Y[::thin, i, :60], color=colour, lw=_width(options, .8), alpha=max(.25, .8 - count / 60))
        ax.plot(T[::thin], np.nanmean(Y[::thin, i], axis=1), color=colour if len(names) > 1 else '#111', lw=2.4, label=f'average of {X} over {count} paths')
    ax.legend(frameon=False, fontsize=9)
    _finish()

# --- basis
ex, ey, ez = Matrix([1, 0, 0]), Matrix([0, 1, 0]), Matrix([0, 0, 1])

# --- units
from sympy.physics.units import Quantity
from sympy.printing.latex import LatexPrinter
from sympy.printing.str import StrPrinter

BASE_UNITS = 'm kg s A K mol cd bit'.split()
DIMENSIONS = dict(zip(BASE_UNITS, 'length mass time current temperature amount luminosity information'.split()))
UNITS = {}  # name -> (the unit, its size in base units, {base unit: power})
PREFIXES = {'Y': 24, 'Z': 21, 'E': 18, 'P': 15, 'T': 12, 'G': 9, 'M': 6, 'k': 3, 'h': 2, 'da': 1, 'd': -1, 'c': -2, 'm': -3, 'µ': -6, 'n': -9, 'p': -12, 'f': -15, 'a': -18}
PREFIXED = set('m g s A K mol cd bit L N J W Pa V Hz C F Ω T H Wb S lm lx Bq Gy Sv kat M eV bar cal B Wh t Da'.split())
OTHER_NAMES = {'l': 'L', 'mu': 'µ', 'ohm': 'Ω', 'Omega': 'Ω', 'Ohm': 'Ω', 'degC': '°C', 'degF': '°F', 'celsius': '°C', 'fahrenheit': '°F', 'liter': 'L', 'litre': 'L', 'meter': 'm', 'metre': 'm', 'gram': 'g', 'kilogram': 'kg',
               'second': 's', 'minute': 'min', 'hour': 'h', 'hr': 'h', 'day': 'd', 'percent': '%', 'inch': 'in', 'foot': 'ft', 'mile': 'mi', 'pound': 'lb', 'lbs': 'lb', 'mole': 'mol', 'newton': 'N', 'joule': 'J', 'watt': 'W', 'volt': 'V',
               'pascal': 'Pa', 'kelvin': 'K', 'ampere': 'A', 'hertz': 'Hz', 'byte': 'B', 'degree': 'deg', 'radian': 'rad', 'liters': 'L', 'meters': 'm', 'grams': 'g', 'seconds': 's', 'hours': 'h', 'minutes': 'min', 'week': 'wk', 'u': 'Da'}

class _NamedUnit(Quantity):
    args = ()  # nothing inside it for solve to take apart
    def _latex(self, printer=None):
        return _unit_tex(self)

def _powers(dims):
    return {k: p for k, p in dims.items() if p != 0}

def _add_unit(name, size, dims):
    UNITS[name] = (_NamedUnit(name, abbrev=name), sympify(size), _powers(dims))
    return UNITS[name][0]

def _start_units():
    for name in BASE_UNITS:
        _add_unit(name, 1, {name: 1})
    R = Rational
    table = [('g', R(1, 1000), 'kg'), ('t', 1000, 'kg'), ('min', 60, 's'), ('h', 3600, 's'), ('d', 86400, 's'), ('wk', 604800, 's'), ('yr', 31557600, 's'),
             ('L', R(1, 1000), 'm^3'), ('ha', 10000, 'm^2'), ('N', 1, 'kg*m/s^2'), ('J', 1, 'N*m'), ('W', 1, 'J/s'), ('Pa', 1, 'N/m^2'), ('C', 1, 'A*s'), ('V', 1, 'W/A'), ('Ω', 1, 'V/A'), ('F', 1, 'C/V'), ('S', 1, 'A/V'),
             ('Wb', 1, 'V*s'), ('T', 1, 'Wb/m^2'), ('H', 1, 'Wb/A'), ('Hz', 1, '1/s'), ('Bq', 1, '1/s'), ('Gy', 1, 'J/kg'), ('Sv', 1, 'J/kg'), ('kat', 1, 'mol/s'), ('lm', 1, 'cd'), ('lx', 1, 'cd/m^2'),
             ('M', 1, 'mol/L'), ('eV', R('1.602176634e-19'), 'J'), ('cal', R('4.184'), 'J'), ('Wh', 3600, 'J'), ('bar', 100000, 'Pa'), ('atm', 101325, 'Pa'), ('mmHg', R('133.322387415'), 'Pa'), ('psi', R('4.4482216152605') / R('0.00064516'), 'Pa'),
             ('Da', R('1.66053906660e-27'), 'kg'), ('Å', R(1, 10**10), 'm'), ('in', R('0.0254'), 'm'), ('ft', R('0.3048'), 'm'), ('yd', R('0.9144'), 'm'), ('mi', R('1609.344'), 'm'), ('nmi', 1852, 'm'), ('ly', 9460730472580800, 'm'), ('au', 149597870700, 'm'),
             ('lb', R('0.45359237'), 'kg'), ('oz', R('0.028349523125'), 'kg'), ('st', R('6.35029318'), 'kg'), ('gal', R('0.003785411784'), 'm^3'), ('qt', R('0.000946352946'), 'm^3'), ('pt', R('0.000473176473'), 'm^3'), ('cup', R('0.0002365882365'), 'm^3'),
             ('floz', R('0.0000295735295625'), 'm^3'), ('acre', R('4046.8564224'), 'm^2'), ('mph', R('0.44704'), 'm/s'), ('kn', R(1852, 3600), 'm/s'), ('lbf', R('4.4482216152605'), 'N'), ('hp', R('745.69987158227022'), 'W'), ('dyn', R(1, 10**5), 'N'), ('B', 8, 'bit')]
    for name, size, like in table:
        value, dims = _measure(Unit(like))
        _add_unit(name, size * value, dims)
    for name, size in [('rad', 1), ('deg', pi / 180), ('rev', 2 * pi), ('%', R(1, 100)), ('ppm', R(1, 10**6)), ('ppb', R(1, 10**9))]:
        _add_unit(name, size, {})
    _add_unit('°C', 1, {'K': 1})
    _add_unit('°F', R(5, 9), {'K': 1})

def _unit(name):
    name = OTHER_NAMES.get(name, name)
    if name not in UNITS:
        for start in ('da', name[:1]):
            rest = name[len(start):]
            rest = rest if rest in PREFIXED else OTHER_NAMES.get(rest) if start == name[:1] and OTHER_NAMES.get(rest) in PREFIXED else rest
            if name.startswith(start) and start in PREFIXES and rest in PREFIXED:
                if start + rest in UNITS:
                    return UNITS[start + rest][0]
                _, size, dims = UNITS[rest]
                return _add_unit(start + rest, size * Integer(10)**PREFIXES[start], dims)
        raise ValueError(f'There is no unit called {name}. You can make it: ⟦{name}⟧ := its size in other units')
    return UNITS[name][0]

def Unit(text):
    """A unit such as Unit('km/h') or Unit('kg*m/s^2')."""
    import re
    code = re.sub(r"[^\W\d_]\w*|°[CF]|%", lambda m: f"_unit('{m[0]}')", str(text).replace('^', '**').replace('µ', 'µ').replace('Ω', 'Ω').replace('**(-', '**-(').replace('**-(', '**(-1*'))
    code = re.sub(r"(?<![\w.'(])(\d+)(?![\w.'])", r'Integer(\1)', code)
    return sympify(eval(code, {'_unit': _unit, 'Integer': Integer}))

def new_unit(name, value=None):
    """Make a unit: new_unit('smoot', 1.7018*Unit('m')), or one that measures something new: new_unit('kr')."""
    if value is None:
        size, dims = Integer(1), {name: 1}
        DIMENSIONS[name] = name
    else:
        size, dims = _measure(value)
        if size.free_symbols or size == 0:
            raise ValueError(f'The size of {name} has to be a number of other units')
    old = UNITS.get(name)
    if old and value is None and old[2] == dims:
        return old[0]
    unit = _add_unit(name, size, dims)
    return unit if value is None else Eq(unit, value, evaluate=False)

class UnitError(ValueError):
    pass

class _Unknown(Exception):
    """Something whose units can't be told, such as an unknown function"""

def dimension_name(dims):
    """{'m': 1, 's': -1} -> speed (length/time)"""
    dims = _powers(dims)
    if not dims:
        return 'a plain number'
    part = lambda sign: '·'.join(DIMENSIONS.get(k, k) + ('' if abs(p) == 1 else {2: '²', 3: '³', 4: '⁴'}.get(abs(p), f'^{abs(p)}')) for k, p in dims.items() if p * sign > 0)
    above, below = part(1), part(-1)
    plain = above + (f'/({below})' if '·' in below else f'/{below}') if above and below else above or f'1/{below}'
    for name, like in KNOWN:
        if _measure(Unit(like))[1] == dims:
            return name if name == plain else f'{name} ({plain})'
    return plain

KNOWN = [('area', 'm^2'), ('volume', 'm^3'), ('speed', 'm/s'), ('acceleration', 'm/s^2'), ('force', 'N'), ('energy', 'J'), ('power', 'W'), ('pressure', 'Pa'), ('density', 'kg/m^3'), ('concentration', 'mol/L'), ('molar mass', 'g/mol'),
         ('frequency', 'Hz'), ('charge', 'C'), ('voltage', 'V'), ('resistance', 'Ω'), ('capacitance', 'F'), ('magnetic flux', 'Wb'), ('magnetic flux density', 'T'), ('inductance', 'H'), ('conductance', 'S'), ('momentum', 'kg*m/s'),
         ('volume flow', 'm^3/s'), ('molar volume', 'L/mol'), ('heat capacity', 'J/K'), ('specific heat capacity', 'J/(kg*K)'), ('molar heat capacity', 'J/(mol*K)'), ('molar energy', 'J/mol'), ('catalytic activity', 'kat')]

def _has_units(e):
    return hasattr(e, 'has') and e.has(Quantity)

def _measure(e, sizes=None):
    """(value, dims): e is value times base units with these powers. Raises UnitError when the units don't fit."""
    e = sympify(e)
    if isinstance(e, Quantity):
        name = str(e.name)
        if name not in UNITS:
            raise _Unknown
        return UNITS[name][1], UNITS[name][2]
    if not _has_units(e):
        return e, {}
    if e.is_Add:
        parts = [(_measure(a), a) for a in e.args]
        (_, dims), first = next((p for p in parts if p[0][1]), parts[0])
        for (value, other), a in parts:
            if other != dims:
                if not other and value.free_symbols:
                    raise _Unknown  # x + 3 m: x may well stand for a length
                raise UnitError(f'{dimension_name(dims)} and {dimension_name(other)} can\'t be added: the units don\'t fit'.capitalize())
        return Add(*[p[0][0] for p in parts]), dims
    if e.is_Mul:
        value, dims = Integer(1), {}
        for a in e.args:
            v, d = _measure(a)
            value *= v
            dims = {k: dims.get(k, 0) + d.get(k, 0) for k in {**dims, **d}}
        return value, _powers(dims)
    if e.is_Pow:
        (value, dims), (power, extra) = _measure(e.base), _measure(e.exp)
        if extra:
            raise UnitError(f'An exponent has to be a plain number, not {dimension_name(extra)}')
        return value**power, _powers({k: p * power for k, p in dims.items()})
    if isinstance(e, (Abs, Max, Min)):
        parts = [_measure(a) for a in e.args]
        if any(p[1] != parts[0][1] for p in parts):
            raise UnitError('These have different units and can\'t be compared')
        return e.func(*[p[0] for p in parts]), parts[0][1]
    if isinstance(e, exp) or isinstance(e, Function) and type(e).__module__.startswith('sympy.'):
        parts = [_measure(a) for a in e.args]
        for _, dims in parts:
            if dims:
                raise UnitError(f'{type(e).__name__} needs a plain number, not {dimension_name(dims)}')
        return e.func(*[p[0] for p in parts]), {}
    raise _Unknown

def _factors(e):
    """The units in a product, as {unit: power}, or None when it is something else than a product"""
    found = {}
    for a in Mul.make_args(e):
        base, power = a.as_base_exp()
        if isinstance(base, Quantity):
            found[base] = found.get(base, 0) + power
        elif _has_units(a):
            return None
    return found

def _product(units):
    return Mul(*[u**p for u, p in units.items()])

def _tidy(units):
    """Units of the same kind become one: m and km, or mL and L"""
    kind = lambda u: UNITS[str(u.name)][2]
    def parallel(a, b):
        ratio = {Rational(p, b[k]) if k in b else None for k, p in a.items()}
        return bool(a) and set(a) == set(b) and len(ratio) == 1
    out = dict(units)
    for u in list(units):
        twins = [w for w in out if u in out and w != u and parallel(kind(u), kind(w))]
        if twins:
            group = [u, *twins]
            best = min(group, key=lambda w: (sum(abs(p) for p in kind(w).values()), UNITS[str(w.name)][1] != 1, -UNITS[str(w.name)][1]))
            (base, power), = [(k, p) for k, p in list(kind(best).items())[:1]]
            total = sum(out.pop(w) * Rational(kind(w)[base], power) for w in group)
            if total:
                out[best] = out.get(best, 0) + total
    return out

NAMED = 'N J W Pa V Ω C F T H Wb S'.split()
def _shortest(dims):
    """These dimensions with as few units as possible: N rather than kg m/s²"""
    for name in NAMED:
        if UNITS[name][2] == dims:
            return {UNITS[name][0]: 1}
    return {UNITS[k][0] if k in UNITS else _unit(k): p for k, p in dims.items()}

def _size(units):
    value = Integer(1)
    for u, p in units.items():
        value *= UNITS[str(u.name)][1]**p
    return value

def _degrees(e):
    """Is it a temperature in °C or °F? 'alone' when it is nothing but that."""
    marks = [UNITS[n][0] for n in ('°C', '°F')]
    if not e.has(*marks):
        return None
    e = expand(e)
    for m in marks:
        if e.has(m) and not _has_units(Add(*[t / m for t in Add.make_args(e)])):
            return 'alone'
    for term in Add.make_args(e):
        if any((_factors(term) or {}).get(m, 0) > 0 for m in marks):
            raise UnitError('Convert °C or °F to K before calculating further, for example convert(T, K)')
    return None

def combine_units(e):
    """Work out the units of a result: 60 km/h * 2 h is 120 km. Units that don't fit together are an error."""
    if isinstance(e, MatrixBase):
        return e.applyfunc(combine_units)
    if isinstance(e, dict):
        return {combine_units(k): combine_units(v) for k, v in e.items()}
    if isinstance(e, (list, tuple, set)):
        return type(e)(combine_units(x) for x in e)
    if not _has_units(e):
        return e
    if isinstance(e, Rel):
        try:
            if _measure(e.lhs)[1] != _measure(e.rhs)[1]:
                if any(not _has_units(s) and (s == 0 or s.free_symbols) for s in e.args):
                    return e
                raise UnitError('The two sides have different units: ' + ' and '.join(dimension_name(_measure(s)[1]) for s in e.args))
        except _Unknown:
            return e
        return e.func(combine_units(e.lhs), combine_units(e.rhs), evaluate=False) if isinstance(e, Eq) else e.func(_measure(e.lhs)[0], _measure(e.rhs)[0])
    if isinstance(e, Lambda):
        return e
    try:
        if _degrees(e) == 'alone':
            return factor_terms(expand(e))
        value, dims = _measure(e)
    except _Unknown:
        return e
    if not dims:
        alone = _factors(e)
        return e if alone and len(alone) == 1 and list(alone.values()) == [1] else value  # 20 % and 30 deg stay as they are
    terms = [_factors(t) for t in Add.make_args(expand(e) if e.is_Add else e) if _has_units(t)]
    first = None if None in terms else max(terms, key=lambda t: (_size(t) == 1, _size(t)))  # 5 m + 3 cm in m
    short = _shortest(dims)
    if first is not None:
        kept = _tidy({u: p for u, p in first.items() if UNITS[str(u.name)][2]})
        if len(kept) <= len(short) and kept and _measure(_product(kept))[1] == dims:
            short = kept
    return simplify(value / _size(short)) * _product(short) if value.free_symbols else value / _size(short) * _product(short)

def convert(e, *to):
    """Convert to another unit: convert(100*Unit('km/h'), Unit('m/s'))."""
    if len(to) == 2 and not isinstance(e, (list, MatrixBase)) and not _has_units(sympify(e)):  # also: convert(5, units, m, ft)
        return convert(e * to[0], to[1]) / to[1]
    to, = to
    if isinstance(e, MatrixBase):
        return e.applyfunc(lambda x: convert(x, to))
    if isinstance(e, (list, tuple)):
        return type(e)(convert(x, to) for x in e)
    if isinstance(e, Eq):
        return Eq(e.lhs if not _has_units(e.lhs) else convert(e.lhs, to), convert(e.rhs, to), evaluate=False)
    e, to = sympify(e), sympify(to)
    offset = {'°C': (Rational('273.15'), Integer(1)), '°F': (Rational('459.67') * Rational(5, 9), Rational(5, 9))}
    kelvin = {'K': 1}
    source = next((n for n in offset if e.has(UNITS[n][0])), None)
    if to in [UNITS[n][0] for n in ('°C', '°F', 'K')] and (source is None and _measure(e)[1] == kelvin or source and _degrees(e) == 'alone'):
        value = expand(e / UNITS[source][0]) * offset[source][1] + offset[source][0] if source else _measure(e)[0]
        target = offset.get(str(to.name))
        return ((value - target[0]) / target[1] if target else value) * to
    (value, dims), (size, wanted) = _measure(e), _measure(to)
    if dims != wanted:
        raise UnitError(f'{dimension_name(dims)} can\'t be converted to {dimension_name(wanted)}'.capitalize())
    return value / size * to

def dimension(e):
    """What it measures, such as speed (length/time)."""
    return dimension_name(_measure(e)[1])

def base_units(e):
    """In kg, m, s, A, K, mol and cd only."""
    value, dims = _measure(e)
    return value * Mul(*[_unit(k)**p for k, p in dims.items()])

def strip_units(e):
    """The number that is left in base units, for drawing"""
    e = sympify(e)
    return e.xreplace({q: UNITS[str(q.name)][1] for q in e.atoms(Quantity)}) if _has_units(e) else e

class UnitSteps:
    """A product with the units that cancel crossed out"""
    def __init__(self, text, tex):
        self.text, self.tex = text, tex
    def __repr__(self):
        return self.text
    def _latex(self, printer=None):
        return self.tex

def _crossed(factors):
    """(how many pairs of units cancel, the product as text and LaTeX with those crossed out, the total, conversions used)"""
    above, below, numbers = [], [], []
    for f in factors:
        value, sign = f if isinstance(f, tuple) else (f, 1)
        value = combine_units(sympify(value)) if sympify(value).is_Add else sympify(value)
        units = _factors(value)
        if units is None:
            value = combine_units(value)
            units = _factors(value) or {}
        number = value / _product(units)
        if number != 1 or not units:
            numbers.append((number, sign))
        for u, p in units.items():
            whole = int(p) if p == int(p) else None
            if whole is None:
                raise UnitError('Only whole powers of units can be crossed out')
            (above if whole * sign > 0 else below).extend([u] * abs(whole))
    left, right, extra = [[u, None] for u in above], [[u, None] for u in below], []
    marks = 0
    same = lambda a, b: UNITS[str(a.name)][2] == UNITS[str(b.name)][2]
    for exact in (True, False):  # first m with m, then km with m, which leaves a number
        for a in left:
            for b in right:
                if a[1] is None and b[1] is None and (a[0] == b[0] if exact else same(a[0], b[0])):
                    marks += 1
                    a[1] = b[1] = marks
                    if not exact:
                        extra.append((a[0], b[0], UNITS[str(a[0].name)][1] / UNITS[str(b[0].name)][1]))
    strokes = ['\\cancel', '\\bcancel', '\\xcancel']
    draw = lambda side: r'\cdot '.join((f'{strokes[(k - 1) % 3]}{{{_unit_tex(u)}}}' if k else _unit_tex(u)) for u, k in side)
    write = lambda side: '*'.join(f'[{u.name}]' if k else str(u.name) for u, k in side)
    top = [n for n, s in numbers if s > 0]
    bottom = [n for n, s in numbers if s < 0]
    digits = lambda ns: r'\cdot '.join(rf'\left({latex(n)}\right)' if n.is_Add or n.could_extract_minus_sign() and len(ns) > 1 else latex(n) for n in ns)
    fraction = lambda a, b: rf'\frac{{{a or 1}}}{{{b}}}' if b else a
    tex = r'\cdot '.join(p for p in (fraction(digits(top), digits(bottom)), fraction(draw(left), draw(right))) if p)
    text = ' '.join(p for p in ('*'.join(map(str, top)) + (f'/({"*".join(map(str, bottom))})' if bottom else ''), write(left) + (f'/({write(right)})' if right else '')) if p)
    total = combine_units(Mul(*[n**s for n, s in numbers]) * _product({}) * Mul(*above) / Mul(*below))
    swaps = [rf'1\,{_unit_tex(a)} = {latex(r)}\,{_unit_tex(b)}' for a, b, r in dict.fromkeys(extra)]
    note = rf'\qquad\left({",\\; ".join(swaps)}\right)' if swaps else ''
    return marks, text, tex, total, note

def cancel_units(*factors):
    """Show which units cancel. Each factor is a value, or (value, -1) for something divided by."""
    _, text, tex, total, note = _crossed(factors)
    return UnitSteps(f'{text} = {total}', f'{tex} = {unit_latex(total)}{note}')

def _unit_tex(u):
    name = str(u.name)
    return rf'{{}}^{{\circ}}\mathrm{{{name[1:]}}}' if name[0] == '°' else r'\%' if name == '%' else r'\mathrm{%s}' % name.replace('µ', r'\mu ').replace('Ω', r'\Omega ').replace('_', r'\_')

class _UnitLatex(LatexPrinter):
    def _print_Quantity(self, u):
        return _unit_tex(u)
    def _print_Mul(self, e):
        units = _factors(e)
        if not units:
            return super()._print_Mul(e)
        number = e / _product(units)
        power = lambda u, p: _unit_tex(u) if p == 1 else f'{_unit_tex(u)}^{{{self._print(p)}}}'
        above, below = (r'\,'.join(power(u, abs(p)) for u, p in sorted(units.items(), key=lambda x: UNIT_ORDER(x[0])) if (p > 0) == up) for up in (True, False))
        if not above and below:
            unit = r'\,'.join(power(u, p) for u, p in units.items())
        else:
            unit = rf'\frac{{{above}}}{{{below}}}' if below else above
        front = self._print(number)
        return unit if number == 1 else f'-{unit}' if number == -1 else rf'\left({front}\right)\,{unit}' if number.is_Add else rf'{front}\,{unit}'
    def _print_Pow(self, e):
        return self._print_Mul(e) if isinstance(e.base, Quantity) else super()._print_Pow(e)

UNIT_ORDER = lambda u: ('kg g N J W'.split().index(str(u.name)) if str(u.name) in 'kg g N J W'.split() else 9, str(u.name))

def unit_latex(e, **settings):
    return _UnitLatex(settings).doprint(e)

class _UnitText(StrPrinter):
    def _print_Mul(self, e):
        units = _factors(e)
        if not units:
            return super()._print_Mul(e)
        number, unit = e / _product(units), str(_product(units)).replace('**', '^')
        front = self._print(number)
        return f"Unit('{unit}')" if number == 1 else f"({front})*Unit('{unit}')" if number.is_Add else f"{front}*Unit('{unit}')"
    def _print_Pow(self, e, rational=False):
        return self._print_Mul(e) if isinstance(e.base, Quantity) else super()._print_Pow(e, rational)
    def _print_Quantity(self, u):
        return f"Unit('{u.name}')"

def unit_text(e):
    return _UnitText().doprint(e)

FITS = '''km m cm mm µm nm mi ft in|m^2 cm^2 mm^2 km^2 ha ft^2 acre|L mL dL cm^3 m^3 dm^3 µL gal|kg g mg µg t lb oz|s min h d ms yr|m/s km/h mph kn|m/s^2|kg/m^3 g/cm^3 g/mL g/L mg/mL|mol/L mmol/L mol/m^3 µmol/L|g/mol kg/mol|mol mmol µmol|
K °C °F|N kN lbf|J kJ kWh cal kcal eV|W kW hp MW|Pa kPa bar atm mmHg psi|A mA|V mV|Hz kHz|m^3/s L/s L/min|J/(mol*K)|J/(kg*K) J/(g*K)|kJ/mol J/mol|bit B kB MB GB|deg rad rev|% ppm'''.replace('\n', '')

def fitting_units(e):
    """Units that a result can be converted to"""
    try:
        dims = _measure(e)[1]
    except (_Unknown, UnitError):
        return []
    found = [name for group in FITS.split('|') if _measure(Unit(group.split()[0]))[1] == dims for name in group.split()]
    if not dims:
        found = [n for n in found if _has_units(e)]
    return found + [n for n, (_, _, d) in UNITS.items() if d == dims and n not in found and n not in BASE_UNITS and dims and len(found) < 16]

_start_units()
