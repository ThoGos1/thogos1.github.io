/*
    The colors of the residues.

    To add a palette: copy one of the entries with "groups" and change the letters and colors.
    The order here is the order in the menu.
*/

const HYDRO = { I: 4.5, V: 4.2, L: 3.8, F: 2.8, C: 2.5, M: 1.9, A: 1.8, G: -.4, T: -.7, S: -.8, W: -.9, Y: -1.3, P: -1.6, H: -3.2, E: -3.5, Q: -3.5, D: -3.5, N: -3.5, K: -3.9, R: -4.5 };

export const PALETTES = {
    protein: {
        classic: { name: "Classic", groups: [["KR", "#f04438", "Basic"], ["AFILMVW", "#5b8def", "Hydrophobic"], ["NQST", "#4cc35a", "Polar"], ["HY", "#3fc8c8", "His, Tyr"], ["C", "#f5a3b5", "Cysteine"], ["DE", "#d65bd6", "Acidic"], ["P", "#f2e34c", "Proline"], ["G", "#f5a03c", "Glycine"]] },
        properties: { name: "Properties", groups: [["AVLIM", "#a9c8f0", "Aliphatic"], ["FWY", "#c3b1ec", "Aromatic"], ["ST", "#a6dfb4", "Hydroxyl"], ["NQ", "#c9e9a4", "Amide"], ["KR", "#f59a8f", "Positive"], ["H", "#f9c3ae", "Histidine"], ["DE", "#f08fc0", "Negative"], ["C", "#ffe066", "Cysteine"], ["G", "#f8c27d", "Glycine"], ["P", "#d9c7a8", "Proline"]] },
        clustalx: { name: "Clustal X", note: "colored where the column is conserved", groups: [["AILMFWV", "#80a0f0", "Hydrophobic"], ["KR", "#f01505", "Positive"], ["DE", "#c048c0", "Negative"], ["NQST", "#15c015", "Polar"], ["C", "#f08080", "Cysteine"], ["G", "#f09048", "Glycine"], ["P", "#c0c000", "Proline"], ["HY", "#15a4a4", "Aromatic"]] },
        zappo: { name: "Zappo", groups: [["ILVAM", "#ffafaf", "Aliphatic"], ["FWY", "#ffc800", "Aromatic"], ["KRH", "#6464ff", "Positive"], ["DE", "#ff0000", "Negative"], ["STNQ", "#00ff00", "Hydrophilic"], ["PG", "#ff00ff", "Bends"], ["C", "#ffff00", "Cysteine"]] },
        taylor: { name: "Taylor", groups: Object.entries({ A: "ccff00", V: "99ff00", I: "66ff00", L: "33ff00", M: "00ff00", F: "00ff66", Y: "00ffcc", W: "00ccff", H: "0066ff", R: "0000ff", K: "6600ff", N: "cc00ff", Q: "ff00cc", E: "ff0066", D: "ff0000", S: "ff3300", T: "ff6600", G: "ff9900", P: "ffcc00", C: "ffff00" }).map(([k, v]) => [k, "#" + v]) },
        lesk: { name: "Lesk", groups: [["GAST", "#f7a540", "Small"], ["CVILPFYMW", "#6fc36f", "Hydrophobic"], ["NQH", "#d977d9", "Polar"], ["DE", "#ee5a52", "Negative"], ["KR", "#6b8ff2", "Positive"]] },
        hydro: { name: "Hydrophobicity", note: "Kyte–Doolittle", scale: ["Hydrophilic", "Hydrophobic"], groups: Object.entries(HYDRO).map(([k, v]) => [k, v > 0 ? mix("#f7f7f5", "#e8863a", v / 4.5) : mix("#f7f7f5", "#3f86c9", -v / 4.5)]) },
        charge: { name: "Charge", groups: [["KR", "#6b8ff2", "Positive"], ["H", "#bccbf9", "Partly positive"], ["DE", "#ee6a62", "Negative"]] },
        safe: { name: "Color-blind safe", groups: [["AVLIMC", "#56b4e9", "Hydrophobic"], ["FWY", "#0072b2", "Aromatic"], ["STNQ", "#b9e3d3", "Polar"], ["KRH", "#e69f00", "Positive"], ["DE", "#d55e00", "Negative"], ["GP", "#f0e442", "Gly, Pro"]] },
        blosum: { name: "Similarity (BLOSUM62)", note: "to the most common residue in the column", legend: [["#8fa4e8", "Same as consensus"], ["#cfd8f7", "Similar"]] },
        identity: { name: "Conservation", note: "how much of the column is the same residue", legend: [["#3e7f95", "Over 80%"], ["#83b7c6", "Over 60%"], ["#cde3ea", "Over 40%"]] },
        differences: { name: "Differences from the first sequence", legend: [["#f5b942", "Different"]] },
        custom: { name: "Your own colors" },
        none: { name: "No colors", groups: [] }
    },
    dna: {
        classic: { name: "Classic", groups: [["A", "#f04438", "A"], ["C", "#4cc35a", "C"], ["G", "#f2e34c", "G"], ["TU", "#5b8def", "T, U"]] },
        bright: { name: "Standard", groups: [["A", "#8fd694", "A"], ["C", "#8db8f2", "C"], ["G", "#f9c46b", "G"], ["TU", "#f4938c", "T, U"]] },
        trace: { name: "Sequencing trace", groups: [["A", "#2fa84f", "A"], ["C", "#2f62d9", "C"], ["G", "#3a3a3a", "G"], ["TU", "#e0362c", "T, U"]] },
        purine: { name: "Purine and pyrimidine", groups: [["AGR", "#c3b1ec", "Purine"], ["CTUY", "#a6dfd0", "Pyrimidine"]] },
        strength: { name: "GC and AT", groups: [["GCS", "#f5a96b", "G, C"], ["ATUW", "#cfe0f5", "A, T, U"]] },
        safe: { name: "Color-blind safe", groups: [["A", "#009e73", "A"], ["C", "#56b4e9", "C"], ["G", "#f0e442", "G"], ["TU", "#d55e00", "T, U"]] },
        identity: { name: "Conservation", note: "how much of the column is the same base", legend: [["#3e7f95", "Over 80%"], ["#83b7c6", "Over 60%"], ["#cde3ea", "Over 40%"]] },
        differences: { name: "Differences from the first sequence", legend: [["#f5b942", "Different"]] },
        custom: { name: "Your own colors" },
        none: { name: "No colors", groups: [] }
    }
};

function mix(a, b, t) {
    const p = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), x = p(a), y = p(b);
    return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
}

const brightness = h => { const f = i => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= .04 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return .2126 * f(1) + .7152 * f(3) + .0722 * f(5); };
const inks = new Map();
/** Black or white, whichever is easier to read on this color */
export function inkOn(color) {
    if (!color) return "#1b2226";
    if (!inks.has(color)) inks.set(color, brightness(color) > .22 ? "#10171b" : "#ffffff");
    return inks.get(color);
}
const darks = new Map();
/** The color made dark enough to be used for letters on white */
export function asInk(color) {
    if (!color) return "#8b959b";
    if (!darks.has(color)) { let c = color; for (let i = 0; i < 20 && brightness(c) > .2; i++) c = mix(c, "#000000", .1); darks.set(color, c); }
    return darks.get(color);
}

const ORDER = "ARNDCQEGHILKMFPSTWYV";
const B62 = "4-1-2-2 0-1-1 0-2-1-1-1-1-2-1 1 0-3-2 0|-1 5 0-2-3 1 0-2 0-3-2 2-1-3-2-1-1-3-2-3|-2 0 6 1-3 0 0 0 1-3-3 0-2-3-2 1 0-4-2-3|-2-2 1 6-3 0 2-1-1-3-4-1-3-3-1 0-1-4-3-3|0-3-3-3 9-3-4-3-3-1-1-3-1-2-3-1-1-2-2-1|-1 1 0 0-3 5 2-2 0-3-2 1 0-3-1 0-1-2-1-2|-1 0 0 2-4 2 5-2 0-3-3 1-2-3-1 0-1-3-2-2|0-2 0-1-3-2-2 6-2-4-4-2-3-3-2 0-2-2-3-3|-2 0 1-1-3 0 0-2 8-3-3-1-2-1-2-1-2-2 2-3|-1-3-3-3-1-3-3-4-3 4 2-3 1 0-3-2-1-3-1 3|-1-2-3-4-1-2-3-4-3 2 4-2 2 0-3-2-1-2-1 1|-1 2 0-1-3 1 1-2-1-3-2 5-1-3-1 0-1-3-2-2|-1-1-2-3-1 0-2-3-2 1 2-1 5 0-2-1-1-1-1 1|-2-3-3-3-2-3-3-3-1 0 0-3 0 6-4-2-2 1 3-1|-1-2-2-1-3-1-1-2-2-3-3-1-2-4 7-1-1-4-3-2|1-1 1 0-1 0 0 0-1-2-2 0-1-2-1 4 1-3-2-2|0-1 0-1-1-1-1-2-2-1-1-1-1-2-1 1 5-2-2 0|-3-3-4-4-2-2-3-2-2-3-2-3-1 1-4-3-2 11 2-3|-2-2-2-3-2-1-2-3 2-1-1-2-1 3-3-2-2 2 7-1|0-3-3-3-1-2-2-3-3 3 1-2 1-1-2-2 0-3-1 4".split("|").map(r => r.match(/-?\d+/g).map(Number));
export const similar = (a, b) => (B62[ORDER.indexOf(a)]?.[ORDER.indexOf(b)] ?? -1) > 0;

/* Clustal X: a residue gets its color if enough of the column belongs to one of these groups.
   "all" adds the residues up, "any" needs one of them to be that common. */
const PHOBIC = { all: "WLVIMAFCHP", min: .6 }, KR = { all: "KR", min: .6 };
const RULES = {
    K: [KR, { any: "KRQ", min: .8 }], R: [KR, { any: "KRQ", min: .8 }],
    E: [KR, { all: "QE", min: .5 }, { any: "EQD", min: .85 }], D: [KR, { any: "KRQ", min: .85 }, { all: "ED", min: .5 }],
    N: [{ all: "N", min: .5 }, { any: "NY", min: .85 }], Q: [KR, { all: "QE", min: .5 }, { any: "QEKR", min: .85 }],
    S: [PHOBIC, { all: "TS", min: .5 }, { any: "ST", min: .85 }], T: [PHOBIC, { all: "TS", min: .5 }, { any: "ST", min: .85 }],
    H: [PHOBIC, { any: "WYACPQFHILMV", min: .85 }], Y: [PHOBIC, { any: "WYACPQFHILMV", min: .85 }],
    G: [], P: []
};
for (const c of "AILMFWVC") RULES[c] = [PHOBIC];

/** Returns color(residue, column, row): a color, or null for none.
    profile(column) gives { count: {residue: n}, total, top }, reference is the first sequence. */
export function colorer(kind, id, profile, reference, custom) {
    const palette = PALETTES[kind][id] || Object.values(PALETTES[kind])[0], table = {};
    for (const [letters, color] of palette.groups || []) for (const c of letters) table[c] = color;
    if (id === "custom") Object.assign(table, custom);

    if (id === "clustalx") return (c, column) => {
        const rules = RULES[c];
        if (!rules) return null;
        if (!rules.length) return table[c];
        const p = profile(column), part = s => (p.count[s] || 0) / p.total;
        if (c === "C" && part("C") > .85) return table.C;
        const ok = rules.some(r => r.all ? [...r.all].reduce((sum, x) => sum + part(x), 0) > r.min : [...r.any].some(x => part(x) > r.min));
        return ok ? c === "C" ? table.A : table[c] : null;
    };
    if (id === "blosum") return (c, column) => { const top = profile(column).top; return c === "-" || !top ? null : c === top ? "#8fa4e8" : similar(c, top) ? "#cfd8f7" : null; };
    if (id === "identity") return (c, column) => {
        const p = profile(column), part = p.count[c] / p.total;
        return c === "-" || c !== p.top ? null : part > .8 ? "#3e7f95" : part > .6 ? "#83b7c6" : part > .4 ? "#cde3ea" : null;
    };
    if (id === "differences") return (c, column, row) => row > 0 && c !== (reference[column] || "-") ? "#f5b942" : null;
    return c => table[c] || null;
}
