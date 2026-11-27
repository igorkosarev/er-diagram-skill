#!/usr/bin/env node
// erd.js — model.json -> HTML page with an ERD: orthogonal lines, semantic groups, arc jumps at crossings.
// Usage: node erd.js model.json out.html [--standalone] [--svg out.svg] [--png out.png]
const fs = require('fs');
let ELK;
try { ELK = require('./vendor/elk.bundled.js'); } catch (e1) {
  try { ELK = require('elkjs'); } catch (e2) {
    try { ELK = require('module').createRequire(process.cwd() + '/')('elkjs'); }
    catch (e3) { console.error('elkjs is missing. Run in the working folder: npm install elkjs'); process.exit(2); }
  }
}

const argv = process.argv.slice(2), args = [], opt = {};
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--svg' || argv[i] === '--png') opt[argv[i].slice(2)] = argv[++i];
  else if (argv[i].startsWith('--')) opt[argv[i].slice(2)] = true;
  else args.push(argv[i]);
}
const [inFile, outFile] = args;
const standalone = !!opt.standalone;
if (!inFile || !outFile) { console.error('Usage: node erd.js model.json out.html [--standalone] [--svg out.svg] [--png out.png]'); process.exit(2); }
const M = JSON.parse(fs.readFileSync(inFile, 'utf8'));

// interface strings: English defaults, overridden by model.ui
const S = Object.assign({ one: 'one', many: 'many', zero: 'zero (optional)', crossing: 'crossing, no connection',
  hint: 'Click a table to keep only its relations. Line colour follows the parent table\'s group.',
  fit: 'Fit', zoomIn: 'Zoom in', zoomOut: 'Zoom out', canvas: 'Diagram: drag to pan, Ctrl + wheel to zoom' }, M.ui || {});
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---------- parse and validate the model ----------
const errors = [], warnings = [];
const G = (M.groups || []).map((g, i) => ({ id: String(i), title: g.title || '', tables: g.tables || {} }));
if (!G.length) errors.push('groups is empty');
const T = {};
const CW = 6.65, RH = 19, HH = 26, PAD = 9, GAP = 12;
for (const g of G) for (const [name, fields] of Object.entries(g.tables)) {
  if (T[name]) errors.push(`table "${name}" appears in two groups`);
  const rows = (fields || []).map(f => {
    if (typeof f === 'object') return { type: f.type || '', name: f.name || '', key: f.key || '', comment: f.comment || '' };
    const [main, ...c] = String(f).split(' | ');
    const p = main.trim().split(/\s+/);
    if (p.length < 2) errors.push(`field "${f}" in "${name}": expected "type name [KEY] [| comment]"`);
    return { type: p[0] || '', name: p[1] || '', key: p.slice(2).join(',') || '', comment: c.join(' | ') };
  });
  const m = k => Math.max(0, ...rows.map(r => r[k].length));
  const col = { name: m('name'), type: m('type'), key: m('key'), comment: m('comment') };
  let w = PAD * 2 + col.name * CW + GAP + col.type * CW;
  if (col.key) w += GAP + col.key * CW;
  if (col.comment) w += GAP + col.comment * CW;
  w = Math.max(w, name.length * 7.6 + PAD * 2, 120);
  T[name] = { name, group: g.id, rows, col, width: Math.ceil(w), height: HH + Math.max(1, rows.length) * RH + 4 };
}
function parseEnd(s, dflt) {
  s = String(s || dflt).trim().toUpperCase().replace(/\*/g, 'N').replace(/M/g, 'N');
  const m = s.match(/^(?:([01])\.\.)?([1N])$/);
  if (!m) return null;
  return { min: m[1] === undefined ? null : +m[1], many: m[2] === 'N' };
}
const R = (M.relations || []).map((r, i) => {
  const o = Array.isArray(r) ? { parent: r[0], child: r[1], fk: r[2], label: r[3], card: r[4] } : r;
  const where = `relations[${i}] (${o.parent} -> ${o.child})`;
  for (const k of ['parent', 'child']) if (!T[o[k]]) errors.push(`${where}: no table "${o[k]}"`);
  const [a, b] = String(o.card || '1:N').split(':');
  const pe = parseEnd(a, '1'), ce = parseEnd(b, 'N');
  if (!pe || !ce) errors.push(`${where}: cannot parse cardinality "${o.card}"; each end is 1, 0..1, N, 0..N or 1..N, joined by a colon`);
  if (o.fk && T[o.child] && !T[o.child].rows.some(x => x.name === o.fk)) warnings.push(`${where}: "${o.child}" has no field "${o.fk}"`);
  return { parent: o.parent, child: o.child, fk: o.fk || '', label: o.label || '', pe, ce };
});
warnings.forEach(w => console.warn('WARNING: ' + w));
if (errors.length) { errors.forEach(e => console.error('ERROR: ' + e)); process.exit(1); }
const hasZero = R.some(r => r.pe.min === 0 || r.ce.min === 0);
const hasMin = R.some(r => r.pe.min !== null || r.ce.min !== null);

// ---------- layout ----------
const direction = (M.direction || 'DOWN').toUpperCase();
const graph = {
  id: 'root',
  layoutOptions: {
    'elk.algorithm': 'layered',
    'elk.direction': direction,
    'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
    'elk.edgeRouting': 'ORTHOGONAL',
    'elk.layered.spacing.nodeNodeBetweenLayers': hasMin ? '58' : '46',
    'elk.spacing.nodeNode': hasMin ? '44' : '34',
    'elk.spacing.edgeNode': '22',
    'elk.spacing.edgeEdge': '13',
    'elk.layered.spacing.edgeEdgeBetweenLayers': '13',
    'elk.layered.spacing.edgeNodeBetweenLayers': hasMin ? '30' : '22',
    'elk.spacing.edgeLabel': '3',
    'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
    'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
    'elk.layered.thoroughness': '60',
    'elk.layered.edgeLabels.sideSelection': 'ALWAYS_UP',
    'elk.json.edgeCoords': 'ROOT',
    'elk.json.shapeCoords': 'ROOT',
    'elk.padding': '[top=10,left=10,bottom=10,right=10]',
  },
  children: G.filter(g => Object.keys(g.tables).length).map(g => ({
    id: 'g_' + g.id,
    layoutOptions: { 'elk.padding': '[top=38,left=18,bottom=18,right=18]' },
    children: Object.keys(g.tables).map(n => ({ id: 't_' + n, width: T[n].width, height: T[n].height })),
  })),
  edges: R.map((r, i) => ({
    id: 'e' + i, sources: ['t_' + r.parent], targets: ['t_' + r.child],
    labels: r.label ? [{ text: r.label, width: r.label.length * 6.1 + 8, height: 14 }] : [],
  })),
};

new ELK().layout(graph).then(async out => {
  const W = Math.ceil(out.width), H = Math.ceil(out.height);
  const pos = {};
  for (const g of out.children) for (const n of g.children) pos[n.id.slice(2)] = n;

  // edges -> polylines; snap near-straight segments
  const edges = out.edges.map((e, i) => {
    const s = e.sections[0];
    const pts = [s.startPoint, ...(s.bendPoints || []), s.endPoint].map(p => ({ x: Math.round(p.x * 2) / 2, y: Math.round(p.y * 2) / 2 }));
    for (let k = 1; k < pts.length; k++) {
      if (Math.abs(pts[k].x - pts[k - 1].x) < 1.6) pts[k].x = pts[k - 1].x;
      if (Math.abs(pts[k].y - pts[k - 1].y) < 1.6) pts[k].y = pts[k - 1].y;
    }
    const cl = pts.filter((p, k) => k === 0 || k === pts.length - 1 || !((pts[k - 1].x === p.x && p.x === pts[k + 1].x) || (pts[k - 1].y === p.y && p.y === pts[k + 1].y)));
    return { i, r: R[i], pts: cl, label: e.labels && e.labels[0] };
  });
  // arc jumps: a horizontal segment hops over another edge's vertical segment
  const vsegs = [];
  for (const e of edges) for (let k = 0; k < e.pts.length - 1; k++) {
    const a = e.pts[k], b = e.pts[k + 1];
    if (a.x === b.x && a.y !== b.y) vsegs.push({ e: e.i, x: a.x, y1: Math.min(a.y, b.y), y2: Math.max(a.y, b.y) });
  }
  const JR = 5;
  let jumps = 0;
  function pathD(e, count) {
    let d = `M${e.pts[0].x},${e.pts[0].y}`;
    for (let k = 0; k < e.pts.length - 1; k++) {
      const a = e.pts[k], b = e.pts[k + 1];
      if (a.y === b.y && a.x !== b.x) {
        const dir = b.x > a.x ? 1 : -1, lo = Math.min(a.x, b.x), hi = Math.max(a.x, b.x);
        let xs = vsegs.filter(v => v.e !== e.i && v.x > lo + JR + 1 && v.x < hi - JR - 1 && v.y1 < a.y && v.y2 > a.y).map(v => v.x);
        xs = [...new Set(xs)].sort((p, q) => dir * (p - q));
        let last = null;
        for (const x of xs) {
          if (last !== null && Math.abs(x - last) < 2 * JR + 1) continue;
          d += ` L${x - dir * JR},${a.y} A${JR},${JR} 0 0 ${dir > 0 ? 1 : 0} ${x + dir * JR},${a.y}`;
          last = x; if (count) jumps++;
        }
      }
      d += ` L${b.x},${b.y}`;
    }
    return d;
  }
  // end marker: p is the point on the table border, q is the next point of the line
  function marker(p, q, end) {
    const dx = Math.sign(q.x - p.x), dy = Math.sign(q.y - p.y), nx = -dy, ny = dx;
    const bar = o => `M${p.x + dx * o + nx * 5},${p.y + dy * o + ny * 5} L${p.x + dx * o - nx * 5},${p.y + dy * o - ny * 5}`;
    let d = '', circle = '', o;
    if (end.many) { o = 11; const ax = p.x + dx * o, ay = p.y + dy * o; d = `M${ax},${ay} L${p.x + nx * 6},${p.y + ny * 6} M${ax},${ay} L${p.x - nx * 6},${p.y - ny * 6}`; }
    else { o = 7; d = bar(o); }
    if (end.min === 1) d += ' ' + bar(o + 5);
    if (end.min === 0) circle = `<circle class="mk0" cx="${p.x + dx * (o + 7.5)}" cy="${p.y + dy * (o + 7.5)}" r="3.5"/>`;
    return { d, circle };
  }

  let svg = `<svg id="erd" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(M.title || 'ERD')}">\n`;
  let gt = '';
  for (const g of out.children) {
    const gi = G.find(x => 'g_' + x.id === g.id);
    svg += `<g class="grp c-${gi.id % 10}"><rect x="${g.x}" y="${g.y}" width="${g.width}" height="${g.height}" rx="10"/></g>\n`;
    gt += `<text class="gt c-${gi.id % 10}" x="${g.x + 16}" y="${g.y + 25}">${esc(gi.title)}</text>\n`;
  }
  svg += '<g class="edges">\n';
  for (const e of edges) {
    const r = e.r, n = e.pts.length;
    const m1 = marker(e.pts[0], e.pts[1], r.pe), m2 = marker(e.pts[n - 1], e.pts[n - 2], r.ce);
    const tip = r.fk ? `${r.parent} → ${r.child}.${r.fk}` : `${r.parent} → ${r.child}`;
    svg += `<g class="edge c-${T[r.parent].group % 10}" data-a="${esc(r.parent)}" data-b="${esc(r.child)}"><title>${esc(tip)}</title><path class="hit" d="${pathD(e, true)}"/><path class="ln" d="${pathD(e)}"/><path class="mk" d="${m1.d} ${m2.d}"/>${m1.circle}${m2.circle}</g>\n`;
  }
  svg += '</g>\n';
  for (const t of Object.values(T)) {
    const n = pos[t.name], x = n.x, y = n.y;
    svg += `<g class="tbl c-${t.group % 10}" data-t="${esc(t.name)}"><rect class="box" x="${x}" y="${y}" width="${t.width}" height="${t.height}" rx="5"/>`;
    svg += `<path class="hd" d="M${x},${y + HH} v${-(HH - 5)} a5,5 0 0 1 5,-5 h${t.width - 10} a5,5 0 0 1 5,5 v${HH - 5} z"/>`;
    svg += `<text class="tn" x="${x + PAD}" y="${y + 17.5}">${esc(t.name)}</text>`;
    t.rows.forEach((r, k) => {
      const ry = y + HH + k * RH + 14.5;
      let cx = x + PAD;
      svg += `<text class="fn${/PK/i.test(r.key) ? ' pk' : ''}" x="${cx}" y="${ry}">${esc(r.name)}</text>`;
      cx += t.col.name * CW + GAP;
      svg += `<text class="ft" x="${cx}" y="${ry}">${esc(r.type)}</text>`;
      cx += t.col.type * CW;
      if (t.col.key) { cx += GAP; if (r.key) svg += `<text class="fk" x="${cx}" y="${ry}">${esc(r.key)}</text>`; cx += t.col.key * CW; }
      if (r.comment) svg += `<text class="fc" x="${cx + GAP}" y="${ry}">${esc(r.comment)}</text>`;
      if (k) svg += `<line class="rl" x1="${x}" y1="${y + HH + k * RH}" x2="${x + t.width}" y2="${y + HH + k * RH}"/>`;
    });
    svg += '</g>\n';
  }
  svg += '<g class="labels">\n';
  for (const e of edges) if (e.label) {
    const l = e.label;
    svg += `<g class="lbl c-${T[e.r.parent].group % 10}" data-a="${esc(e.r.parent)}" data-b="${esc(e.r.child)}"><rect x="${l.x}" y="${l.y}" width="${l.width}" height="${l.height}" rx="3"/><text x="${l.x + l.width / 2}" y="${l.y + 10.5}" text-anchor="middle">${esc(l.text)}</text></g>\n`;
  }
  svg += '</g>\n' + gt + '</svg>';

  // ---------- page ----------
  const groupsLegend = G.filter(g => Object.keys(g.tables).length).map(g => `<span class="c-${g.id % 10}"><i class="sw"></i>${esc(g.title)}</span>`).join('');
  const lg = (d, extra, text) => `<span><svg width="46" height="14" viewBox="0 0 46 14"><path d="${d}"/>${extra}</svg>${esc(text)}</span>`;
  const linesLegend = lg('M0,7 H46 M39,2 V12', '', S.one) + lg('M0,7 H46 M35,7 L46,1 M35,7 L46,13', '', S.many)
    + (hasZero ? lg('M0,7 H46 M39,2 V12', '<circle class="lz" cx="28" cy="7" r="3.5"/>', S.zero) : '')
    + lg('M0,7 H18 A5,5 0 0 1 28,7 H46 M23,0 V14', '', S.crossing) + `<span>${esc(S.hint)}</span>`;
  const notes = (M.notes || []).map(n => `<section class="card"><h2>${esc(n.title || '')}</h2><table>${(n.rows || []).map(r => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</table></section>`).join('\n');
  const head = HEAD.replace('__PAGETITLE__', esc(M.pageTitle || M.title || 'ERD'));
  const body = BODY.replace('__TITLE__', esc(M.title || 'ERD')).replace('__SUB__', M.subtitle ? `<p>${esc(M.subtitle)}</p>` : '')
    .replace('__GROUPS__', groupsLegend).replace('__LINES__', linesLegend).replace('__VP__', esc(S.canvas))
    .replace('__ZIN__', esc(S.zoomIn)).replace('__ZOUT__', esc(S.zoomOut)).replace('__FIT__', esc(S.fit))
    .replace('__NOTES__', notes ? `<div class="cols">${notes}</div>` : '').replace('__SVG__', () => svg);
  const html = standalone
    ? `<!DOCTYPE html>\n<html lang="${M.lang || 'en'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n${head}</head><body style="margin:0">\n${body}</body></html>`
    : head + body;
  fs.writeFileSync(outFile, html);

  // ---------- image export ----------
  const exportSvg = svg.replace(/^<svg id="erd"([^>]*)>/, (m, a) => `<svg${a}><style>${exportCss()}</style><rect width="${W}" height="${H}" fill="#fbfcfe"/>`);
  if (opt.svg) fs.writeFileSync(opt.svg, exportSvg);
  if (opt.png) {
    try {
      const pw = require('playwright');
      const browser = await pw.chromium.launch();
      const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: Math.max(W, H) > 6000 ? 1 : 2 });
      await page.setContent(`<body style="margin:0">${exportSvg}</body>`);
      await page.screenshot({ path: opt.png, clip: { x: 0, y: 0, width: W, height: H } });
      await browser.close();
    } catch (e) { console.warn('WARNING: PNG skipped, Playwright with Chromium is not available (' + String(e.message).split('\n')[0] + ')'); }
  }

  const diag = edges.flatMap(e => e.pts.slice(1).map((b, k) => [e.pts[k], b])).filter(([a, b]) => a.x !== b.x && a.y !== b.y).length;
  console.log(`OK ${outFile}: ${W}x${H}px, groups ${out.children.length}, tables ${Object.keys(T).length}, relations ${R.length}, jumps ${jumps}, diagonal segments ${diag}`);
  if (diag) { console.error('ERROR: diagonal segments found'); process.exit(1); }
}).catch(e => { console.error(e); process.exit(1); });

// ---------- standalone styles for SVG/PNG export: light theme, literal colours ----------
function exportCss() {
  const C = ['#2f6fd0', '#8a52c9', '#0e8f86', '#b07a10', '#c8463e', '#4f8a24', '#5a6578', '#c0408c', '#1783ad', '#8a5a2b'];
  const F = ['#e3edfb', '#efe6fa', '#dcf3f0', '#f8eed3', '#fbe6e3', '#e7f3db', '#e8ebf1', '#fae3f0', '#dcf0f8', '#f3e7da'];
  let css = `svg { font-family: "JetBrains Mono", ui-monospace, Menlo, Consolas, "DejaVu Sans Mono", monospace; font-size: 11px; }
.grp rect { fill-opacity: .38; stroke-opacity: .45; stroke-dasharray: 5 4; }
.gt { font: 600 14px "Space Grotesk", Inter, "Segoe UI", sans-serif; paint-order: stroke; stroke: #fbfcfe; stroke-width: 5px; stroke-linejoin: round; }
.box { fill: #ffffff; stroke-width: 1.2; } .hd { stroke-width: 1.2; }
.tn { font-weight: 700; font-size: 12px; fill: #1b2230; } .fn { fill: #1b2230; } .fn.pk { font-weight: 700; }
.ft, .fc { fill: #6a7385; } .fk { fill: #a8480a; } .rl { stroke: #eef0f5; }
.ln, .mk { fill: none; stroke-width: 1.35; stroke-linejoin: round; } .mk0 { fill: #fbfcfe; stroke-width: 1.35; }
.hit { fill: none; stroke: none; } .lbl rect { fill: #fbfcfe; } .lbl text { font-size: 10px; }
`;
  C.forEach((c, i) => { css += `.grp.c-${i} rect { fill: ${F[i]}; stroke: ${c}; } .gt.c-${i}, .lbl.c-${i} text { fill: ${c}; } .c-${i} .box, .c-${i} .hd, .c-${i} .ln, .c-${i} .mk, .c-${i} .mk0 { stroke: ${c}; } .c-${i} .hd { fill: ${F[i]}; }\n`; });
  return css;
}

// ---------- page template (do not edit) ----------
const DARK = `--bg: #12151b; --panel: #1b2029; --fg: #e4e8f0; --muted: #96a0b3; --line: #343c4b; --row: #262d39; --key: #f0a060; --canvas: #161a21;
  --c0: #6ea6f5; --t0: #1d2c45; --c1: #b890ee; --t1: #2c2342; --c2: #4cc7bd; --t2: #16332f; --c3: #dcae4a; --t3: #372d14; --c4: #f08a82; --t4: #3d201e;
  --c5: #8fca62; --t5: #22331a; --c6: #a3aec2; --t6: #2a303b; --c7: #ee82c0; --t7: #3b1f30; --c8: #5cc4e8; --t8: #173240; --c9: #c9a27c; --t9: #33281d;
  color-scheme: dark`;
const HEAD = `<title>__PAGETITLE__</title>
<meta name="claude:viewport-fit-sides" content="cover">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;700&family=Space+Grotesk:wght@600&display=swap">
<style>
:root {
  --bg: #f6f7fa; --panel: #ffffff; --fg: #1b2230; --muted: #6a7385; --line: #d5dae4; --row: #eef0f5; --key: #a8480a; --canvas: #fbfcfe;
  --c0: #2f6fd0; --t0: #e3edfb; --c1: #8a52c9; --t1: #efe6fa; --c2: #0e8f86; --t2: #dcf3f0; --c3: #b07a10; --t3: #f8eed3; --c4: #c8463e; --t4: #fbe6e3;
  --c5: #4f8a24; --t5: #e7f3db; --c6: #5a6578; --t6: #e8ebf1; --c7: #c0408c; --t7: #fae3f0; --c8: #1783ad; --t8: #dcf0f8; --c9: #8a5a2b; --t9: #f3e7da;
  --sans: Inter, system-ui, -apple-system, "Segoe UI", sans-serif;
  --display: "Space Grotesk", Inter, system-ui, sans-serif;
  --mono: "JetBrains Mono", ui-monospace, Menlo, Consolas, monospace;
}
@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { ${DARK} } }
:root[data-theme="dark"] { ${DARK} }
body { background: var(--bg); color: var(--fg); font: 14px/1.5 var(--sans); padding-block: 28px 48px;
  padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); }
.wrap { max-width: 1500px; margin: 0 auto; display: flex; flex-direction: column; gap: 20px; }
h1 { font: 600 26px/1.2 var(--display); margin: 0; text-wrap: balance; }
h2 { font: 600 17px/1.3 var(--display); margin: 0 0 10px; }
p { margin: 0; color: var(--muted); max-width: 70ch; }
header { display: flex; flex-direction: column; gap: 8px; }
.legend { display: flex; flex-wrap: wrap; gap: 6px 18px; align-items: center; font-size: 12.5px; color: var(--muted); }
.legend span { display: inline-flex; align-items: center; gap: 6px; }
.legend svg { flex: none; }
.legend svg path { fill: none; stroke: var(--fg); stroke-width: 1.3; }
.legend .lz { fill: var(--bg); stroke: var(--fg); stroke-width: 1.3; }
.sw { width: 11px; height: 11px; border-radius: 3px; border: 1.5px solid var(--c); background: var(--t); }
.map { position: relative; background: var(--canvas); border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
#vp { height: min(82vh, 1100px); overflow: auto; cursor: grab; touch-action: pan-x pan-y; }
#vp.drag { cursor: grabbing; user-select: none; }
#erd { display: block; font-family: var(--mono); font-size: 11px; }
.tools { position: absolute; top: 10px; right: 10px; display: flex; gap: 4px; background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 4px; }
.tools button { font: 500 12.5px var(--sans); color: var(--fg); background: none; border: 0; border-radius: 5px; padding: 5px 9px; cursor: pointer; }
.tools button:hover { background: var(--row); }
.tools button:focus-visible { outline: 2px solid var(--c0); outline-offset: 1px; }
.tools output { font: 12px var(--mono); color: var(--muted); align-self: center; padding: 0 4px; min-width: 4ch; text-align: right; }
.c-0 { --c: var(--c0); --t: var(--t0); } .c-1 { --c: var(--c1); --t: var(--t1); } .c-2 { --c: var(--c2); --t: var(--t2); }
.c-3 { --c: var(--c3); --t: var(--t3); } .c-4 { --c: var(--c4); --t: var(--t4); } .c-5 { --c: var(--c5); --t: var(--t5); }
.c-6 { --c: var(--c6); --t: var(--t6); } .c-7 { --c: var(--c7); --t: var(--t7); } .c-8 { --c: var(--c8); --t: var(--t8); }
.c-9 { --c: var(--c9); --t: var(--t9); }
.grp rect { fill: var(--t); fill-opacity: .38; stroke: var(--c); stroke-opacity: .45; stroke-dasharray: 5 4; }
.gt { font: 600 14px var(--display); fill: var(--c); paint-order: stroke; stroke: var(--canvas); stroke-width: 5px; stroke-linejoin: round; }
.box { fill: var(--panel); stroke: var(--c); stroke-width: 1.2; }
.hd { fill: var(--t); stroke: var(--c); stroke-width: 1.2; }
.tn { font-weight: 700; font-size: 12px; fill: var(--fg); }
.fn { fill: var(--fg); } .fn.pk { font-weight: 700; }
.ft, .fc { fill: var(--muted); } .fk { fill: var(--key); }
.rl { stroke: var(--row); }
.ln, .mk { fill: none; stroke: var(--c); stroke-width: 1.35; stroke-linejoin: round; }
.mk0 { fill: var(--canvas); stroke: var(--c); stroke-width: 1.35; }
.hit { fill: none; stroke: transparent; stroke-width: 9; }
.lbl rect { fill: var(--canvas); } .lbl text { font-size: 10px; fill: var(--c); }
.edge, .lbl, .tbl { transition: opacity .12s; }
.edge:hover .ln, .edge:hover .mk { stroke-width: 2.6; }
#erd.focus .edge:not(.on), #erd.focus .lbl:not(.on) { opacity: .1; }
#erd.focus .tbl:not(.on) { opacity: .35; }
#erd.focus .edge.on .ln, #erd.focus .edge.on .mk { stroke-width: 2.2; }
.tbl { cursor: pointer; }
@media (prefers-reduced-motion: reduce) { .edge, .lbl, .tbl { transition: none; } }
.cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 420px), 1fr)); gap: 20px; }
.card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 16px 18px; min-width: 0; overflow-x: auto; }
table { border-collapse: collapse; width: 100%; font-size: 13px; }
td { padding: 7px 0; border-top: 1px solid var(--row); vertical-align: top; }
td:first-child { font-family: var(--mono); font-size: 12px; white-space: nowrap; padding-right: 18px; color: var(--c0); }
tr:first-child td { border-top: 0; }
</style>
`;
const BODY = `<div class="wrap">
  <header>
    <h1>__TITLE__</h1>
    __SUB__
    <div class="legend">__GROUPS__</div>
    <div class="legend">__LINES__</div>
  </header>
  <div class="map">
    <div id="vp" tabindex="0" aria-label="__VP__">__SVG__</div>
    <div class="tools">
      <button id="zo" type="button" aria-label="__ZOUT__">−</button>
      <output id="zv">100%</output>
      <button id="zi" type="button" aria-label="__ZIN__">+</button>
      <button id="zf" type="button">__FIT__</button>
      <button id="z1" type="button">100%</button>
    </div>
  </div>
  __NOTES__
</div>
<script>
(function () {
  var svg = document.getElementById('erd'), vp = document.getElementById('vp'), zv = document.getElementById('zv');
  var W = +svg.getAttribute('width'), H = +svg.getAttribute('height'), z = 1;
  function fit() { return Math.min(1, (vp.clientWidth - 2) / W); }
  function setZ(n, cx, cy) {
    n = Math.max(0.2, Math.min(2.5, n));
    if (cx == null) { cx = vp.clientWidth / 2; cy = vp.clientHeight / 2; }
    var px = (vp.scrollLeft + cx) / z, py = (vp.scrollTop + cy) / z;
    z = n; svg.setAttribute('width', W * z); svg.setAttribute('height', H * z);
    vp.scrollLeft = px * z - cx; vp.scrollTop = py * z - cy;
    zv.textContent = Math.round(z * 100) + '%';
  }
  document.getElementById('zi').onclick = function () { setZ(z * 1.2); };
  document.getElementById('zo').onclick = function () { setZ(z / 1.2); };
  document.getElementById('zf').onclick = function () { setZ(fit()); };
  document.getElementById('z1').onclick = function () { setZ(1); };
  vp.addEventListener('wheel', function (e) {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault(); var r = vp.getBoundingClientRect();
    setZ(z * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  var d = null, moved = false;
  vp.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse' || e.button) return; d = { x: e.clientX, y: e.clientY, l: vp.scrollLeft, t: vp.scrollTop }; moved = false; });
  window.addEventListener('pointermove', function (e) {
    if (!d) return; var dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) { moved = true; vp.classList.add('drag'); }
    vp.scrollLeft = d.l - dx; vp.scrollTop = d.t - dy;
  });
  window.addEventListener('pointerup', function () { d = null; vp.classList.remove('drag'); });
  var cur = null;
  function focus(t) {
    cur = t; svg.classList.toggle('focus', !!t);
    var keep = {}; if (t) keep[t] = 1;
    svg.querySelectorAll('.edge, .lbl').forEach(function (g) {
      var on = t && (g.dataset.a === t || g.dataset.b === t);
      g.classList.toggle('on', !!on); if (on) { keep[g.dataset.a] = 1; keep[g.dataset.b] = 1; }
    });
    svg.querySelectorAll('.tbl').forEach(function (g) { g.classList.toggle('on', !!keep[g.dataset.t]); });
  }
  svg.addEventListener('click', function (e) {
    if (moved) return; var g = e.target.closest('.tbl');
    focus(g && g.dataset.t !== cur ? g.dataset.t : null);
  });
  setZ(Math.max(fit(), 0.62)); vp.scrollLeft = (W * z - vp.clientWidth) / 2; vp.scrollTop = 0;
})();
</script>
`;
