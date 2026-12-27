/* =====================================================================
   app.js: builds the page

   Creates the map (boxes, arrows, islands), the side panel, the route finder,
   the reaction database table and the tabs. It reads everything from the other files.
   ===================================================================== */

// circled charges like in the notes: + becomes ⊕ and − becomes ⊖
// Also swaps the tiny unicode subscripts for real subscripts (<sub> in HTML, a smaller shifted tspan in SVG).
function ionize(root) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  let t = w.nextNode();
  while (t) {
    nodes.push(t);
    t = w.nextNode();
  }
  nodes.forEach(function (node) {
    const s = node.nodeValue.replace(/⁺/g, "⊕").replace(/⁻/g, "⊖");
    const parent = node.parentNode;
    // option and title elements can only hold plain text
    if (!/[₀-₉]/.test(s) || parent.nodeName === "OPTION" || parent.nodeName === "title") {
      node.nodeValue = s;
      return;
    }
    const inSvg = parent.namespaceURI === NS;
    const frag = document.createDocumentFragment();
    let lowered = false;
    s.split(/([₀-₉]+)/).forEach(function (part) {
      if (!part) {
        return;
      }
      if (/^[₀-₉]+$/.test(part)) {
        const digits = part.replace(/[₀-₉]/g, function (c) {
          return String(c.charCodeAt(0) - 0x2080);
        });
        const sub = inSvg ? document.createElementNS(NS, "tspan") : document.createElement("sub");
        if (inSvg) {
          sub.setAttribute("dy", "0.28em");
          sub.setAttribute("font-size", "80%");
          lowered = true;
        }
        sub.textContent = digits;
        frag.appendChild(sub);
      } else if (inSvg && lowered) {
        const back = document.createElementNS(NS, "tspan");
        back.setAttribute("dy", "-0.28em");
        back.textContent = part;
        frag.appendChild(back);
        lowered = false;
      } else {
        frag.appendChild(document.createTextNode(part));
      }
    });
    parent.replaceChild(frag, node);
  });
}

const $ = function (id) {
  return document.getElementById(id);
};
const svg = $("svg");
const info = $("info");
const hidden = {};
let hl = null;
let lastPaths = [];

const FIXED = {};
ISLANDS.forEach(function (isl) {
  isl[0].forEach(function (id) {
    FIXED[id] = true;
  });
});

// half width of a node box: wide enough for the title and for the drawn structure
function boxHalfWidth(n) {
  const items = Math.max.apply(null, STRUCT[n[0]].split(" | ").map(function (r) {
    return r.split(" ").length;
  }));
  const w = Math.max(52, 3.1 * n[1].length + 10, (items - 1) * 9.5 + 26);
  return n[3] === "e" ? w + 16 : w;
}

const N = {};
NODES.forEach(function (n) {
  N[n[0]] = {
    label: n[1], f: n[2], k: n[3],
    x: (n[4] + (FIXED[n[0]] ? 0 : OX)) * SX,
    y: (n[5] + (FIXED[n[0]] ? 0 : OY)) * SY,
    hw: boxHalfWidth(n),
    hh: STRUCT[n[0]].indexOf(" | ") >= 0 ? 62 : HH // stacked structures get taller boxes
  };
});

const RB = {};
const R = RX.map(function (r) {
  const o = {
    id: r[0],
    name: r[1],
    t: r[2], // reaction type letter, see TYPES
    s: r[3], // substrates (any one of them starts the reaction)
    w: r[4], // co-substrates that must be made first
    p: r[5], // products
    cof: r[6],
    enz: r[7],
    rel: r[8],
    req: r[9],
    rev: r[10],
    pg: r[11],
    // optional hand-placed position of the reaction dot, moved and scaled like the boxes
    h: r[12] && [(r[12][0] + OX) * SX, (r[12][1] + OY) * SY]
  };
  RB[o.id] = o;
  return o;
});

function mean(ids, key) {
  let sum = 0;
  ids.forEach(function (i) {
    sum += N[i][key];
  });
  return sum / ids.length;
}

R.forEach(function (r) {
  if (!r.h) {
    const ids = r.s.concat(r.p);
    r.h = [mean(ids, "x"), mean(ids, "y")];
  }
});

function plain(ids) {
  return ids.map(function (x) {
    return N[x].label;
  }).join(" / ");
}

function links(ids) {
  return ids.map(function (x) {
    return "<a data-n=\"" + x + "\">" + N[x].label + "</a>";
  }).join(" / ");
}

// ---------- drawing ----------
function el(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) {
    e.setAttribute(k, attrs[k]);
  }
  if (parent) {
    parent.appendChild(e);
  }
  return e;
}

// point on the border of node n, seen from point p
function clip(n, p) {
  const dx = p[0] - n.x;
  const dy = p[1] - n.y;
  const t = Math.min(1, n.hw / (Math.abs(dx) || 0.001), n.hh / (Math.abs(dy) || 0.001));
  return [n.x + dx * t, n.y + dy * t];
}

function line(g, x1, y1, x2, y2, col, extra) {
  const a = { x1: x1, y1: y1, x2: x2, y2: y2, stroke: col };
  for (const k in extra) {
    a[k] = extra[k];
  }
  el("line", a, g);
}

const defs = el("defs", {}, svg);
Object.keys(TYPES).forEach(function (t) {
  const m = el("marker", {
    id: "m" + t, viewBox: "0 0 10 10", refX: 9, refY: 5,
    markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse"
  }, defs);
  el("path", { d: "M0 0L10 5L0 10z", fill: TYPES[t][1] }, m);
});

// islands are drawn in their own framed areas (dotted frame = semi-island)
const bg = el("g", {}, svg);
ISLANDS.forEach(function (isl) {
  const xs = isl[0].map(function (id) { return N[id].x; });
  const ys = isl[0].map(function (id) { return N[id].y; });
  const x0 = Math.min.apply(null, xs) - HW - 40;
  const y0 = Math.min.apply(null, ys) - HH - 50;
  // bottom edge: below the tallest box, with extra room when the title sits at the bottom
  const y1 = Math.max.apply(null, isl[0].map(function (id) {
    return N[id].y + N[id].hh;
  })) + 40 + (isl[3] ? 26 : 0);
  el("rect", {
    x: x0, y: y0, rx: 18,
    width: Math.max.apply(null, xs) + HW + 40 - x0,
    height: y1 - y0,
    style: "fill:var(--card);fill-opacity:0.6;stroke:var(--line);stroke-width:2;stroke-dasharray:" + isl[2]
  }, bg);
  el("text", { x: x0 + 14, y: isl[3] ? y1 - 14 : y0 + 24, style: "fill:var(--mute);font-size:15px;font-weight:600" }, bg).textContent = isl[1];
});

const edgeLayer = el("g", {}, svg);
const nodeLayer = el("g", {}, svg);

R.forEach(function (r) {
  const col = TYPES[r.t][1];
  const h = r.h;
  const g = el("g", { "class": "rx", "data-r": r.id, "data-t": r.t }, edgeLayer);

  r.s.forEach(function (id) {
    const a = clip(N[id], h);
    const extra = r.rev === "⇌" ? { "marker-start": "url(#m" + r.t + ")" } : {};
    line(g, a[0], a[1], h[0], h[1], col, extra);
  });
  r.w.forEach(function (id) {
    const a = clip(N[id], h);
    line(g, a[0], a[1], h[0], h[1], col, { "stroke-dasharray": "4 3" });
  });
  r.p.forEach(function (id) {
    const a = clip(N[id], h);
    line(g, h[0], h[1], a[0], a[1], col, { "marker-end": "url(#m" + r.t + ")" });
  });

  el("circle", { cx: h[0], cy: h[1], r: 8, fill: col }, g);
  const parts = r.cof.split(" (");
  const cofText = parts[0] === "—" ? "" : parts[0];
  const noteText = parts[1] ? "(" + parts[1] : (MECH[r.id] ? "" : "(NO KNOWN MECHANISM)");
  // what leaves, in brackets (plural when several things leave)
  const relText = r.rel ? "(" + r.rel + (/[+,×]/.test(r.rel) ? " leave)" : " leaves)") : "";
  // Labels sit beside the hub. On a horizontal arrow they go above (released products below),
  // close to the line if the gap between the boxes is wide enough, otherwise above/below the boxes.
  const a = N[r.s[0]];
  const b = N[r.p[0]];
  const horiz = Math.abs(b.y - a.y) < 0.2 * Math.abs(b.x - a.x);
  const room = Math.abs(b.x - a.x) - a.hw - b.hw;
  const off = room > Math.max(cofText.length, noteText.length) * 5.4 + 12 ? 0 : HH;
  const pos = horiz
    ? [[h[0], h[1] - off - 26], [h[0], h[1] - off - 14], [h[0], h[1] + off + 24], "middle"]
    : [[h[0] + 11, h[1] - 2], [h[0] + 11, h[1] + 10], [h[0] + 11, h[1] + 22], "start"];
  [[cofText, "cl", pos[0]], [noteText, "cl cn", pos[1]], [relText, "rl", pos[2]]].forEach(function (t) {
    const e = el("text", { x: t[2][0], y: t[2][1], "text-anchor": pos[3], "class": t[1] }, g);
    e.textContent = t[0];
    if (t[1] === "cl") {
      e.setAttribute("fill", col);
    }
  });
  el("title", {}, g).textContent = r.id + " " + r.name;
});

NODES.forEach(function (n) {
  const g = el("g", { "class": "node k-" + n[3], "data-n": n[0] }, nodeLayer);
  const nd = N[n[0]];
  el("rect", { x: nd.x - nd.hw, y: nd.y - nd.hh, width: 2 * nd.hw, height: 2 * nd.hh, rx: 8 }, g);
  el("text", { x: nd.x, y: nd.y - nd.hh + 16, "font-size": 10, "font-weight": 600 }, g).textContent = n[1];
  drawStruct(g, STRUCT[n[0]], nd.x, nd.y + 14, 1);
  if (n[3] === "e") {
    // pac-man: this intermediate is covalently bound to the enzyme
    const px = nd.x + nd.hw - 16;
    const py = nd.y - HH + 16;
    el("path", {
      d: "M" + px + " " + py + "L" + (px + 7.4) + " " + (py - 5.2) + "A9 9 0 1 0 " + (px + 7.4) + " " + (py + 5.2) + "Z",
      style: "fill:#f5c400;stroke:#444;stroke-width:1"
    }, g);
    el("circle", { cx: px - 1, cy: py - 4.5, r: 1.3, style: "fill:#222" }, g);
  }
});

// ---------- focus and filters ----------
function refresh() {
  document.querySelectorAll(".rx").forEach(function (g) {
    g.style.display = hidden[g.getAttribute("data-t")] ? "none" : "";
    g.classList.toggle("dim", !!hl && !hl.r[g.getAttribute("data-r")]);
  });
  document.querySelectorAll(".node").forEach(function (g) {
    g.classList.toggle("dim", !!hl && !hl.n[g.getAttribute("data-n")]);
  });
  svg.classList.toggle("nocof", !$("cof").checked);
  svg.classList.toggle("showrel", $("rel").checked);
  ionize(info);
}

Object.keys(TYPES).forEach(function (t) {
  const c = document.createElement("span");
  c.className = "chip";
  c.style.borderLeftColor = TYPES[t][1];
  c.textContent = TYPES[t][0];
  c.onclick = function () {
    hidden[t] = !hidden[t];
    c.classList.toggle("off", !!hidden[t]);
    refresh();
  };
  $("legend").appendChild(c);
});

// ---------- detail panel ----------
function list(items, sym) {
  if (!items.length) {
    return "<div class=\"mute\">none in the notes</div>";
  }
  return "<ul>" + items.map(function (it) {
    return "<li><a data-r=\"" + it[0].id + "\">" + it[0].id + " " + it[0].name + "</a> " + sym + " " +
      plain(it[1]) + " <small>[" + it[0].cof + "]</small></li>";
  }).join("") + "</ul>";
}

function showNode(id) {
  const fn = {};
  const fr = {};
  const made = [];
  const used = [];
  fn[id] = true;
  R.forEach(function (r) {
    const inP = r.p.indexOf(id) >= 0;
    const inS = r.s.indexOf(id) >= 0;
    const inW = r.w.indexOf(id) >= 0;
    const both = r.rev === "⇌";
    if (!inP && !inS && !inW) {
      return;
    }
    fr[r.id] = true;
    r.s.concat(r.w, r.p).forEach(function (x) {
      fn[x] = true;
    });
    if (inP) { made.push([r, r.s]); }
    if (inS || inW) { used.push([r, r.p]); }
    if (both && inS) { made.push([r, r.p]); }
    if (both && inP) { used.push([r, r.s]); }
  });
  const n = N[id];
  info.innerHTML = "<b>" + n.label + "</b> <code>" + n.f + "</code><br><i>" + KINDS[n.k] + "</i>" +
    "<h3>Made by</h3>" + list(made, "←") + "<h3>Can become</h3>" + list(used, "→");
  hl = { n: fn, r: fr };
  refresh();
}

function showRx(id) {
  const r = RB[id];
  const fn = {};
  const fr = {};
  fr[id] = true;
  r.s.concat(r.w, r.p).forEach(function (x) {
    fn[x] = true;
  });
  info.innerHTML = "<b>" + r.id + " · " + r.name + "</b><br>" +
    "<span style=\"color:" + TYPES[r.t][1] + "\">■ " + TYPES[r.t][0] + "</span><br>" +
    links(r.s) + (r.w.length ? " + " + links(r.w) + " <i>(make first)</i>" : "") +
    (r.rev === "⇌" ? " ⇌ " : " → ") + links(r.p) + (r.rel ? " + " + r.rel : "") +
    "<br><b>Cofactors:</b> " + r.cof +
    "<br><b>Enzyme class:</b> " + r.enz +
    "<br><b>Requirement:</b> " + r.req +
    "<br><b>Reversibility:</b> " + REV[r.rev] + " · notes p. " + r.pg;
  drawMech(r.id);
  hl = { n: fn, r: fr };
  refresh();
}

// ---------- route finder ----------
const adj = {};

function link(x, y, r, back) {
  (adj[x] = adj[x] || []).push({ from: x, to: y, r: r, back: back });
}

R.forEach(function (r) {
  r.s.forEach(function (s) {
    r.p.forEach(function (p) {
      link(s, p, r, false);
      if (r.rev === "⇌") {
        link(p, s, r, true);
      }
    });
  });
});

function findPaths(a, b) {
  const out = [];
  (function walk(node, seen, path) {
    if (node === b) {
      out.push(path);
      return;
    }
    if (path.length >= 7) {
      return;
    }
    (adj[node] || []).forEach(function (e) {
      if (seen.indexOf(e.to) < 0) {
        walk(e.to, seen.concat(e.to), path.concat([e]));
      }
    });
  })(a, [a], []);
  out.sort(function (x, y) {
    return x.length - y.length;
  });
  return out.filter(function (p) {
    return p.length <= out[0].length + 1;
  }).slice(0, 5);
}

function highlight(i) {
  const p = lastPaths[i];
  const fn = {};
  const fr = {};
  fn[p[0].from] = true;
  p.forEach(function (e) {
    fr[e.r.id] = true;
    fn[e.to] = true;
    e.r.w.forEach(function (x) {
      fn[x] = true;
    });
  });
  hl = { n: fn, r: fr };
  refresh();
}

function showPaths(a, b) {
  if (a === b) {
    info.innerHTML = "Pick two different molecules.";
    return;
  }
  lastPaths = findPaths(a, b);
  if (!lastPaths.length) {
    info.innerHTML = "<b>No route</b> from " + N[a].label + " to " + N[b].label + " in these notes.";
    return;
  }
  let html = "<b>" + N[a].label + " → " + N[b].label + "</b>";
  lastPaths.forEach(function (p, i) {
    html += "<h3><a data-p=\"" + i + "\">Route " + (i + 1) + "</a> · " + p.length + " steps</h3><ol>";
    p.forEach(function (e) {
      html += "<li><a data-r=\"" + e.r.id + "\">" + e.r.name + "</a> → " + N[e.to].label +
        " <small>[" + e.r.cof + "]" + (e.back ? ", reverse direction" : "") +
        (e.r.w.length ? ", needs " + plain(e.r.w) : "") + "</small></li>";
    });
    html += "</ol>";
  });
  info.innerHTML = html;
  highlight(0);
}

// ---------- events ----------
[$("from"), $("to")].forEach(function (s) {
  NODES.forEach(function (n) {
    const o = document.createElement("option");
    o.value = n[0];
    o.textContent = n[1] + "  " + n[2];
    s.appendChild(o);
  });
});
$("from").value = "acid";
$("to").value = "alkene";
$("go").onclick = function () {
  showPaths($("from").value, $("to").value);
};
$("cof").onchange = refresh;
$("rel").onchange = refresh;

svg.onclick = function (ev) {
  const t = ev.target.closest("[data-n], [data-r]");
  if (!t) {
    hl = null;
    refresh();
  } else if (t.hasAttribute("data-n")) {
    showNode(t.getAttribute("data-n"));
  } else {
    showRx(t.getAttribute("data-r"));
  }
};

info.onclick = function (ev) {
  const a = ev.target.closest("a");
  if (!a) {
    return;
  }
  if (a.hasAttribute("data-r")) {
    showRx(a.getAttribute("data-r"));
  } else if (a.hasAttribute("data-n")) {
    showNode(a.getAttribute("data-n"));
  } else if (a.hasAttribute("data-p")) {
    highlight(+a.getAttribute("data-p"));
  }
};

document.querySelectorAll("#tabs button").forEach(function (b) {
  b.onclick = function () {
    document.querySelectorAll("#tabs button").forEach(function (x) {
      x.classList.toggle("on", x === b);
    });
    ["map", "db", "guide"].forEach(function (id) {
      $(id).hidden = id !== b.getAttribute("data-t");
    });
  };
});

// ---------- reaction database ----------
let rows = "<tr><th>ID<th>Reaction<th>Substrates → products<th>Type<th>Enzyme class<th>Cofactors" +
  "<th>Requirement<th>Rev.<th>p.";
R.forEach(function (r) {
  rows += "<tr><td>" + r.id + "<td>" + r.name +
    "<td>" + plain(r.s) + (r.w.length ? " + " + plain(r.w) : "") +
    (r.rev === "⇌" ? " ⇌ " : " → ") + plain(r.p) + (r.rel ? " + " + r.rel : "") +
    "<td style=\"color:" + TYPES[r.t][1] + "\">" + TYPES[r.t][0] +
    "<td>" + r.enz + "<td>" + r.cof + "<td>" + r.req + "<td>" + r.rev + "<td>" + r.pg;
});
$("tbl").innerHTML = rows;

$("q").oninput = function (ev) {
  const q = ev.target.value.toLowerCase();
  $("tbl").querySelectorAll("tr").forEach(function (tr, i) {
    tr.hidden = i > 0 && tr.textContent.toLowerCase().indexOf(q) < 0;
  });
};

ionize($("map"));
ionize($("db"));
ionize($("guide"));
refresh();
showPaths("acid", "alkene");
