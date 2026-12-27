# OpenCADMath worksheet: Example
# An ordinary Python script. Open it in OpenCADMath to edit it as a worksheet.

# @setup@
from sympy import *
import pandas as pd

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

x = symbols('x')

# @text@
# # A worksheet that is also Python
# Click anything to edit it. Press **Enter** in a math line to compute it. Results are _blue_, and the bottom panel shows the Python.

# @text@
# **Math text** is only shown, never computed:

# @mathtext@
# $e^{i\pi}+1=0$

# @section@ level=1
# Calculus

# @math@ label=1
# $\int x^2\cos\left(x\right)\,dx$
r1 = integrate(x**2*cos(x), x)
pprint(r1)

# @math@ label=2
# $\frac{d}{dx}\left(\frac{\sin\left(x\right)}{x}\right)$
r2 = diff(sin(x)/x, x)
pprint(r2)

# @text@
# Name a function with `:=` and use it like any other:

# @math@
# $f\left(x\right)\coloneq x^3-6x^2+11x-6$
f = Lambda(x, x**3 - 6*x**2 + 11*x - 6)
pprint(f)

# @math@ label=3
# $\operatorname{solve}\left(f\left(x\right)=0,x\right)$
r3 = solve(Eq(f(x), 0), x)
pprint(r3)

# @math@
# $\operatorname{plot}\left(f\left(x\right),x=0..4\right)$
plot(f(x), (x, 0, 4))

# @section@ level=1
# A differential equation

# @math@ label=4
# $\operatorname{dsolve}\left(\left[y''\left(x\right)+4y\left(x\right)=0,y\left(0\right)=1,y'\left(0\right)=0\right],y\left(x\right)\right)$
r4 = dsolve(Eq(diff(Function('y')(x), x, 2) + 4*Function('y')(x), 0), Function('y')(x), ics={Function('y')(0): 1, diff(Function('y')(x), x).subs(x, 0): 0})
pprint(r4)

# @section@ level=1
# Tables and loops

# @text@
# Pick out a cell with $T[\text{row},\text{column}]$, counting from 0 as Python does.

# @table@
T = Table([
    [0, 2],
    [0.5, 5.8],
    [1, 7.1],
    [1.5, 6],
], columns=["time", "height"])
print(T)

# @math@ label=5
# $T\left[2,1\right]\cdot 2$
r5 = T[2, 1]*2
pprint(r5)

# @code@
for n in range(1, 4):
    print(integrate(x**n, x))
