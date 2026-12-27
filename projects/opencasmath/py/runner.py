"""Runs worksheet blocks inside Pyodide and turns values into things the page can draw."""
import ast, builtins, difflib, importlib.util, inspect, io, json, linecache, os, re, sys, traceback, types, warnings

os.environ['MPLBACKEND'] = 'AGG'
import sympy
from sympy import Basic, MatrixBase, latex
from sympy.printing.latex import LatexPrinter, tex_greek_dictionary
from sympy.printing.str import StrPrinter

# Greek letters that look like Latin ones stay Greek, so that a copied result means the same
for _letter in 'Alpha Beta Epsilon Zeta Eta Iota Kappa Mu Nu Omicron Rho Tau Chi omicron'.split():
    tex_greek_dictionary[_letter] = '\\' + _letter

warnings.filterwarnings('ignore', message='.*non-interactive.*')
_base, _spaces, _values, _helpers = {}, {}, {}, {}
_format = {}          # what shows numbers in a format, apart from the names of the worksheet
_steps = {}           # (doc, block) -> how the units of that result cancelled: LaTeX before and after the value
_drawn = {}           # doc -> names given to a plot, which leaves nothing behind but the picture
_given = {}           # doc -> names that were there without the user giving them a value
exec('from sympy import *', _base)
_units = None         # the names of the running worksheet, once it uses units
_emit = None          # set for the duration of a run
MAX_LATEX, MAX_TEXT, MAX_ITEMS = 12000, 200_000, 500
_count = _chars = 0


def set_helpers(source):
    for part in re.split(r'^# --- ', source, flags=re.M)[1:]:
        name, body = part.split('\n', 1)
        _helpers[name.strip()] = body
    exec(_helpers['approx'], _base)
    _format.update(_base)
    exec(_helpers['format'], _format)


def space(doc):
    if doc not in _spaces:
        ns = _spaces[doc] = dict(_base)
        ns.update(__name__='__main__', __builtins__=builtins, print=_print, display=_display, pprint=_pprint)
        _given[doc] = dict(ns)
    return _spaces[doc]


def replot(doc, block, n, look):
    """Draw a plot again with other axes. 'null' when it is no longer there"""
    if 'opencadmath_plots' not in sys.modules:
        return 'null'
    return json.dumps(sys.modules['opencadmath_plots'].again(doc, block, n, json.loads(look)))


def reset(doc):
    if 'opencadmath_plots' in sys.modules:
        sys.modules['opencadmath_plots'].forget(doc)
    _spaces.pop(doc, None)
    _given.pop(doc, None)
    _drawn.pop(doc, None)
    for key in [k for k in _values if k[0] == doc]:
        del _values[key]
        _steps.pop(key, None)


# ---------------------------------------------------------------- output
def _send(item):
    global _count, _chars
    size = len(item.get('text', '')) if item['type'] == 'text' else 0
    _chars += size
    _count += item['type'] != 'text'
    if _chars > MAX_TEXT or _count > MAX_ITEMS:
        if _emit and _count < 10**9:
            _count = 10**9
            _emit(json.dumps({'type': 'text', 'text': '\n… output cut off here (too much to show)\n'}))
        return
    if _emit:
        _emit(json.dumps(item))


class _Stream(io.TextIOBase):
    def __init__(self):
        self.buf = ''

    def writable(self):
        return True

    def write(self, s):
        self.buf += s
        if '\n' in self.buf or len(self.buf) > 4000:
            self.flush()
        return len(s)

    def flush(self):
        if self.buf:
            text, self.buf = self.buf, ''
            _send({'type': 'text', 'text': text})


_out = _Stream()


class _Constants:
    """e, i and pi are upright, so that they don't look like names"""
    def _print(self, e, **kwargs):
        if e is sympy.S.Exp1 or e is sympy.S.ImaginaryUnit:  # these two print themselves
            tex = r'\mathrm{e}' if e is sympy.S.Exp1 else r'\mathrm{I}'
            return f'{tex}^{{{kwargs["exp"]}}}' if kwargs.get('exp') else tex
        return super()._print(e, **kwargs)

    def _print_ExpBase(self, e, exp=None):
        tex = rf'\mathrm{{e}}^{{{self._print(e.args[0])}}}'
        return self._do_exponent(tex, exp)

    _print_exp = _print_ExpBase

    def _print_AppliedUndef(self, e, exp=None):
        if e.func.__name__ != 'ItoIntegral' or len(e.args) != 4:
            return self._print_Function(e, exp)
        f, s, a, b = e.args  # from sdesolve
        tex = rf'\int_{{{self._print(a)}}}^{{{self._print(b)}}} {self.parenthesize(f, sympy.printing.precedence.PRECEDENCE["Mul"])} \, dW({self._print(s)})'
        return self._do_exponent(rf'\left({tex}\right)', exp) if exp else tex

    def _print_Relational(self, e):
        first = e.lhs.as_ordered_terms() if isinstance(e, sympy.Eq) and e.rhs == 1 and e.lhs.is_Add else []
        if len(first) == 2 and first[0].could_extract_minus_sign() and not first[1].could_extract_minus_sign():
            return f'{self._print(first[1])} - {self._print(-first[0])} = 1'  # y^2/4 - x^2 = 1
        return super()._print_Relational(e)

    def _print_Symbol(self, e, *args, **kwargs):
        m = re.fullmatch(r'([^\W_]+)((?:_\d+){2,})', e.name)  # m_1_2 is an entry: m with 1,2 below it
        return rf'{super()._print_Symbol(sympy.Symbol(m[1]))}_{{{m[2][1:].replace("_", ",")}}}' if m else super()._print_Symbol(e, *args, **kwargs)


def _tex(v, base=LatexPrinter):
    return type('_Printer', (_Constants, base), {})({'ln_notation': True, 'inv_trig_style': 'full'}).doprint(v)


def _printer(base, style, digits):
    return _format['_formatted'](base, style, digits or 6) if style else base


def _text(v, style=None, digits=None):
    """A value as Python, which is what copying it gives. Money is a plain number there"""
    units = _units and _with_units(v)
    if style:
        return _format['_formatted'](_units['_UnitText'] if units else StrPrinter, style, digits or 6, 'plain')().doprint(v)
    return _units['unit_text'](v) if units else str(v)


def _on_axes(v, style=None, digits=None):
    """A vector as a e_x + b e_y + c e_z, and as Python"""
    plain = _printer(LatexPrinter, style, digits)
    parts, code = [], []
    for k, axis in enumerate('xyz'):
        row = list(v.row(k))
        if all(x == 0 for x in row):
            continue
        if len(row) == 1:
            x = row[0]
            tex, text = _tex(x, _printer(_units['_UnitLatex'], style, digits) if _units and _with_units(x) else plain), _text(x, style, digits)
            tex = '' if x == 1 else '-' if x == -1 else rf'\left({tex}\right)' if x.is_Add else tex
            text = '' if x == 1 else '-' if x == -1 else f'({text})*' if x.is_Add else f'{text}*'
        else:
            tex, text = rf'\left({", ".join(_tex(x, plain) for x in row)}\right)', f'({", ".join(_text(x, style, digits) for x in row)})*'
        parts.append(rf'{tex}\,\mathbf{{e}}_{{{axis}}}')
        code.append(f'{text}e{axis}')
    if not parts:
        return r'\mathbf{0}', str(v)
    join = lambda xs: ''.join(x if not i or x.startswith('-') else ' + ' + x for i, x in enumerate(xs))
    return join(parts), join(code)


def _with_units(v):
    if isinstance(v, (list, tuple, set, frozenset)):
        return any(_with_units(x) for x in v)
    if isinstance(v, dict):
        return any(_with_units(x) for kv in v.items() for x in kv)
    return isinstance(v, (Basic, MatrixBase)) and v.has(_units['Quantity'])


def _is_math(v):
    return _units and isinstance(v, _units.get('UnitSteps', ())) or isinstance(v, (Basic, MatrixBase)) and not isinstance(v, sympy.core.symbol.Str)


def _print(*args, sep=' ', end='\n', file=None, flush=False):
    """print() that typesets a lone mathematical value; anything else is ordinary text."""
    if file is None and len(args) == 1 and end == '\n' and _is_math(args[0]):
        _out.flush()
        _send(render(args[0]))
    else:
        builtins.print(*args, sep=sep, end=end, file=file or sys.stdout, flush=flush)


def _pprint(value, *_, **__):
    """In exported files pprint shows a value; on the page it is typeset."""
    _display(value)


def _display(*values):
    _out.flush()
    for v in values:
        if (item := render(v)) is not None:
            _send(item)


def _simple(v, depth=0):
    if isinstance(v, (list, tuple, set, frozenset)):
        return depth < 4 and len(v) <= 200 and all(_simple(x, depth + 1) for x in v)
    if isinstance(v, dict):
        return depth < 4 and len(v) <= 100 and all(_simple(k, 4) and _simple(x, depth + 1) for k, x in v.items())
    return _is_math(v) or isinstance(v, (bool, int, float, complex)) or hasattr(v, 'dtype') and getattr(v, 'ndim', 1) == 0


def _plain(v):
    """numpy scalars -> Python numbers, recursively"""
    if isinstance(v, (list, tuple, set, frozenset)):
        return type(v)(_plain(x) for x in v)
    if isinstance(v, dict):
        return {_plain(k): _plain(x) for k, x in v.items()}
    if hasattr(v, 'dtype') and getattr(v, 'ndim', 1) == 0 and hasattr(v, 'item'):
        return v.item()
    return v


def _cell(v):
    if isinstance(v, float):
        return '' if v != v else f'{v:.10g}'
    return '' if v is None else str(v)


def table_item(df, limit=200):
    if getattr(df, 'ndim', 2) == 1:
        df = df.to_frame(name=df.name if df.name is not None else 'value')
    part = df.iloc[:limit, :60]
    return {'type': 'table', 'columns': [str(c) for c in part.columns], 'index': [str(i) for i in part.index],
            'rows': [[_cell(part.iat[r, c]) for c in range(part.shape[1])] for r in range(part.shape[0])],
            'shape': list(df.shape), 'ranged': type(df.index).__name__ == 'RangeIndex'}


def render(v, digits=None, axes=False, style=None):
    """One output item for a value, or None when there is nothing to show."""
    if v is None:
        return None
    if _is_plot(v) or isinstance(v, (list, tuple)) and v and _is_plot(v[0]):
        return None
    if hasattr(v, 'iloc') and hasattr(v, 'index'):
        if style and hasattr(v, 'columns'):
            return table_item(_format['number_format'](v, style, digits or 6))
        return table_item(_base['approx'](v, digits) if digits and hasattr(v, 'columns') else v)
    if isinstance(v, str):
        return {'type': 'text', 'text': v + '\n'}
    if getattr(v, 'ndim', 0) in (1, 2) and hasattr(v, 'dtype') and v.size <= 200 and v.dtype.kind in 'biufcO':
        v = sympy.Matrix(v.tolist()) if v.ndim == 2 else v.tolist()
    if _simple(v):
        v = _plain(v)
        if style:
            v = _format['NumberFormat'](v, style, digits or 6).value
        elif digits:
            v = _base['approx'](v, digits)
        units = _units and 'unit_latex' in _units and _with_units(v)
        try:
            if isinstance(v, (bool, float, complex)) and not digits and not style:
                tex = rf'\mathrm{{{v}}}' if isinstance(v, bool) else _tex(sympy.sympify(v))
            else:
                tex = _tex(v, _printer(_units['_UnitLatex'] if units else LatexPrinter, style, digits))
            if axes and isinstance(v, MatrixBase) and v.rows == 3 and v.cols <= 6:
                tex, plain = _on_axes(v, style, digits)
                return {'type': 'math', 'latex': tex, 'text': plain, 'axes': True}
            if len(tex) <= MAX_LATEX:
                plain = _text(v, style, digits)
                return {'type': 'math', 'latex': tex, **({'text': plain} if len(plain) <= MAX_LATEX else {})}  # text: what copying it gives
        except Exception:
            pass
        text = str(v)
        return {'type': 'text', 'text': (text[:4000] + f' … ({len(text)} characters)' if len(text) > 4000 else text) + '\n'}
    if type(v).__name__ == 'Recursion':  # f(1) = 1, f(n) = 2 f(n - 1)
        return {'type': 'math', 'latex': v._latex(), 'text': ', '.join(f'{v.name}({", ".join(map(str, k))}) = {x}' for k, x in v.start.items()) or v.name}
    if isinstance(v, type) or callable(v):
        return {'type': 'text', 'text': getattr(v, '__name__', repr(v)) + '\n'}
    return {'type': 'text', 'text': repr(v) + '\n'}


def _is_plot(v):
    return str(type(v).__module__).startswith(('sympy.plotting', 'matplotlib'))  # a function without a rule has no module


def _plots():
    import opencadmath_plots as plots
    plots.follow_sympy()
    return plots


def _figures(doc='', block='', looks=None):
    """Send every plot that was made, and keep it to draw it again when somebody zooms"""
    plt = sys.modules.get('matplotlib.pyplot')
    if not plt:
        return False
    plots = _plots()
    shown = plt.get_fignums()
    figures = [plt.figure(n) for n in shown]
    part = block.partition(':')[2]
    for n, figure in enumerate(figures):
        _send(plots.movie(figure, block, n) if hasattr(figure, 'frames') else plots.item(figure, block, n, (looks or {}).get(f'{part}:{n}')))
    plots.keep(doc, block, figures)
    plt.close('all')
    return bool(shown)


# ---------------------------------------------------------------- facts for the side panel
def _told(facts):
    """What a function such as conic() says about its result"""
    rows, text = [], []
    for f in facts:
        if isinstance(f, str):
            rows.append(rf'\textbf{{{f}}}'), text.append(f)
            continue
        name, value = f
        tex = rf'\text{{{value}}}' if isinstance(value, str) else ', '.join(_tex(p) for p in value) if isinstance(value, sympy.Tuple) and isinstance(value[0], sympy.Tuple) else _tex(value)
        rows.append(rf'\approx {tex}' if name == 'about' else rf'{name} = {tex}' if len(name) == 1 or name == 'R^2' else rf'\text{{{name}: }}{tex}')
        text.append(f'{name}: {value}')
    return {'type': 'math', 'latex': rows[0] if len(rows) == 1 else r'\begin{array}{l}' + r' \\[0.35em] '.join(rows) + r'\end{array}', 'text': '\n'.join(text)}


def _is_conic(v, free):
    e = v.lhs - v.rhs if isinstance(v, sympy.Eq) else v
    return len(free) == 2 and isinstance(v, (sympy.Eq, sympy.Expr)) and e.is_polynomial(*free) and sympy.Poly(e, *free).total_degree() == 2


def describe(v):
    info = {'kind': 'other', 'free': []}
    try:
        if 'sympy.stats' in sys.modules and isinstance(v, Basic) and sys.modules['sympy.stats'].random_symbols(v):
            pass
        elif hasattr(v, 'iloc'):
            info.update(kind='table', shape=list(v.shape))
        elif isinstance(v, sympy.Lambda):
            info.update(kind='function', free=[str(s) for s in v.variables])
        elif isinstance(v, MatrixBase):
            info.update(kind='matrix', shape=list(v.shape), free=sorted(str(s) for s in v.free_symbols))
        elif isinstance(v, (list, tuple)):
            info.update(kind='list', len=len(v), equations=bool(v) and all(isinstance(x, sympy.core.relational.Relational) for x in v),
                        free=sorted({str(s) for x in v if isinstance(x, Basic) for s in x.free_symbols}))
        elif isinstance(v, Basic):
            funcs = sorted(str(f) for f in v.atoms(sympy.core.function.AppliedUndef) if len(f.args) == 1 and f.args[0].is_Symbol)
            info.update(kind='equation' if isinstance(v, sympy.core.relational.Relational) else 'expression',
                        free=sorted(str(s) for s in v.free_symbols), ode=bool(funcs and v.has(sympy.Derivative)), funcs=funcs, order=max([int(d.derivative_count) for d in v.atoms(sympy.Derivative)], default=0),
                        number=bool(getattr(v, 'is_number', False)))
            info['conic'] = _is_conic(v, sorted(v.free_symbols, key=str))
        elif isinstance(v, (int, float, complex)):
            info.update(kind='expression', number=True)
    except Exception:
        pass
    return info


def _sketch(v):
    """What a variable is, short enough for a table: its kind, and its value when that is small"""
    size = ' × '.join(map(str, getattr(v, 'shape', ())))
    if _is_plot(v) or isinstance(v, (list, tuple)) and v and _is_plot(v[0]):
        return {'kind': 'Plot'}
    if hasattr(v, 'iloc'):
        return {'kind': f'Table, {size}' if getattr(v, 'ndim', 2) == 2 else f'Column, {len(v)} values'}
    if isinstance(v, types.FunctionType) and v.__name__ == '<lambda>' and not v.__code__.co_argcount:
        return {'kind': 'Plot'}  # p := plot(...) keeps how it is drawn
    if isinstance(v, types.FunctionType):
        return {'kind': 'Function', 'text': f'{v.__name__}{inspect.signature(v)}'[:60]}
    if callable(v) and not isinstance(v, (Basic, MatrixBase)):
        return {'kind': 'Function'}
    kind, small = None, True
    if isinstance(v, MatrixBase):
        kind, small = f"{'Vector' if 1 in v.shape else 'Matrix'}, {size}", v.rows <= 4 and v.cols <= 4
    elif hasattr(v, 'dtype') and getattr(v, 'ndim', 0):
        kind, small = f'Array, {size}', v.size <= 16
    elif isinstance(v, sympy.Lambda):
        kind = 'Function'
    elif isinstance(v, sympy.core.relational.Relational):
        kind = 'Equation' if isinstance(v, sympy.Eq) else 'Condition'
    elif isinstance(v, (list, tuple, set, frozenset, dict)):
        kind = f"{'Dictionary' if isinstance(v, dict) else 'Set' if isinstance(v, (set, frozenset)) else 'List'}, {len(v)} item{'' if len(v) == 1 else 's'}"
    elif isinstance(v, str):
        return {'kind': 'Text', 'text': v[:60]}
    if small and (item := render(v)):
        if item['type'] == 'math' and len(item['latex']) <= 600:
            return {'kind': kind, 'latex': item['latex']}
        if item['type'] == 'text' and len(item['text']) <= 80:
            return {'kind': kind, 'text': item['text'].strip()}
    return {'kind': kind or 'Long expression'}


def variables(doc):
    """Every name the user gave a value, in the order they came"""
    global _units
    if doc not in _spaces:
        return '[]'
    ns, given, out = _spaces[doc], _given[doc], []
    _units = ns if 'UNITS' in ns and 'fitting_units' in ns else None
    for name, v in list(ns.items()):
        if name.startswith('_') or name in given and given[name] is v or isinstance(v, types.ModuleType):
            continue
        if isinstance(v, sympy.Symbol) and v.name == name or (isinstance(v, type) or callable(v)) and not isinstance(v, (Basic, MatrixBase)) and getattr(v, '__module__', None) != '__main__':
            continue  # x = symbols('x') has no value yet, and what an import brings in is not a variable
        try:
            out.append({'name': name, **(_sketch(v) if v is not None else {'kind': 'Plot' if name in _drawn.get(doc, ()) else 'Nothing'})})
        except Exception:
            out.append({'name': name, 'kind': type(v).__name__})
    return json.dumps(out)


# ---------------------------------------------------------------- running
HINTS = [
    (r"cannot be solved by the|^solve: Cannot solve|bad operand type for unary -: 'list'|Could not solve|initial conditions? .*(not|fail)|Couldn't solve for initial", 'No formula was found. ndsolve gives numbers and odeplot draws the curve, both from a starting value: odeplot(y\'=sin(x*y), y(0)=1, x=0..5)'),
    (r"name '(\w+)' is not defined", "In a code block, declare symbols first, e.g. x = symbols('x'). If it was defined in another block, run that block first."),
    (r'Invalid limits given|Invalid argument.*Lambda|Bad signature|not a.*valid.*variable', 'A variable here may already have a value. Use another letter, or restart the worksheet.'),
    (r"'(Symbol|Add|Mul|Pow|int|Integer)' object has no attribute|Data type not understood", 'This needs a matrix or list here. Give the name a value first, e.g. A := followed by a matrix.'),
    (r'Matrix size mismatch|Dimensions incorrect for dot', 'The sizes do not fit. For the dot product of two vectors write u • v or dot(u, v).'),
    (r'Dimensions incorrect for cross', 'A cross product needs two vectors with 3 numbers each.'),
    (r'could not solve|No algorithms are implemented', 'SymPy has no exact method for this. Try “Solve numerically” in the right panel.'),
    (r'The limit does not exist', 'The left and right limits differ. Write x → a⁺ or x → a⁻ to pick a side.'),
]


def _error(e, source):
    line = None
    if isinstance(e, SyntaxError):
        line, msg = e.lineno, e.msg
    else:
        msg = str(e)
        for frame in traceback.extract_tb(e.__traceback__):
            if frame.filename == '<block>':
                line = frame.lineno
    text = f'{type(e).__name__}: {msg}' if msg else type(e).__name__
    hint = next((h for pattern, h in HINTS if re.search(pattern, msg)), None)
    if isinstance(e, NameError) and getattr(e, 'name', None):
        near = difflib.get_close_matches(e.name, [n for n in _base if len(n) > 2 and callable(_base[n])], 1, .75)
        if near and re.search(rf'\b{re.escape(e.name)}\s*\(', source):
            hint = f'Did you mean {near[0]}? You can look functions up at the bottom right.'
        elif re.search(rf'\b{re.escape(e.name)}\s*\(', source):
            hint = 'There is no function with this name. You can look functions up at the bottom right, or define it earlier in the worksheet.'
    return {'type': 'error', 'text': text, 'line': line if source.count('\n') else None, 'hint': hint}


def ensure(ns, needs):
    if 'matplotlib' in sys.modules or importlib.util.find_spec('matplotlib'):
        _plots()
    if 'np' in needs and 'np' not in ns:
        exec('import numpy as np', ns)
    if 'pd' in needs and 'pd' not in ns:
        exec('import pandas as pd', ns)
    if 'plt' in needs and 'plt' not in ns:
        exec('import matplotlib.pyplot as plt', ns)
    if 'plot3d' in needs and 'plot3d' not in ns:
        exec('from sympy.plotting import plot3d, plot3d_parametric_line, plot3d_parametric_surface', ns)
    for name in needs:
        if name in _helpers and name != 'table' and name not in ns.setdefault('_opencadmath_helpers', set()):
            ns['_opencadmath_helpers'].add(name)
            exec(_helpers[name], ns)
    if 'Table' in needs and 'Table' not in ns:
        exec(_helpers['table'], ns)


def run(request, emit):
    global _emit, _count, _chars, _units
    q = json.loads(request)
    ns = space(q['doc'])
    _emit, _count, _chars = emit, 0, 0
    old = sys.stdout, sys.stderr
    sys.stdout = sys.stderr = _out
    result = {'ok': True}
    try:
        had = set(ns)
        ensure(ns, q['needs'])
        _units = ns if 'UNITS' in ns and 'fitting_units' in ns else None
        for py, name in q['symbols']:
            if py not in ns:
                ns[py] = sympy.Symbol(name)
        _given[q['doc']].update({k: ns[k] for k in ns.keys() - had})
        facts = []
        if '_tell' in ns:
            ns['_tell'] = lambda *told: facts.extend(told)
        _steps[q['doc'], q['block']] = _crossing(q.get('factors'), ns)  # before the line gives any of these names a new value
        for name in re.findall(r'\bn?solve\(.*, (\w+)(?:, [-\d.]+)?\)$', q['code']):  # SymPy would answer with an empty list
            if isinstance(ns.get(name), (int, float, sympy.Number)) and not isinstance(ns.get(name), bool):
                raise ValueError(f'{name} already has the value {ns[name]}, so it can’t be solved for. Use another letter, or write restart on a line above')
        tree = ast.parse(q['code'], '<block>')
        last = tree.body.pop() if q['mode'] == 'code' and tree.body and isinstance(tree.body[-1], ast.Expr) else None
        exec(compile(tree, '<block>', 'exec'), ns)
        value = eval(compile(ast.Expression(last.value), '<block>', 'eval'), ns) if last else ns.get(q['target']) if q.get('target') else None
        _out.flush()
        if _units and q['mode'] == 'code' and last and not re.search(r'\b(convert|base_units)\(', q['code']) and _simple(value) and _with_units(value):
            value = ns['combine_units'](value)
        _values[q['doc'], q['block']] = value
        if value is not None:
            ns['_'] = value  # the last result, as in a notebook
        result.update(describe(value))
        if _units and isinstance(value, Basic) and not isinstance(value, sympy.core.relational.Relational) and _with_units(value):
            result['units'] = {'fit': ns['fitting_units'](value), 'own': ns['unit_text'](value)}
            try:
                result['units']['kind'] = ns['dimension'](value)
            except Exception:
                pass
        if q.get('show', True):
            item = render(value, q.get('digits'), q.get('axes'), q.get('format'))
            if item:
                item['value'] = True
                _dress(item, q['doc'], q['block'], value, q.get('shown_as'), q.get('digits'), q.get('format'))
                _send(item)
        if facts:
            _send(_told(facts))
        if _figures(q['doc'], q['block'], q.get('looks')) and value is None and q.get('target') in ns:
            _drawn.setdefault(q['doc'], set()).add(q['target'])
    except BaseException as e:
        _out.flush()
        _send(_error(e, q['code']))
        result['ok'] = False
        if plt := sys.modules.get('matplotlib.pyplot'):
            plt.close('all')
    finally:
        _out.flush()
        sys.stdout, sys.stderr = old
        _emit = None
    return json.dumps(result)


def _crossing(factors, ns):
    """The units that cancel in a product, crossed out; None when none do. A line never fails because of this."""
    global _emit
    if not factors or not _units or '_crossed' not in ns:
        return None
    emit, _emit = _emit, None  # a function in the line may print, and is about to run again
    try:
        marks, _, tex, _, note = ns['_crossed'](eval(f'[{", ".join(factors)}]', ns))
        return (tex, note) if marks and len(tex) < 1500 else None
    except Exception:
        return None
    finally:
        _out.flush()
        _emit = emit


def _dress(item, doc, block, value, name, digits, style=None):
    """name = 60·2 km·h/h = the value"""
    if item['type'] != 'math':
        return
    steps = _steps.get((doc, block))
    if steps or name:
        item['raw'] = item['latex']
    if steps:
        item['latex'] = f'{steps[0]} = {item["latex"]}{steps[1]}'
    if name:
        item['latex'] = _named(name, value, item['latex'], digits, style)


def _named(name, value, tex, digits, style=None):
    if isinstance(value, sympy.Lambda):
        body = _format['NumberFormat'](value.expr, style, digits or 6).value if style else _base['approx'](value.expr, digits) if digits else value.expr
        args = ', '.join(_tex(a) for a in value.variables)
        return rf'{name}\left({args}\right) = {_tex(body, _printer(_units['_UnitLatex'] if _units and _with_units(body) else LatexPrinter, style, digits))}'
    return f'{name} = {tex}'


def rerender(doc, block, digits, shown_as, axes=False, style=None):
    """Show a stored value again with more or fewer digits or in another format, without recomputing it."""
    if (doc, block) not in _values:
        return 'null'
    value = _values[doc, block]
    item = render(value, digits, axes, style)
    if item:
        item['value'] = True
        _dress(item, doc, block, value, shown_as, digits, style)
    return json.dumps(item)
