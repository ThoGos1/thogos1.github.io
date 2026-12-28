/*
    Distance trees: neighbor joining, BioNJ and UPGMA, with bootstrap.
    Loaded by worker.js, so it cannot use import or export.

    distanceTree(seqs, options, progress) returns { newick, saturated }
      options.kind     "protein" or "dna"
      options.model    "observed", "poisson", "kimura" (protein), "jc", "k2p" (dna)
      options.method   "nj", "bionj" or "upgma"
      options.gaps     "pair": skip a gap only where the pair has one, "all": skip every column with a gap
      options.boot     number of bootstrap replicates
    The leaves are named 0, 1, 2 … in the order of seqs.
*/

const FAR = 5; // used when two sequences are too different for the model

// Kimura's formula goes to infinity near 85% different residues. Above 75% ClustalW uses this table by Dayhoff
// instead, and so does this page: PAMs for 75.0%, 75.1% ... 93.0% (from dayhoff.h in ClustalW 2.1)
const PAMS = [195, 196, 197, 198, 199, 200, 200, 201, 202, 203, 204, 205, 206, 207, 208, 209, 209, 210, 211, 212, 213, 214, 215, 216, 217, 218, 219, 220, 221, 222, 223, 224, 226, 227, 228, 229, 230, 231, 232, 233, 234, 236, 237, 238, 239, 240, 241, 243, 244, 245, 246, 248, 249, 250, 252, 253, 254, 255, 257, 258, 260, 261, 262, 264, 265, 267, 268, 270, 271, 273, 274, 276, 277, 279, 281, 282, 284, 285, 287, 289, 291, 292, 294, 296, 298, 299, 301, 303, 305, 307, 309, 311, 313, 315, 317, 319, 321, 323, 325, 328, 330, 332, 335, 337, 339, 342, 344, 347, 349, 352, 354, 357, 360, 362, 365, 368, 371, 374, 377, 380, 383, 386, 389, 393, 396, 399, 403, 407, 410, 414, 418, 422, 426, 430, 434, 438, 442, 447, 451, 456, 461, 466, 471, 476, 482, 487, 493, 498, 504, 511, 517, 524, 531, 538, 545, 553, 560, 569, 577, 586, 595, 605, 615, 626, 637, 649, 661, 675, 688, 703, 719, 736, 754, 775, 796, 819, 845, 874, 907, 945, 988];

function encode(seqs, kind) {
    const letters = kind === "dna" ? "AGCT" : "ARNDCQEGHILKMFPSTWYV"; // A and G first: a purine is 0 or 1
    return seqs.map(s => Uint8Array.from(s.toUpperCase().replace(/U/g, kind === "dna" ? "T" : "U"), c => { const i = letters.indexOf(c); return i < 0 ? 255 : i; }));
}

function toDistance(model, same, ts, tv) {
    const n = same + ts + tv, p = n ? (ts + tv) / n : 1;
    let d = p;
    if (!n) return Infinity;
    if (model === "poisson") d = -Math.log(1 - p);
    else if (model === "kimura") d = p < .75 ? -Math.log(1 - p - .2 * p * p) : p <= .93 ? PAMS[Math.round((p - .75) * 1000)] / 100 : Infinity;
    else if (model === "jc") d = -.75 * Math.log(1 - 4 / 3 * p);
    else if (model === "k2p") d = -.5 * Math.log(1 - 2 * ts / n - tv / n) - .25 * Math.log(1 - 2 * tv / n);
    return Number.isNaN(d) ? Infinity : Math.max(d, 0);
}

function distances(codes, weights, o) {
    const n = codes.length, D = Array.from({ length: n }, () => new Float64Array(n)), dna = o.kind === "dna";
    let saturated = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
        const a = codes[i], b = codes[j];
        let same = 0, ts = 0, tv = 0;
        for (let k = 0; k < a.length; k++) {
            const x = a[k], y = b[k];
            if (x === 255 || y === 255) continue;
            if (x === y) same += weights[k];
            else if (dna && x >> 1 === y >> 1) ts += weights[k];
            else tv += weights[k];
        }
        let d = toDistance(o.model, same, ts, tv);
        if (d === Infinity) { saturated++; d = o.model === "kimura" ? 10 : FAR; }
        D[i][j] = D[j][i] = d;
    }
    return { D, saturated };
}

/* Both return nested nodes: { leaf } or { children: [[node, length], ...] } */

function joinNeighbors(D, bio) {
    let nodes = D.map((_, i) => ({ leaf: i })), ids = D.map((_, i) => i);
    D = D.map(r => Float64Array.from(r));
    const V = bio ? D.map(r => Float64Array.from(r)) : null, R = Float64Array.from(D, r => r.reduce((a, b) => a + b, 0));

    while (ids.length > 3) {
        const r = ids.length;
        let best = Infinity, a = 0, b = 1;
        for (let x = 0; x < r; x++) { const i = ids[x], row = D[i]; for (let y = 0; y < x; y++) { const j = ids[y], q = (r - 2) * row[j] - R[i] - R[j]; if (q < best - 1e-12) { best = q; a = i; b = j; } } }
        const d = D[a][b], la = d / 2 + (R[a] - R[b]) / (2 * (r - 2)), lb = d - la;
        let w = .5;
        if (bio && V[a][b] > 0) {
            let sum = 0;
            for (const k of ids) if (k !== a && k !== b) sum += V[b][k] - V[a][k];
            w = Math.min(1, Math.max(0, .5 + sum / (2 * (r - 2) * V[a][b])));
        }
        nodes[a] = { children: [[nodes[a], la], [nodes[b], lb]] };
        ids = ids.filter(k => k !== b);
        R[a] = 0;
        for (const k of ids) if (k !== a) {
            const old = D[a][k] + D[b][k], now = w * (D[a][k] - la) + (1 - w) * (D[b][k] - lb);
            if (bio) V[a][k] = V[k][a] = w * V[a][k] + (1 - w) * V[b][k] - w * (1 - w) * V[a][b];
            D[a][k] = D[k][a] = now;
            R[k] += now - old;
            R[a] += now;
        }
    }
    const [i, j, k] = ids;
    if (ids.length === 2) return { children: [[nodes[i], D[i][j] / 2], [nodes[j], D[i][j] / 2]] };
    return { children: [[nodes[i], (D[i][j] + D[i][k] - D[j][k]) / 2], [nodes[j], (D[i][j] + D[j][k] - D[i][k]) / 2], [nodes[k], (D[i][k] + D[j][k] - D[i][j]) / 2]] };
}

function upgma(D) {
    D = D.map(r => Float64Array.from(r));
    const nodes = D.map((_, i) => ({ leaf: i })), size = D.map(() => 1), height = D.map(() => 0);
    let ids = D.map((_, i) => i);
    while (ids.length > 1) {
        let best = Infinity, a, b;
        for (let x = 0; x < ids.length; x++) for (let y = 0; y < x; y++) if (D[ids[x]][ids[y]] < best) { best = D[ids[x]][ids[y]]; a = ids[x]; b = ids[y]; }
        const h = best / 2;
        nodes[a] = { children: [[nodes[a], h - height[a]], [nodes[b], h - height[b]]] };
        ids = ids.filter(k => k !== b);
        for (const k of ids) if (k !== a) D[a][k] = D[k][a] = (D[a][k] * size[a] + D[b][k] * size[b]) / (size[a] + size[b]);
        size[a] += size[b]; height[a] = h;
    }
    return nodes[ids[0]];
}

/* Every branch divides the leaves in two. Each leaf gets a random number, and the XOR of
   the numbers on one side identifies the division. For UPGMA, which has a root, the side counts. */
function splits(tree, keys, rooted, visit) {
    const all = keys.reduce((x, k) => x ^ k, 0n);
    (function walk(node) {
        if (node.leaf !== undefined) return keys[node.leaf];
        let k = 0n;
        for (const [child] of node.children) k ^= walk(child);
        const id = rooted || k < (all ^ k) ? k : all ^ k;
        if (node !== tree) visit(node, id);
        return k;
    })(tree);
}

function distanceTree(seqs, o, progress) {
    let codes = encode(seqs, o.kind), L = codes[0].length;
    if (o.gaps === "all") {
        const keep = [...Array(L).keys()].filter(k => codes.every(c => c[k] !== 255));
        codes = codes.map(c => Uint8Array.from(keep, k => c[k]));
        L = keep.length;
    }
    if (!L) throw new Error("Every column has a gap. Choose “Only in the pairs that have one” for gaps.");

    const build = w => { const { D, saturated } = distances(codes, w, o); return { tree: o.method === "upgma" ? upgma(D) : joinNeighbors(D, o.method === "bionj"), saturated }; };
    const { tree, saturated } = build(new Uint16Array(L).fill(1));

    if (o.boot > 0) {
        const rooted = o.method === "upgma", bits = new BigUint64Array(crypto.getRandomValues(new Uint8Array(seqs.length * 8)).buffer), keys = [...bits], seen = new Map();
        splits(tree, keys, rooted, (node, id) => seen.set(id, 0));
        for (let b = 0; b < o.boot; b++) {
            const w = new Uint16Array(L);
            for (let k = 0; k < L; k++) w[Math.random() * L | 0]++;
            const found = new Set();
            splits(build(w).tree, keys, rooted, (node, id) => found.add(id));
            for (const id of found) if (seen.has(id)) seen.set(id, seen.get(id) + 1);
            progress((b + 1) / o.boot);
        }
        splits(tree, keys, rooted, (node, id) => { node.support = Math.round(100 * seen.get(id) / o.boot); });
    }
    const write = n => n.leaf !== undefined ? n.leaf : `(${n.children.map(([c, l]) => `${write(c)}:${Math.max(0, l).toFixed(6)}`).join(",")})${n.support ?? ""}`;
    return { newick: write(tree) + ";", saturated, sites: L };
}
