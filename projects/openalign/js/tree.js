/*
    Trees: reading and writing Newick, rooting, and drawing without overlaps.

    A node is { name, len, support, children, color, folded }.
    len, support and color belong to the branch above the node, so they follow it when the root moves.

    How overlaps are avoided:
      - rectangular: every name has its own row, at least as high as the letters
      - circular: names sit on a circle that is made large enough for all of them
      - unrooted: a name with no room beside its tip moves out, with a thin line to the tip
      - support values are only printed where nothing else is; the others become a dot with a tooltip
*/

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const r1 = x => Math.round(x * 10) / 10;

export function parseNewick(text) {
    const s = text.trim();
    let i = 0;
    const space = () => { for (;;) { while (/\s/.test(s[i] || "")) i++; if (s[i] !== "[") return; const e = s.indexOf("]", i); i = e < 0 ? s.length : e + 1; } };
    const word = () => {
        space();
        if (s[i] === "'" || s[i] === '"') {
            const q = s[i++]; let out = "";
            while (i < s.length) { if (s[i] === q) { if (s[i + 1] !== q) break; i++; } out += s[i++]; }
            i++; return out;
        }
        const from = i;
        while (i < s.length && !/[\s(),:;[\]]/.test(s[i])) i++;
        return s.slice(from, i);
    };
    const node = () => {
        const n = { name: "", len: null, support: null, children: [] };
        space();
        if (s[i] === "(") {
            do { i++; n.children.push(node()); space(); } while (s[i] === ",");
            if (s[i] !== ")") throw new Error("the tree has a bracket that is not closed");
            i++;
        }
        const w = word();
        if (n.children.length && w !== "" && !isNaN(w)) n.support = +w; else n.name = w;
        space();
        if (s[i] === ":") { i++; const l = parseFloat(word()); n.len = Number.isFinite(l) ? l : null; }
        space();
        return n;
    };
    const root = node();
    if (!root.children.length) throw new Error("this is not a tree");
    // FastTree and MrBayes write support as 0 to 1: show it as percent
    const all = nodes(root).filter(n => n.support !== null);
    if (all.length && all.every(n => n.support <= 1) && all.some(n => n.support > 0)) for (const n of all) n.support = Math.round(n.support * 100);
    return root;
}

export function toNewick(root) {
    const quote = s => /[\s(),:;[\]']/.test(s) ? `'${s.replace(/'/g, "''")}'` : s;
    const write = n => (n.children.length ? `(${n.children.map(write).join(",")})` : "") + (n.children.length && n.support !== null ? n.support : quote(n.name)) + (n.len !== null && n !== root ? ":" + +n.len.toFixed(6) : "");
    return write(root) + ";";
}

export function nodes(root) { const out = []; const stack = [root]; while (stack.length) { const n = stack.pop(); out.push(n); stack.push(...[...n.children].reverse()); } return out; }
export const leaves = n => nodes(n).filter(x => !x.children.length);
const parentMap = root => new Map(nodes(root).flatMap(n => n.children.map(c => [c, n])));

/* ---------- Changing the tree ---------- */

/** Puts the root on the branch above this node: a part of the way up (0 to 1), or in the middle if part is left out */
export function rerootAt(root, target, part) {
    if (target === root) return root;
    const up = parentMap(root), path = [target];
    while (path.at(-1) !== root) path.push(up.get(path.at(-1)));
    const last = path.length - 1, branch = path.map(n => ({ len: n.len, support: n.support, color: n.color }));

    // Everything on the way to the old root is turned around
    for (let i = 1; i <= last; i++) path[i].children = path[i].children.filter(c => c !== path[i - 1]);
    for (let i = 1; i < last; i++) { path[i].children.push(path[i + 1]); Object.assign(path[i + 1], branch[i]); }
    const fresh = { name: "", len: null, support: null, children: [target, path[1]] }, whole = target.len, at = part ?? .5;
    Object.assign(path[1], branch[0]);
    if (whole !== null) { target.len = whole * at; path[1].len = whole * (1 - at); }

    // An old root with only one branch left is just a point on a line: join the two halves
    if (root.children.length === 1) {
        const [only] = root.children, holder = last === 1 ? fresh : path[last - 1];
        if (only.len !== null || root.len !== null) only.len = (only.len || 0) + (root.len || 0);
        only.support ??= root.support;
        only.color ??= root.color;
        holder.children[holder.children.indexOf(root)] = only;
        if (last === 1 && part === undefined && only.len !== null) target.len = only.len = (target.len + only.len) / 2;
    }
    return fresh;
}

export function midpoint(root) {
    const up = parentMap(root), depth = new Map([[root, 0]]);
    const all = nodes(root);
    for (const n of all) for (const c of n.children) depth.set(c, depth.get(n) + (c.len ?? 1));
    // The longest way between two leaves, found from the bottom up
    const deep = new Map();
    let best = { d: -1 };
    for (const n of [...all].reverse()) {
        if (!n.children.length) { deep.set(n, n); continue; }
        const tips = n.children.map(c => deep.get(c)).sort((a, b) => depth.get(b) - depth.get(a));
        deep.set(n, tips[0]);
        if (tips[1]) { const d = depth.get(tips[0]) + depth.get(tips[1]) - 2 * depth.get(n); if (d > best.d) best = { d, tip: tips[0] }; }
    }
    if (best.d <= 0) return root;
    let n = best.tip, left = best.d / 2;
    while (up.get(n) && left > (n.len ?? 1)) { left -= n.len ?? 1; n = up.get(n); }
    return n === root ? root : rerootAt(root, n, n.len ? left / n.len : .5);
}

export function ladderize(root) {
    const size = n => n.children.length ? n.children.reduce((s, c) => s + size(c), 0) : 1;
    for (const n of nodes(root)) n.children.sort((a, b) => size(a) - size(b));
}


/* ---------- Drawing ---------- */

const pen = document.createElement("canvas").getContext("2d");

/**
 * Draws the tree and returns { svg, width, height, hidden }.
 *   o.layout    "rect", "circle" or "unrooted"
 *   o.lengths   true: branch lengths, false: all tips in line
 *   o.font, o.space, o.size, o.align, o.support ("numbers", "dots", "none"), o.minimum, o.italic
 *   o.selected  Set of leaf names
 */
export function drawTree(root, o) {
    const all = nodes(root), id = new Map(all.map((n, i) => [n, i])), up = parentMap(root);
    const seen = [];   // nodes that are drawn: nothing inside a folded clade
    (function walk(n) { seen.push(n); if (!n.folded) n.children.forEach(walk); })(root);
    const tips = seen.filter(n => !n.children.length || n.folded);
    const label = n => n.folded ? `${n.name || leaves(n)[0].name} + ${leaves(n).length - 1} more` : n.name || "?";
    const face = `${o.italic ? "italic " : ""}${o.font}px Helvetica, Arial, sans-serif`;
    pen.font = face;
    const wide = new Map(tips.map(n => [n, pen.measureText(label(n)).width])), longest = Math.max(...wide.values());
    const color = n => { for (let x = n; x; x = up.get(x)) if (x.color) return x.color; return "#1b2226"; };

    const known = o.lengths && all.some(n => n.len);
    const depth = new Map([[root, 0]]);
    if (known) for (const n of seen) { if (!n.folded) for (const c of n.children) depth.set(c, depth.get(n) + Math.max(0, c.len || 0)); }
    else { // cladogram: tips in line, nodes by the number of levels below them
        const level = n => n.folded || !n.children.length ? 0 : 1 + Math.max(...n.children.map(level)), h = level(root) || 1;
        for (const n of seen) depth.set(n, (h - level(n)) / h);
    }
    const far = Math.max(...tips.map(n => depth.get(n))) || 1;
    const row = Math.max(o.space, o.font * 1.25);
    const out = { lines: [], leads: [], names: [], hits: [] };
    const solid = [];  // rectangles that support values must keep away from
    const places = []; // [node, candidate positions for its support value]
    const line = (n, d) => out.lines.push(`<path d="${d}" stroke="${color(n)}"/>`);
    const hit = (n, x, y) => out.hits.push(`<circle class="node" data-node="${id.get(n)}" cx="${r1(x)}" cy="${r1(y)}" r="6"><title>${n.support !== null && n !== root ? `Support ${n.support}. ` : ""}Click for options</title></circle>`);
    const name = (n, x, y, turn, end) => out.names.push(`<text class="tip${n.children.length ? "" : o.selected?.has(n.name) ? " on" : ""}" data-node="${id.get(n)}" x="${r1(x)}" y="${r1(y)}"${turn === undefined ? "" : ` transform="rotate(${r1(turn)} ${r1(x)} ${r1(y)})"`}${end ? ' text-anchor="end"' : ""} dy=".34em" fill="${color(n)}">${esc(label(n))}</text>`);
    const small = Math.max(8, o.font * .74);
    let width, height, bar;

    if (o.layout === "rect") {
        const top = 14, x0 = 16, W = o.size, X = n => x0 + depth.get(n) / far * W, Y = new Map();
        tips.forEach((n, i) => Y.set(n, top + row * (i + .5)));
        for (const n of [...seen].reverse()) if (!Y.has(n)) Y.set(n, (Y.get(n.children[0]) + Y.get(n.children.at(-1))) / 2);
        for (const n of seen) {
            const x = X(n), y = Y.get(n), from = up.get(n) ? X(up.get(n)) : x - 8;
            line(n, `M${r1(from)} ${r1(y)}H${r1(x)}`);
            solid.push([from, y - 1, x, y + 1]);
            if (n.folded || !n.children.length) {
                let at = x;
                if (n.folded) { out.lines.push(`<path d="M${r1(x)} ${r1(y)}l16 ${r1(-row * .36)}v${r1(row * .72)}z" fill="${color(n)}" stroke="none"/>`); at += 16; }
                const lx = o.align ? x0 + W + 20 : at + 6;
                if (o.align && lx - at > 14) out.leads.push(`<path d="M${r1(at + 4)} ${r1(y)}H${r1(lx - 5)}"/>`);
                name(n, lx, y);
                solid.push([lx - 3, y - o.font / 2, lx + wide.get(n), y + o.font / 2]);
            } else {
                const a = Y.get(n.children[0]), b = Y.get(n.children.at(-1));
                line(n, `M${r1(x)} ${r1(a)}V${r1(b)}`);
                solid.push([x - 1, a, x + 1, b]);
            }
            if (n.children.length) hit(n, x, y);
            if (n.children.length && n !== root) places.push([n, (w, h) => [[x - w / 2 - 3, y - h / 2 - 1.5], [x - w / 2 - 3, y + h / 2 + 1.5], [x + w / 2 + 3, y - h / 2 - 1.5], [x + w / 2 + 3, y + h / 2 + 1.5], [x + w / 2 + 3, y]], x, y]);
        }
        width = x0 + W + 24 + (o.align ? 0 : 16) + longest + 12;
        height = top + row * tips.length + (known ? 44 : 14);
        if (known) bar = [x0, height - 26, W / far];
    } else {
        const n = tips.length, need = n * row / (2 * Math.PI) * 1.06; // the radius at which all names fit
        const P = new Map(), turn = new Map();
        let R, ring;

        if (o.layout === "circle") {
            R = Math.max(o.size / 2, need);
            ring = R + 12;
            const A = new Map(), step = (2 * Math.PI) / Math.max(n, 1) * (n > 8 ? (n - .5) / n : 1);
            tips.forEach((t, i) => A.set(t, -Math.PI / 2 + step * (i + .5)));
            for (const t of [...seen].reverse()) if (!A.has(t)) A.set(t, (A.get(t.children[0]) + A.get(t.children.at(-1))) / 2);
            const at = (r, a) => [r * Math.cos(a), r * Math.sin(a)], inner = R * .04, radius = t => inner + depth.get(t) / far * (R - inner);
            for (const t of seen) {
                const r = radius(t), a = A.get(t), p = at(r, a);
                P.set(t, p); turn.set(t, a);
                if (up.get(t)) { const q = at(radius(up.get(t)), a); line(t, `M${q.map(r1).join(" ")}L${p.map(r1).join(" ")}`); track(q, p); }
                if (t.children.length && !t.folded) {
                    const a1 = A.get(t.children[0]), a2 = A.get(t.children.at(-1));
                    line(t, `M${at(r, a1).map(r1).join(" ")}A${r1(r)} ${r1(r)} 0 ${a2 - a1 > Math.PI ? 1 : 0} 1 ${at(r, a2).map(r1).join(" ")}`);
                    for (let k = 0, m = Math.ceil((a2 - a1) * r / 6) || 1; k < m; k++) track(at(r, a1 + (a2 - a1) * k / m), at(r, a1 + (a2 - a1) * (k + 1) / m));
                }
            }
        } else {
            // Equal angle: every clade gets a wedge as wide as its number of tips, so branches never cross
            const count = new Map();
            for (const t of [...seen].reverse()) count.set(t, tips.includes(t) ? 1 : t.children.reduce((s, c) => s + count.get(c), 0));
            const len = t => known ? Math.max(0, t.len || 0) : 1;
            P.set(root, [0, 0]);
            (function place(t, from, to) {
                if (tips.includes(t)) return;
                let a = from;
                for (const c of t.children) {
                    const b = a + (to - from) * count.get(c) / count.get(t), mid = (a + b) / 2, [x, y] = P.get(t);
                    P.set(c, [x + len(c) * Math.cos(mid), y + len(c) * Math.sin(mid)]); turn.set(c, mid);
                    place(c, a, b); a = b;
                }
            })(root, -Math.PI / 2, 1.5 * Math.PI);
            const xs = [...P.values()].map(p => p[0]), ys = [...P.values()].map(p => p[1]);
            const mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
            const reach = Math.max(...[...P.values()].map(([x, y]) => Math.hypot(x - mx, y - my))) || 1;
            R = Math.max(o.size / 2, need * .6);
            const scale = R / reach;
            for (const [t, [x, y]] of P) P.set(t, [(x - mx) * scale, (y - my) * scale]);
            for (const t of seen) if (up.get(t)) { const q = P.get(up.get(t)), p = P.get(t); line(t, `M${q.map(r1).join(" ")}L${p.map(r1).join(" ")}`); track(q, p); }
            bar = known ? scale : null;
        }

        if (o.layout === "circle") tips.forEach(t => {
            const p = P.get(t), a = turn.get(t), left = Math.cos(a) < 0, end = [ring * Math.cos(a), ring * Math.sin(a)];
            if (ring - Math.hypot(...p) > 16) { out.leads.push(`<path d="M${p.map(r1).join(" ")}L${end.map(r1).join(" ")}"/>`); track(p, end); }
            name(t, (ring + 4) * Math.cos(a), (ring + 4) * Math.sin(a), a * 180 / Math.PI + (left ? 180 : 0), left);
        });
        else beside();
        for (const t of tips) if (t.folded) { const p = P.get(t); out.lines.push(`<circle cx="${r1(p[0])}" cy="${r1(p[1])}" r="4.500" fill="${color(t)}" stroke="none"/>`); }

        /* Each name goes on the line that continues its branch. That line stays inside the wedge of
           the tip, so it meets no other branch, and the wedges get wider further out. So a name that
           has no room beside its tip is moved out along the line until it has. */
        function beside() {
            const half = o.font * .6, rays = tips.map(t => { const p = P.get(t), a = turn.get(t) ?? 0; return { p, u: [Math.cos(a), Math.sin(a)] }; });
            const on = (r, d) => [r.p[0] + r.u[0] * d, r.p[1] + r.u[1] * d], endless = rays.map(r => [r.p, on(r, 20 * (R + need + 100))]);
            const branches = seen.filter(t => up.get(t)).map(t => [P.get(up.get(t)), P.get(t), t]), placed = [];
            tips.forEach((t, i) => {
                let d = 6, box;
                for (;; d = d * 1.08 + 1) {
                    box = [on(rays[i], d), on(rays[i], d + wide.get(t))];
                    if (placed.every(b => apart(box, b) > 2 * half) && endless.every((e, j) => j === i || apart(box, e) > half) && branches.every(b => b[2] === t || apart(box, b) > half)) break;
                    if (d > 15 * (R + need + 100)) break;
                }
                placed.push(box);
                if (d > 14) { const a = on(rays[i], 3), b = on(rays[i], d - 3); out.leads.push(`<path d="M${a.map(r1).join(" ")}L${b.map(r1).join(" ")}"/>`); track(a, b); }
                track(...box, half);
                const left = rays[i].u[0] < 0;
                name(t, ...box[0], turn.get(t) * 180 / Math.PI + (left ? 180 : 0), left);
            });
            const x = [...placed.flat().map(p => p[0]), 0], y = [...placed.flat().map(p => p[1]), 0], m = o.font + 12;
            out.box = [Math.min(...x) - m, Math.min(...y) - m, Math.max(...x) + m, Math.max(...y) + m];
        }

        for (const t of seen) if (t.children.length) {
            const [x, y] = P.get(t); hit(t, x, y);
            if (t !== root && !t.folded) places.push([t, (w, h) => [12, 17, 23].flatMap(d => [0, 1, 2, 3, 4, 5, 6, 7].map(k => [x + Math.cos(k * Math.PI / 4) * (d + w / 4 - 3), y + Math.sin(k * Math.PI / 4) * (d - 2)])), x, y]);
        }
        const half = (ring || 0) + 18 + longest, box = out.box || [-half, -half, half, half];
        if (known) { box[3] += 30; bar = [box[0] + 16, box[3] - 24, o.layout === "circle" ? R * .96 / far : bar]; }
        out.shift = [-box[0], -box[1]];
        width = box[2] - box[0]; height = box[3] - box[1];
    }

    function track([x1, y1], [x2, y2], h = 1) { // a sloping line as a row of small boxes
        const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 4));
        for (let i = 0; i <= n; i++) { const x = x1 + (x2 - x1) * i / n, y = y1 + (y2 - y1) * i / n; solid.push([x - h, y - h, x + h, y + h]); }
    }

    let support = "", hidden = 0;
    if (o.support !== "none") {
        const cell = 24, grid = new Map(), keysOf = b => { const k = []; for (let x = Math.floor(b[0] / cell); x <= b[2] / cell; x++) for (let y = Math.floor(b[1] / cell); y <= b[3] / cell; y++) k.push(`${x},${y}`); return k; };
        const put = b => keysOf(b).forEach(k => grid.has(k) ? grid.get(k).push(b) : grid.set(k, [b]));
        const free = b => keysOf(b).every(k => (grid.get(k) || []).every(c => b[2] <= c[0] || b[0] >= c[2] || b[3] <= c[1] || b[1] >= c[3]));
        solid.forEach(put);
        pen.font = `${small}px Helvetica, Arial, sans-serif`;
        const dot = (n, x, y) => { support += `<circle class="dot" cx="${r1(x)}" cy="${r1(y)}" r="${r1(1.6 + 2.2 * Math.min(1, n.support / 100))}"><title>Support ${n.support}</title></circle>`; };
        // The best supported first, so that they get the space
        for (const [n, around, x, y] of places.filter(p => p[0].support !== null && p[0].support >= o.minimum).sort((a, b) => b[0].support - a[0].support)) {
            if (o.support === "dots") { dot(n, x, y); continue; }
            const w = pen.measureText(n.support).width + 2, h = small * .8;
            const p = around(w, h).find(([px, py]) => free([px - w / 2, py - h / 2, px + w / 2, py + h / 2]));
            if (!p) { hidden++; dot(n, x, y); continue; }
            put([p[0] - w / 2, p[1] - h / 2, p[0] + w / 2, p[1] + h / 2]);
            support += `<text class="support" x="${r1(p[0])}" y="${r1(p[1])}" dy=".35em">${n.support}</text>`;
        }
    }

    let scale = "";
    if (bar) {
        const [x, y, per] = bar, raw = 90 / per, p = 10 ** Math.floor(Math.log10(raw)), nice = [5, 2, 1].find(k => k * p <= raw) * p;
        scale = `<g class="bar"><path d="M${r1(x)} ${r1(y)}h${r1(nice * per)}m0 -4v8M${r1(x)} ${r1(y - 4)}v8" stroke="#1b2226" fill="none"/><text x="${r1(x + nice * per / 2)}" y="${r1(y + 15)}" text-anchor="middle" font-size="11" fill="#1b2226">${+nice.toPrecision(1)}</text></g>`;
    }
    width = Math.ceil(width); height = Math.ceil(height);
    const [sx, sy] = out.shift || [0, 0];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${-sx} ${-sy} ${width} ${height}" font-family="Helvetica, Arial, sans-serif">`
        + `<g fill="none" stroke="#b3bcc1" stroke-width=".8" stroke-dasharray="1.500 2.500">${out.leads.join("")}</g>`
        + `<g fill="none" stroke-width="${o.thick || 1.5}" stroke-linecap="round" stroke-linejoin="round">${out.lines.join("")}</g>`
        + `<g fill="#5d6a71" font-size="${r1(small)}" text-anchor="middle">${support}</g>`
        + `<g font-size="${o.font}"${o.italic ? ' font-style="italic"' : ""}>${out.names.join("")}</g>${scale}<g class="nodes" fill="transparent">${out.hits.join("")}</g></svg>`;
    return { svg, width, height, hidden, nodes: all };
}

/** The shortest distance between two line pieces */
function apart([a, b], [c, d]) {
    const turn = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    if (turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0) return 0;
    const to = (p, q, r) => { const x = r[0] - q[0], y = r[1] - q[1], l = x * x + y * y, k = l ? Math.max(0, Math.min(1, ((p[0] - q[0]) * x + (p[1] - q[1]) * y) / l)) : 0; return Math.hypot(p[0] - q[0] - k * x, p[1] - q[1] - k * y); };
    return Math.min(to(a, c, d), to(b, c, d), to(c, a, b), to(d, a, b));
}
