# OpenCADMath

A worksheet in the browser, in the style of proprietary math software. Math is typeset and editable, SymPy does the work, and every worksheet is saved as an ordinary Python file.

## Start it

```
python3 -m http.server 8000
```

Then open http://localhost:8000. There is nothing to install or build. The first load downloads Python and SymPy (Pyodide) from a CDN, so it needs the internet; everything is computed in your browser. Any static web host works too.

## Using it

| | |
|---|---|
| Compute a math line | `Enter` |
| Run a code block | `Shift Enter` |
| Math that is only shown | **Math text**, or `Shift F5`: typeset like math, but never computed. It works on a line of its own and in the middle of a sentence; clicking **Math** or **Math text** also changes a line you already wrote |
| Share as a Jupyter notebook | **Export to Jupyter** |
| Switch between math and text | `F5` or the header, also in the middle of a line; `"` on an empty line |
| Text and math on one line | `F5` or a palette starts math at the caret, `F5` goes back to text; `Enter` computes the formulas and shows the results below the line |
| Purple values | what a palette fills in until you change it: type over it, `Tab` goes to the next |
| New line below / above | `Enter` at the end / start of a line |
| Select several lines | drag, `Shift ↑/↓`, or `Ctrl/⌘ A` twice; then copy, cut, paste or delete |
| Undo, redo | `Ctrl/⌘ Z`, `Ctrl/⌘ Shift Z` |
| Assign, define | `a := 5`, `f(x) := x^2` |
| Equation | `x^2 = 4` (a single `=` never assigns) |
| Product of names | `x y` with a space, or `x*y`; `xy` is one name |
| Imaginary unit | `I` |
| Earlier result | its label, e.g. `r3` |
| Table cell | `T[3, 4]` is row 3, column 4, counting from 0 as in Python |
| Table from a CSV | **Upload CSV…** under **Tables** on the left; or drop the file on the page |
| Loop, condition, function | `for n in range(1,5):`, `if a > 2:`, `def f(x):` in a math line; the next lines are indented |
| End it and run it | `Enter` on an empty line; `Shift Enter` runs it again |
| Move a line in or out | `Tab` / `Backspace` at its start |
| Select a result with its line | drag from the blue to the black, or click the blue and press `Shift ↑`; then copy, cut or delete |
| New math line below a result | click the blue, then `Enter` |
| Copy a result | click it, then `Ctrl/⌘ C`; drag or double-click for one number. It pastes as math, as a formula in text, and as Python elsewhere; plots as pictures |
| Products of vectors | `u.v` or `u*v` (dot), `cross(u,v)`, `inner(u,v)` (the second is conjugated), `outer(u,v)`, `norm(v)`, or the left palette: u•v, u×v, ⟨u,v⟩, u⊗v, ‖v‖ |
| Number format | **Number format** on the right: normal (exact), decimal, scientific (1.5 · 10³) or currency ($1,500.00). It changes how a result is shown, not its value, and is saved with the worksheet |
| Units | **Units** on the left, `Ctrl/⌘ Shift U`, or type `Unit(km/h)`; shown as ⟦km/h⟧. `60⟦km/h⟧ 2⟦h⟧` gives 120 km |
| Convert units | the buttons under **Units** on the right, or `convert(x, ⟦m/s⟧)`; `dimension(x)` says what something measures |
| See which units cancel | happens by itself: the result shows them crossed out |
| Your own unit | `⟦box⟧ := 12⟦kg⟧`, or **Your own** under **Units** |
| Letters with something above, below or to the left | **Layout** on the left. ¹⁴C or a with b above it is a name of its own, with its own value; in Python it is called `C_upleft14` or `a_above_b` |
| Reactions and other arrows | **Arrows** on the left: `2H_2+O_2->2H_2O`, ⇌ and more. A line with one is shown, not computed. ⇒ and ⇔ do compute, and `f := x ↦ x^2` makes a function |
| ∝, ∃, ∀ | a line with one of these is shown, not computed |
| New matrix | choose its size in the left panel; entries start as pink `m_{1,1}`, `m_{1,2}`… Type over them, `Tab` goes to the next |
| See what every name stands for | **Variables** at the top left; click one to insert it |
| Vector with unit vectors | `2 ex + 3 ey - ez`; `(a, b) ex + (c, d) ey + (e, f) ez` makes two columns. **ex, ey, ez** on the right shows any 3-vector this way |
| Section inside a section | **Section** with the caret inside one |
| Leave a section | `↓` on its last line, or click below it: there is always a line there |
| Plot | `plot(sin(x), x=-5..5)` |
| Move or zoom a plot | drag it; click it and scroll, or use the buttons on it. The dashed square zooms to a box, a double click goes back |
| Turn a plot in space | drag it; with `Shift` it slides |
| Resize a plot | drag a corner or an edge. A corner keeps the proportions, with `Shift` it doesn't; a double click on it gives the usual size. The size is saved with the worksheet |
| Change the axes | click the plot: limits, style, grid, equal or logarithmic scale and labels are at the right. They are saved with the worksheet |
| Surface or solid with parameters | `plot3d_parametric_surface([x, y, z], u=0..1, v=0..2)` and `plot3d_parametric_volume([x, y, z], u=0..1, v=0..1, w=0..pi)`. A limit may depend on the other parameters: `v=0..1-u`. A solid is drawn as its skin: u, v or w at one end of its range |
| Differential equations | `dsolve(y'=2y)` for the general formula, `dsolve(y''+y=0, y(0)=1, y'(0)=0)` with starting values, systems in lists. Without a formula: `ndsolve(y'=sin(x*y), y(0)=1, x=2)`, `odeplot(…, x=0..10)`, `phaseplot([x'(t)=…, y'(t)=…], [x(0)=…, y(0)=…], t=0..10)` |
| Partial differential equations | `pdsolve(u_t=u_xx, u(x,0)=x*(1-x), u(0,t)=0, u(1,t)=0)`: heat and wave (ends where u or its slope is 0) and first order; `terms=5` for the first terms |
| Stochastic differential equations | `sdesolve(dX=mu*X*dt+sigma*X*dW, X(0)=1)` (Itô, linear) with mean and variance; `sdeplot(…, t=0..5, paths=20, seed=1)` simulates any of them |
| Conic section | `conic(4x^2+9y^2-8x+36y+4=0)`: its standard form, which one it is, center, a, b, foci … |
| Plus or minus, percent, powers of ten | `5±2` gives both values, `20%*300`, `1.5e-3` (write `2*e-3` for 2·e − 3) |
| Statistics | `median(list)`, `std(list)` (sample, n − 1; `pstd` for a population), `linreg(x, y)`, `fit(a*x+b, x, y, x)`, `X := Normal(0, 1)` and then `P(X>1)`, `E(X)`; also Binomial, Poisson, Uniform … |
| More plots | `polarplot`, `slopefield(y'=y-x, x=-2..2, y=-2..2, y(0)=1)`, `implicitplot3d`, `densityplot`, `logplot`, `loglogplot`, `histogram`, `barplot` |
| Slider | Click a line such as `a:=5` and switch it on in the right panel. What uses `a` follows |
| Several plots in one picture | `p := plot(x^2)`, then `display(p, plot(2x-1))`; or `display(…, …)` at once |
| Fill a region | `inequal(y>=x^2 and y<=x+2, x=-3..3, y=-1..5)` |
| Function in pieces | `piecewise(x<0, -x, x)` |
| Step by step | `f(1) := 2` and then `f(n) := 2f(n-1)+1`; `f(5)` |
| Complex numbers | results with only numbers are shown as a + b I; `polar(z)` for r e^(iv), `factor(p, complex)`, `solve(z^4 = 1, z)` |
| π | `pi`, or `Pi`, which turns into π when the line is computed |
| Derivative of order *n* | `f^(3)(x)`, or `f^(n)(x)` for a general formula |
| Gradient | `nabla(x^2*y)`; before a vector, `nabla*F` is the divergence, and with × from the left panel instead of `*` it is the curl |
| Real solutions only | `solve(x^3 = 1, x, real)`; `solve(sin(x) = 0, x = -Pi..Pi)` in an interval |
| What a letter stands for | `assume(x > 0)`, `assume(a, b, real)`; do it before using the letter |
| Logic | `P => Q`, `P <=> Q`, `and`, `or`, `not`, or **Logic and sets** on the left; `truth_table(P or Q, P => Q)`, `tautology(…)` |
| Sets | `{1,2} union {2,3}`, `intersect`, `minus`, `4 in {1,2}`, `{2m \| m in Integers}` |
| Python panel | ``Ctrl ` `` |
| Bold, italic, underline, strikethrough in text | `Ctrl/⌘ B`, `I`, `U`, `Ctrl/⌘ Shift X` |
| Save as `.py` | `Ctrl/⌘ S` |

Suggestions appear under the caret while you type: `Tab` fills in the first one, `↑`/`↓` choose another, `Esc` closes the list.

**Functions**, at the bottom right, lists everything you can call. Search by name or by what it does, read how it works, insert it or try its example. Spellings from proprietary math software, such as `Transpose`, `Eigenvalues`, `evalf` and `fsolve`, work too.

Every visit starts with an empty worksheet. Work survives a refresh, but closing the browser tab discards it, so use **Save** to keep it: the browser asks before it closes a tab with unsaved work. `examples/example.py` is a worksheet to open and try.

## Jupyter notebooks

**Export to Jupyter** saves an `.ipynb` file. The name of the worksheet and every section become headings, text and math text become Markdown, and math, code and tables become code cells, with the results they had. The second cell holds the imports and functions that the rest needs. The notebook runs in any Jupyter with `sympy` (plus `pandas`, `matplotlib` and so on if used).

**Open** reads notebooks too. One that was exported here comes back as it was, apart from cells that were changed in Jupyter, which are read as they are now. Other notebooks open with their headings as sections.

## File format

```python
# @text@
# Some **bold** text and $x^2$
# @math@ label=1
# $\int x^2\,dx$
r1 = integrate(x**2, x)
pprint(r1)
# @mathtext@
# $e^{i\pi}+1=0$
# @code@
for i in range(3): print(i)
```

The file runs in normal Python with `sympy` (plus `pandas`, `matplotlib` and so on if used). `@mathtext@` is math that is only shown. Opening the file restores the worksheet. If you change the Python under a formula by hand, that block opens as a code block so the change isn't lost. Any other `.py` file opens as code.

Text with a formula that is computed has it between `$$`, and the Python follows the text.

A block that comes after a section but is not part of it says so: `# @math@ depth=0`.

A line inside a loop or function carries its distance from the edge: `# @math@ indent=1`.

## Commands from proprietary math software

Copy a command from proprietary math software and paste it in a math line; several commands become several lines. `with(...)` is accepted and does nothing, because everything is always loaded. `tests/commands.txt` lists commands that are known to work: vectors `<1, 2, 3>`, products `A . B`, `D(x)(t)`, sets in `solve` and `dsolve`, `LinearSolve`, `ReducedRowEchelonForm`, `GramSchmidt`, `Gradient`, `Hessian`, `Curl`, `Divergence`, `mtaylor`, `completesquare`, `seq`, and the plots `plot`, `plot3d`, `animate3d`, `contourplot`, `implicitplot`, `fieldplot`, `fieldplot3d`, `gradplot`, `pointplot`, `pointplot3d` with their usual options. What SymPy lacks is in `py/helpers.py`, and is copied into the saved file so that it runs anywhere.

## Layout

- `js/translate.js` LaTeX to SymPy; `js/worksheet.js` blocks and the `.py` format; `js/notebook.js` Jupyter notebooks; `js/app.js` interface; `js/palettes.js` left panel
- `js/functions.js` the function list with examples; `js/sympy-more.js` the rest of SymPy, made by `py/make_functions.py`; `js/typing.js` typing words and suggestions; `js/store.js` what survives a refresh
- `js/worker.js`, `py/runner.py` run Python in a background thread; `py/plots.py` and `js/plot.js` move, zoom and turn plots; `py/helpers.py` is also copied into exported files
- `vendor/` MathLive and CodeMirror; `LICENSES.txt` the licences of everything the site is built from. Upload it with the site
- `tests/` `test_translate.py`, `test_app.py` and `test_courses.py`, which types the exercises in `tests/courses/` into the app and checks the answers
