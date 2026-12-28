/*
    Reads and writes sequence files.

    readFile(name, bytes) returns { records: [...], trees: [...] }
    A record is { name, desc, seq, kind, features }
      kind      "protein" or "dna" (RNA counts as dna)
      features  [{ type, label, parts: [[start, end], ...], strand, translation }], counted from 0, end not included
    Trees are Newick strings.
*/

const latin = new TextDecoder("latin1");
const ascii = (b, from, to) => latin.decode(b.subarray(from, to));
const view = b => new DataView(b.buffer, b.byteOffset, b.byteLength);
const stem = name => name.replace(/^.*[\\/]/, "").replace(/\.(gz|zip)$/i, "").replace(/\.[^.]+$/, "");

export function guessKind(seqs) {
    let nucleic = 0, letters = 0;
    for (const s of seqs) {
        for (let i = 0; i < Math.min(s.length, 3000); i++) {
            const c = s[i].toUpperCase();
            if (c < "A" || c > "Z") continue;
            letters++;
            if ("ACGTUN".includes(c)) nucleic++;
        }
    }
    return letters && nucleic / letters > .85 ? "dna" : "protein";
}

// Keeps letters, gaps and stops. In alignments both . and ~ are used for gaps.
const clean = s => s.replace(/[.~_]/g, "-").replace(/[^A-Za-z*\-?]/g, "").replace(/\?/g, "X").toUpperCase();
const record = (name, seq, more = {}) => ({ name: name.trim() || "Sequence", desc: "", features: [], ...more, seq: clean(seq) });


/* ---------- Which format is it? ---------- */

export async function readFile(name, bytes) {
    if (!bytes.length) throw new Error("the file is empty");
    let out;

    if (bytes[0] === 0x1f && bytes[1] === 0x8b) return readFile(name.replace(/\.gz$/i, ""), await inflate(bytes, "gzip"));
    if (ascii(bytes, 0, 4) === "PK\x03\x04") out = await readZip(bytes);
    else if (ascii(bytes, 5, 13) === "SnapGene") out = snapgene(name, bytes);
    else if (ascii(bytes, 0, 4) === "ABIF") out = abif(name, bytes, 0);
    else if (ascii(bytes, 128, 132) === "ABIF") out = abif(name, bytes, 128);
    else if (ascii(bytes, 0, 4) === ".scf") out = scf(name, bytes);
    else if (/\.gck$/i.test(name)) out = gck(name, bytes);
    else if (/\.(xdna|xprt|xrna)$/i.test(name)) out = xdna(name, bytes);
    else {
        const text = decode(bytes);
        const odd = text.slice(0, 4000).replace(/[\x20-\x7e\s\u00a0-\uffff]/g, "").length;
        if (odd > 8) throw new Error("this binary format is not supported. Export it as FASTA or GenBank and open that");
        out = readText(name, text);
    }

    out = { records: [], trees: [], ...out };
    out.records = out.records.filter(r => r.seq);
    if (!out.records.length && !out.trees.length) throw new Error("no sequences found in it");
    const kind = guessKind(out.records.map(r => r.seq));
    for (const r of out.records) r.kind ||= out.records.length > 1 && r.seq.length < 30 ? kind : guessKind([r.seq]);
    return out;
}

function decode(b) {
    if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(b);
    if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(b);
    try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch { return latin.decode(b); }
}

export function readText(name, text) {
    text = text.replace(/^\ufeff/, "").replace(/\r\n?/g, "\n");
    const t = text.trimStart();
    if (/^<(\?xml|geneious)/.test(t)) return geneious(t);
    if (/^#NEXUS/i.test(t)) return nexus(t);
    if (/^# ?STOCKHOLM/i.test(t)) return stockholm(t);
    if (/^(CLUSTAL|MUSCLE|PROBCONS|MSAPROBS|KALIGN|T-?COFFEE|MAFFT)/i.test(t)) return clustal(t);
    if (/^LOCUS\s/m.test(t.slice(0, 20000))) return flat(t, "genbank");
    if (/^ID {3}/.test(t)) return flat(t, "embl");
    if (/^>[A-Z][A-Z0-9];/.test(t)) return pir(t);
    if (/^[>]/.test(t)) return fasta(t);
    if (/^!!|\bMSF:\s*\d+/.test(t.slice(0, 5000)) && /^\s*\/\/\s*$/m.test(t)) return msf(t);
    if (/^;/.test(t)) return mase(t);
    if (/^data_/m.test(t.slice(0, 3000)) && /_entity_poly|_atom_site/.test(t)) return mmcif(name, t);
    if (/^(HEADER|SEQRES|ATOM {2}|REMARK|TITLE|MODEL|CRYST1)/m.test(t.slice(0, 3000)) && /^(SEQRES|ATOM {2})/m.test(t)) return pdb(name, t);
    if (/^\d+\s+\d+/.test(t)) return phylip(t);
    if (/^(\[[^\]]*\]\s*)?\(/.test(t) && /\)[^)]*;?\s*$/.test(t)) return { trees: t.split(/;\s*/).filter(s => s.includes("(")).map(s => s + ";") };
    if (t.includes(">")) return fasta(t.slice(t.indexOf("\n>") + 1));
    if (/^[A-Za-z*\-\s\d]+$/.test(t) && !/[a-z]{3,} [a-z]{3,} [a-z]{3,}/.test(t)) return { records: [record(stem(name), t)] };
    throw new Error("the format was not recognised");
}


/* ---------- Alignments and plain sequences ---------- */

function fasta(t) {
    return { records: t.split(/^>/m).slice(1).map(part => {
        const end = part.indexOf("\n"), head = (end < 0 ? part : part.slice(0, end)).trim();
        const [, id, desc] = head.match(/^(\S*)\s*(.*)$/);
        return record(id, end < 0 ? "" : part.slice(end).replace(/^;.*$/gm, ""), { desc });
    }) };
}

function pir(t) {
    return { records: t.split(/^>/m).slice(1).map(part => {
        const lines = part.split("\n"), type = lines[0].slice(0, 2);
        return record(lines[0].slice(3), lines.slice(2).join("").replace(/\*[^]*$/, ""), { desc: (lines[1] || "").trim(), kind: /^[PF]/.test(type) ? "protein" : "dna" });
    }) };
}

function mase(t) {
    const records = [];
    let comment = "", name = null, seq = "";
    const done = () => { if (name !== null) records.push(record(name, seq, { desc: comment.trim() })); name = null; seq = ""; comment = ""; };
    for (const line of t.split("\n")) {
        if (line.startsWith(";;")) continue;
        if (line.startsWith(";")) { if (name !== null) done(); comment += line.slice(1).trim() + " "; }
        else if (name === null) { if (line.trim()) name = line; }
        else seq += line;
    }
    done();
    return { records };
}

// Collects "name   sequence" rows that may come in several blocks
class Blocks {
    map = new Map();
    add(name, seq) { this.map.set(name, (this.map.get(name) || "") + seq); }
    get records() { return [...this.map].map(([n, s]) => record(n, s)); }
}

function clustal(t) {
    const b = new Blocks();
    for (const line of t.split("\n").slice(1)) {
        const m = line.match(/^(\S+)\s+([A-Za-z.*\-?~]+)(\s+\d+)?\s*$/);
        if (m) b.add(m[1], m[2]);
    }
    return { records: b.records };
}

function msf(t) {
    const b = new Blocks(), body = t.slice(t.search(/^\s*\/\/\s*$/m));
    const names = [...t.matchAll(/^\s*Name:\s*(.+?)\s+(?:oo\s+)?Len:/gm)].map(m => m[1]);
    for (const line of body.split("\n").slice(1)) {
        const l = line.trimStart();
        const name = names.filter(n => l.startsWith(n) && /\s/.test(l[n.length] || "")).sort((x, y) => y.length - x.length)[0];
        if (name) b.add(name, l.slice(name.length).replace(/[\s\d]/g, ""));
    }
    const records = b.records, length = Math.max(0, ...records.map(r => r.seq.length));
    for (const r of records) r.seq = r.seq.padEnd(length, "-"); // some programs leave out the gaps at the end
    return { records };
}

function stockholm(t) {
    const records = [];
    for (const part of t.split(/^\/\/\s*$/m)) {
        const b = new Blocks(), desc = {};
        for (const line of part.split("\n")) {
            const d = line.match(/^#=GS\s+(\S+)\s+DE\s+(.*)$/);
            if (d) desc[d[1]] = d[2].trim();
            const m = !line.startsWith("#") && line.match(/^(\S+)\s+(\S+)\s*$/);
            if (m) b.add(m[1], m[2]);
        }
        const rows = b.records.map(r => ({ ...r, desc: desc[r.name] || "" }));
        if (!records.length) records.push(...rows); // the first alignment, if the file has several
    }
    return { records };
}

function phylip(t) {
    const lines = t.split("\n").filter(l => l.trim());
    const [n, len] = lines[0].trim().split(/\s+/).map(Number), rows = lines.slice(1);
    const good = r => r.length === n && r.every(x => x.name && x.seq.length === len);
    const relaxed = l => { const m = l.trim().match(/^(\S+)\s*(.*)$/); return [m[1], m[2]]; };
    const strict = l => [l.slice(0, 10), l.slice(10)];

    const interleaved = split => {
        const names = [], seqs = [];
        // The first rows of all sequences are equally long, or this is not an interleaved file
        if (rows.length > n && new Set(rows.slice(0, n).map(l => clean(split(l)[1]).length)).size > 1) return [];
        rows.forEach((l, i) => {
            if (i < n) { const [a, s] = split(l); names.push(a); seqs.push(s); return; }
            const again = l.trim().startsWith(names[i % n].trim() + " ") ? l.trim().slice(names[i % n].trim().length) : l;
            seqs[i % n] += again;
        });
        return names.map((a, i) => record(a, seqs[i]));
    };
    const sequential = split => {
        const out = [];
        for (let i = 0; i < rows.length && out.length < n;) {
            let [a, s] = split(rows[i++]);
            while (clean(s).length < len && i < rows.length) s += rows[i++];
            out.push(record(a, s));
        }
        return out;
    };
    for (const way of [interleaved, sequential]) for (const split of [relaxed, strict]) {
        try { const r = way(split); if (good(r)) return { records: r }; } catch { /* try the next way */ }
    }
    throw new Error(`this PHYLIP file does not contain ${n} sequences of length ${len}`);
}

function nexus(t) {
    t = t.replace(/'(?:[^'\n]|'')*'|\[[^\]]*\]/g, m => /^('|\[&)/.test(m) ? m : ""); // comments, but not inside a name
    const words = s => [...s.matchAll(/'((?:[^']|'')*)'|(\S+)/g)].map(m => m[1] !== undefined ? m[1].replace(/''/g, "'") : m[2]);
    const records = [], trees = [];

    const data = t.match(/begin\s+(?:data|characters)\s*;([^]*?)\bend(?:block)?\s*;/i);
    if (data) {
        const format = (data[1].match(/format([^;]*);/i) || ["", ""])[1];
        const gap = (format.match(/gap\s*=\s*(\S)/i) || [])[1] || "-", missing = (format.match(/missing\s*=\s*(\S)/i) || [])[1] || "?";
        const match = (format.match(/matchchar\s*=\s*(\S)/i) || [])[1];
        const matrix = (data[1].match(/matrix([^;]*);/i) || [])[1];
        const nchar = +(data[1].match(/nchar\s*=\s*(\d+)/i) || [])[1];
        if (matrix) {
            const rows = new Map();
            let open = null; // a sequence that goes on over several lines
            for (const line of matrix.split("\n")) {
                const w = words(line);
                if (w[0]) w[0] = w[0].replace(/_/g, " "); // in NEXUS a_b and 'a b' are the same name
                if (!w.length) continue;
                if (open && !/interleave(?!\s*=\s*no)/i.test(format) && rows.get(open).length < nchar) { rows.set(open, rows.get(open) + w.join("")); continue; }
                open = w[0];
                rows.set(open, (rows.get(open) || "") + w.slice(1).join(""));
            }
            const kind = /datatype\s*=\s*protein/i.test(format) ? "protein" : /datatype\s*=\s*(dna|rna|nucleotide)/i.test(format) ? "dna" : undefined;
            const first = [...rows.values()][0];
            for (const [name, raw] of rows) {
                const s = [...raw].map((c, i) => c === match ? first[i] : c === gap ? "-" : c === missing ? "?" : c).join("");
                records.push(record(name, s, { kind }));
            }
        }
    }

    const block = t.match(/begin\s+trees\s*;([^]*?)\bend(?:block)?\s*;/i);
    if (block) {
        const table = {}, tr = block[1].match(/translate([^;]*);/i);
        if (tr) for (const pair of tr[1].split(",")) { const [k, v] = words(pair); if (k) table[k] = v; }
        for (const m of block[1].matchAll(/\btree\s+[^=]+=\s*(?:\[[^\]]*\]\s*)*(\([^;]*);/gi)) {
            trees.push(m[1].replace(/([(,]\s*)([^\s(),:;'[\]]+)/g, (all, a, k) => table[k] ? `${a}'${table[k].replace(/'/g, "''")}'` : all) + ";");
        }
    }
    return { records, trees };
}


/* ---------- GenBank, GenPept, EMBL and UniProt: with features ---------- */

function location(text) {
    const strand = /complement/.test(text) ? -1 : 1;
    if (text.includes("^")) return { strand, parts: [] }; // a place between two bases
    const parts = [...text.replace(/[A-Za-z_0-9.]+:/g, "").matchAll(/<?(\d+)(?:(?:\.\.|\^|\.)>?(\d+))?/g)].map(m => [m[1] - 1, +(m[2] || m[1])]);
    // complement(join(…)) lists the parts from left to right, join(complement(…),complement(…)) the other way
    if (strand < 0 && !/^complement/.test(text)) parts.reverse();
    return { strand, parts };
}

function label(q, type) { return q.label || q.gene || q.product || q.locus_tag || q.standard_name || q.region_name || q.note || type; }

function flat(t, format) {
    const records = [];
    for (const part of t.split(/^\/\/\s*$/m)) {
        if (!part.trim()) continue;
        const gb = format === "genbank";
        const at = part.search(gb ? /^ORIGIN/m : /^SQ\s/m);
        if (at < 0) continue;
        const head = part.slice(0, at), seq = part.slice(at).split("\n").slice(1).join("").replace(/[\s\d]/g, "");
        const first = part.trimStart().split("\n")[0], uni = !gb && /AA\.\s*$/.test(first);
        const grab = re => [...head.matchAll(re)].map(m => m[1].trim()).join(" ");
        const name = gb ? (first.match(/^LOCUS\s+(.+?)\s+\d+\s+(bp|aa)/) || first.match(/^LOCUS\s+(\S+)/) || ["", ""])[1] : first.slice(5).split(/[\s;]/)[0];
        const desc = gb ? ((head.match(/^DEFINITION\s+([^]*?)(?=^\S)/m) || ["", ""])[1]).replace(/\s+/g, " ").trim() : uni ? (head.match(/^DE\s+\w+: Full=([^;{]+)/m) || ["", ""])[1].trim() : grab(/^DE {3}(.*)$/gm);

        const lines = head.split("\n");
        const table = gb ? lines.slice(lines.findIndex(l => l.startsWith("FEATURES")) + 1) : lines.filter(l => l.startsWith("FT"));
        const features = [];
        let f = null;
        if (!gb || head.includes("\nFEATURES")) for (const l of table) {
            const m = l.match(/^(?: {5}|FT {3})(\S+)\s+(\S.*)$/);
            if (m) features.push(f = { type: m[1], text: m[2] });
            else if (f && /^(FT)?\s{10,}/.test(l)) f.text += "\n" + l.replace(/^FT/, "").trim();
            else if (gb && /^\S/.test(l)) break;
        }
        records.push(record(name, seq, {
            desc, kind: uni || / aa /.test(first) ? "protein" : "dna",
            features: features.map(({ type, text }) => {
                const cut = text.search(/\n\//), q = {};
                for (const m of (cut < 0 ? "" : text.slice(cut)).matchAll(/\n\/([\w-]+)(?:=(?:"((?:[^"]|"")*)"|([^\n]*)))?/g)) q[m[1]] ??= (m[2] ?? m[3] ?? "").replace(/\n/g, m[1] === "translation" ? "" : " ");
                const where = location((cut < 0 ? text : text.slice(0, cut)).replace(/\n/g, ""));
                return { type, label: label(q, type).slice(0, 80), ...where, start: +q.codon_start || 1, translation: q.translation, table: +q.transl_table || 1 };
            }).filter(x => x.type !== "source" && x.parts.length)
        }));
    }
    return { records };
}


/* ---------- Structures: only the sequence of each chain ---------- */

const THREE = { ALA: "A", ARG: "R", ASN: "N", ASP: "D", CYS: "C", GLN: "Q", GLU: "E", GLY: "G", HIS: "H", ILE: "I", LEU: "L", LYS: "K", MET: "M", PHE: "F", PRO: "P", SER: "S", THR: "T", TRP: "W", TYR: "Y", VAL: "V", MSE: "M", SEC: "U", PYL: "O", DA: "A", DC: "C", DG: "G", DT: "T", DU: "U", A: "A", C: "C", G: "G", U: "U", T: "T" };

function pdb(name, t) {
    const chains = {}, from = /^SEQRES/m.test(t) ? "SEQRES" : "ATOM  ";
    let last = "";
    for (const l of t.split("\n")) {
        if (l.startsWith("ENDMDL") && from !== "SEQRES") break;
        if (!l.startsWith(from)) continue;
        if (from === "SEQRES") (chains[l[11]] ||= []).push(...l.slice(19).trim().split(/\s+/));
        else { const id = l.slice(17, 27); if (id !== last) (chains[l[21]] ||= []).push(l.slice(17, 20).trim()); last = id; }
    }
    return { records: Object.entries(chains).map(([c, r]) => record(`${stem(name)}_${c.trim() || "A"}`, r.map(x => THREE[x] || "X").join(""), { desc: `chain ${c}` })) };
}

function mmcif(name, t) {
    const tokens = [...t.matchAll(/^;([^]*?)^;|'((?:[^'\n]|'(?=\S))*)'|"((?:[^"\n]|"(?=\S))*)"|(#[^\n]*)|(\S+)/gm)].filter(m => m[4] === undefined).map(m => m[1] ?? m[2] ?? m[3] ?? m[5]);
    const rows = [];
    for (let i = 0; i < tokens.length; i++) {
        if (tokens[i] === "loop_") {
            const keys = [];
            while (tokens[++i]?.startsWith("_")) keys.push(tokens[i]);
            if (!keys[0]?.startsWith("_entity_poly.")) { i--; continue; }
            while (i < tokens.length && tokens[i] !== "loop_" && !/^(_|data_)/.test(tokens[i])) { rows.push(Object.fromEntries(keys.map((k, j) => [k, tokens[i + j]]))); i += keys.length; }
            i--;
        } else if (tokens[i].startsWith("_entity_poly.")) { rows[0] ||= {}; rows[0][tokens[i]] = tokens[++i]; }
    }
    return { records: rows.filter(r => r["_entity_poly.pdbx_seq_one_letter_code_can"]).map(r => {
        const chain = r["_entity_poly.pdbx_strand_id"] || "A";
        return record(`${stem(name)}_${chain.split(",")[0]}`, r["_entity_poly.pdbx_seq_one_letter_code_can"], { desc: `chain ${chain}` });
    }) };
}


/* ---------- Geneious: XML, in a zip file or not ---------- */

function geneious(t) {
    const xml = new DOMParser().parseFromString(t, "text/xml"), records = [];
    if (xml.querySelector("parsererror")) throw new Error("the XML in it is damaged");
    const child = (e, tag) => [...e.children].find(c => c.tagName === tag);
    const text = (e, tag) => (e && child(e, tag)?.textContent.trim()) || "";
    const plain = s => s.replace(/<[^>]*>/g, "");
    for (const cs of xml.querySelectorAll("charSequence")) {
        const box = cs.parentElement;
        const doc = box.closest("geneiousDocument");
        const only = doc?.querySelectorAll("charSequence").length === 1;
        const name = text(box, "name") || (only && (doc.querySelector("hiddenFields > cache_name")?.textContent.trim())) || `Sequence ${records.length + 1}`;
        const cls = `${box.getAttribute("type") || ""} ${box.getAttribute("class") || ""} ${doc?.getAttribute("class") || ""}`;
        const features = [...(child(box, "sequenceAnnotations")?.children || [])].map(a => {
            const parts = [...a.querySelectorAll("intervals > interval")].map(i => [Math.min(+text(i, "minimumIndex"), +text(i, "maximumIndex")) - 1, Math.max(+text(i, "minimumIndex"), +text(i, "maximumIndex"))]).sort((x, y) => x[0] - y[0]);
            return { type: text(a, "type"), label: plain(text(a, "description")).slice(0, 80), parts, strand: a.querySelector("direction")?.textContent.trim() === "rightToLeft" ? -1 : 1, start: 1, table: 1 };
        }).filter(f => f.parts.length && f.type !== "source");
        records.push(record(name, cs.textContent, { features, desc: text(box, "description"), kind: /amino|protein/i.test(cls) ? "protein" : /nucleotide/i.test(cls) ? "dna" : undefined }));
    }
    if (!records.length) throw new Error("this Geneious file holds no sequences (only a record of an operation, or a format this page cannot read). Export it from Geneious as FASTA or GenBank");
    return { records };
}


/* ---------- Binary files ---------- */

async function inflate(bytes, how) {
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream(how))).arrayBuffer());
}

async function readZip(b) {
    const v = view(b), out = { records: [], trees: [] };
    let e = b.length - 22, problem;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error("the zip file is damaged");
    let at = v.getUint32(e + 16, true);
    for (let i = v.getUint16(e + 10, true); i > 0; i--) {
        const method = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), local = v.getUint32(at + 42, true);
        const nameLength = v.getUint16(at + 28, true), name = decode(b.subarray(at + 46, at + 46 + nameLength));
        at += 46 + nameLength + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
        if (name.endsWith("/") || /(^|\/)(\.|__MACOSX)/.test(name)) continue;
        const from = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true), data = b.subarray(from, from + size);
        try {
            const r = await readFile(name, method === 8 ? await inflate(data, "deflate-raw") : data);
            out.records.push(...r.records); out.trees.push(...r.trees);
        } catch (err) { problem = err; }
    }
    if (!out.records.length && !out.trees.length && problem) throw problem;
    return out;
}

function snapgene(name, b) {
    const v = view(b), xml = s => new DOMParser().parseFromString(s, "text/xml");
    let seq = "", kind, features = [], desc = "";
    for (let at = 0; at + 5 <= b.length;) {
        const type = b[at], length = v.getUint32(at + 1), from = at + 5, body = b.subarray(from, from + length);
        at = from + length;
        if (type === 0 || type === 21 || type === 32) { kind = type === 21 ? "protein" : "dna"; seq = ascii(body, 1); }
        else if (type === 10) features = [...xml(decode(body)).querySelectorAll("Feature")].map(f => {
            const parts = [...f.querySelectorAll("Segment")].filter(s => s.getAttribute("type") !== "gap").map(s => s.getAttribute("range").split("-").map(Number)).map(([x, y]) => [x - 1, y]);
            const q = Object.fromEntries([...f.querySelectorAll("Q")].map(e => { const x = e.querySelector("V"); return [e.getAttribute("name"), x?.getAttribute("text") ?? x?.getAttribute("int") ?? x?.getAttribute("predef") ?? ""]; }));
            const reverse = f.getAttribute("directionality") === "2";
            return { type: f.getAttribute("type") || "", label: f.getAttribute("name") || "Feature", parts, strand: reverse ? -1 : 1, start: +q.codon_start || 1, translation: q.translation?.replace(/[,\s]/g, ""), table: +q.transl_table || 1 };
        }).filter(f => f.parts.length && f.type !== "source");
        else if (type === 6) desc = (xml(decode(body)).querySelector("Description")?.textContent || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    }
    return { records: [record(stem(name), seq, { kind, features, desc })] };
}

function abif(name, b, base) {
    const v = view(b), n = v.getUint32(base + 18), dir = v.getUint32(base + 26) + base, tag = {};
    for (let i = 0; i < n; i++) {
        const e = dir + i * 28, size = v.getUint32(e + 16), from = size <= 4 ? e + 20 : v.getUint32(e + 20) + base;
        tag[ascii(b, e, e + 4) + v.getUint32(e + 4)] = b.subarray(from, from + size);
    }
    const bases = tag.PBAS1 || tag.PBAS2; // 1: edited by the user, 2: from the base caller
    if (!bases) throw new Error("this trace has no called bases");
    const sample = tag.SMPL1 ? latin.decode(tag.SMPL1.subarray(1, 1 + tag.SMPL1[0])).trim() : "";
    return { records: [record(stem(name), latin.decode(bases), { kind: "dna", desc: sample ? `Sanger read, sample ${sample}` : "Sanger read" })] };
}

function scf(name, b) {
    const v = view(b), n = v.getUint32(12), from = v.getUint32(24), v3 = +ascii(b, 36, 40) >= 3;
    let s = "";
    for (let i = 0; i < n; i++) s += String.fromCharCode(v3 ? b[from + n * 8 + i] : b[from + i * 12 + 8]);
    return { records: [record(stem(name), s, { kind: "dna", desc: "Sanger read" })] };
}

function gck(name, b) {
    const v = view(b);
    let at = 24;
    const packet = () => { const n = v.getUint32(at); at += 4 + n; if (at > b.length) throw new Error("the Gene Construction Kit file is damaged"); return at - n; };
    const p = packet(), seq = ascii(b, p + 4, at);
    packet();
    const f = packet(), count = v.getUint16(f + 4), features = [];
    for (let i = 0; i < count; i++) {
        const e = f + 6 + i * 92, strand = b[e + 30] === 1 ? -1 : 1, type = v.getUint16(e + 14);
        const hasName = v.getUint32(e + 48), hasNote = v.getUint32(e + 52), version = b[e + 91];
        let text = "Feature";
        if (hasName) { text = ascii(b, at + 1, at + 1 + b[at]); at += 1 + b[at]; }
        if (hasNote) at += 4 + v.getUint32(at);
        if (!version) features.push({ type: type ? "CDS" : "misc_feature", label: text, parts: [[v.getUint32(e), v.getUint32(e + 4)]], strand, start: 1, table: 1 });
    }
    return { records: [record(stem(name), seq, { kind: "dna", features })] };
}

function xdna(name, b) { // DNA Strider and Serial Cloner
    const v = view(b);
    if (b.length < 112 || b[0] !== 0) throw new Error("this version of the format is not supported");
    const type = b[1], length = v.getUint32(28), note = v.getUint32(96);
    let at = 112 + length + note + 1;
    const seq = ascii(b, 112, 112 + length), desc = ascii(b, 112 + length, 112 + length + note).replace(/\s+/g, " ").trim(), features = [];
    const pascal = () => { const s = ascii(b, at + 1, at + 1 + b[at]); at += 1 + b[at]; return s; };
    if (at < b.length) {
        for (let i = 0; i < 2; i++) { const overhang = Math.abs(+pascal() || 0); at += overhang; }
        for (let i = b[at++]; i > 0 && at < b.length; i--) {
            const text = pascal(); pascal();
            const kind = pascal(), x = +pascal(), y = +pascal(), forward = b[at];
            at += 4; pascal();
            features.push({ type: kind || "misc_feature", label: text || "Feature", parts: [[Math.min(x, y) - 1, Math.max(x, y)]], strand: forward ? 1 : -1, start: 1, table: 1 });
        }
    }
    return { records: [record(stem(name), seq, { kind: type === 4 ? "protein" : "dna", desc, features })] };
}


/* ---------- Genetic code, and the sequence of a feature ---------- */

const BASES = "TCAG", CODE = "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG";
export const CODES = { 1: "Standard", 2: "Vertebrate mitochondrial", 4: "Mold mitochondrial, Mycoplasma", 5: "Invertebrate mitochondrial", 11: "Bacterial" };
const CHANGES = { 2: { AGA: "*", AGG: "*", ATA: "M", TGA: "W" }, 3: { ATA: "M", CTT: "T", CTC: "T", CTA: "T", CTG: "T", TGA: "W" }, 4: { TGA: "W" }, 5: { AGA: "S", AGG: "S", ATA: "M", TGA: "W" } };
const IUPAC = { A: "A", C: "C", G: "G", T: "T", R: "AG", Y: "CT", S: "CG", W: "AT", K: "GT", M: "AC", B: "CGT", D: "AGT", H: "ACT", V: "ACG", N: "ACGT" };
const tables = {};

export function codon(c, table = 1) {
    const t = tables[table] ||= new Map();
    if (t.has(c)) return t.get(c);
    let out = "X";
    if (c === "---") out = "-";
    else {
        const u = c.toUpperCase().replace(/U/g, "T");
        const all = [...u].map(x => IUPAC[x]);
        if (u.length === 3 && all.every(Boolean)) {
            const found = new Set();
            for (const a of all[0]) for (const b of all[1]) for (const d of all[2]) found.add(CHANGES[table]?.[a + b + d] ?? CODE[BASES.indexOf(a) * 16 + BASES.indexOf(b) * 4 + BASES.indexOf(d)]);
            if (found.size === 1) out = [...found][0];
        }
    }
    t.set(c, out);
    return out;
}

export function translate(s, table = 1) {
    let out = "";
    for (let i = 0; i < s.length; i += 3) out += codon(s.slice(i, i + 3).padEnd(3, "-"), table);
    return out;
}

const PAIR = Object.fromEntries([..."ACGTURYSWKMBDHVN-"].map((c, i) => [c, "TGCAAYRSWMKVHDBN-"[i]]));
export const reverseComplement = s => { const rna = /U/i.test(s) && !/T/i.test(s); let out = ""; for (let i = s.length - 1; i >= 0; i--) { const c = PAIR[s[i].toUpperCase()] || s[i]; out += rna && c === "T" ? "U" : c; } return out; };

export function cut(rec, f) {
    // In a plasmid a part can cross the origin; it then ends before it starts
    const s = f.parts.map(([a, b]) => b < a ? rec.seq.slice(a) + rec.seq.slice(0, b) : rec.seq.slice(a, b)).join("");
    return f.strand < 0 && rec.kind === "dna" ? reverseComplement(s) : s;
}
export function cutProtein(rec, f) {
    return (f.translation || translate(cut(rec, f).slice((f.start || 1) - 1).replace(/^((?:...)*)..?$/, "$1"), f.table)).replace(/\*$/, "");
}


/* ---------- Writing ---------- */

const wrap = (s, n) => s.replace(new RegExp(`.{1,${n}}`, "g"), "$&\n").trimEnd();

// Names without spaces, all different, and at most n long
function safeNames(seqs, n = Infinity) {
    const used = new Set();
    return seqs.map(s => {
        const base = s.name.replace(/[\s:;,()[\]'"]+/g, "_");
        let out = base.slice(0, n);
        for (let i = 2; used.has(out); i++) out = base.slice(0, n - `_${i}`.length) + `_${i}`;
        used.add(out);
        return out;
    });
}

const checksum = s => { let c = 0; for (let i = 0; i < s.length; i++) c += (i % 57 + 1) * s.toUpperCase().charCodeAt(i); return c % 10000; };
const STRONG = ["STA", "NEQK", "NHQK", "NDEQ", "QHRK", "MILV", "MILF", "HY", "FYW"], WEAK = ["CSA", "ATV", "SAG", "STNK", "STPA", "SGND", "SNDEQK", "NDEQHK", "NEQHRK", "FVLIM", "HFY"];

function stars(seqs, protein) {
    let out = "";
    for (let i = 0; i < seqs[0].seq.length; i++) {
        const set = new Set(seqs.map(s => s.seq[i]));
        const within = groups => protein && !set.has("-") && groups.some(g => [...set].every(c => g.includes(c)));
        out += set.has("-") ? " " : set.size === 1 ? "*" : within(STRONG) ? ":" : within(WEAK) ? "." : " ";
    }
    return out;
}

export const WRITERS = {
    fasta: { name: "FASTA", ext: "fasta", write: d => d.seqs.map(s => `>${s.name}${s.desc ? " " + s.desc : ""}\n${wrap(s.seq, 60)}\n`).join("") },
    clustal: { name: "Clustal (.aln)", ext: "aln", aligned: true, write(d) {
        const names = safeNames(d.seqs), w = Math.max(...names.map(n => n.length)) + 6, marks = stars(d.seqs, d.kind === "protein"), out = ["CLUSTAL O(1.2.4) multiple sequence alignment", "", ""];
        for (let i = 0; i < marks.length; i += 60) out.push(...d.seqs.map((s, j) => names[j].padEnd(w) + s.seq.slice(i, i + 60)), " ".repeat(w) + marks.slice(i, i + 60), "");
        return out.join("\n") + "\n";
    } },
    phylip: { name: "PHYLIP (relaxed)", ext: "phy", aligned: true, write(d) { const n = safeNames(d.seqs), w = Math.max(...n.map(x => x.length)) + 2; return `${n.length} ${d.seqs[0].seq.length}\n` + d.seqs.map((s, i) => n[i].padEnd(w) + s.seq + "\n").join(""); } },
    nexus: { name: "NEXUS", ext: "nex", aligned: true, write(d) {
        const n = safeNames(d.seqs), w = Math.max(...n.map(x => x.length)) + 2;
        return `#NEXUS\nbegin data;\n  dimensions ntax=${n.length} nchar=${d.seqs[0].seq.length};\n  format datatype=${d.kind === "protein" ? "protein" : "dna"} gap=- missing=?;\n  matrix\n${d.seqs.map((s, i) => "    " + n[i].padEnd(w) + s.seq).join("\n")}\n  ;\nend;\n`;
    } },
    stockholm: { name: "Stockholm", ext: "sto", aligned: true, write(d) { const n = safeNames(d.seqs), w = Math.max(...n.map(x => x.length)) + 2; return `# STOCKHOLM 1.0\n${d.seqs.map((s, i) => s.desc ? `#=GS ${n[i]} DE ${s.desc}\n` : "").join("")}\n${d.seqs.map((s, i) => n[i].padEnd(w) + s.seq).join("\n")}\n//\n`; } },
    msf: { name: "MSF", ext: "msf", aligned: true, write(d) {
        const n = safeNames(d.seqs), w = Math.max(...n.map(x => x.length)) + 2, len = d.seqs[0].seq.length, sums = d.seqs.map(s => checksum(s.seq.replace(/-/g, ".")));
        let out = `!!${d.kind === "protein" ? "AA" : "NA"}_MULTIPLE_ALIGNMENT 1.0\n\n  alignment.msf  MSF: ${len}  Type: ${d.kind === "protein" ? "P" : "N"}  Check: ${sums.reduce((a, b) => a + b, 0) % 10000} ..\n\n`;
        n.forEach((x, i) => { out += ` Name: ${x.padEnd(w)} Len: ${len}  Check: ${sums[i]}  Weight: 1.00\n`; });
        out += "\n//\n\n";
        for (let i = 0; i < len; i += 50) out += d.seqs.map((s, j) => n[j].padEnd(w) + wrap(s.seq.slice(i, i + 50).replace(/-/g, "."), 10).replace(/\n/g, " ")).join("\n") + "\n\n";
        return out;
    } }
};
