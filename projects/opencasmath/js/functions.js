// Every function the worksheet offers: used by the Functions panel, the suggestions while typing and the tests.
// One line each: signature | what it does | example, as you would type it. [ ] marks what may be left out.
import { MORE } from './sympy-more.js';

const LIST = {
  'Solving': `
solve(equation, x) | Solve an equation, or a list of equations, exactly | solve(x^2-5*x+6=0,x)
solve(equation, x, real) | Real solutions only, also with absolute values | solve(x^3=1,x,real)
nsolve(equation, x, start) | Solve numerically, starting from a guess | nsolve(cos(x)=x,x,1)
solveset(equation, x, [domain]) | All solutions, as a set | solveset(x^2=4,x)
linsolve(equations, unknowns) | Solve linear equations | linsolve([x+y=3,x-y=1],[x,y])
nonlinsolve(equations, unknowns) | Solve nonlinear equations | nonlinsolve([x*y=6,x+y=5],[x,y])
rsolve(equation, y(n)) | Solve a recurrence relation | rsolve(y(n+1)-2*y(n),y(n))
diophantine(equation) | Whole-number solutions of an equation that equals 0 | diophantine(2*x+3*y-5)
reduce_inequalities(inequalities, x) | Solve inequalities | reduce_inequalities([x^2<9,x>0],x)
roots(polynomial, x) | Roots and how many times each occurs | roots(x^3-3*x+2,x)
nroots(polynomial, [digits]) | Decimal roots of a polynomial | nroots(x^3-x-1,8)
real_roots(polynomial) | Real roots of a polynomial | real_roots(x^4-5*x^2+4)
fsolve(equation, x=a..b) | Decimal solution between a and b | fsolve(cos(x)=x,x=0..1)
LinearSolve(A, b, [free=t]) | Solve A x = b, or a matrix whose last column is b. free names what can be chosen freely | LinearSolve(Matrix([[1,0,-1,1],[1,1,1,1],[4,4,4,3]]),<0,1,5>,free=t)`,
  'Algebra': `
conic(equation) | Standard form of a circle, ellipse, parabola or hyperbola, and which one it is, with center, a, b, foci, asymptotes … | conic(4x^2+9y^2-8x+36y+4=0)
simplify(expression) | Make an expression simpler | simplify(sin(x)^2+cos(x)^2)
expand(expression) | Multiply out | expand((x+1)^3)
factor(expression) | Write as a product | factor(x^3-x)
factor(polynomial, complex) | Factor completely, over the complex numbers or over the real ones with real | factor(x^4-1,complex)
piecewise(condition, value, …, otherwise) | A function given in pieces | piecewise(x<0,-x,x)
collect(expression, x) | Gather the terms with the same power of x | collect(x*y+x-3+2*x^2-z*x^2,x)
cancel(expression) | Reduce a fraction | cancel((x^2-1)/(x-1))
together(expression) | Put everything over one denominator | together(1/x+1/(x+1))
apart(expression, x) | Partial fractions | apart(1/(x^2-1),x)
subs(expression, x, value) | Replace x by a value. subs(x=3, expression) works too | subs(x^2+1,x,3)
lhs(equation) | Left-hand side | lhs(x^2=4)
rhs(equation) | Right-hand side | rhs(x^2=4)
numer(expression) | Numerator of a fraction | numer((x+1)/(x-1))
denom(expression) | Denominator of a fraction | denom((x+1)/(x-1))
coeff(expression, x, [n]) | Number in front of x, or of x to the power n | coeff((x+2)^3,x,2)
coeffs(polynomial, x) | All coefficients, highest power first | coeffs(x^3-2*x+5,x)
degree(polynomial, x) | Highest power of x | degree(x^3+x,x)
Poly(expression, x) | Make a polynomial object | Poly(x^2+2*x+1,x)
quo(p, q, x) | Quotient of a polynomial division | quo(x^3-1,x-2,x)
rem(p, q, x) | Remainder of a polynomial division | rem(x^3-1,x-2,x)
div(p, q, x) | Quotient and remainder of a polynomial division | div(x^3-1,x-2,x)
resultant(p, q, x) | Resultant of two polynomials | resultant(x^2-1,x-a,x)
discriminant(polynomial, x) | Discriminant | discriminant(x^2+b*x+c,x)
interpolate(points, x) | Polynomial through points, or through values at 1, 2, 3… | interpolate([(1,1),(2,4),(3,9)],x)
horner(polynomial) | Nested form of a polynomial | horner(x^3+2*x^2+3*x+4)
trigsimp(expression) | Simplify with trigonometric identities | trigsimp(2*sin(x)*cos(x))
expand_trig(expression) | Expand sin(a+b), cos(2x) and the like | expand_trig(sin(2*x))
expand_log(expression, [force=True]) | Split up logarithms | expand_log(ln(x*y),force=True)
logcombine(expression, [force=True]) | Join logarithms | logcombine(ln(x)+ln(y),force=True)
powsimp(expression) | Join powers | powsimp(x^a*x^b)
powdenest(expression, [force=True]) | Simplify powers of powers | powdenest((x^a)^b,force=True)
radsimp(expression) | Remove roots from the denominator | radsimp(1/(1+sqrt(2)))
sqrtdenest(expression) | Simplify roots inside roots | sqrtdenest(sqrt(3+2*sqrt(2)))
nsimplify(number) | Find an exact form of a decimal number | nsimplify(0.75)
rewrite(expression, function) | Write in terms of another function | rewrite(sinh(x),exp)
completesquare(expression, [x]) | Complete the square | completesquare(x^2+2*x)
seq(expression, k=a..b) | A list with one entry for each whole number | seq(k^2,k=1..5)
Eq(left, right) | An equation, the same as left = right | Eq(x^2,4)`,
  'Calculus': `
diff(expression, x, [n]) | Derivative, or the nth derivative | diff(x^3*sin(x),x)
integrate(expression, x) | Integral. For a definite one write x=0..1 in place of x | integrate(x^2,x=0..1)
limit(expression, x, a) | Limit as x goes to a | limit(sin(x)/x,x,0)
series(expression, x, a, [n]) | Series around a, up to order n | series(exp(x),x,0,5)
summation(expression, k=a..b) | Sum over whole numbers | summation(1/k^2,k=1..oo)
product(expression, k=a..b) | Product over whole numbers | product(k,k=1..5)
mtaylor(expression, [x=a, y=b], n) | Taylor polynomial around a point, with terms of degree below n | mtaylor(exp(x*y-y),[x=1,y=2],3)
residue(expression, x, a) | Residue at a | residue(1/(x^2-1),x,1)
minimum(expression, x) | Smallest value | minimum(x^2-4*x,x)
maximum(expression, x) | Largest value | maximum(4*x-x^2,x)
stationary_points(expression, x) | Where the derivative is zero | stationary_points(x^3-3*x,x)
singularities(expression, x) | Where the expression is not defined | singularities(1/(x^2-1),x)
periodicity(expression, x) | Period of a function | periodicity(sin(2*x),x)
is_increasing(expression) | Is it increasing everywhere? | is_increasing(x^3)
idiff(equation, y, x) | dy/dx for a curve given by an equation | idiff(x^2+y^2-4,y,x)
fourier_series(expression, x=a..b) | Fourier series | fourier_series(x,x=-pi..pi)
euler_equations(expression, function, x) | Euler–Lagrange equations | euler_equations(diff(y(x),x)^2/2-y(x),y(x),x)
Derivative(expression, x) | A derivative that is not worked out | Derivative(x^2,x)
Integral(expression, x) | An integral that is not worked out | Integral(x^2,x)`,
  'Differential equations': `
dsolve(equation, [y(0)=1, y'(0)=0]) | The formula that solves a differential equation. Without starting values it has constants C1, C2 | dsolve(y''+y=0,y(0)=1,y'(0)=0)
dsolve([equations], [starting values]) | Solve a system of differential equations | dsolve([x'(t)=y(t),y'(t)=-x(t)],[x(0)=1,y(0)=0])
ndsolve(equation, y(0)=1, x=2) | The value of the solution at one place, as a number. Works without a formula | ndsolve(y'=sin(x*y),y(0)=1,x=2)
odeplot(equation, y(0)=1, x=a..b) | Curve of the solution, also when there is no formula. Takes systems too | odeplot(y''+y'/5+sin(y)=0,y(0)=2,y'(0)=0,x=0..20)
phaseplot([equations], [starting values], t=a..b) | Two unknowns against each other, with arrows for the direction | phaseplot([x'(t)=x(t)-x(t)*y(t),y'(t)=x(t)*y(t)-y(t)],[x(0)=2,y(0)=1],t=0..10)
pdsolve(equation, [conditions], [terms=n]) | Solve a partial differential equation: heat, wave and first order. terms=5 gives the first five terms | pdsolve(u_t=u_xx,u(x,0)=x*(1-x),u(0,t)=0,u(1,t)=0)
sdesolve(equation, [X(0)=x0]) | Solve a linear stochastic differential equation (Itô), with its mean and variance | sdesolve(dX=mu*X*dt+sigma*X*dW,X(0)=1)
sdeplot(equation, X(0)=x0, t=a..b, [paths=n], [seed=n]) | Simulate random paths of a stochastic differential equation, with their average | sdeplot(dX=2*(1-X)*dt+0.5*dW,X(0)=0,t=0..5,paths=20)
slopefield(y' = f, x=a..b, y=c..d, [y(x0)=y0]) | Direction field of a differential equation, with the solutions through y(0)=1 and so on. Points work too: [[0,1],[0,2]] | slopefield(y'=y-x,x=-2..2,y=-2..2,y(0)=1/2)
`,
  'Matrices and vectors': `
Matrix(rows) | Make a matrix from a list of rows, or a column vector from a list | Matrix([[1,2],[3,4]])
transpose(A) | Swap rows and columns | transpose([[1,2],[3,4]])
inverse(A) | Inverse matrix | inverse([[1,2],[3,4]])
det(A) | Determinant | det([[1,2],[3,4]])
trace(A) | Sum of the diagonal | trace([[1,2],[3,4]])
rank(A) | Number of independent rows | rank([[1,2],[2,4]])
nullity(A) | How many dimensions A sends to zero | nullity([[1,2],[2,4]])
image(A) | Basis of everything A x can give | image([[1,2],[2,4]])
RowOperation(A, [i, j], c) | Row i plus c times row j, counting from 1. [i,j] alone swaps them, and i, c multiplies row i by c | RowOperation([[1,2],[3,4]],[2,1],-3)
GaussianElimination(A) | Row echelon form, not reduced | GaussianElimination([[1,2],[3,4]])
Minor(A, i, j) | Determinant without row i and column j, counting from 1 | Minor([[1,2],[3,4]],1,1)
Submatrix(A, rows, columns) | A without these rows and columns, counting from 1 | Submatrix([[1,2,3],[4,5,6],[7,8,9]],1,2)
DeleteRow(A, i) | A without row i, counting from 1 | DeleteRow([[1,2],[3,4]],1)
DeleteColumn(A, j) | A without column j, counting from 1 | DeleteColumn([[1,2],[3,4]],1)
Basis(vectors) | The independent ones among some vectors | Basis([<1,2>,<2,4>,<0,1>])
mapping_matrix(f, basis, [basis after]) | Matrix of a linear map f, of vectors, matrices or polynomials. Give f first, such as f(v):=A.v | mapping_matrix(transpose,[<<1|0>,<0|0>>,<<0|1>,<0|0>>,<<0|0>,<1|0>>,<<0|0>,<0|1>>])
vec(A) | The entries of a matrix below each other | vec([[1,2],[3,4]])
is_symmetric(A) | Whether A is its own transpose | is_symmetric([[1,2],[2,1]])
is_hermitian(A) | Whether A is its own conjugate transpose | is_hermitian([[1,I],[-I,1]])
is_positive_definite(A) | Whether x^T A x is above 0 for every x but 0. Also is_negative_definite and is_indefinite | is_positive_definite([[2,1],[1,2]])
SVD(A) | Singular value decomposition: U, S and V with A = U S V^T | SVD([[3,0],[4,5]])
is_diagonalizable(A) | Whether A can be diagonalized | is_diagonalizable([[1,1],[0,1]])
VandermondeMatrix(numbers) | Matrix with the powers of each number | VandermondeMatrix([1,2,3])
GenerateMatrix(equations, unknowns) | A and b of a system of linear equations | GenerateMatrix([x+y=3,x-y=1],[x,y])
eigenvals(A) | Eigenvalues and how many times each occurs | eigenvals([[2,1],[1,2]])
eigenvects(A) | Eigenvalue, how many times it occurs, and its vectors | eigenvects([[2,1],[1,2]])
rref(A) | Reduced row echelon form, and the pivot columns | rref([[1,2,3],[4,5,6]])
nullspace(A) | Vectors that A sends to zero | nullspace([[1,2],[2,4]])
columnspace(A) | Basis of the columns | columnspace([[1,2],[2,4]])
rowspace(A) | Basis of the rows | rowspace([[1,2],[2,4]])
LUsolve(A, b) | Solve A x = b | LUsolve([[2,1],[1,3]],[3,5])
ReducedRowEchelonForm(A) | Gauss–Jordan elimination | ReducedRowEchelonForm([[1,0,-1,1,0],[1,1,1,1,1],[4,4,4,3,5]])
dot(u, v) | Dot product of two vectors. <1,2,3>.<4,5,6> works too | dot([1,2,3],[4,5,6])
Norm(v) | Length of a vector | Norm(<1,5,7>)
cross(u, v) | Cross product of two vectors | cross([1,0,0],[0,1,0])
inner(u, v) | Inner product of two vectors or two matrices. The second is conjugated | inner([1,2,I],[3,4,I])
outer(u, v) | Outer product: a matrix with every product of their entries | outer([1,2,3],[4,5])
norm(v) | Length of a vector | norm([3,4])
normalize(v) | Vector of length 1 in the same direction | normalize([3,4])
charpoly(A, x) | Characteristic polynomial | charpoly([[2,1],[1,2]],x)
diagonalize(A) | P and D with A = P D P⁻¹ | diagonalize([[2,1],[1,2]])
jordan_form(A) | P and J with A = P J P⁻¹ | jordan_form([[1,1],[0,1]])
LUdecomposition(A) | L, U and the row swaps | LUdecomposition([[1,2],[3,4]])
QRdecomposition(A) | Q and R with A = Q R | QRdecomposition([[1,2],[3,4]])
cholesky(A) | L with A = L Lᵀ | cholesky([[4,2],[2,3]])
singular_values(A) | Singular values | singular_values([[1,2],[2,1]])
adjugate(A) | Adjugate matrix | adjugate([[1,2],[3,4]])
adjoint(A) | Conjugate transpose | adjoint([[1,I],[2,3]])
cofactor_matrix(A) | Matrix of cofactors | cofactor_matrix([[1,2],[3,4]])
row(A, i) | Row i, counting from 0 | row([[1,2],[3,4]],0)
col(A, j) | Column j, counting from 0 | col([[1,2],[3,4]],1)
eye(n) | Identity matrix | eye(3)
zeros(rows, columns) | Matrix of zeros | zeros(2,3)
ones(rows, columns) | Matrix of ones | ones(2,3)
diag(a, b, …) | Matrix with these numbers on the diagonal | diag(1,2,3)
jacobian(functions, variables) | Matrix of partial derivatives | jacobian([x^2*y,x+y],[x,y])
hessian(expression, variables) | Matrix of second derivatives | hessian(x^2*y,[x,y])
gradient(expression, variables) | Vector of partial derivatives | gradient(x^2*y,[x,y])
Gradient(expression, [x, y]=[a, b]) | Gradient at a point. Write only [x,y] for the general one | Gradient(x^2*y,[x,y]=[1,1])
Hessian(expression, [x, y]=[a, b]) | Matrix of second derivatives at a point | Hessian(x^2*y,[x,y]=[1,1])
Curl(field, [variables]) | Curl (rotation) of a vector field | Curl(<y*z,x^2,x*y>,[x,y,z])
Divergence(field, [variables]) | Divergence of a vector field | Divergence(<x^2,y*z,z>,[x,y,z])
wronskian(functions, x) | Wronskian determinant | wronskian([sin(x),cos(x)],x)
GramSchmidt(vectors, [normalized]) | Make vectors perpendicular, and of length 1 with normalized | GramSchmidt([<1,1,1,1>,<3,1,1,3>,<2,0,-2,4>],normalized)
kronecker_product(A, B) | Kronecker product | kronecker_product([[1,2]],[[1],[2]])`,
  'Numbers': `
N(expression, [digits]) | Decimal value | N(pi,20)
approx(expression, [digits]) | Decimal value of everything in a list or an expression | approx([sqrt(2),pi],6)
abs(x) | Absolute value | abs(-3)
sqrt(x) | Square root | sqrt(12)
cbrt(x) | Cube root | cbrt(27)
root(x, n) | nth root | root(81,4)
floor(x) | Round down | floor(7/2)
ceiling(x) | Round up | ceiling(7/2)
round(x, [digits]) | Round to a number of decimals | round(3.14159,2)
sign(x) | −1, 0 or 1 | sign(-5)
min(a, b, …) | Smallest | min(3,1,2)
max(a, b, …) | Largest | max(3,1,2)
Mod(a, b) | Remainder of a divided by b | Mod(17,5)
gcd(a, b) | Greatest common divisor | gcd(12,18)
lcm(a, b) | Least common multiple | lcm(4,6)
gcdex(a, b) | s, t and the gcd, with s a + t b = gcd | gcdex(12,18)
isprime(n) | Is n a prime number? | isprime(97)
prime(n) | The nth prime | prime(10)
nextprime(n) | First prime after n | nextprime(100)
prevprime(n) | Last prime before n | prevprime(100)
primerange(a, b) | Primes from a up to b | primerange(1,30)
primepi(n) | How many primes there are up to n | primepi(100)
factorint(n) | Prime factors and their powers | factorint(360)
primefactors(n) | The different prime factors | primefactors(360)
divisors(n) | All divisors | divisors(12)
totient(n) | Euler’s totient | totient(36)
mod_inverse(a, m) | Inverse of a modulo m | mod_inverse(3,11)
re(z) | Real part | re(3+4*I)
im(z) | Imaginary part | im(3+4*I)
arg(z) | Angle of a complex number | arg(1+I)
conjugate(z) | Complex conjugate | conjugate(3+4*I)
Rational(a, b) | An exact fraction | Rational(3,6)`,
  'Trigonometry and logarithms': `
sin(x) | Sine, in radians | sin(pi/6)
cos(x) | Cosine | cos(pi/3)
tan(x) | Tangent | tan(pi/4)
cot(x) | Cotangent | cot(pi/4)
sec(x) | Secant | sec(pi/3)
csc(x) | Cosecant | csc(pi/6)
arcsin(x) | Inverse sine | arcsin(1/2)
arccos(x) | Inverse cosine | arccos(1/2)
arctan(x) | Inverse tangent | arctan(1)
atan2(y, x) | Angle of the point (x, y) | atan2(1,-1)
sinh(x) | Hyperbolic sine | sinh(ln(2))
cosh(x) | Hyperbolic cosine | cosh(ln(2))
tanh(x) | Hyperbolic tangent | tanh(ln(2))
arcsinh(x) | Inverse hyperbolic sine | arcsinh(1)
arccosh(x) | Inverse hyperbolic cosine | arccosh(2)
arctanh(x) | Inverse hyperbolic tangent | arctanh(1/2)
exp(x) | e to the power x | exp(2)
ln(x) | Natural logarithm | ln(8)
log(x, [base]) | Logarithm: natural, or with a base | log(8,2)
log10(x) | Logarithm with base 10 | log10(1000)
log2(x) | Logarithm with base 2 | log2(32)
deg(x) | Radians to degrees | deg(pi/3)
rad(x) | Degrees to radians | rad(60)
sinc(x) | sin(x)/x | sinc(pi/2)`,
  'Special functions': `
gamma(x) | Gamma function | gamma(5)
beta(x, y) | Beta function | beta(2,3)
erf(x) | Error function | erf(1)
erfc(x) | 1 − erf(x) | erfc(1)
zeta(s) | Riemann zeta function | zeta(2)
besselj(n, x) | Bessel function of the first kind | besselj(0,x)
bessely(n, x) | Bessel function of the second kind | bessely(0,x)
besseli(n, x) | Modified Bessel function of the first kind | besseli(0,x)
besselk(n, x) | Modified Bessel function of the second kind | besselk(0,x)
airyai(x) | Airy function | airyai(0)
legendre(n, x) | Legendre polynomial | legendre(3,x)
hermite(n, x) | Hermite polynomial | hermite(3,x)
laguerre(n, x) | Laguerre polynomial | laguerre(3,x)
chebyshevt(n, x) | Chebyshev polynomial | chebyshevt(3,x)
Heaviside(x) | Step: 0 before 0, 1 after | Heaviside(2)
DiracDelta(x) | Dirac delta | integrate(DiracDelta(x),x=-1..1)
Ei(x) | Exponential integral | Ei(1)
Si(x) | Sine integral | Si(x)
Ci(x) | Cosine integral | Ci(x)
polylog(s, z) | Polylogarithm | polylog(2,1)
digamma(x) | Derivative of ln gamma(x) | digamma(1)
elliptic_k(m) | Complete elliptic integral | elliptic_k(0)
Piecewise((value, condition), …) | A function given in pieces | Piecewise((x,x<0),(x^2,True))`,
  'Transforms': `
laplace_transform(expression, t, s) | Laplace transform | laplace_transform(t*exp(-t),t,s)
inverse_laplace_transform(expression, s, t) | Inverse Laplace transform | inverse_laplace_transform(1/(s+2),s,t)
fourier_transform(expression, x, k) | Fourier transform | fourier_transform(exp(-x^2),x,k)
inverse_fourier_transform(expression, k, x) | Inverse Fourier transform | inverse_fourier_transform(exp(-k^2),k,x)
sine_transform(expression, x, k) | Sine transform | sine_transform(1/x,x,k)
cosine_transform(expression, x, k) | Cosine transform | cosine_transform(exp(-x),x,k)
mellin_transform(expression, x, s) | Mellin transform | mellin_transform(exp(-x),x,s)
fft(list) | Discrete Fourier transform | fft([1,2,3,4])
ifft(list) | Inverse discrete Fourier transform | ifft([10,0,-2,0])`,
  'Counting': `
factorial(n) | n!, the number of orders of n things | factorial(5)
binomial(n, k) | Ways to choose k from n | binomial(5,2)
fibonacci(n) | Fibonacci number | fibonacci(10)
catalan(n) | Catalan number | catalan(5)
bell(n) | Bell number | bell(5)
bernoulli(n) | Bernoulli number | bernoulli(4)
harmonic(n) | 1 + 1/2 + … + 1/n | harmonic(4)
partition(n) | Ways to write n as a sum | partition(10)
subsets(list, [k]) | All subsets, or those with k things | subsets([1,2,3],2)
sum(list) | Add up a list | sum([1,2,3])
nCr(n, k) | Ways to choose k from n | nCr(5,2)
nPr(n, k) | Ways to choose k from n when the order matters | nPr(5,2)
len(list) | How many things are in a list | len([4,5,6])
sorted(list) | Put a list in order | sorted([3,1,2])`,
  'Statistics': `
mean(list) | Average of a list or a column of a table, or the expected value of a random variable | mean([1,2,4])
median(list) | The middle one | median([3,1,2,7])
variance(list) | Sample variance, with n − 1. Also of a random variable | variance([1,2,3,4])
std(list) | Sample standard deviation, with n − 1. Also of a random variable | std([1,2,3,4])
pvariance(list) | Variance of a whole population, with n | pvariance([1,2,3,4])
pstd(list) | Standard deviation of a whole population, with n | pstd([1,2,3,4])
quartiles(list) | Smallest, the three quartiles and largest | quartiles([1,2,3,4,5])
quantile(list, p) | The number that a part p lies below. Also of a random variable | quantile([1,2,3,4,5],1/4)
mode(list) | What occurs most often | mode([1,2,2,3])
covariance(x, y) | Sample covariance of two lists | covariance([1,2,3],[2,4,7])
correlation(x, y) | Between −1 and 1 | correlation([1,2,3],[2,4,7])
linreg(x, y) | The straight line closest to the points, with R² | linreg([1,2,3],[2,4,7])
fit(model, x-values, y-values, x) | Finds the letters in a model that bring it closest to the points | fit(a*x+b,[1,2,3],[2,4,7],x)
Normal(mean, deviation) | A normally distributed random variable, as in X := Normal(0, 1). Then P(X>1), E(X) | Normal(0,1)
Binomial(n, p) | How many of n tries succeed | Binomial(10,1/2)
Poisson(mean) | Poisson distribution | Poisson(3)
Geometric(p) | Tries up to the first success | Geometric(1/6)
Exponential(rate) | Exponential distribution, with mean 1/rate | Exponential(2)
Uniform(a, b) | Any number from a to b, all equally likely | Uniform(0,2)
StudentT(degrees) | Student’s t-distribution | StudentT(5)
ChiSquared(degrees) | Chi-squared distribution | ChiSquared(3)
probability(condition) | The same as P(X>1) | probability(Normal(0,1)>1)
density(X, x) | Density of a random variable, or the probability of one value | density(Normal(0,1),x)
cdf(X, x) | The probability of at most x | cdf(Normal(0,1),x)`,
  'Plots': `
plot(expression, x=a..b, [y=c..d]) | Curve. Several: plot([f, g], x=a..b). Moving point: plot([x(t), y(t), t=a..b]) | plot(sin(x),x=-5..5)
plot3d(z, x=a..b, y=c..d) | Surface given by its height, or by an equation such as z = x^2+5y. Several: plot3d([f, g], x=a..b, y=c..d) | plot3d(x^2-y^2,x=-2..2,y=-2..2)
animate3d([x, y, z], u=a..b, v=c..d, t=e..f, [frames=20]) | A surface that moves as t changes | animate3d([u*cos(v),u*sin(v),t*u^2],u=0..1,v=-pi..pi,t=-1..1,frames=10)
contourplot(expression, [x=a..b, y=c..d]) | Curves where the expression is constant | contourplot(x^2-2*y,x=-5..5,y=-5..5)
implicitplot(equation, [x=a..b, y=c..d]) | Curve given by an equation | implicitplot(x^2-y^2=3^2)
gradplot(expression, x=a..b, y=c..d) | Arrows of the gradient | gradplot(x^2-y^2,x=-10..10,y=-10..10,grid=[10,10],arrows=thick)
fieldplot([P, Q], x=a..b, y=c..d) | Arrows of a vector field in the plane | fieldplot([-y,x],x=-2..2,y=-2..2)
fieldplot3d([P, Q, R], x=a..b, y=c..d, z=e..f) | Arrows of a vector field in space | fieldplot3d([z,y/10,-x],x=-1..1,y=-1..4,z=-1..1,grid=[5,5,5])
polygonplot(points) | Figure with these corners | polygonplot([(0,0),(2,0),(3,1)])
display(plot, plot, …) | Several plots in one picture. A plot can also have a name first, as in p:=plot(x^2) | display(plot(x^2,x=-2..2),pointplot([(1,1)]))
spacecurve([x, y, z], t=a..b) | Curve in space | spacecurve([cos(t),sin(t),t/5],t=0..10)
arrow(start, direction) | An arrow in the plane or in space, or lists of them | arrow([0,0],[2,1])
inequal(inequality, x=a..b, y=c..d) | The region where it holds. Use and for several | inequal(y>=x^2,x=-2..2,y=-1..4)
pointplot(points) | A point [x,y], a complex number, or a list of them | pointplot([(1,2),(2,3),(3,5)])
pointplot3d(points) | A point [x,y,z] in space, or a list of points | pointplot3d([44/9,32/9,2])
polarplot(r, [t=a..b]) | r as an expression in the angle t | polarplot(1+cos(t),t=0..2pi)
logplot(expression, x=a..b) | Curve with a logarithmic y-axis. semilogplot has a logarithmic x-axis, loglogplot both | logplot(exp(x),x=0..5)
semilogplot(expression, x=a..b) | Curve with a logarithmic x-axis | semilogplot(ln(x),x=1..1000)
loglogplot(expression, x=a..b) | Curve with two logarithmic axes | loglogplot(x^3,x=1..100)
densityplot(expression, x=a..b, y=c..d) | The value as a color | densityplot(x*y,x=-1..1,y=-1..1)
implicitplot3d(equation, x=a..b, y=c..d, z=e..f) | Surface given by an equation | implicitplot3d(x^2+y^2+z^2=1,x=-1..1,y=-1..1,z=-1..1)
histogram(list, [parts]) | How the numbers are spread | histogram([1,2,2,3,3,3,4,4,5])
barplot([names], heights) | Bars | barplot([a,b,c],[3,5,2])
plot_implicit(equation) | Curve given by an equation | plot_implicit(x^2+y^2=4)
plot_parametric(x(t), y(t), t=a..b) | Curve traced by a moving point | plot_parametric(cos(t),sin(2*t),t=0..6.3)
plot3d_parametric_line([x, y, z], t=a..b) | Curve in space | plot3d_parametric_line([cos(t),sin(t),t],t=0..12)
plot3d_parametric_surface([x, y, z], u=a..b, v=c..d) | Surface traced by two parameters. A limit may depend on the other one, as in v=0..u | plot3d_parametric_surface([u*cos(v),u*sin(v),v],u=0..1,v=0..6)
plot3d_parametric_volume([x, y, z], u=a..b, v=c..d, w=e..f) | Solid traced by three parameters. A limit may depend on the others, as in w=0..u | plot3d_parametric_volume([v*u^2*cos(w),v*u^2*sin(w),u],u=0..1,v=0..1,w=0..pi/2)`,
  'Units': `
convert(value, unit) | Convert to another unit. Put units in with the left panel, or type Unit(km/h) | convert(100*Unit(km/h),Unit(m/s))
dimension(value) | What something measures, such as length or concentration | dimension(Unit(kg*m))
base_units(value) | Write in m, kg, s, A, K, mol and cd only | base_units(3*Unit(kN))
new_unit(unit, [size]) | Make a unit of your own. Without a size it measures something new, such as money | new_unit(Unit(smoot),1.7*Unit(m))
Unit(name) | A unit, such as m, km/h or J/(mol*K) | 5*Unit(km)`,
  'Complex numbers': `
polar(z) | Write as r e^(i v) | polar(1-I)
rectangular(z) | Write as a + b I. Results with only numbers do this by themselves | rectangular((3+I)/(1-I))
abs(z) | Distance from 0 | abs(3+4*I)
argument(z) | Angle from the positive real axis, between -π and π | argument(1+I)
Re(z) | Real part | Re(3+4*I)
Im(z) | Imaginary part | Im(3+4*I)
conjugate(z) | Complex conjugate | conjugate(3+4*I)`,
  'Sets and logic': `
Interval(a, b) | All numbers from a to b | Interval(0,1)
FiniteSet(a, b, …) | A set of these things | FiniteSet(1,2,3)
Union(A, B) | In A or B | Union(Interval(0,2),Interval(1,3))
union(A, B) | In A or B. A union B works too | union(FiniteSet(1,2),FiniteSet(2,3))
is_subset(A, B) | Whether everything in A is in B. A subset B works too | is_subset(FiniteSet(1),FiniteSet(1,2))
Intersection(A, B) | In both A and B | Intersection(Interval(0,2),Interval(1,3))
Complement(A, B) | In A but not in B | Complement(Interval(0,2),Interval(1,3))
And(a, b) | Both are true | And(x>0,x<1)
Or(a, b) | At least one is true | Or(x>1,x<0)
Not(a) | The opposite | Not(x>1)
truth_table(statement, …) | T or F for all values of the letters | truth_table(P or Q,P implies Q)
Implies(a, b) | If a then b. P implies Q and P=>Q work too | Implies(P,Q)
Equivalent(a, b) | Both true or both false. P iff Q and P<=>Q work too | Equivalent(P,Q)
Xor(a, b) | One of them is true, not both | Xor(P,Q)
equivalent(a, b) | Whether two statements always agree | equivalent(P implies Q,not P or Q)
tautology(statement) | Whether a statement is always true | tautology(P or not P)
simplify_logic(expression) | Simplify a logical expression | simplify_logic(Or(And(p,q),And(p,Not(q))))
satisfiable(expression) | Values that make it true | satisfiable(And(p,Not(q)))`,
};

// Python itself: title | what it does, then the example. math: written in math lines, otherwise a code block.
const PY = [
  ['for loop', 'math', 'Repeat something for every number from the first up to, but not including, the last. The lines inside are indented; a value on its own line is shown each time', 'for n in range(1,5):\n    diff(x^n,x)'],
  ['for loop over a list', 'math', 'Repeat something for everything in a list', 'for a in [sin(x),cos(x),exp(x)]:\n    integrate(a,x)'],
  ['adding up in a loop', 'math', 'Give a name a start value, then change it each time. Inside a loop, = gives a name a value', 's:=0\nfor k in range(1,11):\n    s=s+1/k\ns'],
  ['while loop', 'math', 'Repeat as long as something is true', 'a:=100\nwhile a>1:\n    a=a/3\n    print(a)'],
  ['if, elif, else', 'math', 'Do something only when a condition is true. Compare with == != < > <= >= and join with and, or, not', 'n:=7\nif n<0:\n    print("negative")\nelif isprime(n):\n    print("prime")\nelse:\n    print("not prime")'],
  ['function with def', 'math', 'Your own function. return gives the answer back, and afterwards you can use it in any formula', 'def h(x,n):\n    p=1\n    for k in range(1,n+1):\n        p=p+x^k/k!\n    return p\nh(x,4)'],
  ['function with if', 'math', 'A function that chooses between answers', 'def fact(n):\n    if n<=1:\n        return 1\n    return n*fact(n-1)\nfact(10)'],
  ['break and continue', 'math', 'break stops a loop, continue skips to the next round', 'for n in range(1,100):\n    if n^2<50:\n        continue\n    print("first square above 50:",n^2)\n    break'],
  ['building a list', 'math', 'Start with an empty list and append to it', 'L:=[]\nfor n in range(1,6):\n    L.append(n^2)\nL'],
  ['list in one line', 'code', 'Make a list from a rule, optionally with a condition', '[n**2 for n in range(10) if n % 2 == 0]'],
  ['print', 'code', 'Show several things on one line, or fill values into a text', 'n = 5\nprint("n is", n)\nprint(f"{n} squared is {n**2}")'],
  ['dictionary', 'code', 'Look values up by name', 'price = {"tea": 20, "coffee": 30}\nfor name, kr in price.items():\n    print(name, kr)\nprice["tea"]'],
  ['using math from code', 'code', 'Code and math share everything: names, functions, results such as r1, and letters such as x', 'q = x**2 - 4\nfor root in solve(q, x):\n    print(root)\nq'],
  ['looping over a table', 'code', 'Go through the rows of a table', 'T1 = pd.DataFrame({"time": [0, 1, 2], "height": [2, 5, 7]})\nfor row in T1.itertuples():\n    print(row.time, row.height)'],
  ['numpy', 'code', 'Fast calculations with many numbers', 'a = np.linspace(0, 1, 5)\na**2'],
  ['pyplot', 'code', 'Plot numbers with matplotlib', 'xs = np.linspace(0, 10, 200)\nplt.plot(xs, np.sin(xs))\nplt.show()'],
  ['handling errors', 'code', 'Carry on when something goes wrong', 'try:\n    int("abc")\nexcept ValueError as error:\n    print("Not a number:", error)'],
];
export const PYTHON = PY.map(([name, kind, about, code]) => ({ name, about, code, math: kind === 'math', group: 'Python: loops and functions', python: true }));

export const FUNCTIONS = [];
for (const [group, text] of Object.entries(LIST)) for (const line of text.trim().split('\n')) {
  const [use, about, example] = line.split(' | '), name = use.slice(0, use.indexOf('('));
  FUNCTIONS.push({ name, use, about, example, group });
}
const seen = new Set(FUNCTIONS.map(f => f.name));
for (const [name, use, about, code] of MORE) if (!seen.has(name)) FUNCTIONS.push({ name, use, about, code, group: 'More from SymPy' });
export const byName = new Map(FUNCTIONS.map(f => [f.name, f]));

// Best matches for what has been typed so far (suggestions) or searched for (the panel)
export function starting(word, limit = 6) {
  const w = word.toLowerCase(), rank = f => (f.name.startsWith(word) ? 0 : 1) + (f.example ? 0 : 2);
  return FUNCTIONS.filter(f => f.name.toLowerCase().startsWith(w)).sort((a, b) => rank(a) - rank(b) || a.name.length - b.name.length).slice(0, limit);
}
export function search(text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const score = f => {
    const n = f.name.toLowerCase(), all = `${n} ${n.replace(/_/g, ' ')} ${f.about} ${f.group} ${f.python ? f.code : ''}`.toLowerCase(), whole = words.join(' ');
    if (!words.every(w => all.includes(w))) return 0;
    return (n === whole ? 8 : n.startsWith(whole) ? 6 : n.includes(whole) ? 4 : 2) + (f.example ? 1.5 : f.python ? 1.6 : 0);
  };
  return [...PYTHON, ...FUNCTIONS].map(f => [score(f), f]).filter(x => x[0]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
}

// "solve(x^2-4,x)", as typed, to typeset LaTeX
const GREEK = /^(alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|omicron|pi|rho|sigma|tau|upsilon|phi|chi|psi|omega)$/;
export const word = name => `\\operatorname{${name.replace(/_/g, '\\_')}}`;
export function typeset(text) {
  if (text.includes('"')) return text.split(/("[^"]*")/).map((t, i) => i % 2 ? t.replace(/ /g, '\\:') : typeset(t)).join('');
  text = text.replace(/ +/g, '\\:');
  return text.replace(/(?<!Matrix\(|GramSchmidt\()\[(\[[^[\]()]*\](?:,\[[^[\]()]*\])*)\]/g, (_, rows) => `\\begin{bmatrix}${rows.slice(1, -1).split('],[').map(r => r.replace(/,/g, '&')).join('\\\\')}\\end{bmatrix}`)
    .replace(/(\\(?:\w+(?:\{\w+\})?|:))|([A-Za-z]\w*)(\()?|\^(\d+|[a-z]|-\w+(?:\^\d)?)|([()[\]*])/g, (m, tex, name, open, power, mark) => {
      if (tex) return tex;
      if (power) return `^{${power}}`;
      if (mark) return { '(': '\\left(', ')': '\\right)', '[': '\\left[', ']': '\\right]', '*': '\\cdot ' }[mark];
      const n = name === 'oo' ? '\\infty ' : !open && name === 'e' ? '\\exponentialE ' : name === 'I' ? '\\imaginaryI ' : !open && name === 'Pi' ? '\\pi ' : !open && GREEK.test(name) ? `\\${name} ` : name.length > 1 ? word(name) : name;
      return n + (open ? '\\left(' : '');
    });
}
// What pressing Tab or Insert puts in: the name with an empty box for everything that is required
export function template(f) {
  const inside = f.use.slice(f.name.length + 1, -1).replace(/,? *\[[^\]]*\]/g, '').replace(/, …/, '');
  const parts = []; let depth = 0, part = '';
  for (const c of inside) { if (c === ',' && !depth) { parts.push(part); part = ''; } else { if (c === '(') depth++; if (c === ')') depth--; part += c; } }
  if (inside) parts.push(part);
  return `${word(f.name)}\\left(${parts.map(p => (/^ *([a-z])=\w\.\.\w$/.exec(p)?.[1].concat('=#?..#?')) ?? '#?').join(',')}\\right)`;
}
