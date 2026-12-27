/* =====================================================================
   mechanisms.js: electron-pushing mechanisms

   MECH   the structures and curved arrows drawn when a reaction is clicked
   STEPS  the numbered explanation, in the same order as the arrows
   drawMech(id) puts both into the side panel.
   ===================================================================== */

// ---------- mechanisms (electron-pushing arrows) ----------
// arrows: [from structure, from ref, to structure, to ref, curvature]
function solo(items, arrows, cap) {
  return { items: items, arrows: arrows, cap: cap };
}

// Nucleophile Nu (attacking atom n, atom h loses H+ to a base) attacks atom c of electrophile E.
// arr = arrows inside E, acid = atom of E that picks up H+ (or null).
function mech(Nu, n, h, E, c, arr, acid, cap, bp) {
  const items = [[Nu, 100, 125], [E, 300, 125]];
  const arrows = [];
  if (h !== null) {
    items.push(["B:", bp ? bp[0] : 100, bp ? bp[1] : 45]);
    arrows.push([2, 0, 0, h, 28]);
  }
  arrows.push([0, n, 1, c, -50]);
  arr.forEach(function (a) {
    arrows.push([1, a[0], 1, a[1], -26]);
  });
  if (acid) {
    items.push(["H B", 300, 205]);
    arrows.push([1, acid, items.length - 1, 0, 28]);
  }
  return solo(items, arrows, cap);
}

const THIO = "R .(=O) S CoA";
const PUSH = [["1b", "1s"], ["1-2", "2"]]; // C=O pi bond to O, C–leaving group bond to leaving group
const CARBOXYL = [["1b", "1s"]];
const BOND_LG = [["0-1", "1"]];

const MECH = {
  R1: mech("R . OH", 2, 2, "ADP O Ⓟ", 2, [["1-2", "1"]], null, "→ R–O–Ⓟ + ADP"),
  R2: mech("H₂N .(-R) .(=O) OH", 3, 3, "ADP O Ⓟ", 2, [["1-2", "1"]], null, "→ AA–CO–O–Ⓟ + ADP"),
  R3: mech("tRNA OH", 1, 1, "AA .(=O) O Ⓟ", 1, PUSH, null, "→ AA–CO–O–tRNA + Pi"),
  R6: mech("NADPH", 0, null, "R .(=O) R′", 1, CARBOXYL, "1s", "→ R–CH(OH)–R′ + NADP⁺ (reverse: hydride back to NADP⁺)"),
  R7: mech("NADPH", 0, null, "R .(=O) H", 1, CARBOXYL, "1s", "→ R–CH₂–OH + NADP⁺ (reverse: oxidation)"),
  R8: mech("NADPH", 0, null, THIO, 1, PUSH, "2", "→ R–CHO + CoA–SH + NADP⁺"),
  R10: mech("NADPH", 0, null, "R . =. R", 1, [], "1-2", "→ alkane + NADP⁺ (notes’ example)"),
  R11: mech("NADPH", 0, null, "R . =. .(=O) X", 1, [["1-2", "2-3"], ["3b", "3s"]], "2", "→ saturated acyl; enolate takes H⁺ on the α-C"),
  R12: solo(
    [["R .(-H) .(-H) .(=O) OH", 230, 125], ["B:", 230, 210], ["FAD", 190, 45]],
    [[1, 0, 0, "2s", 25], [0, "2b", 0, "1-2", -25], [0, "1b", 2, 0, -35]],
    "→ R–CH=CH–COOH + FADH₂"
  ),
  R13: mech("H O H", 1, 2, "R . =. .(=O) X", 1, [["1-2", "2-3"], ["3b", "3s"]], "2", "→ R–CH(OH)–CH₂–CO–X"),
  R14: solo(
    [["R .(-OH) .(-H) R", 210, 125], ["H A", 110, 45], ["B:", 211, 210]],
    [[0, "1s", 1, 0, -30], [0, "1b", 0, "1s", -20], [2, 0, 0, "2s", 25], [0, "2b", 0, "1-2", -25]],
    "→ R–CH=CH–R + H₂O"
  ),
  R15: mech("H O H", 1, 2, THIO, 1, PUSH, "2", "→ R–COOH + CoA–SH"),
  R16: mech("Glu .(=O) O⁻", 2, null, "⬡ O ⬡", 0, BOND_LG, "1", "→ glycosyl–O–CO–Glu + HO–sugar"),
  R17: mech("H O H", 1, 2, "⬡ O .(=O) Glu", 0, BOND_LG, null, "→ sugar–OH + Glu–COO⁻"),
  R18: mech("Ser O⁻", 1, null, "R AA₁ NH .(=O) AA₂", 3, [["3b", "3s"], ["2-3", "2"]], "2", "→ AA₂–CO–O–Ser + R–AA₁–NH₂"),
  R19: mech("H O H", 1, 2, "AA₂ .(=O) O Ser", 1, PUSH, null, "→ AA₂–COOH + HO–Ser"),
  R20: solo(
    [["R .(=O) . .(=O) O⁻", 210, 125]],
    [[0, 4, 0, 3, -30], [0, "3-2", 0, "2-1", -30], [0, "1b", 0, "1s", -30]],
    "→ enolate + CO₂ (then H⁺, R21)"
  ),
  R21: solo(
    [["R .(-O⁻) =.", 200, 115], ["H B", 300, 205]],
    [[0, "1s", 0, "1b", -20], [0, "1-2", 1, 0, -35]],
    "→ R–CO–CH₃ (ketone)"
  ),
  R22: solo(
    [["O⁻ .(=O) . .(-R) O Ⓟ", 190, 125]],
    [[0, 0, 0, 1, -30], [0, "1-2", 0, "2-3", -30], [0, "3-4", 0, 4, -30]],
    "→ R–CH=CH₂ + CO₂ + Pi"
  ),
  R23: solo(
    [[".(-H) . =. . O Ⓟ", 190, 115], ["B:", 128, 205]],
    [[0, "3-4", 0, 4, -28], [0, "2-3", 0, "3-4", -28], [1, 0, 0, "0s", 28], [0, "0b", 0, "0-1", -28]],
    "→ conjugated diene + Pi"
  ),
  R24: mech("HO .(=O) . H", 2, 3, THIO, 1, PUSH, "2", "→ R–CO–CH₂–COOH + CoA–SH"),
  R25: mech("R .(=O) . H", 2, 3, THIO, 1, PUSH, "2", "→ 1,3-diketone + CoA–SH"),
  R26: solo(
    [["O⁻ .(=O) . .(=O) S CoA", 210, 125]],
    [[0, 0, 0, 1, -30], [0, "1-2", 0, "2-3", -30], [0, "3b", 0, "3s", -30]],
    "carbanion then attacks acetyl-CoA (as R24); CO₂ released"
  ),
  R27: mech("R .(-O⁻) =.", 2, null, "R′ .(=O) S CoA", 1, PUSH, "2", "→ 1,3-diketone + CoA–SH"),
  R28: mech("CoA S .(=O) . H", 3, 4, "O⁻ .(=O) N biotin", 1, PUSH, "2", "→ ⁻OOC–CH₂–CO–S–CoA + biotin–NH"),
  R35: mech("HO .(=O) . H", 2, 3, "O⁻ .(=O) N biotin", 1, PUSH, "2", "→ HOOC–CH₂–COOH + biotin–NH"),
  R29: solo(
    [["R .(-R) =.", 200, 115], ["H S Cys", 330, 115]],
    [[0, "1-2", 1, 0, -35], [1, "0-1", 1, 1, 20]],
    "→ carbocation [R₂C⁺–CH₃] + Cys–S⁻"
  ),
  R30: solo(
    [["R .(+)(-R) .(-H) R", 200, 115], ["B:", 211, 205]],
    [[1, 0, 0, "2s", 28], [0, "2b", 0, "1-2", -28]],
    "→ alkene (C=C moved)"
  ),
  R31: mech("CH₂ O .(=O) FAC₁ | CH O .(=O) FAC₂ | CH₂ OH", 9, 9, THIO, 1, PUSH, "2", "→ triglyceride + CoA–SH (×3 overall)", [88, 215]),
  R32: mech("R AA₁ NH₂", 2, null, "AA₂ .(=O) O tRNA", 1, PUSH, "2", "→ R–AA₁–NH–CO–AA₂ + HO–tRNA"),
  R33: mech("⬡ OH", 1, 1, "⬡ O UDP", 0, BOND_LG, null, "→ ⬡–O–⬡ + UDP")
};

// reactions that share another reaction’s mechanism drawing
MECH.R34 = MECH.R1;
MECH.R36 = MECH.R1;
MECH.R37 = MECH.R6;
MECH.R38 = MECH.R13;

// ---------- mechanism steps, numbered like the arrows ----------
function acyl(base, nu, lg, acid) {
  const s = [];
  if (base) {
    s.push("A general base (:B⁻) removes H⁺ from " + base + ".");
  }
  s.push(nu + " attacks the δ+ carbonyl carbon (tetrahedral intermediate, the notes’ “5 bonds”).");
  s.push("The C=O π electrons move onto the oxygen.");
  s.push("The oxygen re-forms C=O and the electrons of the C–" + lg + " bond go onto " + lg + ", which leaves.");
  if (acid) {
    s.push(lg + " takes H⁺ from an acid (H–B).");
  }
  return s;
}

function phos(what) {
  return [
    "A general base (:B⁻) removes H⁺ from " + what + ".",
    "The oxygen attacks the terminal phosphorus of ATP (five bonds on P: P=O, two P–O⁻ and the bridging P–O).",
    "The bridging P–O bond breaks and its electrons go onto the ADP oxygen: ADP leaves and the phosphate group stays attached."
  ];
}

const HYDRIDE = "Hydride (H⁻) from NADPH is transferred to the δ+ carbonyl carbon.";
const WATER = "H₂O (making OH⁻, the activated water)";

const STEPS = {
  R1: phos("the alcohol O–H"),
  R2: phos("the carboxylic acid O–H"),
  R3: acyl("the tRNA 3′-OH", "The tRNA oxygen", "phosphate oxygen", false),
  R6: [HYDRIDE, "The C=O π electrons move onto oxygen, giving an alkoxide.", "An acid (H–B) donates H⁺ to the alkoxide oxygen, giving the alcohol. Reverse (oxidation): a base takes the O–H proton and the C–H hydride goes to NADP⁺."],
  R7: [HYDRIDE, "The C=O π electrons move onto oxygen, giving an alkoxide.", "An acid (H–B) donates H⁺ to the alkoxide oxygen, giving the primary alcohol."],
  R8: [HYDRIDE, "The C=O π electrons move onto oxygen (tetrahedral intermediate).", "The oxygen re-forms C=O and the C–S bond electrons go onto sulfur: CoA–S⁻ leaves.", "CoA–S⁻ takes H⁺ from an acid (H–B), giving CoA–SH and the aldehyde."],
  R10: ["Hydride (H⁻) from NADPH is transferred to one alkene carbon.", "The C=C π electrons take H⁺ from an acid (H–B), giving the alkane. (In real enzymes the C=C must be conjugated to a C=O, see R11.)"],
  R11: ["Hydride (H⁻) from NADPH is transferred to the β-carbon.", "The C=C π electrons shift toward the carbonyl carbon (conjugate addition).", "The C=O π electrons move onto oxygen, giving an enolate.", "The α-carbon of the enolate takes H⁺ from an acid (H–B), giving the saturated acyl group."],
  R12: ["A general base (:B⁻) removes the α-hydrogen as H⁺.", "The electrons of that α C–H bond move to form the new C=C bond.", "The β C–H bond electrons leave with the hydrogen as a hydride (H⁻) onto FAD, giving FADH₂."],
  R13: ["A general base (:B⁻) removes H⁺ from H₂O, making OH⁻ (activated water).", "OH⁻ attacks the β-carbon, which is δ+ through the adjacent C=O.", "The C=C π electrons shift toward the carbonyl carbon.", "The C=O π electrons move onto oxygen, giving an enolate.", "The α-carbon takes H⁺ from an acid (H–B), giving the β-hydroxy product."],
  R14: ["The hydroxyl oxygen takes H⁺ from an acid (H–A), making a good leaving group (–OH₂⁺).", "The C–O bond electrons go onto oxygen: H₂O leaves, leaving a carbocation.", "A general base (:B⁻) removes H⁺ from the neighbouring carbon.", "The electrons of that C–H bond form the C=C bond (alkene)."],
  R15: acyl(WATER, "OH⁻", "sulfur", true),
  R16: ["The Glu carboxylate (O⁻) attacks the anomeric carbon C1 (δ+, between two oxygens).", "The C1–O bond to the leaving sugar breaks and its electrons go onto that oxygen.", "The leaving oxygen takes H⁺ from an acid (H–B), giving HO–sugar and a covalent glycosyl–Glu intermediate."],
  R17: ["A general base (:B⁻) removes H⁺ from H₂O, making OH⁻ (activated water).", "OH⁻ attacks the anomeric carbon C1 of the glycosyl–Glu intermediate.", "The C1–O bond to Glu breaks and its electrons go onto the carboxylate, which leaves (Glu–COO⁻ is regenerated)."],
  R18: acyl(null, "The serine alkoxide (Ser–O⁻)", "nitrogen", true),
  R19: acyl(WATER, "OH⁻", "serine oxygen", false),
  R20: ["The carboxylate oxygen re-forms C=O, so the C–C bond to the CH₂ breaks and CO₂ leaves.", "The electrons of that C–C bond move toward the ketone carbon.", "The ketone C=O π electrons move onto oxygen, giving the enolate (carbanion resonance form). H⁺ addition follows in R21."],
  R21: ["The enolate oxygen pushes its electrons back to re-form C=O (carbanion form).", "The carbanion electrons take H⁺ from an acid (H–B) on carbon, giving the ketone."],
  R22: ["The carboxylate oxygen re-forms C=O, so the C–C bond breaks and CO₂ leaves.", "The freed electrons form the new C=C bond toward the carbon carrying the phosphate.", "The C–O bond to phosphate breaks, its electrons go onto oxygen and phosphate (Pi) leaves. P keeps five bonds: P=O, two P–O⁻ and the P–O link."],
  R23: ["The C–O bond electrons go onto the phosphate oxygen, which leaves (Pi), giving an allylic carbocation.", "The C=C π electrons shift to stabilise the cation (allyl resonance).", "A general base (:B⁻) removes H⁺ from the carbon next to the cation.", "The electrons of that C–H bond form the new C=C, giving the conjugated diene."],
  R24: acyl("the α-carbon C–H", "The α-carbon carbanion", "sulfur", true),
  R25: acyl("the ketone α-carbon C–H", "The α-carbon carbanion", "sulfur", true),
  R26: ["The carboxylate oxygen re-forms C=O, so the C–C bond breaks and CO₂ leaves.", "The electrons of that C–C bond move toward the thioester carbonyl carbon (carbanion/enolate).", "The C=O π electrons move onto oxygen. The enolate then attacks acetyl-CoA exactly as in R24."],
  R27: acyl(null, "The enolate α-carbon (C=C electrons)", "sulfur", true),
  R28: acyl("the α-carbon C–H", "The α-carbon carbanion", "nitrogen of biotin", true),
  R29: ["The C=C π electrons take H⁺ from Cys–SH.", "The S–H bond electrons go onto sulfur (Cys–S⁻). A carbocation intermediate is left."],
  R30: ["A general base (:B⁻) removes H⁺ from the carbon next to the carbocation.", "The electrons of that C–H bond form a new C=C bond (the double bond has moved)."],
  R31: acyl("the scaffold’s free O–H", "The alkoxide oxygen", "sulfur", true),
  R32: acyl(null, "The amine nitrogen lone pair", "tRNA oxygen", true),
  R33: ["A general base (:B⁻) removes H⁺ from the acceptor O–H.", "The oxygen attacks the anomeric carbon C1 (δ+, between two oxygens).", "The C1–O bond to UDP breaks and its electrons go onto the UDP oxygen: UDP leaves."]
};

// reactions that share another reaction’s numbered steps
STEPS.R34 = STEPS.R1;
STEPS.R35 = STEPS.R28;
STEPS.R36 = STEPS.R1;
STEPS.R37 = STEPS.R6;
STEPS.R38 = STEPS.R13;

function drawMech(id) {
  const box = document.createElement("div");
  box.innerHTML = "<h3>Mechanism (electron pushing, as in the notes)</h3>";
  info.appendChild(box);
  const m = MECH[id];
  if (!m) {
    box.innerHTML += "<div class=\"mute\"><b>(NO KNOWN MECHANISM)</b> – not drawn in the notes.</div>";
    return;
  }
  const s = el("svg", { viewBox: "0 0 420 260", width: "100%" }, null);
  box.appendChild(s);
  const d = el("defs", {}, s);
  const mk = el("marker", {
    id: "am", viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: "auto"
  }, d);
  el("path", { d: "M0 0L10 5L0 10z", style: "fill:#c0392b" }, mk);
  const P = m.items.map(function (it) {
    return drawStruct(s, it[0], it[1], it[2], 1.3);
  });
  m.arrows.forEach(function (a, i) {
    const p = pt(P[a[0]], String(a[1]));
    const q = pt(P[a[2]], String(a[3]));
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const cx = (p[0] + q[0]) / 2 - (q[1] - p[1]) / len * a[4];
    const cy = (p[1] + q[1]) / 2 + (q[0] - p[0]) / len * a[4];
    const ex = q[0] - cx;
    const ey = q[1] - cy;
    const el2 = Math.hypot(ex, ey) || 1;
    el("path", {
      d: "M" + p[0] + " " + p[1] + "Q" + cx + " " + cy + " " + (q[0] - ex / el2 * 8) + " " + (q[1] - ey / el2 * 8),
      style: "fill:none;stroke:#c0392b;stroke-width:1.5",
      "marker-end": "url(#am)"
    }, s);
    el("text", {
      x: 0.25 * p[0] + 0.5 * cx + 0.25 * q[0],
      y: 0.25 * p[1] + 0.5 * cy + 0.25 * q[1] - 3,
      "text-anchor": "middle",
      style: "fill:#c0392b;font-size:11px;font-weight:700"
    }, s).textContent = i + 1;
  });
  el("text", { x: 210, y: 245, "text-anchor": "middle", style: "fill:var(--fg);font-size:11px" }, s).textContent = m.cap;
  const st = STEPS[id];
  if (st) {
    const ol = document.createElement("ol");
    ol.innerHTML = st.map(function (t) {
      return "<li>" + t + "</li>";
    }).join("");
    box.appendChild(ol);
  }
}
