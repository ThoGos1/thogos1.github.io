// Python runs here, off the main thread, so the page never freezes.
const BASE = 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/';
let py, runner;

const boot = (async () => {
  const say = text => postMessage({ type: 'status', text });
  say('Loading Python…');
  const { loadPyodide } = await import(BASE + 'pyodide.mjs');
  py = await loadPyodide({ indexURL: BASE });
  say('Loading SymPy…');
  await py.loadPackage(['sympy'], { messageCallback() {} });
  const [src, helpers, plots] = await Promise.all(['../py/runner.py', '../py/helpers.py', '../py/plots.py'].map(u => fetch(new URL(u, import.meta.url)).then(r => { if (!r.ok) throw new Error('Missing ' + u); return r.text(); })));
  py.FS.writeFile('/home/pyodide/opencadmath_runner.py', src); py.FS.writeFile('/home/pyodide/opencadmath_plots.py', plots);
  runner = py.pyimport('opencadmath_runner');
  runner.set_helpers(helpers);
  postMessage({ type: 'ready' });
})();
boot.catch(e => postMessage({ type: 'fatal', text: String(e.message || e) }));

const PKG = { np: 'numpy', pd: 'pandas', plt: 'matplotlib', Table: 'pandas', scipy: 'scipy' };
const handlers = {
  async run(m) {
    const want = [...new Set(m.needs.map(n => PKG[n]).filter(Boolean))].filter(p => !py.loadedPackages[p]);
    const opts = { messageCallback() {}, errorCallback() {} };
    if (want.length) { postMessage({ type: 'status', text: `Loading ${want.join(', ')}…` }); await py.loadPackage(want, opts); }
    if (/\bimport\b/.test(m.code)) {
      try { postMessage({ type: 'status', text: 'Checking imports…' }); await py.loadPackagesFromImports(m.code, opts); } catch { /* Python reports syntax and import errors itself */ }
    }
    postMessage({ type: 'status', text: 'Running' });
    const result = runner.run(JSON.stringify(m), item => postMessage({ type: 'out', id: m.id, item: JSON.parse(item) }));
    return JSON.parse(result);
  },
  rerender: m => JSON.parse(runner.rerender(m.doc, m.block, m.digits ?? undefined, m.shown_as ?? undefined, !!m.axes, m.format ?? undefined)),
  replot: m => JSON.parse(runner.replot(m.doc, m.block, m.n, JSON.stringify(m.look))),
  variables: m => JSON.parse(runner.variables(m.doc)),
  reset: m => { runner.reset(m.doc); },
  file: m => { py.FS.writeFile('/home/pyodide/' + m.name, m.data); },
  unfile: m => { try { py.FS.unlink('/home/pyodide/' + m.name); } catch { /* already gone */ } },
};
let chain = boot.catch(() => {});
onmessage = ({ data: m }) => {
  chain = chain.then(async () => {
    try { if (!runner) throw new Error('Python isn’t loaded. Check your internet connection and press “Try again” at the bottom of the page.'); postMessage({ type: 'done', id: m.id, result: await handlers[m.type](m) }); }
    catch (e) { postMessage({ type: 'done', id: m.id, error: String(e.message || e) }); }
  });
};
