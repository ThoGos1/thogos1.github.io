/*
    The alignment on the screen, drawn on a canvas. Only the visible part is drawn, so large files stay fast.

    view.doc is { kind, seqs: [{ id, name, desc, seq }] }.
    What the user does is passed on through "on": change(), select(), edit(action, detail), rename(row), hover(text)
*/

import { colorer, inkOn, asInk } from "./palettes.js";
import { codon } from "./formats.js";

const RULER = 20, BARS = 26;
export const NORMAL_ZOOM = 14; // letter size in pixels

export class AlignmentView {
    doc = { kind: "protein", seqs: [] };
    zoom = NORMAL_ZOOM; namesWidth = 170; palette = { protein: "classic", dna: "classic" }; custom = { protein: {}, dna: {} };
    filled = true; asProtein = false; table = 1;
    picked = new Set();      // ids of the selected sequences
    block = null;            // selected rectangle: { r0, c0, r1, c1 }; r0, c0 is where it started
    found = []; foundAt = -1;

    constructor(box, on) {
        this.on = on;
        this.box = box;
        box.innerHTML = '<div class="sizer"></div><canvas tabindex="0" role="application" aria-label="Alignment. Arrow keys move the cursor, Space adds a gap, Backspace removes one."></canvas>';
        [this.sizer, this.canvas] = box.children;
        this.pen = this.canvas.getContext("2d", { alpha: false });
        new ResizeObserver(() => this.draw()).observe(box);
        box.addEventListener("scroll", () => this.draw());
        this.mouse();
        this.keys();
    }

    get cw() { return Math.max(1, this.zoom * .78); }
    get rh() { return Math.max(3, Math.round(this.zoom * 1.36)); }
    get top() { return RULER + BARS + Math.max(this.rh, 14) + 4; }
    get length() { return this.columns ??= this.doc.seqs.reduce((m, s) => Math.max(m, s.seq.length), 0); }
    get shownKind() { return this.asProtein && this.doc.kind === "dna" ? "protein" : this.doc.kind; }

    /** Call this when the sequences changed */
    update() {
        this.columns = undefined; this.profiles = new Map(); this.aaProfiles = new Map();
        const n = this.doc.seqs.length, ids = new Set(this.doc.seqs.map(s => s.id));
        this.picked = new Set([...this.picked].filter(i => ids.has(i)));
        if (this.block && (Math.max(this.block.r0, this.block.r1) >= n || Math.max(this.block.c0, this.block.c1) > this.length)) this.block = null;
        this.restyle();
    }
    restyle() {
        const reference = this.doc.seqs[0] ? (this.shownKind === this.doc.kind ? this.doc.seqs[0].seq : [...Array(Math.ceil(this.length / 3)).keys()].map(i => this.residue(0, i)).join("")) : "";
        this.color = colorer(this.shownKind, this.palette[this.shownKind], c => this.profile(c), reference, this.custom[this.shownKind]);
        this.draw();
    }
    residue(row, column) { // in the shown alphabet
        const s = this.doc.seqs[row].seq;
        return this.shownKind === this.doc.kind ? s[column] || "" : codon(s.slice(column * 3, column * 3 + 3).padEnd(3, "-"), this.table);
    }
    profile(column) {
        const cache = this.profiles;
        const key = this.shownKind === this.doc.kind ? column : -1 - column;
        if (cache.has(key)) return cache.get(key);
        const count = {}, total = this.doc.seqs.length;
        for (let r = 0; r < total; r++) { const c = this.residue(r, column) || "-"; count[c] = (count[c] || 0) + 1; }
        let top = "", most = 0, spread = 0;
        for (const c in count) if (c !== "-") { if (count[c] > most) { most = count[c]; top = c; } }
        const letters = total - (count["-"] || 0);
        for (const c in count) if (c !== "-") { const p = count[c] / letters; spread -= p * Math.log(p); }
        const p = { count, total, top, conserved: letters && total > 1 ? Math.max(0, 1 - spread / Math.log(Math.min(this.shownKind === "dna" ? 4 : 20, Math.max(2, letters)))) * letters / total : 0 };
        if (cache.size > 200000) cache.clear();
        cache.set(key, p);
        return p;
    }

    draw() { this.waiting ||= requestAnimationFrame(() => { this.waiting = 0; this.paint(); }); }

    paint() {
        const { box, canvas, pen: g, doc, cw, rh, top, namesWidth: nw } = this, W = box.clientWidth, H = box.clientHeight, dpr = devicePixelRatio || 1;
        if (!W || !H) return;
        if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); canvas.style.width = W + "px"; canvas.style.height = H + "px"; }
        this.sizer.style.width = nw + this.length * cw + 40 + "px";
        this.sizer.style.height = top + doc.seqs.length * rh + 24 + "px";
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
        if (!doc.seqs.length) return;

        const sx = box.scrollLeft, sy = box.scrollTop, step = this.shownKind === doc.kind ? 1 : 3;
        const c0 = Math.floor(sx / cw / step), c1 = Math.min(Math.ceil(this.length / step), Math.ceil((sx + W - nw) / cw / step)), r0 = Math.floor(sy / rh), r1 = Math.min(doc.seqs.length, Math.ceil((sy + H - top) / rh));
        const X = c => nw + c * cw * step - sx, Y = r => top + r * rh - sy, w = cw * step, letters = this.zoom >= 8;
        const font = `${this.filled ? "" : "600 "}${this.zoom}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;

        g.save(); g.beginPath(); g.rect(nw, top, W - nw, H - top); g.clip();
        g.font = font; g.textAlign = "center"; g.textBaseline = "middle";
        for (let r = r0; r < r1; r++) {
            const y = Y(r), text = [];
            let run = null, from = 0;
            for (let c = c0; c <= c1; c++) {
                const ch = c < c1 ? this.residue(r, c) : "", color = ch && ch !== "-" ? this.color(ch, c, r) : null;
                if (color !== run && (this.filled || !letters)) { if (run) { g.fillStyle = run; g.fillRect(X(from), y, X(c) - X(from) + .3, rh + .3); } run = color; from = c; }
                if (ch && letters) text.push(ch, c, color);
            }
            for (let i = 0; i < text.length; i += 3) {
                const ch = text[i];
                g.fillStyle = ch === "-" ? "#a7b0b5" : this.filled ? inkOn(text[i + 2]) : asInk(text[i + 2]);
                g.fillText(ch, X(text[i + 1]) + w / 2, y + rh / 2 + .5);
            }
        }
        for (const [i, f] of this.found.entries()) if (f.row >= r0 && f.row < r1) { // search results
            g.strokeStyle = "#10171b"; g.lineWidth = i === this.foundAt ? 3 : 1.5;
            g.strokeRect(nw + f.from * cw - sx + .5, Y(f.row) + 1, (f.to - f.from) * cw - 1, rh - 2);
        }
        const b = this.area();
        if (b) {
            const x = nw + b.c0 * cw - sx, width = (b.c1 - b.c0 + 1) * cw, y = Y(b.r0), height = (b.r1 - b.r0 + 1) * rh;
            if (b.c0 === b.c1 && b.r0 === b.r1) { g.strokeStyle = "#0b4f63"; g.lineWidth = 2; g.strokeRect(x, y, Math.max(3, width), height); }
            else { g.fillStyle = "rgb(11 79 99 / .16)"; g.fillRect(x, y, width, height); g.strokeStyle = "#0b4f63"; g.lineWidth = 2; g.strokeRect(x, y, width, height); }
        }
        g.restore();

        // Ruler, conservation and the most common residue
        g.save(); g.beginPath(); g.rect(nw, 0, W - nw, top); g.clip();
        g.textBaseline = "middle"; g.font = "11px -apple-system, Segoe UI, sans-serif"; g.fillStyle = "#5d6a71"; g.textAlign = "center";
        const per = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 50000, 100000].find(n => n * w > 52) || 1e6;
        for (let n = Math.max(per, Math.ceil(c0 / per) * per); n <= c1 + per; n += per) { const x = X(n - 1) + w / 2; g.fillText(n.toLocaleString("en"), x, 8); g.fillRect(x - .5, 15, 1, 4); }
        const every = Math.max(1, Math.ceil(1 / w)), base = RULER + BARS;
        if (doc.seqs.length > 1) for (let c = c0 - c0 % every; c < c1; c += every) {
            const p = this.profile(c), h = Math.round(p.conserved * (BARS - 3));
            g.fillStyle = p.conserved > .8 ? "#0b6e88" : p.conserved > .5 ? "#5aa3b6" : "#b9d5dd";
            g.fillRect(X(c), base - h, Math.max(1, w * every - (w > 4 ? 1 : 0)), h);
        }
        if (letters && doc.seqs.length > 1) {
            g.font = font.replace("600 ", "");
            for (let c = c0; c < c1; c++) { const p = this.profile(c), part = p.count[p.top] / p.total; g.fillStyle = part > .5 ? "#1b2226" : "#98a2a8"; g.fillText(part > .5 ? p.top : p.top ? p.top.toLowerCase() : "-", X(c) + w / 2, base + Math.max(rh, 14) / 2 + 1); }
        }
        g.restore();

        // Names
        g.fillStyle = "#f5f7f8"; g.fillRect(0, 0, nw, H);
        g.save(); g.beginPath(); g.rect(0, top, nw - 6, H - top); g.clip();
        const size = Math.min(13, Math.max(3, rh - 4));
        g.font = `${size}px -apple-system, "Segoe UI", sans-serif`; g.textAlign = "left"; g.textBaseline = "middle";
        for (let r = r0; r < r1; r++) {
            const s = doc.seqs[r], on = this.picked.has(s.id);
            if (on) { g.fillStyle = "#0b4f63"; g.fillRect(0, Y(r), nw, rh); }
            if (rh < 7) continue;
            g.fillStyle = on ? "#fff" : "#1b2226";
            let t = s.name;
            if (g.measureText(t).width > nw - 22) { while (t.length > 1 && g.measureText(t + "…").width > nw - 22) t = t.slice(0, -1); t += "…"; }
            g.fillText(t, 12, Y(r) + rh / 2 + .5);
        }
        if (this.dropAt !== undefined) { g.fillStyle = "#d4552b"; g.fillRect(0, Y(this.dropAt) - 1.5, nw, 3); }
        g.restore();
        g.fillStyle = "#5d6a71"; g.font = "11px -apple-system, Segoe UI, sans-serif"; g.textAlign = "right"; g.textBaseline = "middle";
        if (doc.seqs.length > 1) { g.fillText("Conservation", nw - 10, RULER + BARS / 2 + 2); if (letters) g.fillText("Consensus", nw - 10, base + Math.max(rh, 14) / 2 + 1); }
        g.fillStyle = "#d5dce0"; g.fillRect(nw - 1, 0, 1, H); g.fillRect(0, top - 1, W, 1);
    }

    /** The selected rectangle with its corners in order */
    area() {
        const b = this.block, n = this.shownKind === this.doc.kind ? 1 : 3;
        return b && { r0: Math.min(b.r0, b.r1), r1: Math.max(b.r0, b.r1), c0: Math.floor(Math.min(b.c0, b.c1) / n) * n, c1: Math.floor(Math.max(b.c0, b.c1) / n) * n + n - 1 };
    }
    at(e) {
        const q = this.canvas.getBoundingClientRect(), x = e.clientX - q.left, y = e.clientY - q.top;
        return { x, y, names: x < this.namesWidth, edge: Math.abs(x - this.namesWidth) < 5, head: y < this.top, row: Math.floor((y - this.top + this.box.scrollTop) / this.rh), column: Math.floor((x - this.namesWidth + this.box.scrollLeft) / this.cw) };
    }
    show(row, column) {
        const { box, cw, rh, top, namesWidth: nw } = this, x = column * cw, y = row * rh, w = box.clientWidth - nw, h = box.clientHeight - top;
        if (x < box.scrollLeft) box.scrollLeft = x - 4 * cw; else if (x + 2 * cw > box.scrollLeft + w) box.scrollLeft = x - w + 6 * cw;
        if (y < box.scrollTop) box.scrollTop = y; else if (y + rh > box.scrollTop + h) box.scrollTop = y + rh - h;
        this.draw();
    }

    mouse() {
        const c = this.canvas, limit = (v, n) => Math.max(0, Math.min(n - 1, v));
        let drag = null;
        c.addEventListener("pointerdown", e => {
            if (e.button || !this.doc.seqs.length) return;
            const p = this.at(e), n = this.doc.seqs.length;
            c.focus({ preventScroll: true });
            c.setPointerCapture(e.pointerId);
            if (p.edge) { drag = { what: "edge" }; return; }
            if (p.names) {
                if (p.head || p.row >= n) { this.picked.clear(); this.on.select(); this.draw(); return; }
                const id = this.doc.seqs[p.row].id;
                if (e.shiftKey && this.anchor !== undefined) { const [a, b] = [this.anchor, p.row].sort((x, y) => x - y); this.picked = new Set(this.doc.seqs.slice(a, b + 1).map(s => s.id)); }
                else if (e.metaKey || e.ctrlKey) { this.picked.has(id) ? this.picked.delete(id) : this.picked.add(id); this.anchor = p.row; }
                else { if (!this.picked.has(id)) this.picked = new Set([id]); this.anchor = p.row; drag = { what: "names", y: p.y, id }; }
                this.block = null;
            } else {
                const row = limit(p.row, n), column = limit(p.column, this.length);
                if (p.head) { this.block = { r0: 0, r1: n - 1, c0: column, c1: column }; drag = { what: "columns" }; }
                else { if (e.shiftKey && this.block) { this.block.r1 = row; this.block.c1 = column; } else this.block = { r0: row, c0: column, r1: row, c1: column }; drag = { what: "block" }; }
                this.picked.clear();
            }
            this.on.select(); this.draw();
        });
        c.addEventListener("pointermove", e => {
            const p = this.at(e), n = this.doc.seqs.length;
            if (!drag) {
                c.style.cursor = p.edge ? "col-resize" : p.names ? "default" : "cell";
                const s = !p.head && this.doc.seqs[p.row];
                this.on.hover(s && p.names ? `${s.name}${s.desc ? ": " + s.desc : ""}` : s && p.column >= 0 && p.column < this.length ? this.describe(p.row, p.column) : "");
                c.title = s && p.names ? s.name : "";
                return;
            }
            if (drag.what === "edge") { this.namesWidth = Math.max(60, Math.min(this.box.clientWidth * .7, p.x)); this.draw(); return; }
            if (drag.what === "names") {
                if (Math.abs(p.y - drag.y) > 5 || this.dropAt !== undefined) { this.dropAt = Math.max(0, Math.min(n, Math.round((p.y - this.top + this.box.scrollTop) / this.rh))); this.draw(); }
                return;
            }
            const column = limit(p.column, this.length), row = limit(p.row, n);
            this.block.c1 = column;
            if (drag.what === "block") this.block.r1 = row;
            this.show(row, column); this.on.select();
        });
        const end = () => {
            if (drag?.what === "names") {
                if (this.dropAt !== undefined) { const to = this.dropAt; this.dropAt = undefined; this.on.edit("move", to); }
                else if (this.picked.size > 1 && !drag.kept) { this.picked = new Set([drag.id]); this.on.select(); }
                this.draw();
            }
            if (drag?.what === "edge") this.on.change();
            drag = null;
        };
        c.addEventListener("pointerup", end);
        c.addEventListener("pointercancel", () => { this.dropAt = undefined; drag = null; this.draw(); });
        c.addEventListener("dblclick", e => { const p = this.at(e); if (p.names && !p.head && this.doc.seqs[p.row]) this.on.rename(p.row); });
    }

    describe(row, column) {
        const s = this.doc.seqs[row], before = s.seq.slice(0, column + 1).replace(/-/g, "").length, c = s.seq[column] || "";
        return `${s.name}, ${c === "-" || !c ? "gap" : c + before}, column ${column + 1}`;
    }

    keys() {
        this.canvas.addEventListener("keydown", e => {
            const b = this.block, n = this.doc.seqs.length;
            if (e.metaKey || e.ctrlKey || e.altKey || !n) return;
            const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0], Home: [0, -1e9], End: [0, 1e9] }[e.key];
            if (step) {
                e.preventDefault();
                if (!b) this.block = { r0: 0, c0: 0, r1: 0, c1: 0 };
                else {
                    const unit = this.shownKind === this.doc.kind ? 1 : 3, r = Math.max(0, Math.min(n - 1, b.r1 + step[0])), c = Math.max(0, Math.min(this.length - 1, b.c1 + step[1] * unit));
                    this.block = e.shiftKey ? { ...b, r1: r, c1: c } : { r0: r, c0: c, r1: r, c1: c };
                }
                this.picked.clear(); this.show(this.block.r1, this.block.c1); this.on.select();
            } else if (e.key === " " || e.key === "-") { e.preventDefault(); this.on.edit("gap"); }
            else if (e.key === "Backspace") { e.preventDefault(); this.on.edit("ungap"); }
            else if (e.key === "Delete") { e.preventDefault(); this.on.edit(this.picked.size ? "remove" : "ungap"); }
            else if (e.key === "Escape") { this.block = null; this.picked.clear(); this.on.select(); this.draw(); }
        });
    }

    /** The alignment as an SVG picture, in lines of a fixed number of columns */
    picture({ per, from, to, rows, consensus }) {
        const step = this.shownKind === this.doc.kind ? 1 : 3, size = 12, cw = 9.6, rh = 16, esc = s => s.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
        const g = this.pen; g.font = `${size}px Helvetica, Arial, sans-serif`;
        const nw = Math.max(consensus ? g.measureText("Consensus").width : 0, ...rows.map(r => g.measureText(this.doc.seqs[r].name).width)) + 14, first = Math.floor(from / step), last = Math.ceil(to / step);
        let y = 10, rects = "", text = "", names = "";
        for (let a = first; a < last; a += per) {
            const b = Math.min(last, a + per);
            for (let c = a; c < b; c++) if ((c + 1) % 10 === 0) names += `<text x="${(nw + (c - a + .5) * cw).toFixed(1)}" y="${y + 9}" text-anchor="middle" font-size="9" fill="#5d6a71">${c + 1}</text>`;
            y += 13;
            for (const r of rows) {
                names += `<text x="0" y="${y + 12}">${esc(this.doc.seqs[r].name)}</text>`;
                for (let c = a; c < b; c++) {
                    const ch = this.residue(r, c) || "-", color = ch === "-" ? null : this.color(ch, c, r), x = (nw + (c - a) * cw).toFixed(1);
                    if (color && this.filled) rects += `<rect x="${x}" y="${y}" width="${cw + .1}" height="${rh + .1}" fill="${color}"/>`;
                    text += `<text x="${(+x + cw / 2).toFixed(1)}" y="${y + 12}" fill="${ch === "-" ? "#98a2a8" : this.filled ? inkOn(color) : asInk(color)}">${esc(ch)}</text>`;
                }
                y += rh;
            }
            if (consensus && rows.length > 1) {
                names += `<text x="0" y="${y + 14}" fill="#5d6a71">Consensus</text>`;
                for (let c = a; c < b; c++) { const p = this.profile(c), part = p.count[p.top] / p.total; text += `<text x="${(nw + (c - a + .5) * cw).toFixed(1)}" y="${y + 14}" fill="#5d6a71">${part === 1 ? p.top : part > .5 ? p.top.toLowerCase() : "."}</text>`; }
                y += rh;
            }
            y += 14;
        }
        const width = Math.ceil(nw + Math.min(per, last - first) * cw + 4);
        return { width, height: y, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${y}" viewBox="0 0 ${width} ${y}"><rect width="100%" height="100%" fill="#fff"/><g shape-rendering="crispEdges">${rects}</g><g font-family="Menlo, Consolas, monospace" font-size="${size}" text-anchor="middle">${text}</g><g font-family="Helvetica, Arial, sans-serif" font-size="${size}" fill="#1b2226">${names}</g></svg>` };
    }
}
