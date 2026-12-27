"""LaTeX -> SymPy translation tests.   pip install playwright sympy numpy pandas ; python tests/test_translate.py
Runs js/translate.js in Chrome, compares the generated code, then executes it with SymPy."""
import functools, http.server, pathlib, sys, threading
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
CASES = [l.split(' ==> ') for l in r'''
\frac{1}{3}+x ==> Rational(1, 3) + x
60\llbracket\mathrm{km/h}\rrbracket\cdot2\llbracket\mathrm{h}\rrbracket ==> 60*Unit('km/h')*2*Unit('h')
3⟦km⟧ ==> 3*Unit('km')
\frac{10\left\llbracket g\right\rrbracket}{\operatorname{Unit}\left(\frac{g}{\operatorname{mol}}\right)} ==> 10*Unit('g')/Unit('g/mol')
2\llbracket\frac{\mathrm{J}}{\mathrm{mol}\cdot\mathrm{K}}\rrbracket ==> 2*Unit('J/(mol*K)')
2\llbracket\mathrm{\mu m}^{2}\rrbracket ==> 2*Unit('µm^2')
2\llbracket\min\rrbracket+20\llbracket{}^{\circ}\mathrm{C}\rrbracket ==> 2*Unit('min') + 20*Unit('°C')
\llbracket\mathrm{s}^{-1}\rrbracket ==> Unit('s^-1')
\operatorname{convert}\left(5,\operatorname{units},m,\operatorname{ft}\right) ==> convert(5, Unit('m'), Unit('ft'))
\llbracket\mathrm{box}\rrbracket\coloneq12\llbracket\mathrm{kg}\rrbracket ==> new_unit('box', 12*Unit('kg'))
\operatorname{cancel\_units}\left(\frac{10\llbracket g\rrbracket}{5\llbracket L\rrbracket}\right) ==> cancel_units(10, Unit('g'), (5, -1), (Unit('L'), -1))
2^{-1} ==> Integer(2)**-1
2+3 ==> Integer(2 + 3)
\begin{bmatrix}\textcolor{#8e24aa}{m_{1,1}}&2\\m_{2,1}&\textcolor{#8e24aa}{m}_{\textcolor{#8e24aa}{12,2}}\end{bmatrix} ==> Matrix([[m_1_1, 2], [m_2_1, m_12_2]])
(a,b)\cdot\mathbf{e}_{x}+(c,d)\cdot\mathbf{e}_{y}+(k,f)\cdot\mathbf{e}_{z} ==> ex*Matrix([[a, b]]) + ey*Matrix([[c, d]]) + ez*Matrix([[k, f]])
2\mathbf{e}_{x}-\mathbf{e}_{z} ==> 2*ex - ez
\frac{\textcolor{#8e24aa}{a}}{\textcolor{#8e24aa}{b}} ==> a/b
\frac{\partial}{\partial y}\left(xy^2\right) ==> diff(xy**2, y)
2\exponentialE+3\imaginaryI-\pi ==> 2*E + 3*I - pi
x^2x ==> x**2*x
xy+x\:y ==> xy + x*y
2x(x+1) ==> 2*x*(x + 1)
-x^2 ==> -x**2
\frac{x+1}{x-1} ==> (x + 1)/(x - 1)
\frac{a}{bc}\cdot d ==> a/bc*d
e^{-x^2} ==> exp(-x**2)
\exponentialE^{\imaginaryI\pi} ==> exp(I*pi)
\int x^2\,dx ==> integrate(x**2, x)
\int xdx ==> integrate(x, x)
\int_{0}^{\infty}e^{-x}\differentialD x ==> integrate(exp(-x), (x, 0, oo))
\int_0^1\int_0^y xy\:dx\:dy ==> integrate(integrate(xy, (x, 0, y)), (y, 0, 1))
\int\sin\theta\,d\theta ==> integrate(sin(theta), theta)
\int\left(x+1\right)dx+1 ==> integrate(x + 1, x) + 1
\frac{d}{dx}x^2\sin x ==> diff(x**2*sin(x), x)
\frac{d}{dx}\left(x^3\right)+1 ==> diff(x**3, x) + 1
\frac{d^2}{dx^2}x^3 ==> diff(x**3, x, 2)
\frac{d^{3}}{dx^{3}}\left(x^5\right) ==> diff(x**5, x, 3)
f^{\left(3\right)}\left(x\right) ==> diff(Function('f')(x), x, 3)
x^{\left(2\right)}\left(x+1\right) ==> x**2*(x + 1)
\iint x\,dx\,dy ==> integrate(x, x, y)
\iiint x\,dx\,dy\,dz ==> integrate(x, x, y, z)
\frac{\partial^2}{\partial x\partial y}\left(x^2y^3\right) ==> diff(x**2*y**3, x, y)
\frac{\mathrm{d}}{\mathrm{d}x}\left(x^3\right) ==> diff(x**3, x)
\frac{dy}{dx}=y ==> Eq(diff(Function('y')(x), x), Function('y')(x))
y^{\prime\prime}+y=0 ==> Eq(diff(Function('y')(x), x, 2) + Function('y')(x), 0)
\operatorname{dsolve}\left(\left[y''(x)+y(x)=0,y(0)=1,y'(0)=0\right],y(x)\right) ==> dsolve(Eq(diff(Function('y')(x), x, 2) + Function('y')(x), 0), Function('y')(x), ics={Function('y')(0): 1, diff(Function('y')(x), x).subs(x, 0): 0})
\operatorname{solve}\left(x^2=4,x\right) ==> solve(Eq(x**2, 4), x)
solve(\left[x+y=3,x-y=1\right],\left[x,y\right]) ==> solve([Eq(x + y, 3), Eq(x - y, 1)], [x, y])
\sum_{i=1}^{n}i^2 ==> summation(i**2, (i, 1, n))
\prod_{k=1}^{5}k ==> product(k, (k, 1, 5))
\lim_{x\to0}\frac{\sin x}{x} ==> limit(sin(x)/x, x, 0, '+-')
\lim_{x\to0^{+}}\frac{1}{x} ==> limit(1/x, x, 0, '+')
\lim_{x\to\infty}\frac{1}{x} ==> limit(1/x, x, oo)
\sin^2x+\cos^2(x) ==> sin(x)**2 + cos(x)**2
\sin^{-1}(x) ==> asin(x)
\sin 2x\cos x ==> sin(2*x)*cos(x)
\log_{2}(8)+\ln x ==> log(8, 2) + log(x)
\sqrt[3]{x}+\sqrt2 ==> root(x, 3) + sqrt(2)
\left|x-1\right|+|x| ==> Abs(x - 1) + Abs(x)
5!+n! ==> factorial(5) + factorial(n)
\begin{pmatrix}1 & 2\\ 3 & 4\end{pmatrix}^{-1} ==> Matrix([[1, 2], [3, 4]])**-1
\begin{cases}x^2 & x<0\\ x & \text{otherwise}\end{cases} ==> Piecewise((x**2, x < 0), (x, True))
\left.x^2\right|_{x=3} ==> (x**2).subs(x, 3)
\lambda+\gamma+S ==> lamda + gamma_ + S_
x_1+x_{10} ==> x_1 + x_10
T_{3,4} ==> T_3_4
T[3,4]\cdot2 ==> T[3, 4]*2
\operatorname{plot}\left(\sin x,x=-5..5\right) ==> plot(sin(x), (x, -5, 5))
1<x<3 ==> And(1 < x, x < 3)
\operatorname{N}(\pi,30) ==> N(pi, 30)
0.5x ==> 0.5*x
f(x):=x^2+1 ==> Lambda(x, x**2 + 1)
a:=5 ==> Integer(5)
\binom{n}{2} ==> binomial(n, 2)
u(x,t) ==> Function('u')(x, t)
x:=\frac12 ==> Rational(1, 2)
-\frac{x}{2} ==> -x/2
a-(b-c) ==> a - (b - c)
\frac{a}{\frac{b}{c}} ==> a/(b/c)
(-2)^2 ==> Integer((-2)**2)
(-x)^{-n} ==> (-x)**-n
2^{3^2} ==> Integer(2)**3**2
df.describe() ==> df.describe()
\operatorname{transpose}\left(\begin{bmatrix}1&2\\3&4\end{bmatrix}\right) ==> Matrix([[1, 2], [3, 4]]).T
transpose([[1,2],[3,4]]) ==> Matrix([[1, 2], [3, 4]]).T
\left[1,2\right]^{\top} ==> Matrix([1, 2]).T
\begin{bmatrix}1&2\\3&4\end{bmatrix}^{T} ==> Matrix([[1, 2], [3, 4]]).T
transpose(C) ==> transpose(C)
transpose(a\cdot T_{1}) ==> transpose(a*T_1)
Transpose([[1,2],[3,4]]) ==> Matrix([[1, 2], [3, 4]]).T
\operatorname{expand\_trig}\left(\sin 2x\right) ==> expand_trig(sin(2*x))
subs(x=2,x^2) ==> (x**2).subs(x, 2)
subs(x^2+y,x=2,y=3) ==> (x**2 + y).subs({x: 2, y: 3})
Re(z)+evalf(\pi) ==> re(z) + N(pi)
\max\left(\left[1,2\right]\right) ==> Max(*[1, 2])
y(n+1)=2y(n) ==> Eq(Function('y')(n + 1), 2*Function('y')(n))
limit (sin(x)/x,x=0) ==> limit(sin(x)/x, x, 0)
\det\left(\begin{bmatrix}1&2\\3&4\end{bmatrix}\right) ==> Matrix([[1, 2], [3, 4]]).det()
2\times x ==> 2*x
\begin{bmatrix}1\\2\\3\end{bmatrix}\times\begin{bmatrix}4\\5\\6\end{bmatrix} ==> Matrix([[1], [2], [3]]).cross(Matrix([[4], [5], [6]]))
2\begin{bmatrix}1\\2\\3\end{bmatrix}\bullet\begin{bmatrix}4\\5\\6\end{bmatrix} ==> (2*Matrix([[1], [2], [3]])).dot(Matrix([[4], [5], [6]]))
\begin{bmatrix}1\\2\end{bmatrix}\cdot\begin{bmatrix}4\\5\end{bmatrix}+1 ==> Matrix([[1], [2]]).dot(Matrix([[4], [5]])) + 1
\begin{bmatrix}1&2\\3&4\end{bmatrix}\cdot\begin{bmatrix}4\\5\end{bmatrix} ==> Matrix([[1, 2], [3, 4]])*Matrix([[4], [5]])
\left\langle\begin{bmatrix}1\\2\end{bmatrix},\begin{bmatrix}4\\5\end{bmatrix}\right\rangle ==> inner(Matrix([[1], [2]]), Matrix([[4], [5]]))
\left\Vert\begin{bmatrix}1\\2\end{bmatrix}\right\Vert ==> Matrix([[1], [2]]).norm()
\|\begin{bmatrix}1\\2\end{bmatrix}\|+1 ==> Matrix([[1], [2]]).norm() + 1
\begin{bmatrix}1\\2\end{bmatrix}\otimes\begin{bmatrix}4\\5\end{bmatrix} ==> outer(Matrix([[1], [2]]), Matrix([[4], [5]]))
\operatorname{plot3d}\left(x+y,x=0..1,y=0..1\right) ==> plot3d(x + y, (x, 0, 1), (y, 0, 1))
5\:mod\:3 ==> Mod(5, 3)
1.5\exponentialE-3 ==> 1.5e-3
2\exponentialE^3 ==> 2*exp(3)
2\exponentialE-x ==> 2*E - x
20\%\cdot300 ==> Rational(20, 100)*300
5\pm2\mp x ==> [5 + 2 - x, 5 - 2 + x]
<1,2;3,4> ==> Matrix([[1, 2], [3, 4]])
\operatorname{plot3d}\left(z=x^2+5y,x=0..1,y=0..1\right) ==> surface3d(Eq(z, x**2 + 5*y), (x, 0, 1), (y, 0, 1))
\operatorname{plot3d\_parametric\_surface}\left(u,v,u\cdot v,u=0..1,v=0..u\right) ==> surface3d([u, v, u*v], (u, 0, 1), (v, 0, u))
'''.strip().splitlines()]
ERRORS = [r'\frac{\placeholder{}}{2}', r'\int x^2', r'x+', r'(x+1', r'\pi:=3', r')', r'x:=']

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

if __name__ == '__main__':
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{srv.server_port}'
    with sync_playwright() as p:
        b = p.chromium.launch(channel='chrome'); page = b.new_page()
        page.goto(base + '/LICENSE-none', wait_until='commit')
        got = page.evaluate('''async ls => { const m = await import('/js/translate.js');
          const { FUNCTIONS, typeset } = await import('/js/functions.js'); window.fns = FUNCTIONS.filter(f => f.example).map(f => { const go = l => { try { const r = m.translate(l); return [r.expr ?? r.stmt, r.symbols]; } catch (e) { return ['!' + e.message, []]; } }; return [f.name, f.example, go(f.example.replace(/_/g, '\\\\_')), typeset(f.example), go(typeset(f.example))]; });
          return ls.map(l => { try { const r = m.translate(l); return [r.expr ?? r.stmt, r.symbols]; } catch (e) { return ['!' + (e instanceof m.MathError ? '' : 'CRASH ') + e.message, []]; } }); }''', [c[0] for c in CASES] + ERRORS)
        fns = page.evaluate('window.fns')
        b.close()
    import matplotlib; matplotlib.use('agg')
    import sympy, pandas, time
    from sympy.plotting import plot3d, plot3d_parametric_line
    bad = 0
    helpers = (ROOT / 'py/helpers.py').read_text()
    for name, example, (have, syms), tex, (same, _) in fns:  # every function in the panel works as its example says
        ns = {}; exec('from sympy import *', ns); exec(helpers[helpers.index('# --- approx'):helpers.index('# --- display')], ns); exec(helpers[helpers.index('# --- matdot'):], ns); ns.update(plot3d=plot3d, plot3d_parametric_line=plot3d_parametric_line)
        ns.update({py: sympy.Symbol(n) for py, n in syms}); start = time.time()
        try:
            assert have == same, f'inserted as {tex} it becomes {same}'
            value = eval(have, ns)
            assert not type(value).__name__.startswith(('generator', 'function')), repr(value)
            if '-v' in sys.argv: print(f'{example}  ->  {str(value)[:110]}  ({time.time() - start:.1f}s)'.replace('\n', ' '))
        except Exception as e: bad += 1; print(f'FAIL {name}: {example} -> {have}: {type(e).__name__}: {str(e)[:200]}')
    for (src, want), (have, syms) in zip(CASES, got):
        if have != want: bad += 1; print(f'FAIL {src}\n  want {want}\n  have {have}'); continue
        ns = {}; exec('from sympy import *', ns); exec(helpers[helpers.index('# --- matdot'):helpers.index('# --- linear_solve')], ns); exec(helpers[helpers.index('# --- basis'):], ns); ns['T'] = sympy.eye(6); ns['df'] = pandas.DataFrame([1])
        ns.update({py: sympy.Symbol(n) for py, n in syms if py not in ('T', 'df')})
        if 'plot' in have: continue
        try: eval(have, ns)
        except Exception as e: bad += 1; print(f'FAIL to run {have}: {type(e).__name__}: {e}')
    for src, (have, _) in zip(ERRORS, got[len(CASES):]):
        if not have.startswith('!') or 'CRASH' in have: bad += 1; print('SHOULD ERROR', src, have)
    print(f'{len(CASES) + len(ERRORS) + len(fns) - bad} passed, {bad} failed')
    raise SystemExit(bool(bad))
