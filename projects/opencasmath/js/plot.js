// Plots that can be moved, zoomed and turned. A plot in the plane is a picture that Python draws again for
// the new axes; until that has come the old one is stretched. A plot in space is drawn here, from numbers.
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const png = data => 'data:image/png;base64,' + data;
const PLUS = '<svg width="15" height="15" viewBox="0 0 15 15" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M7.500 3v9M3 7.500h9"/></svg>', MINUS = PLUS.replace('M7.500 3v9', '');
const HOME = '<svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.600 8.900a5.200 5.200 0 1 0 .7-4.300M2.400 1.900l.7 3.100 3.100-.6"/></svg>';
const BOX = '<svg width="15" height="15" viewBox="0 0 15 15" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><path d="M1.500 1.500h12v12h-12z" stroke-dasharray="2.400 2"/><path d="M7.500 5v5M5 7.500h5"/></svg>';
const tool = (html, title, run) => { const b = el('button', { type: 'button', innerHTML: html, title }); b.setAttribute('aria-label', title); b.onclick = e => { e.stopPropagation(); run(b); }; b.onpointerdown = e => { e.preventDefault(); e.stopPropagation(); }; b.ondblclick = e => e.stopPropagation(); return b; };

// look: number of the axes -> what is different from how the plot was made
export const lookOf = (item, k) => ((item.plot.look ??= {})[k] ??= {});
export const axesOf = item => { const k = item.plot.at in item.plot.axes ? item.plot.at : Object.keys(item.plot.axes)[0]; return [k, item.plot.axes[k]]; };
const log = (on, v) => on ? Math.log10(v) : v;

// Only the newest wish is sent: while Python draws one, the later ones wait and the last of them wins.
// api: { redraw(item) -> new item or null, changed(item), picked() }
function drawer(item, api, show) {
  let busy = false, again = false;
  return async function ask() {
    if (busy) { again = true; return; }
    busy = true;
    try {
      do { again = false; const now = await api.redraw(item); if (now) { const { look, at } = item.plot; Object.assign(item, now); Object.assign(item.plot, { look, at }); await show(!again); } } while (again);
    } catch { /* Python was stopped */ } finally { busy = false; }
    api.changed(item);
  };
}

const swallowClick = box => { const f = c => { if (box.contains(c.target)) c.stopImmediatePropagation(); }; addEventListener('click', f, true); setTimeout(() => removeEventListener('click', f, true), 0); };

// Handles at the edges and the corners below, as in a photo editor. The plot is in the middle of the page, so both sides
// move. A corner keeps the proportions, unless Shift is down. set(width, height, done) shows the new size
const LEAST = [160, 120], MOST = 1600;
function handles(box, target, set, usual) {
  const room = () => { const o = box.closest('.out'); if (!o) return MOST; const s = getComputedStyle(o); return Math.max(LEAST[0], o.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)); };
  const tag = el('div', { className: 'size', hidden: true });
  for (const at of ['w', 'e', 's', 'sw', 'se']) {
    const grip = el('div', { className: `grip ${at}`, title: at.length > 1 ? 'Drag to resize. Shift: change the shape too. Double-click: the usual size' : 'Drag to resize. Double-click: the usual size' });
    grip.ondblclick = e => { e.stopPropagation(); usual(); };
    grip.onpointerdown = e => {
      if (e.button) return; e.preventDefault(); e.stopPropagation(); grip.setPointerCapture(e.pointerId);
      const r = target.getBoundingClientRect(), side = at.includes('w') ? -2 : at.includes('e') ? 2 : 0, down = at.includes('s') ? 1 : 0, most = room(); let now = null;
      grip.onpointermove = m => {
        const dx = (m.clientX - e.clientX) * side, dy = (m.clientY - e.clientY) * down; if (!now && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 3) return; box.classList.add('sizing');
        let w = r.width + dx, h = r.height + dy;
        if (at.length > 1 && !m.shiftKey) { const a = dx / r.width, b = dy / r.height, f = Math.min(most / r.width, MOST / r.height, Math.max(LEAST[0] / r.width, LEAST[1] / r.height, 1 + (Math.abs(a) > Math.abs(b) ? a : b))); w = r.width * f; h = r.height * f; }
        now = [Math.round(Math.max(LEAST[0], Math.min(most, w))), Math.round(Math.max(LEAST[1], Math.min(MOST, h)))]; tag.hidden = false; tag.textContent = `${now[0]} × ${now[1]}`; set(...now, false);
      };
      grip.onpointerup = grip.onpointercancel = () => { grip.onpointermove = grip.onpointerup = grip.onpointercancel = null; box.classList.remove('sizing'); tag.hidden = true; if (now) { swallowClick(box); set(...now, true); } };
    };
    box.append(grip);
  }
  box.append(tag);
}
const sizeOf = item => { const s = item.plot.look?.size; return Array.isArray(s) && s.length === 2 && s.every(v => v >= 80 && v <= 3000) ? s : null; };

export function flatPlot(item, api) {
  const img = el('img', { src: png(item.data), alt: 'Plot', draggable: false }), copy = el('div', { className: 'was' }), move = el('div', { className: 'move' }, copy), ghost = el('div', { className: 'ghost', hidden: true }, move);
  const box = el('div', { className: 'plot flat', tabIndex: -1 }, img, ghost); copy.style.backgroundImage = `url(${img.src})`; let shown = item.plot.axes, view = null, boxing = false; // view: { k, x, y } while it differs from the picture, in steps of ten for a log axis
  const area = k => { const r = img.getBoundingClientRect(), [l, t, w, h] = shown[k].box; return { left: r.left + l * r.width, top: r.top + t * r.height, width: w * r.width, height: h * r.height }; };
  const under = e => Object.keys(shown).find(k => { const a = area(k); return e.clientX >= a.left - 45 && e.clientX <= a.left + a.width + 8 && e.clientY >= a.top - 8 && e.clientY <= a.top + a.height + 32; });
  const limits = k => ({ x: shown[k].x.map(v => log(shown[k].xlog, v)), y: shown[k].y.map(v => log(shown[k].ylog, v)) });
  function stretch() {
    if (!view) { ghost.hidden = true; return; }
    const { k } = view, [l, t, w, h] = shown[k].box, was = limits(k), vx = view.x[1] - view.x[0], vy = view.y[1] - view.y[0]; ghost.hidden = false;
    Object.assign(ghost.style, { left: l * 100 + '%', top: t * 100 + '%', width: w * 100 + '%', height: h * 100 + '%' });
    Object.assign(copy.style, { width: 100 / w + '%', height: 100 / h + '%', left: -l / w * 100 + '%', top: -t / h * 100 + '%' });
    move.style.transform = `translate(${(was.x[0] - view.x[0]) / vx * 100}%, ${(view.y[1] - was.y[1]) / vy * 100}%) scale(${(was.x[1] - was.x[0]) / vx}, ${(was.y[1] - was.y[0]) / vy})`;
  }
  const ask = drawer(item, api, async last => {
    const next = new Image(); next.src = png(item.data); await next.decode().catch(() => {});
    img.src = next.src; copy.style.backgroundImage = `url(${next.src})`; shown = item.plot.axes; if (last && !held) view = null; if (last && !sizing) fit(sizeOf(item)?.[0]); stretch();
  });
  let held = false;
  function go(k, x, y, wait) {
    if (!(x[1] - x[0] > 1e-12 * Math.max(1e-6, Math.abs(x[0]), Math.abs(x[1]))) || !(y[1] - y[0] > 1e-12 * Math.max(1e-6, Math.abs(y[0]), Math.abs(y[1]))) || [...x, ...y].some(v => !isFinite(v) || Math.abs(v) > 1e15)) return;
    item.plot.at = k; view = { k, x, y }; const a = shown[k], look = lookOf(item, k), short = ([p, q], on) => [p, q].map(v => on ? +(10 ** v).toPrecision(6) : +v.toFixed(Math.min(100, Math.max(0, 5 - Math.floor(Math.log10(q - p)))))); look.x = short(x, a.xlog); look.y = short(y, a.ylog); stretch(); if (!wait) ask();
  }
  // A plot that goes to infinity has squeezed axes: first show an ordinary piece of it
  const ordinary = k => { if (!shown[k].infinite) return true; if (!lookOf(item, k).x) { item.plot.at = k; lookOf(item, k).x = [-10, 10]; ask(); } return false; };
  function zoom(k, by, at) { // by > 1: closer
    if (!k || !ordinary(k)) return; const now = view?.k === k ? view : limits(k), a = area(k), fx = at ? Math.min(1, Math.max(0, (at.clientX - a.left) / a.width)) : .5, fy = at ? Math.min(1, Math.max(0, 1 - (at.clientY - a.top) / a.height)) : .5;
    const part = ([p, q], f) => { const m = p + (q - p) * f; return [m - (m - p) / by, m + (q - m) / by]; }; go(k, part(now.x, fx), part(now.y, fy));
  }
  const reset = () => { const k = axesOf(item)[0], look = lookOf(item, k); delete look.x; delete look.y; view = null; ask(); };
  const bar = el('div', { className: 'tools' }, tool(PLUS, 'Zoom in', () => zoom(axesOf(item)[0], 1.5)), tool(MINUS, 'Zoom out', () => zoom(axesOf(item)[0], 1 / 1.5)), tool(BOX, 'Zoom to a box that you draw', b => { boxing = !boxing; b.classList.toggle('on', boxing); box.classList.toggle('boxing', boxing); }), tool(HOME, 'Back to the first view (double-click the plot)', reset));
  const fit = (w, h) => Object.assign(img.style, { width: w ? w + 'px' : '', height: h ? h + 'px' : '' }), first = sizeOf(item); if (first) fit(first[0]); let sizing = false;
  const resize = (w, h, done = true) => { (item.plot.look ??= {}).size = [w, h]; sizing = !done; fit(w, h); ask(); }, usual = () => { delete (item.plot.look ??= {}).size; sizing = false; fit(); ask(); };
  handles(box, img, resize, usual);
  if (Object.keys(shown).length) {
    box.append(bar);
    img.addEventListener('dblclick', reset); ghost.addEventListener('dblclick', reset);
    box.addEventListener('wheel', e => { const k = under(e); if (!k || !(e.ctrlKey || e.metaKey || api.picked())) return; e.preventDefault(); zoom(k, Math.exp(-Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 20 : 1))) * (e.ctrlKey ? .012 : .004)), e); }, { passive: false });
    box.addEventListener('pointerdown', e => {
      const k = !e.button && !e.shiftKey && under(e); if (!k || e.target.closest('.tools, .grip')) return;
      const a = area(k), from = [e.clientX, e.clientY], now = view?.k === k ? view : limits(k), r = box.getBoundingClientRect(), frame = boxing && el('div', { className: 'frame-box' }); let moved = false;
      const step = m => {
        const dx = m.clientX - from[0], dy = m.clientY - from[1]; if (!moved && Math.hypot(dx, dy) < 4) return;
        if (!moved) { moved = true; box.setPointerCapture(e.pointerId); if (frame) box.append(frame); if (!ordinary(k)) { up(); return; } held = !frame; box.classList.add('moving'); }
        if (frame) Object.assign(frame.style, { left: Math.min(from[0], m.clientX) - r.left + 'px', top: Math.min(from[1], m.clientY) - r.top + 'px', width: Math.abs(dx) + 'px', height: Math.abs(dy) + 'px' });
        else { const sx = dx / a.width * (now.x[1] - now.x[0]), sy = dy / a.height * (now.y[1] - now.y[0]); go(k, now.x.map(v => v - sx), now.y.map(v => v + sy)); }
      };
      const up = m => {
        for (const [t, f] of [['pointermove', step], ['pointerup', up], ['pointercancel', up]]) box.removeEventListener(t, f);
        box.classList.remove('moving'); frame && frame.remove(); if (!moved) return; api.pick();
        swallowClick(box); // the end of a drag isn't a click
        if (!m) return;
        if (frame && m.type === 'pointerup' && Math.abs(m.clientX - from[0]) > 6 && Math.abs(m.clientY - from[1]) > 6) {
          const X = v => now.x[0] + (Math.min(a.left + a.width, Math.max(a.left, v)) - a.left) / a.width * (now.x[1] - now.x[0]), Y = v => now.y[1] - (Math.min(a.top + a.height, Math.max(a.top, v)) - a.top) / a.height * (now.y[1] - now.y[0]);
          go(k, [X(from[0]), X(m.clientX)].sort((p, q) => p - q), [Y(from[1]), Y(m.clientY)].sort((p, q) => p - q)); boxing = false; bar.children[2].classList.remove('on'); box.classList.remove('boxing');
        } else if (held) { held = false; ask(); }
      };
      if (shown[k].space) { turnBySteps(e, k); return; }
      for (const [t, f] of [['pointermove', step], ['pointerup', up], ['pointercancel', up]]) box.addEventListener(t, f);
    });
  }
  // A plot in space with things in it that can't be drawn here: Python turns it
  function turnBySteps(e, k) {
    const a = shown[k], from = [e.clientX, e.clientY, lookOf(item, k).azim ?? a.azim, lookOf(item, k).elev ?? a.elev]; box.setPointerCapture(e.pointerId); item.plot.at = k;
    const step = m => { Object.assign(lookOf(item, k), { azim: from[2] - (m.clientX - from[0]) * .5, elev: from[3] + (m.clientY - from[1]) * .5 }); ask(); };
    box.addEventListener('pointermove', step); box.addEventListener('pointerup', () => box.removeEventListener('pointermove', step), { once: true });
  }
  box.control = { resize, usual, size: () => [img.offsetWidth, img.offsetHeight], zoom: by => zoom(axesOf(item)[0], by), reset, ask: () => { view = null; ask(); } };
  return box;
}

// ================================================================ space
const FONT = '"STIX Two Text", "Times New Roman", Times, serif';
export function ticks(a, b, count = 5) { // round numbers between a and b
  const rough = (b - a) / count, ten = 10 ** Math.floor(Math.log10(rough)), step = [1, 2, 2.5, 5, 10].find(m => m * ten >= rough * .999) * ten, out = [];
  for (let k = Math.ceil(a / step - 1e-9); k * step <= b + step * 1e-9 && out.length < 20; k++) out.push(k * step);
  const digits = Math.max(0, Math.min(12, -Math.floor(Math.log10(step) + 1e-9) + (/^25/.test(String(Math.round(step / ten * 10))) ? 1 : 0))), big = Math.max(Math.abs(a), Math.abs(b));
  return out.map(v => [v, (big >= 1e6 || big < 1e-4 ? (+v.toPrecision(6)).toExponential().replace('e+', 'e').replace(/^0e0$/, '0') : v.toFixed(digits)).replace(/^-0(\.0*)?$/, '0$1').replace('-', '−')]);
}
// The part of a face inside the box. Points are x, y, z between −½ and ½
function cut(points) {
  for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) {
    const out = []; for (let i = 0; i < points.length; i++) {
      const p = points[i], q = points[(i + 1) % points.length], dp = .5 - side * p[axis], dq = .5 - side * q[axis]; if (dp >= -1e-9) out.push(p);
      if (dp > 1e-9 && dq < -1e-9 || dp < -1e-9 && dq > 1e-9) { const f = dp / (dp - dq); out.push(p.map((v, n) => v + f * (q[n] - v))); }
    }
    points = out; if (!points.length) return points;
  }
  return points;
}
function cutLine(p, q) {
  let s = 0, e = 1; for (let n = 0; n < 3; n++) { const d = q[n] - p[n]; for (const side of [-1, 1]) { const a = .5 - side * p[n], b = side * d; if (Math.abs(b) < 1e-12) { if (a < -1e-9) return null; } else if (b > 0) e = Math.min(e, a / b); else s = Math.max(s, a / b); } }
  if (s > e) return null; const at = f => p.map((v, n) => v + f * (q[n] - v)); return s || e < 1 ? [at(s), at(e)] : [p, q];
}
// Numbers of a scene -> pieces to paint, in the box from −½ to ½
function pieces(scene, limits) {
  const put = (a, i) => [0, 1, 2].map(n => (a[i + n] - limits[n][0]) / (limits[n][1] - limits[n][0]) - .5), inside = p => p.every(v => v >= -.5001 && v <= .5001), out = [], of = (c, i) => Array.isArray(c) ? c[i] : c;
  for (const part of scene.parts) {
    if (part.k === 'face') part.p.forEach((f, i) => { let q = []; for (let j = 0; j < f.length; j += 3) q.push(put(f, j)); if (!q.every(inside)) q = cut(q); if (q.length > 2) out.push({ q, fill: of(part.c, i), edge: of(part.e, i), w: part.w }); });
    else if (part.k === 'lines') part.p.forEach((f, i) => { for (let j = 3; j < f.length; j += 3) { const q = cutLine(put(f, j - 3), put(f, j)); if (q) out.push({ q, edge: of(part.c, i), w: part.w }); } });
    else if (part.k === 'line') for (let j = 3; j < part.p.length; j += 3) { if (part.p[j] === null || part.p[j - 3] === null || part.p.slice(j - 3, j + 3).includes(null)) continue; const q = cutLine(put(part.p, j - 3), put(part.p, j)); if (q) out.push({ q, edge: part.c, w: part.w, dash: part.d && Math.floor(j / 3) % 8 > 4 }); }
    else if (part.k === 'dots') for (let j = 0; j < part.p.length; j += 3) { if (part.p.slice(j, j + 3).includes(null)) continue; const q = put(part.p, j); if (inside(q)) out.push({ q: [q], fill: of(part.c, j / 3), r: part.s[(j / 3) % part.s.length] / 2 }); }
  }
  return out;
}

// $\\alpha^2$ in a title or the name of an axis as α²; what is not between dollar signs stays as it is
const SIGN = Object.fromEntries('alpha α beta β gamma γ delta δ epsilon ϵ varepsilon ε zeta ζ eta η theta θ iota ι kappa κ lambda λ mu μ nu ν xi ξ omicron ο pi π rho ρ sigma σ tau τ upsilon υ phi ϕ varphi φ chi χ psi ψ omega ω Gamma Γ Delta Δ Theta Θ Lambda Λ Xi Ξ Pi Π Sigma Σ Upsilon Υ Phi Φ Psi Ψ Omega Ω cdot · times × circ ° degree ° infty ∞ le ≤ ge ≥ pm ± to → partial ∂ nabla ∇'.split(' ').flatMap((v, i, a) => i % 2 ? [] : [[v, a[i + 1]]]));
const small = (t, set) => [...t].every(c => set[c]) ? [...t].map(c => set[c]).join('') : null, pair = (a, b) => Object.fromEntries([...a].map((c, i) => [c, [...b][i]]));
const UP = pair('0123456789+-n()', '⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ⁽⁾'), LOW = pair('0123456789+-()', '₀₁₂₃₄₅₆₇₈₉₊₋₍₎');
export const plainMath = s => String(s ?? '').replace(/\$([^$]+)\$/g, (all, m) => /[\\^_{]|^\w$/.test(m) ? m.replace(/\\(?:left|right|operatorname|mathrm|mathbf|text)(?![A-Za-z])/g, '').replace(/\\([A-Za-z]+) ?/g, (x, n) => SIGN[n] ?? n).replace(/\^(?:\{([^{}]*)\}|(.))/g, (x, a, b) => small(a ?? b, UP) ?? '^' + (a ?? b)).replace(/_(?:\{([^{}]*)\}|(.))/g, (x, a, b) => small(a ?? b, LOW) ?? '_' + (a ?? b)).replace(/[{}]|\\[,;: ]/g, '') : all);

export function spacePlot(item, api) {
  let W = 560, H = 460; const canvas = el('canvas'), box = el('div', { className: 'plot space', tabIndex: -1 }, canvas), g = canvas.getContext('2d'); const fit = () => { [W, H] = sizeOf(item) || [560, 460]; canvas.width = W * 2; canvas.height = H * 2; canvas.style.width = W + 'px'; }; fit(); canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'Plot in space. Drag to turn it');
  let scene = item.scene, parts = null, key = '', due = 0, timer = 0; const k = '0', first = () => item.plot.axes[k], look = () => lookOf(item, k), get = n => look()[n] ?? first()[n];
  function paint() {
    due = 0; const now = 'xyz'.split('').map(a => (a !== 'z' && first().live ? first()[a] : look()[a] ?? first()[a])), name = JSON.stringify(now) + scene.id; if (!scene.id) scene.id = Math.random();
    if (name !== key || !parts) { parts = pieces(scene, now); key = name; }
    const spans = now.map(([a, b]) => b - a), most = Math.max(...spans), size = get('equal') ? spans.map(s => Math.max(s / most, 1 / 12)) : scene.aspect, reach = Math.hypot(...size) / 2;
    const az = get('azim') * Math.PI / 180, up = get('elev') * Math.PI / 180, [ca, sa, ce, se] = [Math.cos(az), Math.sin(az), Math.cos(up), Math.sin(up)], eye = [ce * ca, ce * sa, se], far = reach * 9, scale = .43 * Math.min(H, W * .82) / reach * (look().zoom || 1), [mx, my] = look().move || [0, 0];
    const at = ([x, y, z]) => { x *= size[0]; y *= size[1]; z *= size[2]; const deep = x * eye[0] + y * eye[1] + z * eye[2], f = scale * far / (far - deep); return [W / 2 + mx + (-sa * x + ca * y) * f, H / 2 + my + (get('title') ? 8 : 0) - (-se * ca * x - se * sa * y + ce * z) * f, deep]; };
    g.setTransform(2, 0, 0, 2, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.lineCap = g.lineJoin = 'round';
    const path = (points, close) => { g.beginPath(); points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); if (close) g.closePath(); }, line = (p, q, color, w) => { path([at(p), at(q)]); g.strokeStyle = color; g.lineWidth = w; g.stroke(); };
    const style = get('style'), marks = now.map(([a, b]) => ticks(a, b).map(([v, t]) => [(v - a) / (b - a) - .5, t])), back = eye.map(e => e > 0 ? -.5 : .5), labels = [];
    if (style !== 'none') {
      for (let n = 0; n < 3; n++) { // the three walls behind it
        const [i, j] = [0, 1, 2].filter(m => m !== n), spot = (a, b) => { const p = [0, 0, 0]; p[n] = back[n]; p[i] = a; p[j] = b; return p; };
        path([spot(-.5, -.5), spot(.5, -.5), spot(.5, .5), spot(-.5, .5)].map(at), true); g.fillStyle = ['#f6f7f9', '#f1f3f6', '#eceff3'][n]; g.fill(); g.strokeStyle = '#c9cdd4'; g.lineWidth = .8; g.stroke();
        if (get('grid')) { for (const [v] of marks[i]) line(spot(v, -.5), spot(v, .5), '#d3d7de', .8); for (const [v] of marks[j]) line(spot(-.5, v), spot(.5, v), '#d3d7de', .8); }
      }
      const middle = at([0, 0, 0]);
      const edges = [[0, [0, -back[1], back[2]]], [1, [-back[0], 0, back[2]]], [2, [[-back[0], back[1], 0], [back[0], -back[1], 0]].sort((p, q) => at(q)[0] - at(p)[0])[0]]]; // x and y in front at the bottom, z at the right
      for (const [n, base] of edges) {
        const spot = v => { const p = [...base]; p[n] = v; return p; }, [p, q] = [at(spot(-.5)), at(spot(.5))], long = Math.hypot(q[0] - p[0], q[1] - p[1]); line(spot(-.5), spot(.5), '#222', 1.1); if (long < 45) continue;
        const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; let away = [-(q[1] - p[1]) / long, (q[0] - p[0]) / long]; if (away[0] * (mid[0] - middle[0]) + away[1] * (mid[1] - middle[1]) < 0) away = away.map(v => -v);
        g.font = `13px ${FONT}`; const room = Math.max(1, Math.ceil(marks[n].length * 30 * (n === 2 ? .5 : 1) / long)); let wide = 0;
        marks[n].forEach(([v, text], i) => { const [x, y] = at(spot(v)); path([[x, y], [x + away[0] * 4, y + away[1] * 4]]); g.strokeStyle = '#222'; g.lineWidth = 1; g.stroke(); if (i % room) return; const w = g.measureText(text).width; wide = Math.max(wide, w); labels.push([text, x + away[0] * (9 + w / 2), y + away[1] * 14, '13px']); });
        const text = plainMath(get('xyz'[n] + 'label')); if (text) { g.font = `italic 16px ${FONT}`; const half = g.measureText(text).width / 2; labels.push([text, Math.max(half + 3, Math.min(W - half - 3, mid[0] + away[0] * (18 + wide + half))), Math.min(H - 9, mid[1] + away[1] * 34), 'italic 16px']); } // beside the numbers, and never outside the picture
      }
    }
    const list = parts.map(p => { const s = p.q.map(at); let d = 0; for (const q of s) d += q[2]; return [d / s.length + (p.fill && !p.r ? 0 : reach * .004), p, s]; }).sort((a, b) => a[0] - b[0]);
    for (const [, p, s] of list) {
      if (p.r) { g.beginPath(); g.arc(s[0][0], s[0][1], p.r * 1.25, 0, 7); g.fillStyle = p.fill; g.fill(); continue; }
      if (p.dash) continue; path(s, !!p.fill);
      if (p.fill) { g.fillStyle = p.fill; g.fill(); if (p.fill.length < 9 || p.fill.endsWith('ff')) { g.strokeStyle = p.fill; g.lineWidth = .7; g.stroke(); } } // no gaps between the faces
      if (p.edge && p.w) { g.strokeStyle = p.edge; g.lineWidth = p.w * 1.25; g.stroke(); }
    }
    if (style === 'boxed') for (let n = 0; n < 3; n++) { const [i, j] = [0, 1, 2].filter(m => m !== n); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1]]) { const p = [0, 0, 0], q = [0, 0, 0]; p[n] = -.5; q[n] = .5; p[i] = q[i] = back[i] * a; p[j] = q[j] = back[j] * b; line(p, q, '#2229', 1); } }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#222'; for (const [t, x, y, f] of labels) { g.font = `${f} ${FONT}`; g.fillText(t, x, y); }
    g.textAlign = 'left'; g.font = `14px ${FONT}`; for (const t of scene.texts) { const q = t.p.map((v, n) => (v - now[n][0]) / spans[n] - .5); if (q.some(v => Math.abs(v) > .55)) continue; const [x, y] = at(q); g.fillStyle = t.c; g.fillText(t.t, x, y); }
    scene.legend.forEach(([t, c], i) => { g.fillStyle = c; g.fillRect(14, 16 + i * 20, 18, 4); g.fillStyle = '#222'; g.fillText(t, 38, 18 + i * 20); });
    // An animation says which frame it is, after your own title
    const own = look().title, title = [own ?? (scene.title ? '' : first().title), scene.title].filter(Boolean).map(plainMath).join('   '); if (title) { g.textAlign = 'center'; g.fillStyle = '#222'; g.font = `17px ${FONT}`; g.fillText(title, W / 2, 16); }
  }
  const draw = () => { due ||= requestAnimationFrame(paint); };
  const changed = () => { draw(); clearTimeout(timer); timer = setTimeout(() => { if (item.type === 'image') item.data = canvas.toDataURL('image/png').split(',')[1]; api.changed(item); }, 300); }; // what is copied, saved and exported is what you see
  const ask = drawer(item, api, async () => { scene = item.scene || scene; paint(); if (item.scene) item.data = canvas.toDataURL('image/png').split(',')[1]; });
  const zoom = by => { look().zoom = Math.min(40, Math.max(.2, (look().zoom || 1) * by)); changed(); }, reset = () => { const had = look().x || look().y; for (const n of ['azim', 'elev', 'zoom', 'move', 'x', 'y', 'z']) delete look()[n]; changed(); if (had && first().live) ask(); };
  box.append(el('div', { className: 'tools' }, tool(PLUS, 'Zoom in', () => zoom(1.25)), tool(MINUS, 'Zoom out', () => zoom(.8)), tool(HOME, 'Back to the first view (double-click the plot)', reset)));
  const resize = (w, h, done = true) => { (item.plot.look ??= {}).size = [w, h]; fit(); paint(); if (done) changed(); }, usual = () => { delete (item.plot.look ??= {}).size; fit(); paint(); changed(); };
  handles(box, canvas, resize, usual);
  canvas.addEventListener('dblclick', reset);
  box.addEventListener('wheel', e => { if (!(e.ctrlKey || e.metaKey || api.picked())) return; e.preventDefault(); zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 20 : 1))) * (e.ctrlKey ? .012 : .003))); }, { passive: false });
  canvas.addEventListener('pointerdown', e => {
    if (e.button && e.button !== 2) return; const slide = e.shiftKey || e.button === 2, from = [e.clientX, e.clientY, get('azim'), get('elev'), ...(look().move || [0, 0])], r = W / canvas.getBoundingClientRect().width; let moved = false;
    const step = m => {
      const dx = m.clientX - from[0], dy = m.clientY - from[1]; if (!moved && Math.hypot(dx, dy) < 3) return; if (!moved) { moved = true; canvas.setPointerCapture(e.pointerId); box.classList.add('moving'); }
      if (slide) look().move = [from[4] + dx * r, from[5] + dy * r]; else { look().azim = ((from[2] - dx * .5 + 180) % 360 + 360) % 360 - 180; look().elev = Math.max(-90, Math.min(90, from[3] + dy * .5)); } changed();
    };
    const up = () => { for (const [t, f] of [['pointermove', step], ['pointerup', up], ['pointercancel', up]]) canvas.removeEventListener(t, f); box.classList.remove('moving'); if (moved) { swallowClick(box); } };
    for (const [t, f] of [['pointermove', step], ['pointerup', up], ['pointercancel', up]]) canvas.addEventListener(t, f);
  });
  canvas.addEventListener('contextmenu', e => { if (look().move) e.preventDefault(); });
  paint(); document.fonts?.ready.then(draw);
  box.control = { resize, usual, size: () => [canvas.offsetWidth, canvas.offsetHeight], zoom, reset, ask: () => { changed(); if (first().live) ask(); }, draw: changed, show: s => { scene = s; paint(); } }; return box;
}
