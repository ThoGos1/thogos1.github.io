/* =====================================================================
   structures.js: draws skeletal structures

   Turns the text notation from STRUCT (data.js) into SVG lines and atom labels.
   drawStruct() returns the position of every atom, so mechanisms.js can point
   electron-pushing arrows at atoms and bonds.
   ===================================================================== */

// Arms stacked vertically, like the triglyceride in the notes: rows are separated by " | ",
// the first atom of every row sits in one column and neighbouring first atoms are bonded.
function drawStack(g, spec, cx, cy, k) {
  const rows = spec.split(" | ");
  const dx = 19 * k;
  const rowH = 28 * k;
  const fs = 9 * k;
  const widest = Math.max.apply(null, rows.map(function (r) {
    return r.split(" ").length;
  }));
  const x0 = cx - (widest - 1) * dx / 2;
  const all = [];
  let prev = null;
  rows.forEach(function (row, r) {
    const n = row.split(" ").length;
    const y = cy + (r - (rows.length - 1) / 2) * rowH;
    const A = drawStruct(g, row, x0 + (n - 1) * dx / 2, y, k, true);
    if (prev) {
      el("line", {
        x1: x0, y1: prev[0].y + fs * 0.6, x2: x0, y2: A[0].y - fs * 0.6,
        style: "stroke:var(--fg);stroke-width:1.2"
      }, g);
    }
    prev = A;
    all.push.apply(all, A);
  });
  return all;
}

// Draws one structure centred on (cx, cy) with scale k; returns atom positions for arrows.
// flat = a straight row with substituents pointing up (used for the arms of stacked structures).
function drawStruct(g, spec, cx, cy, k, flat) {
  if (spec.indexOf(" | ") >= 0) {
    return drawStack(g, spec, cx, cy, k);
  }
  const items = spec.split(" ");
  const dx = 19 * k;
  const amp = 5 * k;
  const len = 12 * k;
  const fs = 9 * k;
  const ink = "stroke:var(--fg);stroke-width:1.2;fill:none";
  const A = [];

  function gap(label) {
    if (label === "Ⓟ") {
      return fs;
    }
    if (label === "⬡") {
      return 12 * k; // radius of the drawn sugar ring, so bonds end on its edge
    }
    return label ? Math.min(label.length, 4) * fs * 0.3 + 1 : 0;
  }

  function bond(x1, y1, x2, y2, dbl, gap1, gap2) {
    const L = Math.hypot(x2 - x1, y2 - y1) || 1;
    const ux = (x2 - x1) / L;
    const uy = (y2 - y1) / L;
    (dbl ? [-1.6 * k, 1.6 * k] : [0]).forEach(function (o) {
      el("line", {
        x1: x1 + ux * gap1 - uy * o, y1: y1 + uy * gap1 + ux * o,
        x2: x2 - ux * gap2 - uy * o, y2: y2 - uy * gap2 + ux * o,
        style: ink
      }, g);
    });
  }

  function label(text, x, y, size) {
    el("text", {
      x: x, y: y + size * 0.35, "font-size": size, "text-anchor": "middle",
      "font-weight": /^(CoA|biotin|tRNA|UDP|Glu|Ser|AA[₁₂]?)$/.test(text) ? 800 : 400,
      style: "fill:var(--fg)"
    }, g).textContent = text;
  }

  items.forEach(function (it, i) {
    const m = it.match(/^(=?)([^(]+)((?:\([=+-][^)]*\))*)$/) || ["", "", it, ""];
    const sub = [];
    let ch = false;
    m[3].replace(/\(([=+-])([^)]*)\)/g, function (all, b, l) {
      if (b === "+") {
        ch = true;
      } else {
        sub.push(b, l);
      }
    });
    const up = flat || i % 2 === 1;
    const y = flat ? cy : cy + (up ? -amp : amp);
    const x = cx + (i - (items.length - 1) / 2) * dx;
    A.push({
      x: x, y: y, sx: x, sy: y + (up ? -len : len),
      lab: m[2] === "." ? "" : m[2], dot: m[2] === ".", dbl: m[1] === "=",
      sb: sub[0], sl: sub[1], chg: ch
    });
  });

  // carbon labels (CH, CH2, CH3, C) from the valence of the bonds drawn
  A.forEach(function (a, i) {
    if (a.dot) {
      let used = 0;
      if (i > 0) {
        used += a.dbl ? 2 : 1;
      }
      if (i < A.length - 1) {
        used += A[i + 1].dbl ? 2 : 1;
      }
      if (a.sb) {
        used += a.sb === "=" ? 2 : 1;
      }
      const h = (a.chg ? 3 : 4) - used;
      a.lab = h > 0 ? "CH" + ["", "", "₂", "₃"][h] : "C";
    }
  });

  A.forEach(function (a, i) {
    if (i > 0) {
      bond(A[i - 1].x, A[i - 1].y, a.x, a.y, a.dbl, gap(A[i - 1].lab), gap(a.lab));
    }
    if (a.sb) {
      // substituent such as =O, -OH or -O-FA2 (a second atom continues sideways, bonded to the first)
      const parts = a.sl.split("-");
      const ly = a.sy + (a.sy < a.y ? -fs * 0.5 : fs * 0.5);
      bond(a.x, a.y, a.sx, ly, a.sb === "=", gap(a.lab), gap(parts[0]));
      label(parts[0], a.sx, ly, fs);
      if (parts[1]) {
        bond(a.sx, ly, a.sx + dx, ly, false, gap(parts[0]), gap(parts[1]));
        label(parts[1], a.sx + dx, ly, fs);
      }
    }
    if (a.chg) {
      label("⊕", a.x + fs * 0.9, a.y - fs * 1.1, fs);
    }
    if (a.lab === "Ⓟ" && k > 1.2) {
      // phosphate with five bonds on P: the linking O, P=O and two P–O⁻
      a.lab = "P";
      bond(a.x, a.y, a.x, a.y - len, true, gap("P"), gap("O"));
      label("O", a.x, a.y - len - fs * 0.5, fs);
      bond(a.x, a.y, a.x + len, a.y, false, gap("P"), gap("O⁻"));
      label("O⁻", a.x + len + fs * 0.6, a.y, fs);
      bond(a.x, a.y, a.x, a.y + len, false, gap("P"), gap("O"));
      label("O⁻", a.x, a.y + len + fs * 0.5, fs);
    }
    if (a.lab) {
      if (a.lab === "⬡") {
        // sugar ring drawn as a real hexagon, so the bond to the O touches it
        const pts = [];
        for (let j = 0; j < 6; j++) {
          pts.push((a.x + 12 * k * Math.cos(j * Math.PI / 3)) + "," + (a.y + 12 * k * Math.sin(j * Math.PI / 3)));
        }
        el("polygon", { points: pts.join(" "), style: ink }, g);
      } else {
        label(a.lab, a.x, a.y, a.lab === "Ⓟ" ? fs * 1.9 : fs);
      }
    }
  });
  return A;
}

// reference to a point of a drawn structure: "n" atom, "ns" substituent end,
// "nb" middle of the vertex-substituent bond, "a-b" middle of bond between atoms a and b
function pt(A, ref) {
  let m = ref.match(/^(\d+)-(\d+)$/);
  if (m) {
    return [(A[m[1]].x + A[m[2]].x) / 2, (A[m[1]].y + A[m[2]].y) / 2];
  }
  m = ref.match(/^(\d+)([sb])$/);
  if (m) {
    const a = A[m[1]];
    return m[2] === "s" ? [a.sx, a.sy] : [(a.x + a.sx) / 2, (a.y + a.sy) / 2];
  }
  return [A[ref].x, A[ref].y];
}
