/*
    The amino acids and the questions about them.

    size:  volume in a protein, in Å³ (Zamyatnin 1972)
    water: hydropathy, higher is more hydrophobic (Kyte & Doolittle 1982)
    pKa:   of the side chain, for those that have one; pI: isoelectric point (Lehninger)
    codons: how many codons it has in the standard genetic code
*/

const AMINO_ACIDS = [
    { name: "Glycine",       code: "G", short: "Gly", size: 60.1,  water: -0.4, pI: 5.97,  codons: 4, chain: "–H" },
    { name: "Alanine",       code: "A", short: "Ala", size: 88.6,  water: 1.8,  pI: 6.01,  codons: 4, chain: "–CH₃" },
    { name: "Serine",        code: "S", short: "Ser", size: 89.0,  water: -0.8, pI: 5.68,  codons: 6, chain: "–CH₂–OH" },
    { name: "Cysteine",      code: "C", short: "Cys", size: 108.5, water: 2.5,  pI: 5.07,  codons: 2, chain: "–CH₂–SH", pKa: 8.18, acid: true },
    { name: "Aspartate",     code: "D", short: "Asp", size: 111.1, water: -3.5, pI: 2.77,  codons: 2, chain: "–CH₂–COO⁻", pKa: 3.65, acid: true },
    { name: "Proline",       code: "P", short: "Pro", size: 112.7, water: -1.6, pI: 6.48,  codons: 4 },
    { name: "Asparagine",    code: "N", short: "Asn", size: 114.1, water: -3.5, pI: 5.41,  codons: 2, chain: "–CH₂–CO–NH₂" },
    { name: "Threonine",     code: "T", short: "Thr", size: 116.1, water: -0.7, pI: 5.87,  codons: 4, chain: "–CH(OH)–CH₃" },
    { name: "Glutamate",     code: "E", short: "Glu", size: 138.4, water: -3.5, pI: 3.22,  codons: 2, chain: "–CH₂–CH₂–COO⁻", pKa: 4.25, acid: true },
    { name: "Valine",        code: "V", short: "Val", size: 140.0, water: 4.2,  pI: 5.97,  codons: 4, chain: "–CH(CH₃)₂" },
    { name: "Glutamine",     code: "Q", short: "Gln", size: 143.8, water: -3.5, pI: 5.65,  codons: 2, chain: "–CH₂–CH₂–CO–NH₂" },
    { name: "Histidine",     code: "H", short: "His", size: 153.2, water: -3.2, pI: 7.59,  codons: 2, chain: "–CH₂–imidazole ring", pKa: 6.00 },
    { name: "Methionine",    code: "M", short: "Met", size: 162.9, water: 1.9,  pI: 5.74,  codons: 1, chain: "–CH₂–CH₂–S–CH₃" },
    { name: "Isoleucine",    code: "I", short: "Ile", size: 166.7, water: 4.5,  pI: 6.02,  codons: 3, chain: "–CH(CH₃)–CH₂–CH₃" },
    { name: "Leucine",       code: "L", short: "Leu", size: 166.7, water: 3.8,  pI: 5.98,  codons: 6, chain: "–CH₂–CH(CH₃)₂" },
    { name: "Lysine",        code: "K", short: "Lys", size: 168.6, water: -3.9, pI: 9.74,  codons: 2, chain: "–(CH₂)₄–NH₃⁺", pKa: 10.53 },
    { name: "Arginine",      code: "R", short: "Arg", size: 173.4, water: -4.5, pI: 10.76, codons: 6, chain: "–(CH₂)₃–NH–C(NH₂)₂⁺", pKa: 12.48 },
    { name: "Phenylalanine", code: "F", short: "Phe", size: 189.9, water: 2.8,  pI: 5.48,  codons: 2, chain: "–CH₂–C₆H₅" },
    { name: "Tyrosine",      code: "Y", short: "Tyr", size: 193.6, water: -1.3, pI: 5.66,  codons: 2, chain: "–CH₂–C₆H₄–OH", pKa: 10.07, acid: true },
    { name: "Tryptophan",    code: "W", short: "Trp", size: 227.8, water: -0.9, pI: 5.89,  codons: 1, chain: "–CH₂–indole ring" },
];

// yes: right answers. unsure: could be argued about, so never used in the same question
const GROUPS = [
    { is: "has an aromatic side chain", yes: "FWY", unsure: "H", why: "Phe, Tyr and Trp are the classic aromatic ones." },
    { is: "contains sulfur", yes: "CM", why: "Only Cys and Met contain sulfur." },
    { is: "has a hydroxyl (–OH) group in its side chain", yes: "STY", unsure: "DE", why: "Ser, Thr and Tyr have a hydroxyl group." },
    { is: "has an amide in its side chain", yes: "NQ", why: "Asn and Gln are the amides of Asp and Glu." },
    { is: "has a carboxyl group in its side chain", yes: "DE", why: "Asp and Glu have a side-chain carboxyl group." },
    { is: "has a basic side chain", yes: "KRH", why: "Lys, Arg and His are the basic ones." },
    { is: "is a branched-chain amino acid (BCAA)", yes: "VLI", unsure: "T", why: "The BCAAs are Val, Leu and Ile." },
    { is: "is essential in the human diet", yes: "HILKMFTWV", unsure: "RCQGPY", why: "The nine essential ones are His, Ile, Leu, Lys, Met, Phe, Thr, Trp and Val." },
];

// ask: the question, yes: right answers, unsure: left out of the wrong answers
const FACTS = [
    { ask: "Which amino acid has no chiral α-carbon?", yes: "G", why: "Its side chain is just an H, so the α-carbon has two of them." },
    { ask: "Which amino acid has its side chain bonded back to the backbone nitrogen?", yes: "P", why: "This ring makes proline rigid." },
    { ask: "Which amino acid gives the backbone the most flexibility?", yes: "G", why: "With only an H as side chain, there is little in the way." },
    { ask: "Which amino acid is known for breaking α-helices because its nitrogen has no H to donate?", yes: "P", unsure: "G", why: "In a peptide, proline’s nitrogen has no H for the hydrogen bond." },
    { ask: "Which amino acid can form disulfide bonds?", yes: "C", why: "Two cysteines are oxidised to –S–S–." },
    { ask: "Which amino acid absorbs the most UV light at 280 nm?", yes: "W", why: "Tryptophan absorbs about four times as much as tyrosine." },
    { ask: "Which side chain has a pKa closest to physiological pH?", yes: "H", unsure: "C", why: "With a pKa of about 6, histidine can both take up and give off a proton." },
    { ask: "Which amino acid has a second chiral centre, in its side chain?", yes: "IT", why: "Only Ile and Thr have a chiral β-carbon." },
    { ask: "Which amino acid does the start codon AUG code for?", yes: "M", why: "AUG is methionine’s only codon." },
    { ask: "Which amino acid is most often phosphorylated by human protein kinases?", yes: "S", unsure: "TYH", why: "Most phosphorylation is on Ser, then Thr, then Tyr." },
    { ask: "On which amino acid does N-linked glycosylation happen?", yes: "N", why: "The sugar is attached to the amide nitrogen of Asn, in Asn-X-Ser/Thr." },
    { ask: "After which amino acid does trypsin cut?", yes: "KR", why: "Trypsin cuts after Lys and Arg." },
    { ask: "After which amino acid does chymotrypsin prefer to cut?", yes: "FYW", unsure: "LMH", why: "Chymotrypsin prefers the large aromatic ones: Phe, Tyr and Trp." },
    { ask: "To which amino acid is ubiquitin usually attached?", yes: "K", unsure: "CST", why: "Ubiquitin is linked to the amino group of lysine." },
    { ask: "Which amino acid is serotonin made from?", yes: "W", why: "Tryptophan is turned into 5-HTP and then serotonin." },
    { ask: "Which amino acid is dopamine made from?", yes: "Y", unsure: "F", why: "Tyrosine is turned into L-DOPA and then dopamine." },
    { ask: "Which amino acid is histamine made from?", yes: "H", why: "Histidine loses CO₂ and becomes histamine." },
    { ask: "Which amino acid is GABA made from?", yes: "E", unsure: "Q", why: "Glutamate loses CO₂ and becomes GABA." },
    { ask: "Which amino acid is nitric oxide (NO) made from?", yes: "R", why: "Nitric oxide synthase turns arginine into citrulline and NO." },
];


// ---------- Small helpers ----------

const pick = list => list[Math.floor(Math.random() * list.length)];

function shuffle(list) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

const some = (n, list) => shuffle(list).slice(0, n);
const inside = letters => AMINO_ACIDS.filter(a => letters.includes(a.code));
const outside = letters => AMINO_ACIDS.filter(a => !letters.includes(a.code));
const rounded = n => (Math.round(n * 10) / 10).toFixed(1); // toFixed alone makes 3.65 into 3.6
const signed = n => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n);

// Which charge the side chain mostly has at this pH. null when it is too close to the pKa to say
function charge(a, pH) {
    if (!a.pKa) return 0;
    if (Math.abs(pH - a.pKa) < 1.2) return null;
    return a.acid ? (pH > a.pKa ? -1 : 0) : (pH < a.pKa ? 1 : 0);
}

// Question from amino acids. note(a) is what is shown next to each of them after answering
function choose(topic, question, right, wrong, note, why = "") {
    if (!right || wrong.length < 3) return null;
    return { topic, question, why, right: right.name, options: shuffle([right, ...some(3, wrong)]).map(a => ({ text: a.name, note: note(a) })) };
}

function values(topic, question, right, wrong, why) {
    return { topic, question, why, right, options: shuffle([right, ...some(3, wrong)]).map(text => ({ text, note: "" })) };
}

// The highest or lowest of four, when the winner is at least "gap" ahead of the rest
function extreme(topic, question, key, sign, gap, note) {
    const four = some(4, AMINO_ACIDS).sort((a, b) => sign * (b[key] - a[key]));
    if (sign * (four[0][key] - four[1][key]) < gap) return null;
    return choose(topic, question, four[0], four.slice(1), note);
}


// ---------- The kinds of questions. One that returns null is tried again ----------

const volume = a => `${Math.round(a.size)} Å³`;
const pKaOf = a => a.pKa ? `pKa ${rounded(a.pKa)}` : "no charge";
const hydropathy = a => signed(a.water);

const KINDS = [
    function closestInSize() {
        const [target, ...others] = some(5, AMINO_ACIDS), far = a => Math.abs(a.size - target.size);
        others.sort((a, b) => far(a) - far(b));
        if (far(others[1]) - far(others[0]) < 12) return null;
        return choose("Size", `Which amino acid is closest in size to ${target.name.toLowerCase()}?`, others[0], others.slice(1), volume, `${target.name} takes up ${volume(target)}.`);
    },
    () => Math.random() < 0.5 ? extreme("Size", "Which of these amino acids is the largest?", "size", 1, 8, volume) : extreme("Size", "Which of these amino acids is the smallest?", "size", -1, 8, volume),

    function sameCharge() { // histidine is left out: it is partly charged at pH 7
        const all = outside("H"), target = Math.random() < 0.7 ? pick(inside("DEKR")) : pick(outside("HDEKR")), own = charge(target, 7) ?? 0;
        const of = a => charge(a, 7) ?? 0;
        return choose("Charge", `Which side chain has the same charge as ${target.name.toLowerCase()} at pH 7?`, pick(all.filter(a => a !== target && of(a) === own)), all.filter(a => of(a) !== own), a => signed(of(a)), `${target.name}: ${signed(own)}.`);
    },
    function chargeAtPH() {
        const pH = pick([2, 5, 7, 9, 11.5]), want = pick([1, -1]), four = some(4, AMINO_ACIDS), charges = four.map(a => charge(a, pH));
        if (charges.includes(null) || charges.filter(c => c === want).length !== 1) return null;
        const right = four[charges.indexOf(want)];
        return choose("Charge", `Which side chain is mostly ${want > 0 ? "positively" : "negatively"} charged at pH ${pH}?`, right, four.filter(a => a !== right), a => a.pKa ? `${pKaOf(a)}, ${signed(charge(a, pH))}` : "no charge",
            want > 0 ? "A basic side chain is positive below its pKa." : "An acidic side chain is negative above its pKa.");
    },

    function pKaValue() {
        const target = pick(AMINO_ACIDS.filter(a => a.pKa)), chosen = [target];
        for (const a of shuffle(AMINO_ACIDS.filter(a => a.pKa))) {
            if (chosen.every(b => Math.abs(a.pKa - b.pKa) > 1.2)) chosen.push(a);
        }
        if (chosen.length < 4) return null;
        const text = a => `about ${rounded(a.pKa)}`;
        return values("pKa", `What is the side-chain pKa of ${target.name.toLowerCase()}?`, text(target), chosen.slice(1).map(text), `${target.name}’s side chain is ${target.acid ? "an acid" : "a base"}: it is ${target.acid ? "neutral below and negative above" : "positive below and neutral above"} its pKa.`);
    },
    function whoseValue() {
        const target = pick(AMINO_ACIDS.filter(a => a.pKa));
        return choose("pKa", `Which side chain has a pKa of about ${rounded(target.pKa)}?`, target, AMINO_ACIDS.filter(a => a.pKa && Math.abs(a.pKa - target.pKa) > 1.2), pKaOf);
    },
    () => Math.random() < 0.5 ? extreme("Isoelectric point", "Which of these amino acids has the highest pI?", "pI", 1, 1, a => `pI ${a.pI.toFixed(1)}`) : extreme("Isoelectric point", "Which of these amino acids has the lowest pI?", "pI", -1, 1, a => `pI ${a.pI.toFixed(1)}`),

    () => Math.random() < 0.5 ? extreme("Hydrophobicity", "Which of these amino acids is the most hydrophobic?", "water", 1, 1.5, hydropathy) : extreme("Hydrophobicity", "Which of these amino acids is the most hydrophilic?", "water", -1, 1.5, hydropathy),

    function group() {
        const g = pick(GROUPS);
        return choose("Properties", `Which amino acid ${g.is}?`, pick(inside(g.yes)), outside(g.yes + (g.unsure || "")), () => "", g.why);
    },
    function oddOneOut() {
        const g = pick(GROUPS.filter(g => g.yes.length >= 3));
        const question = g.is.startsWith("has a") ? g.is.replace(/^has an? /, "does not have a ").replace("a aromatic", "an aromatic") : g.is.replace(/^is /, "is not ");
        return choose("Properties", `Which amino acid ${question}?`, pick(outside(g.yes + (g.unsure || ""))), inside(g.yes), () => "", g.why);
    },
    function fact() {
        const f = pick(FACTS);
        return choose("Good to know", f.ask, pick(inside(f.yes)), outside(f.yes + (f.unsure || "")), () => "", f.why);
    },

    function letterOf() {
        const target = pick(AMINO_ACIDS), first = AMINO_ACIDS.filter(a => a !== target && (a.name[0] === target.name[0] || target.name.toUpperCase().includes(a.code)));
        const wrong = [...some(2, first), ...shuffle(AMINO_ACIDS.filter(a => a !== target && !first.includes(a)))].slice(0, 3);
        return values("Codes", `What is the one-letter code for ${target.name.toLowerCase()}?`, target.code, wrong.map(a => a.code), `${target.name} is ${target.short} or ${target.code}.`);
    },
    function whoseLetter() {
        const target = pick(AMINO_ACIDS);
        return choose("Codes", `Which amino acid has the one-letter code ${target.code}?`, target, outside(target.code), a => a.code);
    },
    function sideChain() {
        const target = pick(AMINO_ACIDS.filter(a => a.chain));
        return choose("Structure", `Which amino acid has the side chain ${target.chain}?`, target, AMINO_ACIDS.filter(a => a.chain && a !== target), a => a.chain);
    },
    function codons() {
        const target = pick(AMINO_ACIDS), text = n => `${n} codon${n === 1 ? "" : "s"}`;
        return values("Genetic code", `How many codons code for ${target.name.toLowerCase()}?`, text(target.codons), [1, 2, 3, 4, 6].filter(n => n !== target.codons).map(text), "Met and Trp have 1, Ile has 3, and Leu, Ser and Arg have 6. The others have 2 or 4.");
    },
];

// Goes through all kinds in a random order before starting over, and never repeats a recent question
let bag = [];
const recent = [];

function newQuestion() {
    if (!bag.length) bag = shuffle(KINDS);
    const make = bag.pop();
    let q = null;
    for (let i = 0; i < 500 && (!q || recent.includes(q.question + q.right)); i++) {
        q = make() || q;
    }
    recent.push(q.question + q.right);
    if (recent.length > 40) recent.shift();
    return q;
}
