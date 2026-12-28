import { readFile, readText, guessKind, translate, reverseComplement, cut, cutProtein, codon, CODES, WRITERS } from "./formats.js";
import { PALETTES } from "./palettes.js";
import { NORMAL_ZOOM, AlignmentView } from "./view.js";
import { parseNewick, toNewick, nodes, leaves, rerootAt, midpoint, ladderize, drawTree } from "./tree.js";

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const plural = (n, one, many = one + "s") => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;

// The open file. tree is the root node, or null
let doc = { title: "", kind: "protein", seqs: [], tree: null, note: "" };
let nextId = 1, past = [], future = [];
const look = { layout: "rect", support: "numbers", minimum: 50, font: 13, space: 20, size: 460, lengths: true, align: false, italic: false };

const view = new AlignmentView($("#sheet"), { select: showSelection, change: keep, edit, rename, hover: t => { $("#hover").textContent = t; } });


/* ---------- Messages, dialogs ---------- */

let toastTimer;
function toast(text, bad) {
    const t = $("#toast");
    t.textContent = text; t.className = bad ? "bad" : ""; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, bad ? 9000 : 4500);
}

/** Shows a form and calls done(values) when it is accepted */
function ask(title, body, button, done) {
    const box = $("#box");
    box.innerHTML = `<form method="dialog"><h2>${title}</h2>${body}<div class="end"><button type="button" class="plain" data-close>Cancel</button>${button ? `<button class="main" type="submit">${button}</button>` : ""}</div></form>`;
    box.querySelector("[data-close]").onclick = () => box.close();
    const form = box.querySelector("form");
    form.onsubmit = e => { e.preventDefault(); const v = Object.fromEntries(new FormData(form)); box.close(); done(v, form); };
    box.showModal();
    return form;
}
const options = (list, chosen) => Object.entries(list).map(([k, v]) => `<option value="${k}"${k === String(chosen) ? " selected" : ""}>${esc(v)}</option>`).join("");
const field = (name, text, list, chosen, help) => `<label class="field"><span>${text}</span><select name="${name}">${options(list, chosen)}</select>${help ? `<small>${help}</small>` : ""}</label>`;


/* ---------- Undo, and remembering the work until the tab is closed ---------- */

const copy = d => ({ ...d, seqs: d.seqs.map(s => ({ ...s })), tree: d.tree && structuredClone(d.tree) });
function change(action) {
    const before = copy(doc);
    if (action() === false) return;
    past.push(before); if (past.length > 60) past.shift();
    future = [];
    refresh();
}
function step(from, to) { if (!from.length) return; to.push(copy(doc)); doc = from.pop(); refresh(); }

let keepTimer = 0;
function keep() { clearTimeout(keepTimer); keepTimer = setTimeout(keepNow, 400); }
function keepNow() {
    if (!keepTimer) return;
    clearTimeout(keepTimer); keepTimer = 0;
    const s = { doc, look, mode: document.body.dataset.view, view: { namesWidth: view.namesWidth, palette: view.palette, custom: view.custom, filled: view.filled, asProtein: view.asProtein, table: view.table } };
    try { sessionStorage.openalign = JSON.stringify(s); }
    catch { try { sessionStorage.openalign = JSON.stringify({ ...s, doc: null }); } catch { /* private window */ } } // too large to remember
}
addEventListener("pagehide", keepNow);

const aligned = () => doc.seqs.length > 1 && doc.seqs.every(s => s.seq.length === doc.seqs[0].seq.length);
function tidy() { // same length for all, and no columns that only have gaps at the end
    let end = 0;
    for (const s of doc.seqs) end = Math.max(end, s.seq.replace(/-+$/, "").length);
    for (const s of doc.seqs) s.seq = s.seq.slice(0, end).padEnd(end, "-");
}

/* The front page and the work are two steps in the browser's history, so its Back button leads to the front page.
   The work stays open behind it. */
let home = !history.state?.open;
const hasWork = () => doc.seqs.length > 0 || !!doc.tree;
function enter() { if (home) { history.pushState({ open: true }, ""); home = false; } }
function goHome() { if (history.state?.open) history.back(); else refresh(); }
addEventListener("popstate", () => {
    home = !history.state?.open;
    stop?.(); $("#box").close(); $("#menu").hidden = $("#toast").hidden = true;
    refresh();
});

function refresh() {
    const front = home || !hasWork();
    document.body.classList.toggle("empty", front);
    $("#continue").hidden = !hasWork(); $("#continue button").textContent = `Continue with ${doc.title || "your work"}`;
    if (!doc.seqs.length && doc.tree) setView("tree", true);
    view.doc = doc;
    if (doc.kind !== "dna") view.asProtein = false;
    view.found = []; view.foundAt = -1;
    $("#title").textContent = front ? "" : doc.title;
    document.title = doc.title && !front ? `${doc.title} | OpenAlign` : "OpenAlign";
    $("#translate").hidden = doc.kind !== "dna" || !doc.seqs.length;
    $("#asprotein").checked = view.asProtein;
    $("#codes").hidden = !view.asProtein;
    $("[data-do=undo]").disabled = !past.length; $("[data-do=redo]").disabled = !future.length;
    const n = doc.seqs.length;
    $("#state").textContent = !n ? "" : `${plural(n, "sequence")}, ${aligned() ? plural(doc.seqs[0].seq.length, "column") : n > 1 ? "not aligned" : plural(doc.seqs[0].seq.length, "residue")}`;
    showPalettes();
    view.update();
    showSelection();
    showTree();
    if ($("#find").value) find();
    keep();
}


/* ---------- Opening files ---------- */

let adding = false;
function pick(add) { adding = add; const p = $("#pick"); p.value = ""; p.click(); }
$("#pick").onchange = e => openFiles([...e.target.files], adding);

async function openFiles(files, add) {
    const records = [], trees = [], problems = [];
    for (const f of files) {
        try { const r = await readFile(f.name, new Uint8Array(await f.arrayBuffer())); records.push(...r.records); trees.push(...r.trees); }
        catch (e) { problems.push(`${f.name}: ${e.message}.`); }
    }
    const title = files.length === 1 ? files[0].name : `${files.length} files`;
    if (records.length || trees.length) choose(records, trees, title, add);
    if (problems.length) toast(`Could not open ${problems.join(" ")}`, true);
}

/** Files from cloning programs hold genes and other features: ask which parts to use */
function choose(records, trees, title, add) {
    const rich = records.filter(r => r.features.length);
    if (!rich.length) return load(records, trees, title, add);

    const items = [], coding = f => /^(CDS|mat_peptide|gene)$/i.test(f.type) || f.translation;
    const list = records.map((r, i) => {
        const unit = r.kind === "dna" ? "bp" : "aa";
        const row = (what, text, size, on) => { items.push({ r, ...what }); return `<label><input type="checkbox" name="i${items.length - 1}" data-group="${what.group}"${on ? " checked" : ""}> ${esc(text)}<small>${size}</small></label>`; };
        return `<div><h3>${esc(r.name)}</h3>${row({ group: "whole" }, "Whole sequence", `${r.seq.length.toLocaleString("en")} ${unit}`, true)}${r.features.map(f => {
            const s = cut(r, f);
            if (s.length < 6) return "";
            const dna = row({ f, group: coding(f) ? "gene" : "other" }, `${f.label} (${f.type || "feature"})`, `${s.length.toLocaleString("en")} ${unit}`);
            return r.kind === "dna" && coding(f) ? dna + row({ f, protein: true, group: "protein" }, `${f.label}, translated`, "protein") : dna;
        }).join("")}</div>`;
    }).join("");
    const has = g => items.some(i => i.group === g);
    const form = ask("Which parts?", `<p>${rich.length === 1 ? "This file has" : "These files have"} annotated features. Tick what you want to work with.</p>
        <p class="row"><button type="button" class="plain" data-all="whole">Whole sequences</button>${has("gene") ? '<button type="button" class="plain" data-all="gene">All genes</button>' : ""}${has("protein") ? '<button type="button" class="plain" data-all="protein">All translated</button>' : ""}</p><div class="parts">${list}</div>`, "Open", v => {
        const chosen = Object.keys(v).map(k => items[+k.slice(1)]);
        if (!chosen.length) return toast("Nothing was ticked, so nothing was opened.");
        load(chosen.map(({ r, f, protein }) => !f ? r : { ...r, kind: protein ? "protein" : r.kind, seq: protein ? cutProtein(r, f) : cut(r, f), name: records.length > 1 ? `${r.name}_${f.label}` : f.label, desc: `${f.type} from ${r.name}` }), trees, title, add);
    });
    form.querySelectorAll("[data-all]").forEach(b => { b.onclick = () => form.querySelectorAll("input").forEach(i => { i.checked = i.dataset.group === b.dataset.all; }); });
}

function load(records, trees, title, add) {
    records = records.filter(r => r.seq);
    add &&= doc.seqs.length > 0 && !home; // from the front page you start something new
    let kind = add ? doc.kind : guessKind(records.map(r => r.seq));
    if (!add && records.length) { const p = records.filter(r => r.kind === "protein").length; kind = p * 2 > records.length ? "protein" : p ? records[0].kind : "dna"; }
    const fit = records.filter(r => r.kind === kind), left = records.length - fit.length;
    if (records.length && !fit.length) return toast(`These are ${kind === "dna" ? "protein" : "DNA"} sequences and cannot be added to ${kind === "dna" ? "DNA" : "protein"}. Use Open instead.`, true);

    let tree = null, wasHome = home;
    if (trees.length) try { tree = parseNewick(trees[0]); } catch (e) { toast(`Could not read the tree: ${e.message}.`, true); if (!fit.length) return; }
    enter();
    change(() => {
        if (!add && fit.length || !doc.seqs.length || wasHome) doc = { title, kind, seqs: [], tree: null, note: "" };
        const fresh = fit.map(r => ({ id: nextId++, name: r.name, desc: r.desc || "", seq: r.seq }));
        if (fresh.length) doc.seqs.push(...fresh);
        if (tree) { doc.tree = tree; doc.note = `Tree from ${title}.`; if (!fit.length && !doc.seqs.length) doc.title = title; }
        if (!add) { view.picked.clear(); view.block = null; view.zoom = NORMAL_ZOOM; $("#sheet").scrollTo(0, 0); }
    });
    if (tree) { setView(doc.seqs.length ? "both" : "tree"); fitTree(); } else if (!doc.tree) setView("alignment");
    if (left) toast(`${plural(left, "sequence")} left out: ${kind === "dna" ? "protein" : "DNA"} cannot be in the same alignment as ${kind === "dna" ? "DNA" : "protein"}.`);
    else if (trees.length > 1) toast(`The file has ${trees.length} trees. The first one is shown.`);
}

function paste() {
    ask("Paste sequences", `<p>FASTA, Clustal, GenBank or any of the other text formats, or just the letters of one sequence. A Newick tree works too.</p><textarea name="text" aria-label="Sequences" spellcheck="false" autofocus></textarea>${doc.seqs.length && !home ? '<label class="check"><input type="checkbox" name="add" checked> Add to the open sequences</label>' : ""}`, "Open", v => openText(v.text, "Pasted sequences", !!v.add));
}
async function openText(text, title, add) {
    if (!text.trim()) return;
    try { const r = await readFile(title, new TextEncoder().encode(text)); choose(r.records, r.trees, title, add); }
    catch (e) { toast(`Could not read this: ${e.message}.`, true); }
}


/* ---------- Running the programs ---------- */

let worker = null, stop = null;
function run(title, message, onlog) {
    const busy = $("#busy"), bar = busy.querySelector("progress"), text = busy.querySelector("p");
    busy.querySelector("strong").textContent = title; text.textContent = "Starting…"; bar.removeAttribute("value"); busy.hidden = false;
    busy.querySelector("button").focus();
    worker = new Worker("js/worker.js");
    return new Promise((resolve, reject) => {
        stop = () => reject(null);
        worker.onerror = e => reject(new Error(e.message || "The program could not be loaded"));
        worker.onmessage = ({ data }) => {
            if (data.log !== undefined) { const p = onlog?.(data.log); if (p) text.textContent = p; }
            else if (data.progress !== undefined) { bar.value = data.progress; text.textContent = `${Math.round(data.progress * 100)}% of the bootstrap replicates`; }
            else if (data.error) reject(new Error(data.error));
            else resolve(data.files || data.result);
        };
        worker.postMessage(message);
    }).finally(() => { worker.terminate(); worker = stop = null; busy.hidden = true; });
}

/** Aligns plain sequences and returns them with gaps, in the same order */
async function alignWith(seqs, kind, v) {
    const odd = kind === "protein" ? /[^ACDEFGHIKLMNPQRSTVWY]/g : /[^ACGTU]/g, any = kind === "protein" ? "X" : "N";
    const input = seqs.map((s, i) => `>s${i}\n${s.toUpperCase().replace(odd, any).replace(/U/g, kind === "dna" ? "T" : "U")}\n`).join("");
    const files = { "in.fa": input }, omega = v.program === "clustalo";
    const args = omega
        ? ["-i", "in.fa", "-o", "out.fa", "--force", "--threads=1", "-v", `--seqtype=${kind === "dna" ? "DNA" : "Protein"}`, ...(+v.iter ? [`--iter=${v.iter}`] : []), ...(v.full ? ["--full"] : [])]
        : ["-INFILE=in.fa", "-ALIGN", "-OUTFILE=out.fa", "-OUTPUT=FASTA", "-OUTORDER=INPUT", `-TYPE=${kind === "dna" ? "DNA" : "PROTEIN"}`, kind === "dna" ? `-DNAMATRIX=${v.dnamatrix}` : `-MATRIX=${v.matrix}`, `-GAPOPEN=${+v.open}`, `-GAPEXT=${+v.extend}`, `-PWGAPOPEN=${+v.open}`, ...(v.quick ? ["-QUICKTREE"] : [])];
    const total = seqs.length * (seqs.length - 1) / 2;
    let pairs = 0, groups = 0;
    const out = await run(omega ? "Clustal Omega is aligning" : "ClustalW is aligning", { tool: v.program, args, files, want: ["out.fa"] }, line => {
        if (/^Sequences \(/.test(line)) return `Comparing pairs: ${++pairs} of ${total}`;
        if (/^Group \d+/.test(line)) return `Joining groups: ${++groups} of ${seqs.length - 1}`;
        if (/progress/i.test(line)) return line.replace(/\s*\(.*/, "").replace("Ktuple-distance calculation", "Comparing pairs").replace("Guide-tree computation", "Guide tree").replace("Progressive alignment", "Aligning");
    });
    const rows = new Map(readText("out", out["out.fa"]).records.map(r => [r.name, r.seq]));
    // Put the original letters back into the gapped rows
    return seqs.map((s, i) => {
        const row = rows.get(`s${i}`);
        let k = 0;
        const back = row && row.replace(/[^-]/g, () => s[k++] ?? "?");
        if (!row || k !== s.length) throw new Error("The aligner returned something else than it was given");
        return back;
    });
}

const saved = {}; // the last choices in each dialog
function alignDialog() {
    if (doc.seqs.length < 2) return toast("Aligning needs at least two sequences. Use Add to open more.", true);
    const dna = doc.kind === "dna", block = view.area(), some = view.picked.size > 1, part = block && block.r1 > block.r0 && block.c1 > block.c0 && aligned();
    const scope = { all: `All ${doc.seqs.length} sequences`, ...(some && { picked: `The ${view.picked.size} selected sequences` }), ...(part && { block: `Only the selected block (columns ${block.c0 + 1} to ${block.c1 + 1})` }) };
    const long = doc.seqs.length * doc.seqs.length * view.length ** 2;
    const o = { program: "clustalo", iter: 0, matrix: "GONNET", dnamatrix: "IUB", ...saved.align };
    const form = ask("Align", `${field("program", "Program", { clustalo: "Clustal Omega", clustalw: "ClustalW" }, o.program, long > 2e11 ? "Clustal Omega is the faster one for this many or this long sequences." : "Clustal Omega is newer and usually more accurate for proteins.")}
        ${Object.keys(scope).length > 1 ? field("scope", "What", scope, part ? "block" : some ? "picked" : "all") : '<input type="hidden" name="scope" value="all">'}
        ${dna ? `<label class="check"><input type="checkbox" name="codons"> Align as protein: translate first, so gaps fall between codons</label>${field("table", "Genetic code", CODES, view.table)}` : ""}
        <details><summary>Settings</summary>
        <div data-for="clustalo">${field("iter", "Refinement rounds", { 0: "None", 1: "1", 2: "2", 3: "3", 5: "5" }, o.iter, "Each round takes about as long as the first alignment.")}<label class="check"><input type="checkbox" name="full"> Compare all pairs in full (slower with hundreds of sequences)</label></div>
        <div data-for="clustalw"><span data-kind="protein">${field("matrix", "Matrix", { GONNET: "Gonnet", BLOSUM: "BLOSUM", PAM: "PAM", ID: "Identity" }, o.matrix)}</span><span data-kind="dna">${field("dnamatrix", "Matrix", { IUB: "IUB", CLUSTALW: "ClustalW 1.6" }, o.dnamatrix)}</span>
        <label class="field"><span>Opening a gap costs</span><input type="number" name="open" min="0" max="100" step="any"></label><label class="field"><span>Making it longer costs</span><input type="number" name="extend" min="0" max="10" step="any"></label><label class="check"><input type="checkbox" name="quick"> Fast, less exact comparison of the pairs</label></div></details>`, "Align", v => { saved.align = { program: v.program, iter: v.iter, matrix: v.matrix, dnamatrix: v.dnamatrix }; align(v, block); });
    const show = () => {
        const f = form.elements, asDna = dna && !f.codons.checked;
        form.querySelectorAll("[data-for]").forEach(e => { e.hidden = e.dataset.for !== f.program.value; });
        form.querySelectorAll("[data-kind]").forEach(e => { e.hidden = (e.dataset.kind === "dna") !== asDna; });
        if (dna) f.table.closest(".field").hidden = asDna;
        if (form.was !== asDna) { f.open.value = asDna ? 15 : 10; f.extend.value = asDna ? 6.66 : .2; form.was = asDna; } // the defaults of ClustalW
    };
    form.onchange = show; show();
}

async function align(v, block) {
    const rows = doc.seqs.filter((s, i) => v.scope === "all" || (v.scope === "picked" ? view.picked.has(s.id) : i >= block.r0 && i <= block.r1));
    const codons = !!v.codons, table = +v.table || 1;
    let from = 0, to = view.length;
    if (v.scope === "block") { from = block.c0; to = block.c1 + 1; }
    const raw = rows.map(s => s.seq.slice(from, to).replace(/-/g, "")), full = raw.map((s, i) => i).filter(i => raw[i]);
    if (full.length < 2) return toast("There is only one sequence with residues here, so there is nothing to align.", true);
    try {
        const input = full.map(i => codons ? raw[i].padEnd(Math.ceil(raw[i].length / 3) * 3, "-") : raw[i]);
        let result = await alignWith(codons ? input.map(s => translate(s, table).replace(/-/g, "X")) : input, codons ? "protein" : doc.kind, v);
        if (codons) result = result.map((r, i) => { let k = 0; return r.replace(/./g, c => c === "-" ? "---" : input[i].slice(k++ * 3, k * 3)); });
        const width = result[0].length;
        change(() => {
            const ids = new Set(rows.map(s => s.id));
            rows.forEach((s, i) => {
                const done = full.includes(i) ? result[full.indexOf(i)] : "-".repeat(width), mine = doc.seqs.find(x => x.id === s.id);
                mine.seq = v.scope === "block" ? s.seq.slice(0, from) + done + s.seq.slice(to) : done;
            });
            if (v.scope === "block") for (const s of doc.seqs) if (!ids.has(s.id)) s.seq = s.seq.slice(0, to) + "-".repeat(Math.max(0, width - (to - from))) + s.seq.slice(to);
            if (v.scope === "block" && width < to - from) for (const id of ids) { const s = doc.seqs.find(x => x.id === id); s.seq = s.seq.slice(0, from + width) + "-".repeat(to - from - width) + s.seq.slice(from + width); }
            if (codons) view.table = table;
            view.block = null;
            tidy();
        });
        if (v.scope === "all") $("#sheet").scrollTo(0, 0);
        toast(`Aligned ${plural(rows.length, "sequence")} with ${v.program === "clustalo" ? "Clustal Omega" : "ClustalW"}.`);
        return true;
    } catch (e) { if (e) toast(`The alignment failed: ${e.message}`, true); }
}

function treeDialog() {
    const picked = view.picked.size;
    if (doc.seqs.length < 3) return toast("A tree needs at least three sequences.", true);
    if (!aligned()) return ask("Align first", "<p>A tree compares the columns of an alignment, and these sequences are not aligned yet.</p>", "Align…", alignDialog);
    const dna = doc.kind === "dna", o = { method: "bionj", boot: 100, gaps: "pair", ...saved.tree };
    const form = ask("Make a tree", `${field("method", "Method", { bionj: "BioNJ", nj: "Neighbor joining", upgma: "UPGMA", fasttree: "FastTree (maximum likelihood)" }, o.method)}
        ${picked > 2 ? field("scope", "Sequences", { picked: `The ${picked} selected`, all: `All ${doc.seqs.length}` }, "picked") : ""}
        <div data-for="distance">${field("model", "Distance", dna ? { k2p: "Kimura 2-parameter", jc: "Jukes–Cantor", observed: "Observed differences" } : { kimura: "Kimura", poisson: "Poisson", observed: "Observed differences" }, o.model)}
        ${field("gaps", "Leave out gaps", { pair: "Only in the pairs that have one", all: "Every column with a gap" }, o.gaps)}
        ${field("boot", "Bootstrap", { 0: "None", 100: "100 replicates", 500: "500 replicates", 1000: "1,000 replicates" }, o.boot, "Shows how often each group comes back when the columns are drawn again at random.")}</div>
        <div data-for="fasttree">${field("ml", "Model", dna ? { gtr: "GTR", jc: "Jukes–Cantor" } : { lg: "LG", jtt: "JTT", wag: "WAG" }, o.ml, "With CAT rates. Support is the SH-like local support, which is not the same as a bootstrap value.")}</div>`, "Make tree", v => { saved.tree = v; makeTree(v); });
    form.onchange = () => form.querySelectorAll("[data-for]").forEach(e => { e.hidden = (e.dataset.for === "fasttree") !== (form.elements.method.value === "fasttree"); });
    form.onchange();
}

async function makeTree(v) {
    const dna = doc.kind === "dna", seqs = doc.seqs.filter(s => v.scope !== "picked" || view.picked.has(s.id)), names = { bionj: "BioNJ", nj: "Neighbor joining", upgma: "UPGMA" };
    try {
        let newick, note;
        if (v.method === "fasttree") {
            const args = [...(dna ? ["-nt", ...(v.ml === "gtr" ? ["-gtr"] : [])] : v.ml === "jtt" ? [] : [`-${v.ml}`]), "-out", "out.nwk", "in.fa"];
            const files = { "in.fa": seqs.map((s, i) => `>${i}\n${(dna ? s.seq.replace(/U/g, "T") : s.seq).replace(/\*/g, "X")}\n`).join("") };
            newick = (await run("FastTree is searching", { tool: "fasttree", args, files, want: ["out.nwk"] }, l => /round|Joined|seconds|LogLk/i.test(l) ? l.trim() : ""))["out.nwk"];
            note = `FastTree, ${{ gtr: "GTR", jc: "Jukes–Cantor", lg: "LG", jtt: "JTT", wag: "WAG" }[v.ml]} with CAT rates. Support: SH-like, in percent.`;
        } else {
            const model = { k2p: "Kimura 2-parameter", jc: "Jukes–Cantor", observed: "observed", kimura: "Kimura", poisson: "Poisson" }[v.model];
            const r = await run(`${names[v.method]} tree`, { tool: "distance", seqs: seqs.map(s => s.seq), options: { kind: doc.kind, method: v.method, model: v.model, gaps: v.gaps, boot: +v.boot } });
            newick = r.newick;
            note = `${names[v.method]}, ${model} distances${+v.boot ? `, ${(+v.boot).toLocaleString("en")} bootstrap replicates` : ""}${v.gaps === "all" ? `, ${plural(r.sites, "column")} without gaps` : ""}.${r.saturated ? ` ${plural(r.saturated, "pair")} too different for this distance: their branches are not reliable.` : ""}`;
        }
        let root = parseNewick(newick);
        for (const l of leaves(root)) { const s = seqs[+l.name]; l.name = s.name; l.id = s.id; }
        if (v.method !== "upgma") root = midpoint(root);
        ladderize(root);
        change(() => { doc.tree = root; doc.note = note + (v.method === "upgma" ? "" : " Rooted at the midpoint."); });
        if (document.body.dataset.view === "alignment") setView("both");
        fitTree();
    } catch (e) { if (e) toast(`The tree failed: ${e.message}`, true); }
}


/* ---------- Showing the tree ---------- */

let drawn = null;
function seqOf(leaf) { return doc.seqs.find(s => s.id === leaf.id) || doc.seqs.find(s => s.name === leaf.name || s.name.replace(/[\s:;,()[\]'"]+/g, "_") === leaf.name); }

function showTree() {
    const box = $("#canvas");
    for (const k of ["layout", "support", "minimum", "font", "space", "size"]) $("#" + k).value = look[k];
    $("#lengths").checked = look.lengths; $("#alignnames").checked = look.align; $("#italic").checked = look.italic;
    $$("#treebar .rect").forEach(e => { e.hidden = look.layout !== "rect"; });
    $$("#treebar :is(button, input, select)").forEach(e => { e.disabled = !doc.tree; });
    $("[data-do=treeorder]").disabled = !doc.tree || !doc.seqs.length;
    if (!doc.tree) { box.innerHTML = '<p>No tree yet. Use <b>Make tree…</b> when the sequences are aligned.</p>'; $("#treenote").textContent = ""; return; }
    const picked = new Set();
    for (const l of leaves(doc.tree)) { const s = seqOf(l); if (s) { if (l.id === s.id) l.name = s.name; if (view.picked.has(s.id)) picked.add(l.name); } }
    drawn = drawTree(doc.tree, { ...look, selected: picked });
    box.innerHTML = drawn.svg;
    const values = nodes(doc.tree).some(n => n.support !== null);
    $("#treenote").textContent = doc.note + (look.support === "numbers" && drawn.hidden ? ` ${plural(drawn.hidden, "support value")} shown as a dot because the number has no room; point at it, or make the tree larger.` : "") + (values && look.support !== "none" && look.minimum > 0 ? ` Values under ${look.minimum} are not shown.` : "");
}
function fitTree() {
    const n = leaves(doc.tree).length, w = document.body.dataset.view === "tree" || !doc.seqs.length ? innerWidth : innerWidth * .46, longest = Math.max(...leaves(doc.tree).map(l => l.name.length)) * look.font * .62;
    const room = look.layout === "rect" ? Math.min(1100, w - longest - 90) : Math.min(w, $("#canvas").clientHeight || $("main").clientHeight - 90) - (look.layout === "circle" ? 2 : 1.6) * longest - (look.layout === "circle" ? 116 : 100);
    look.size = Math.round(Math.max(240, room) / 10) * 10;
    look.space = n > 150 ? 14 : n > 60 ? 17 : 22;
    showTree();
}

for (const k of ["layout", "support", "minimum", "font", "space", "size"]) $("#" + k).oninput = e => { look[k] = isNaN(e.target.value) || e.target.value === "" ? e.target.value || 0 : +e.target.value; if (k === "layout" && doc.tree) fitTree(); else showTree(); keep(); };
$("#lengths").onchange = e => { look.lengths = e.target.checked; showTree(); keep(); };
$("#alignnames").onchange = e => { look.align = e.target.checked; showTree(); keep(); };
$("#italic").onchange = e => { look.italic = e.target.checked; showTree(); keep(); };

$("#canvas").onclick = e => {
    const at = e.target.closest("[data-node]");
    if (!at) return;
    const i = +at.dataset.node, node = drawn.nodes[i];
    const pickLeaves = () => { view.picked = new Set(leaves(node).map(seqOf).filter(Boolean).map(s => s.id)); view.block = null; const r = doc.seqs.findIndex(s => view.picked.has(s.id)); if (r >= 0) view.show(r, 0); showSelection(); };
    const colors = ["#c0392b", "#d4752b", "#a88400", "#2e8b57", "#1f7a99", "#3b5fc0", "#8e44ad", "#c23b80"];
    const act = f => () => { $("#menu").hidden = true; change(() => { f(drawn.nodes[i]); }); };
    const items = [];
    if (doc.seqs.length) items.push([node.children.length ? "Select these sequences" : "Select this sequence", () => { $("#menu").hidden = true; pickLeaves(); }]);
    if (node !== doc.tree) items.push(["Put the root here", act(n => { doc.tree = rerootAt(doc.tree, n); doc.note = doc.note.replace(/ Rooted at the midpoint\.| Rooted by hand\./g, "") + " Rooted by hand."; })]);
    if (node.children.length) items.push(["Turn the branches around", act(n => { n.children.reverse(); })], [node.folded ? "Unfold" : "Fold into one", act(n => { n.folded = !n.folded; })]);
    const m = $("#menu");
    m.innerHTML = (node.support !== null && node !== doc.tree ? `<div>Support ${node.support}</div>` : "") + items.map(([t], k) => `<button role="menuitem" data-k="${k}">${t}</button>`).join("") + `<div>Color ${colors.map(c => `<button data-c="${c}" style="background:${c}" aria-label="Color ${c}"></button>`).join("")}<button data-c="" title="No color" aria-label="No color" style="box-shadow:inset 0 0 0 1px #889">×</button></div>`;
    m.hidden = false;
    m.style.left = Math.min(e.clientX + 6, innerWidth - m.offsetWidth - 8) + "px"; m.style.top = Math.min(e.clientY + 6, innerHeight - m.offsetHeight - 8) + "px";
    m.onclick = x => { const b = x.target.closest("button"); if (!b) return; if (b.dataset.k !== undefined) items[b.dataset.k][1](); else act(n => { for (const d of nodes(n)) delete d.color; if (b.dataset.c) n.color = b.dataset.c; })(); };
    e.stopPropagation();
};
document.addEventListener("pointerdown", e => { if (!e.target.closest("#menu")) $("#menu").hidden = true; });


/* ---------- Editing ---------- */

const chosen = () => { const a = view.area(); return doc.seqs.filter((s, i) => view.picked.size ? view.picked.has(s.id) : a && i >= a.r0 && i <= a.r1); };

function edit(action, detail) {
    const a = view.area(), rows = chosen(), n = view.shownKind === doc.kind ? 1 : 3;
    if (action === "zoom") { view.zoom = Math.max(2, Math.min(28, view.zoom + detail * (view.zoom > 8 ? 2 : 1))); view.draw(); keep(); return; }
    if (action === "move") return change(() => { const rest = doc.seqs.filter(s => !view.picked.has(s.id)), at = doc.seqs.slice(0, detail).filter(s => !view.picked.has(s.id)).length; const next = [...rest.slice(0, at), ...rows, ...rest.slice(at)]; if (next.every((s, i) => s === doc.seqs[i])) return false; doc.seqs = next; });
    if (action === "remove") { if (rows.length === doc.seqs.length) return toast("At least one sequence has to stay.", true); return change(() => { const out = new Set(rows.map(s => s.id)); doc.seqs = doc.seqs.filter(s => !out.has(s.id)); view.picked.clear(); view.block = null; }); }
    if (!a) return;
    const was = aligned();
    if (action === "gap") change(() => {
        const w = a.c1 - a.c0 + 1;
        for (const s of rows) s.seq = s.seq.slice(0, a.c0).padEnd(a.c0, "-") + "-".repeat(w) + s.seq.slice(a.c0);
        if (was) tidy();
        view.block = { r0: a.r0, r1: a.r1, c0: a.c0 + w, c1: a.c1 + w };
    });
    if (action === "ungap") {
        // One cell: the gap before it, like Backspace in a text. A block: the gaps in it
        const single = a.c1 - a.c0 + 1 === n, from = single ? a.c0 - n : a.c0, to = single ? a.c0 : a.c1 + 1;
        if (from < 0) return;
        if (rows.some(s => /[^-]/.test(s.seq.slice(from, to)))) return toast("Only gaps can be removed this way, so that no residue is lost by accident. To cut columns, select them and use Delete columns.");
        change(() => { for (const s of rows) s.seq = s.seq.slice(0, from) + s.seq.slice(to); if (was) tidy(); if (single) view.block = { r0: a.r0, r1: a.r1, c0: from, c1: from }; else view.block = null; });
    }
}

function rename(row) {
    const s = doc.seqs[row];
    ask("Name", `<label class="field"><span>Name</span><input name="name" value="${esc(s.name)}" required autofocus></label><label class="field"><span>Description</span><input name="desc" value="${esc(s.desc)}"></label>`, "Save", v => change(() => { const t = doc.seqs.find(x => x.id === s.id); t.name = v.name.trim() || t.name; t.desc = v.desc; }));
}

function showSelection() {
    const bar = $("#picked"), n = view.picked.size, a = view.area(), unit = view.shownKind === doc.kind ? 1 : 3, wide = a && (a.c1 - a.c0 + 1 > unit || a.r1 > a.r0), buttons = [];
    let text = "";
    if (n) {
        text = plural(n, "sequence");
        if (n > 1) buttons.push(["Align these…", alignDialog]); else buttons.push(["Rename…", () => rename(doc.seqs.findIndex(s => view.picked.has(s.id)))]);
        buttons.push(["Move to top", () => edit("move", 0)]);
        if (doc.kind === "dna") buttons.push(["Reverse complement", () => change(() => { for (const s of chosen()) s.seq = reverseComplement(s.seq); })]);
        buttons.push(["Copy", () => copyText(WRITERS.fasta.write({ seqs: chosen() }))], ["Delete", () => edit("remove")]);
    } else if (wide) {
        text = `${plural(a.r1 - a.r0 + 1, "sequence")} × ${plural(a.c1 - a.c0 + 1, "column")}`;
        const all = a.r0 === 0 && a.r1 === doc.seqs.length - 1;
        if (aligned() && a.r1 > a.r0) buttons.push(["Align this part…", alignDialog]);
        buttons.push(["Copy", () => copyText(WRITERS.fasta.write({ seqs: chosen().map(s => ({ ...s, seq: s.seq.slice(a.c0, a.c1 + 1) })) }))]);
        if (all) buttons.push(["Keep only these columns", () => change(() => { for (const s of doc.seqs) s.seq = s.seq.slice(a.c0, a.c1 + 1); view.block = null; })], ["Delete columns", () => { if (a.c0 === 0 && a.c1 >= view.length - 1) return toast("At least one column has to stay.", true); change(() => { for (const s of doc.seqs) s.seq = s.seq.slice(0, a.c0) + s.seq.slice(a.c1 + 1); view.block = null; }); }]);
    }
    bar.hidden = !buttons.length || home;
    bar.innerHTML = `<span>${text}</span>${buttons.map(([t], i) => `<button data-i="${i}">${t}</button>`).join("")}`;
    bar.onclick = e => { const i = e.target.dataset.i; if (i !== undefined) buttons[i][1](); };
    if (doc.tree) { const on = JSON.stringify([...view.picked]); if (on !== showSelection.last) { showSelection.last = on; showTree(); } }
}
async function copyText(t) { try { await navigator.clipboard.writeText(t); toast("Copied as FASTA."); } catch { toast("The browser did not allow copying.", true); } }


/* ---------- Finding ---------- */

function find() {
    const text = $("#find").value.trim(), out = [];
    if (text) {
        const names = doc.seqs.flatMap((s, row) => s.name.toLowerCase().includes(text.toLowerCase()) || s.desc.toLowerCase().includes(text.toLowerCase()) ? [{ row, from: 0, to: 0 }] : []);
        const codes = { R: "[AGR]", Y: "[CTUY]", S: "[CGS]", W: "[ATUW]", K: "[GTUK]", M: "[ACM]", B: "[CGTUBSYK]", D: "[AGTUDRWK]", H: "[ACTUHMYW]", V: "[ACGVMRS]", N: "[A-Z]", T: "[TU]", U: "[TU]" };
        const motif = text.toUpperCase().replace(/\s/g, "");
        if (/^[A-Z*]+$/.test(motif)) {
            const re = new RegExp(`(?=(${[...motif].map(c => c === "*" ? "\\*" : view.shownKind === "dna" ? codes[c] || c : c === "X" ? "[A-Z]" : c).join("")}))`, "g");
            const asDna = view.shownKind === doc.kind;
            doc.seqs.forEach((s, row) => {
                const map = []; let plain = "";
                for (let i = 0; i < s.seq.length; i += asDna ? 1 : 3) { const c = asDna ? s.seq[i] : codon(s.seq.slice(i, i + 3).padEnd(3, "-"), view.table); if (c !== "-") { map.push(i); plain += c; } }
                for (const m of plain.matchAll(re)) { if (out.length > 20000) return; out.push({ row, from: map[m.index], to: map[m.index + motif.length - 1] + (asDna ? 1 : 3) }); }
            });
        }
        out.unshift(...names);
    }
    view.found = out; view.foundAt = -1;
    $("#hits").textContent = !text ? "" : out.length ? plural(out.length, "hit") : "Not found";
    view.draw();
}
$("#find").oninput = find;
$("#find").onkeydown = e => {
    if (e.key !== "Enter" || !view.found.length) return;
    view.foundAt = (view.foundAt + (e.shiftKey ? -1 : 1) + view.found.length) % view.found.length;
    const f = view.found[view.foundAt];
    if (f.to === 0) { view.picked = new Set([doc.seqs[f.row].id]); showSelection(); }
    view.show(f.row, f.from);
    $("#hits").textContent = `${view.foundAt + 1} of ${view.found.length}`;
};


/* ---------- Colors ---------- */

function showPalettes() {
    const kind = view.shownKind, list = PALETTES[kind], id = view.palette[kind], p = list[id];
    $("#palette").innerHTML = options(Object.fromEntries(Object.entries(list).map(([k, v]) => [k, v.name])), id);
    $("#filled").value = view.filled ? "1" : "";
    const chip = (c, t) => `<span><i style="background:${c}"></i>${esc(t)}</span>`;
    let html = "";
    if (id === "custom") {
        const mine = view.custom[kind];
        if (!Object.keys(mine).length) for (const [letters, c] of Object.values(list)[0].groups) for (const l of letters) mine[l] = c;
        html = [...(kind === "dna" ? "ACGT" : "AVLIMFWYSTNQKRHDECGP")].map(l => `<label>${l}<input type="color" value="${mine[l]}" data-l="${l}" aria-label="Color of ${l}"></label>`).join("");
    } else if (p.scale) html = `<span>${p.scale[0]}</span>${[...p.groups].reverse().map(([l, c]) => `<span title="${l}"><i style="background:${c}"></i></span>`).join("")}<span>${p.scale[1]}</span>`;
    else if (p.groups?.length) html = p.groups.map(([l, c, t]) => chip(c, t && t !== l ? `${t}${kind === "protein" ? ` ${l}` : ""}` : l)).join("");
    else if (p.legend) html = p.legend.map(([c, t]) => chip(c, t)).join("");
    $("#legend").innerHTML = html + (p.note ? `<small>${p.note}</small>` : "");
}
$("#legend").oninput = e => { const l = e.target.dataset.l, kind = view.shownKind; if (!l) return; view.custom[kind][l] = e.target.value; if (kind === "dna" && l === "T") view.custom.dna.U = e.target.value; view.restyle(); keep(); };
$("#palette").onchange = e => { view.palette[view.shownKind] = e.target.value; showPalettes(); view.restyle(); keep(); };
$("#filled").onchange = e => { view.filled = !!e.target.value; view.draw(); keep(); };
$("#code").innerHTML = options(CODES, 1);
$("#code").onchange = e => { view.table = +e.target.value; view.update(); keep(); };
$("#asprotein").onchange = e => { view.asProtein = e.target.checked; $("#code").value = view.table; $("#codes").hidden = !view.asProtein; view.block = null; showPalettes(); view.update(); showSelection(); find(); keep(); };


/* ---------- Saving ---------- */

function download(name, data, type = "text/plain") {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}
const base = () => doc.title.replace(/\.[^.]+$/, "") || "alignment";

async function savePicture({ svg, width, height }, name, png) {
    if (!png) return download(name + ".svg", svg, "image/svg+xml");
    const scale = Math.min(3, 16000 / Math.max(width, height), Math.sqrt(2e8 / (width * height)));
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })), img = new Image();
    try {
        await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
        const c = document.createElement("canvas"); c.width = width * scale; c.height = height * scale;
        const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        const blob = await new Promise(ok => c.toBlob(ok, "image/png"));
        if (!blob) throw new Error();
        download(name + ".png", blob);
        if (scale < 1.5) toast("This picture is very large, so the PNG has less detail. SVG stays sharp at any size.");
    } catch { toast("The picture is too large for a PNG. Save it as SVG instead.", true); }
    finally { URL.revokeObjectURL(url); }
}

function saveDialog() {
    if (!doc.seqs.length) return treeSave();
    const ok = aligned() || doc.seqs.length === 1, a = view.area(), part = a && a.c1 - a.c0 > 2;
    const form = ask("Save", `<h3>Sequences</h3><div class="formats">${Object.entries(WRITERS).map(([k, w]) => `<button type="button" class="plain" data-format="${k}"${w.aligned && !ok ? ' disabled title="Align the sequences first"' : ""}>${w.name}</button>`).join("")}</div>
        <h3>Picture for a paper or slides</h3><label class="field"><span>Columns per line</span><input type="number" name="per" value="60" min="10" max="2000"></label>
        ${part ? field("range", "Columns", { part: `Selected: ${a.c0 + 1} to ${a.c1 + 1}`, all: "All" }, "part") : ""}<label class="check"><input type="checkbox" name="consensus" checked> With the consensus</label>
        <div class="formats"><button type="button" class="plain" data-picture="svg">SVG</button><button type="button" class="plain" data-picture="png">PNG</button></div>`, "", () => {});
    form.onclick = e => {
        const f = e.target.dataset.format, p = e.target.dataset.picture;
        if (f) { download(`${base()}.${WRITERS[f].ext}`, WRITERS[f].write(doc)); $("#box").close(); }
        if (p) {
            const v = form.elements, some = v.range?.value === "part", from = some ? a.c0 : 0, to = some ? a.c1 + 1 : view.length;
            if (p && (to - from) * doc.seqs.length > 400000) return toast("That is too much for one picture. Select fewer columns first.", true);
            savePicture(view.picture({ per: Math.max(10, +v.per.value || 60), from, to, rows: doc.seqs.map((s, i) => i), consensus: v.consensus.checked }), base(), p === "png");
            $("#box").close();
        }
    };
}
function treeSave() {
    const form = ask("Save the tree", `<div class="formats"><button type="button" class="plain" data-t="svg">SVG</button><button type="button" class="plain" data-t="png">PNG</button><button type="button" class="plain" data-t="nwk">Newick (.nwk)</button></div><p>SVG can be edited in Illustrator, Inkscape or PowerPoint. Newick opens in other tree programs, without the colors.</p>`, "", () => {});
    form.onclick = e => {
        const t = e.target.dataset.t;
        if (!t) return;
        if (t === "nwk") download(base() + ".nwk", toNewick(doc.tree) + "\n");
        else { const s = drawTree(doc.tree, look); s.svg = s.svg.replace(/<g class="nodes"[^]*<\/g><\/svg>$/, "</svg>"); savePicture(s, base() + "-tree", t === "png"); }
        $("#box").close();
    };
}


/* ---------- Buttons, keys, drag and drop ---------- */

function setView(v, quiet) {
    document.body.dataset.view = v;
    $$("#views button").forEach(b => { b.classList.toggle("on", b.dataset.view === v); b.setAttribute("aria-pressed", b.dataset.view === v); });
    if (!quiet) { view.draw(); keep(); }
}
const actions = {
    home: goHome, resume: () => { enter(); refresh(); },
    open: () => pick(false), add: () => pick(true), paste, save: saveDialog, undo: () => step(past, future), redo: () => step(future, past),
    align: alignDialog, maketree: treeDialog, smaller: () => edit("zoom", -1), bigger: () => edit("zoom", 1), cancel: () => stop?.(), savetree: treeSave,
    midpoint: () => change(() => { doc.tree = midpoint(doc.tree); ladderize(doc.tree); doc.note = doc.note.replace(/ Rooted (at the midpoint|by hand)\./g, "") + " Rooted at the midpoint."; }),
    ladder: () => change(() => ladderize(doc.tree)),
    treeorder: () => change(() => { const order = leaves(doc.tree).map(seqOf).filter(Boolean); doc.seqs = [...new Set([...order, ...doc.seqs])]; })
};
document.addEventListener("click", async e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.do) actions[b.dataset.do]();
    if (b.dataset.view && b.closest("#views")) setView(b.dataset.view);
    if (b.dataset.example) {
        try { const r = await fetch(`examples/${b.dataset.example}`); if (!r.ok) throw new Error(); openText(await r.text(), b.dataset.example, false); }
        catch { toast("The example could not be loaded. The page has to run from a web server, see the README.", true); }
    }
});
document.addEventListener("keydown", e => {
    if (e.key === "Escape") $("#menu").hidden = true;
    if (!(e.metaKey || e.ctrlKey) || $("#box").open || !$("#busy").hidden) return;
    const k = e.key.toLowerCase(), typing = /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
    const f = k === "o" ? "open" : home ? null : k === "s" && hasWork() ? "save" : k === "z" && !typing ? (e.shiftKey ? "redo" : "undo") : k === "y" && !typing ? "redo" : null;
    if (f) { e.preventDefault(); actions[f](); }
    if (k === "f" && doc.seqs.length && !home) { e.preventDefault(); $("#find").focus(); $("#find").select(); }
    if (k === "a" && !typing && doc.seqs.length && !home) { e.preventDefault(); view.picked = new Set(doc.seqs.map(s => s.id)); view.block = null; view.draw(); showSelection(); }
});
document.addEventListener("copy", e => {
    if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) || String(getSelection())) return;
    const a = view.area(), rows = chosen();
    if (!rows.length || home) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", WRITERS.fasta.write({ seqs: view.picked.size ? rows : rows.map(s => ({ ...s, seq: s.seq.slice(a.c0, a.c1 + 1) })) }));
});
document.addEventListener("paste", e => { if (!/^(INPUT|TEXTAREA)$/.test(e.target.tagName) && !$("#box").open) { const t = e.clipboardData.getData("text/plain"); if (e.clipboardData.files.length) openFiles([...e.clipboardData.files], true); else openText(t, "Pasted sequences", true); } });

const hasFiles = e => [...(e.dataTransfer?.types || [])].includes("Files");
let leaveTimer;
document.addEventListener("dragover", e => { if (!hasFiles(e)) return; e.preventDefault(); clearTimeout(leaveTimer); $("#drop").textContent = doc.seqs.length && !home ? "Drop to add these sequences" : "Drop to open"; $("#drop").hidden = false; });
document.addEventListener("dragleave", () => { leaveTimer = setTimeout(() => { $("#drop").hidden = true; }, 80); });
document.addEventListener("drop", e => { if (!hasFiles(e)) return; e.preventDefault(); $("#drop").hidden = true; openFiles([...e.dataTransfer.files], true); });

// Pinching never zooms, neither the alignment nor the page. The zoom buttons do
document.addEventListener("wheel", e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
for (const t of ["gesturestart", "gesturechange"]) document.addEventListener(t, e => e.preventDefault(), { passive: false });

$("#split").addEventListener("pointerdown", e => {
    const s = e.currentTarget; s.setPointerCapture(e.pointerId);
    s.onpointermove = m => document.body.style.setProperty("--tree", Math.max(20, Math.min(80, 100 - m.clientX / innerWidth * 100)) + "%");
    s.onpointerup = () => { s.onpointermove = null; };
});


/* ---------- Start: the work from before a refresh ---------- */

setView("alignment", true);
try {
    const s = JSON.parse(sessionStorage.openalign || "null");
    if (s) {
        Object.assign(look, s.look); Object.assign(view, s.view, { zoom: NORMAL_ZOOM }); // always starts at the normal size
        if (s.doc) { doc = s.doc; nextId = 1 + Math.max(0, ...doc.seqs.map(x => x.id)); setView(s.mode || "alignment", true); }
    }
} catch { /* nothing was saved */ }
for (const k of ["protein", "dna"]) if (!PALETTES[k][view.palette[k]]) view.palette[k] = "classic";
$("#code").value = view.table;
refresh();
