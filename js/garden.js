/* 花园画布：每个词根是一株植物，每个单词是一片花瓣，花瓣形状表示词性 */
(function (root) {
'use strict';
const TAU = Math.PI * 2, clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, outBack = t => { const c = 1.4; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const THEMES = {
  blue: { ground: '#0f4390', deep: '#082c68', wash: '#2a6cc0', ink: '#eef6ff', vein: '#1a539f', lit: '#ffd54a', halo: 'rgba(255,213,74,', text: '#ffffff', sub: '#b9d3f5', discText: '#0f4390', glow: 'lighter' },
  white: { ground: '#e8f0fa', deep: '#dfe9f5', wash: '#ffffff', ink: '#1450a3', vein: '#e8f0fa', lit: '#e79a00', halo: 'rgba(240,170,20,', text: '#0b2f66', sub: '#5b769c', discText: '#ffffff', glow: 'source-over' }
};
const FONT = "'Racines Serif','Source Serif 4',Georgia,serif", ZH = "-apple-system,'PingFang SC','Microsoft YaHei',sans-serif";

/* 花瓣模板：长度 1，沿 +x 方向 */
const PATHS = root.PETAL_PATHS = {};
const P = d => new Path2D(d);
const SHAPES = {
  nf: ['M0 0C.22-.4.94-.52 1 0C.94.52.22.4 0 0Z', 'M.1 0L.74 0M.34 0L.6-.17M.34 0L.6.17', 1],
  nm: ['M0 0C.14-.24.5-.56.9-.4C1.04-.3.97-.1.84 0C.97.1 1.04.3.9.4C.5.56.14.24 0 0Z', 'M.1 0L.7 0M.3-.05L.76-.24M.3.05L.76.24', 1],
  v: ['M0 0C.3-.16.8-.17 1.22 0C.8.17.3.16 0 0Z', 'M.08 0L1.05 0', 1.12],
  adj: ['M0 0C.24-.04.46-.24.6-.56C.86-.52 1.02-.28 1.03-.05L.72 0L1.03.05C1.02.28.86.52.6.56C.46.24.24.04 0 0Z', 'M.2 0L.66-.4M.24 0L.86-.2M.24 0L.86.2M.2 0L.66.4', .95],
  adv: ['M0 0L.4 0M.94 0A.27.27 0 1 1 .4 0A.27.27 0 1 1 .94 0Z', 'M.55 0L.79 0', .9],
  other: ['M0 0C.26-.25.74-.3.86 0C.74.3.26.25 0 0Z', 'M.1 0L.6 0', .9]
};
const PETAL = {};
for (const k in SHAPES) { const [d, v, s] = SHAPES[k]; PETAL[k] = [P(d), P(v), s]; PATHS[k] = d; }
PATHS.ne = PATHS.nm; PETAL.ne = PETAL.nm;

root.createGarden = function (plate, canvas, maskCanvas, hooks) {
  const M = root.Model; let ctx = canvas.getContext('2d', { alpha: false });
  let W = 0, H = 0, DPR = 1, theme = THEMES.blue, themeName = 'blue', bg = null;
  let flowers = [], byRoot = new Map(), layout = 'meadow', letters = [], abc = 0;
  const cam = { x: 0, y: 0, k: 1 }; let flight = null, fitK = 1, bounds = [0, 0, 1, 1];
  let insets = { l: 0, r: 0, t: 0, b: 0 };
  let focus = null, sel = null, rel = null, active = null, hover = null, lights = null, study = null, hits = [];
  let born = 0, started = false, lastInput = 0, spriteK = 1, halo = null, slow = false;
  const ptr = { x: -1e4, y: -1e4, vx: 0, vy: 0, on: false };

  /* ---------- 形态 ---------- */
  function makeFlower(r) {
    const f = byRoot.get(r.id) || { x: 0, y: 0, tx: 0, ty: 0, a: 1, ang: 0, om: 0, lab: 0, g: 0, delay: 0, fresh: true };
    f.root = r; f.id = r.id;
    const rand = rng(hash(r.id)), leaves = n => { const k = M.children(n); let h = 0; n._lv = k.length ? Math.max(k.reduce((s, c) => { const l = leaves(c); h = Math.max(h, c._h + 1); return s + l; }, 0), n.parent ? 1.45 : 0) : 1; n._h = h; return n._lv; };
    const total = r.words.length ? leaves(r) : 0, D = Math.max(1, r.maxDepth);
    f.leaves = total; f.disc = 4.5 + Math.sqrt(r.words.length) * .85;
    f.R = Math.max(total * 8.2 / TAU, f.disc + 7 + D * 8.5);
    f.len = total <= 15 ? clamp(f.R * .42, 11, 16) : clamp(1150 / f.R, 12.5, 15); f.ext = f.R * 1.03 + f.len * 1.12;
    f.seed = rand() * TAU; f.rot = f.rot ?? (total < 7 ? -Math.PI / 2 + (rand() - .5) * .9 : rand() * TAU);
    const span = Math.min(TAU, total * .74), swirl = (rand() < .5 ? -1 : 1) * (.18 + rand() * .3);
    f.span = span; f.nodes = []; f.idx = new Map();
    (function place(p, a0, a1, pr, pth) {
      const kids = M.children(p); let a = a0; const per = (a1 - a0) / (p._lv || 1);
      kids.forEach(n => {
        const w = per * n._lv, mid = a + w / 2, leaf = !M.children(n).length;
        const rr = leaf ? f.R * (total <= 15 ? .84 + .16 * n.depth / D + rand() * .05 : .975 + rand() * .05) : f.disc + (f.R - f.disc) * Math.pow(1 - n._h / (D + .15), .82);
        const th = mid + (leaf ? (rand() - .5) * Math.min(.1, per * .3) : 0), tw = swirl * (rr / f.R);
        const o = { n, leaf, r: rr, th: th + tw, x: Math.cos(th + tw) * rr, y: Math.sin(th + tw) * rr, slot: per, len: f.len * (leaf ? 1 : .6) * (.86 + rand() * .28), al: .5 + rand() * .36, ph: rand() * TAU };
        const c1 = pr + (rr - pr) * .5, c2 = pr + (rr - pr) * .52;
        const px = Math.cos(pth) * pr, py = Math.sin(pth) * pr;
        const x1 = Math.cos(pth + tw * .2) * c1, y1 = Math.sin(pth + tw * .2) * c1, x2 = Math.cos(th + tw * .8) * c2, y2 = Math.sin(th + tw * .8) * c2;
        o.stem = new Path2D(); o.stem.moveTo(px, py); o.stem.bezierCurveTo(x1, y1, x2, y2, o.x, o.y);
        f.idx.set(n.id, o); f.nodes.push(o);
        if (!leaf) place(n, a, a + w, rr, th + tw);
        a += w;
      });
    })(r, -span / 2, span / 2, f.disc * .7, 0);
    // 第一层枝条应从中心径向长出，而不是全部挤在 0 弧度
    for (const o of f.nodes) if (o.n.parent === r.id) {
      const b = f.disc * .7, bx = Math.cos(o.th - swirl * .25) * b, by = Math.sin(o.th - swirl * .25) * b, m = (b + o.r) / 2, s = new Path2D();
      s.moveTo(bx, by); s.quadraticCurveTo(Math.cos(o.th - swirl * .3) * m, Math.sin(o.th - swirl * .3) * m, o.x, o.y); o.stem = s;
    }
    f.thick = [new Path2D(), new Path2D(), new Path2D()];
    for (const o of f.nodes) f.thick[o.n._lv > 7 ? 2 : o.n._lv > 2 ? 1 : 0].addPath(o.stem);
    f.sprite = null;
    // 小苗只朝一侧长：记下实际范围，聚焦时按它居中
    const C = Math.cos(f.rot), S = Math.sin(f.rot); let a = -f.disc, b = -f.disc, c = f.disc, d = f.disc;
    for (const o of f.nodes) { const e = o.leaf ? 1 + o.len * 1.1 / o.r : 1, x = (o.x * C - o.y * S) * e, y = (o.x * S + o.y * C) * e; a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }
    f.box = [(a + c) / 2, (b + d) / 2, (c - a) / 2, (d - b) / 2];
    return f;
  }

  /* ---------- 布局 ---------- */
  function layoutMeadow(all) {
    const list = [...all].sort((a, b) => b.ext - a.ext), rand = rng(20200101), pr = f => f.ext * (f.leaves < 5 ? .8 : f.leaves < 9 ? .9 : .97) + 1;
    const asp = clamp((W - 60) / Math.max(H - (W < 720 ? 130 : 110), 1), .45, 2.3), area = list.reduce((s, f) => s + pr(f) ** 2 * Math.PI, 0) / .80;
    let w = Math.sqrt(area * asp), h = w / asp; const done = [];
    list.forEach((f, i) => {
      const R = f.pr = pr(f); let best = null, bs = 1e9, guard = 0;
      while (!best && guard++ < 40) {
        for (let t = 0; t < (i < 30 ? 60 : 700); t++) {
          const x = (rand() - .5) * (w - 2 * R), y = (rand() - .5) * (h - 2 * R); let d = Math.min(w / 2 - Math.abs(x) - R, h / 2 - Math.abs(y) - R) + 6, ok = true;
          for (const o of done) { const q = Math.hypot(o.mx - x, o.my - y) - o.pr - R; if (q < 0) { ok = false; break; } if (q < d) d = q; }
          if (ok) { const s = i < 30 ? rand() : d; if (s < bs) { bs = s; best = [x, y]; } if (i < 30) break; }
        }
        if (!best) { w *= 1.006; h *= 1.006; }
      }
      [f.mx, f.my] = best || [0, h / 2 + R]; done.push(f);
    });
  }
  function placeNew(f) {                                // 新增词根：放在边缘最近的空位，不扰动其他植物
    for (let r = 0; r < 4000; r += 8) for (let a = 0; a < TAU; a += .3) { const x = Math.cos(a) * r * 1.4, y = Math.sin(a) * r; if (flowers.every(o => o === f || o.mx == null || Math.hypot(o.mx - x, o.my - y) > o.ext + f.ext + 2)) { f.mx = x; f.my = y; return; } }
    f.mx = f.my = 0;
  }
  function layoutAbc() {
    const list = [...flowers].sort((a, b) => a.root.letter < b.root.letter ? -1 : a.root.letter > b.root.letter ? 1 : a.root.key < b.root.key ? -1 : 1), g = 5, LW = 104;
    const run = width => {
      const rows = []; let row = [], x = 0, hh = 0, cur = '';
      for (const f of list) { const L = f.root.letter !== cur, w = f.ext * 2 + g + (L ? LW : 0); if (x + w > width && row.length) { rows.push([row, x, hh]); row = []; x = 0; hh = 0; } row.push([f, L, x]); x += w; hh = Math.max(hh, f.ext * 2, L ? 84 : 0); cur = f.root.letter; }
      rows.push([row, x, hh]); return rows;
    };
    const asp = clamp((W - 60) / (H - 110), .45, 2.3); let lo = 200, hi = 9000, rows;
    for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; rows = run(m); const h = rows.reduce((s, r) => s + r[2] + g * 2, 0); if (m / h > asp) hi = m; else lo = m; }
    const width = lo; rows = run(width); const hAll = rows.reduce((s, r) => s + r[2] + g * 2, 0); let y = -hAll / 2; letters = [];
    for (const [row, used, hh] of rows) { const last = row === rows[rows.length - 1][0], ex = last ? 0 : (width - used) / Math.max(1, row.length); row.forEach(([f, L, x], i) => { const X = -width / 2 + x + ex * i + (L ? LW : 0); if (L) letters.push([f.root.letter, X - LW * .5, y + hh / 2]); f.lx = X + f.ext; f.ly = y + hh / 2; }); y += hh + g * 2; }
  }
  function applyLayout(jump) {
    for (const f of flowers) { f.tx = layout === 'abc' ? f.lx : f.mx; f.ty = layout === 'abc' ? f.ly : f.my; if (jump || f.fresh) { f.x = f.tx; f.y = f.ty; } f.fresh = false; }
    let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const f of flowers) { a = Math.min(a, f.tx - f.ext); b = Math.min(b, f.ty - f.ext); c = Math.max(c, f.tx + f.ext); d = Math.max(d, f.ty + f.ext); }
    if (layout === 'abc') a -= 10; bounds = [a, b, c, d];
  }
  function sync(first) {
    flowers = M.roots.map(r => makeFlower(r)); byRoot = new Map(flowers.map(f => [f.id, f]));
    if (first) layoutMeadow(flowers); else for (const f of flowers) if (f.mx == null) { placeNew(f); f.g = 0; f.delay = 0; f.bornAt = performance.now(); }
    layoutAbc(); applyLayout(first);
    if (focus) focus = byRoot.get(focus.id) || null; active = null; hover = null;
    if (sel) { const n = M.node(sel.id); sel = n || null; computeRel(); }
    if (lights) setLights(lights.ids.map(i => M.node(i)).filter(Boolean), true);
  }

  /* ---------- 底版：不均匀的蓝晒药液与刷痕 ---------- */
  function noise(w, h, seed) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), im = x.createImageData(w, h), r = rng(seed); for (let i = 0; i < im.data.length; i += 4) { const v = r() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; } x.putImageData(im, 0, 0); return c; }
  function bakeGround() {
    bg = document.createElement('canvas'); const s = .5; bg.width = Math.max(1, W * s | 0); bg.height = Math.max(1, H * s | 0);
    const c = bg.getContext('2d'), w = bg.width, h = bg.height, blue = themeName === 'blue';
    c.fillStyle = theme.ground; c.fillRect(0, 0, w, h); c.imageSmoothingQuality = 'high';
    // 逐级放大再叠加：一次放大几百倍会在部分浏览器里留下接缝
    const mix = (n, op, al) => {
      while (n.width * 4 < w || n.height * 4 < h) { const b = document.createElement('canvas'); b.width = Math.min(w, n.width * 3); b.height = Math.min(h, n.height * 3); const x = b.getContext('2d'); x.imageSmoothingQuality = 'medium'; x.drawImage(n, 0, 0, b.width, b.height); n = b; }
      c.globalCompositeOperation = op; c.globalAlpha = al; c.imageSmoothingQuality = 'medium'; c.drawImage(n, 0, 0, w, h);
    };
    mix(noise(6, 5, 3), 'soft-light', blue ? .6 : .3); mix(noise(17, 12, 9), 'soft-light', blue ? .42 : .2); mix(noise(44, 30, 21), 'soft-light', blue ? .2 : .1); mix(noise(5, 54, 5), 'soft-light', blue ? .15 : .08);
    c.globalCompositeOperation = 'multiply'; c.globalAlpha = blue ? .75 : .55;
    const g = c.createRadialGradient(w * .5, h * .45, Math.min(w, h) * .35, w * .5, h * .5, Math.max(w, h) * .68); g.addColorStop(0, '#fff'); g.addColorStop(1, blue ? '#5f86c4' : '#d9e5f4'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'overlay'; c.globalAlpha = blue ? .1 : .06; c.imageSmoothingEnabled = false; const gr = noise(256, 256, 77); for (let x = 0; x < w; x += 256) for (let y = 0; y < h; y += 256) c.drawImage(gr, x, y);
  }
  function drawMask() { drawMaskOn(maskCanvas); }
  function drawMaskOn(m) {
    const w = W, h = H, r = rng(42), c = m.getContext('2d'); m.width = w * DPR; m.height = h * DPR; c.scale(DPR, DPR);
    c.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--paper'); c.fillRect(0, 0, w, h);
    const mg = w < 720 ? 3 : 9, reach = w < 720 ? 5 : 15, vary = (seed, step) => { const q = rng(seed), k = Array.from({ length: Math.ceil(Math.max(w, h) / step) + 3 }, q); return v => { const i = v / step | 0, t = v / step - i; return lerp(k[i], k[i + 1], t * t * (3 - 2 * t)); }; };
    // 一道道横向刷痕：每道末端圆钝、长短不一，带少量干刷鬃毛
    const strokes = side => { const q = rng(side), o = []; let y = 0; while (y < h) { const hh = 20 + q() * 30; o.push([y, hh, q() * reach, q()]); y += hh * .86; } return o; };
    const reachAt = (list, y) => { let m = 1e9; for (const [y0, hh, e] of list) if (y >= y0 && y <= y0 + hh) { const u = (y - y0) / hh * 2 - 1; m = Math.min(m, e + (1 - Math.sqrt(1 - u * u * .98)) * reach * .75); } return m > 1e8 ? reach : m; };
    const L = strokes(5), R = strokes(8), Tp = vary(12, 90), Bt = vary(31, 90), tp = vary(4, 11), bt = vary(6, 11); c.globalCompositeOperation = 'destination-out';
    for (const [al, off] of [[.38, -4], [1, 0]]) {
      c.fillStyle = `rgba(0,0,0,${al})`; c.beginPath(); const top = x => mg * .7 + off * .7 + Tp(x) * mg * .7 + tp(x) * 1.6, bot = x => h - mg * .7 - off * .7 - Bt(x) * mg * .7 - bt(x) * 1.6;
      const j = rng(off + 9), dry = () => { const v = j(); return v < .05 ? -j() * 9 : v < .3 ? j() * 3 : j() * 1.2; };
      for (let x = mg + reach; x <= w - mg - reach; x += 4) c.lineTo(x, top(x));
      for (let y = mg + 5; y < h - mg - 5; y += 1.6) { const e = w - mg - off - reachAt(R, y) - dry(); c.lineTo(e, y); }
      for (let x = w - mg - reach; x >= mg + reach; x -= 4) c.lineTo(x, bot(x));
      for (let y = h - mg - 5; y > mg + 5; y -= 1.6) c.lineTo(mg + off + reachAt(L, y) + dry(), y);
      c.closePath(); c.fill();
    }
  }

  /* ---------- 绘制一株 ---------- */
  function petal(c, o, X, Y, th, s, lit, al, detail, lw) {
    const T = PETAL[o.n.cls] || PETAL.other, L = s * T[2], cs = Math.cos(th) * L, sn = Math.sin(th) * L;
    c.setTransform(cs, sn, -sn, cs, X, Y);
    c.fillStyle = lit ? theme.lit : theme.ink; c.globalAlpha = al * (lit ? .92 : o.al); c.fill(T[0]);
    c.globalAlpha = al * (lit ? 1 : .95); c.strokeStyle = lit ? theme.lit : theme.ink; c.lineWidth = lw / L; c.stroke(T[0]);
    if (detail) { c.globalAlpha = al * .55; c.strokeStyle = lit ? '#a86b00' : theme.vein; c.lineWidth = lw / L; c.stroke(T[1]); }
  }
  function paint(c, f, cx, cy, S, rot, al, t, live) {   // S：像素/世界单位（含 DPR）
    const cs = Math.cos(rot) * S, sn = Math.sin(rot) * S, dim = live && rel && f === focus, detail = f.len * S > 16 * DPR, lw = clamp(.55 * S, .5, 1.5 * DPR);
    const base = () => c.setTransform(cs, sn, -sn, cs, cx, cy);
    base(); c.strokeStyle = theme.ink; c.lineCap = 'round';
    [[0, .7, .62], [1, 1.1, .75], [2, 1.7, .85]].forEach(([i, w, a]) => { c.globalAlpha = al * a * (dim ? .4 : 1); c.lineWidth = Math.min(w, 3.4 * DPR * w / S); c.stroke(f.thick[i]); });
    if (dim) for (const o of f.nodes) if (rel.get(o.n.id) === 1) { c.globalAlpha = al; c.lineWidth = Math.min(2, 5 * DPR / S); c.stroke(o.stem); } else if (rel.get(o.n.id) === 2) { c.globalAlpha = al * .9; c.lineWidth = Math.min(1.1, 3 * DPR / S); c.stroke(o.stem); }
    const litSet = !lights;
    for (const o of f.nodes) {
      const X = cx + o.x * cs - o.y * sn, Y = cy + o.x * sn + o.y * cs, lit = litSet && M.isLit(o.n), flut = live && !REDUCE ? Math.sin(t * .0011 + o.ph) * .035 : 0;
      let a = al * (dim && !rel.has(o.n.id) ? .4 : 1), g = live ? 1 + .1 * f.lab : 1; if (live && (sel === o.n || (hover && hover.n === o.n))) g *= 1.22;
      const th = rot + o.th + flut, s = o.len * S * g;
      if (o.leaf) petal(c, o, X, Y, th, s, lit, a, detail, lw);
      else { petal(c, o, X, Y, th - 1.05, s, lit, a, detail, lw); petal(c, o, X, Y, th + 1.05, s, lit, a, detail, lw); c.setTransform(1, 0, 0, 1, X, Y); c.globalAlpha = a; c.fillStyle = lit ? theme.lit : theme.ink; c.beginPath(); c.arc(0, 0, Math.min(1.9 * S, 7 * DPR), 0, TAU); c.fill(); }
    }
    // 花心
    base(); c.fillStyle = theme.ink; c.globalAlpha = al; c.beginPath(); c.arc(0, 0, f.disc * .74, 0, TAU); c.fill();
    c.globalAlpha = al * .8; const nd = Math.max(9, Math.round(f.disc * 2.3)); c.beginPath(); for (let i = 0; i < nd; i++) { const a = i / nd * TAU + f.seed, r = f.disc * .98; c.moveTo(Math.cos(a) * r + .55, Math.sin(a) * r); c.arc(Math.cos(a) * r, Math.sin(a) * r, .55, 0, TAU); } c.fill();
    c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1;
  }
  function bakeSprite(f) {
    const size = Math.ceil(f.ext * 2 * spriteK) + 4, c = f.sprite && f.sprite.width === size ? f.sprite : document.createElement('canvas');
    c.width = c.height = size; paint(c.getContext('2d'), f, size / 2, size / 2, spriteK, 0, 1, 0, false); f.sprite = c; f.sprK = spriteK; f.sprLights = !!lights;
  }

  /* ---------- 文字 ---------- */
  const mw = new Map();
  function width(font, s) { const k = font + s; let w = mw.get(k); if (w == null) { ctx.font = font; w = ctx.measureText(s).width; if (mw.size > 9000) mw.clear(); mw.set(k, w); } return w; }
  function labelsFor(f, cx, cy, rot, k, al) {
    const small = f.leaves <= 15, fs = clamp(k * 5.2, 12, small ? 17 : 14.5), font = `500 ${fs}px ${FONT}`, zf = `400 ${Math.max(11.5, fs * .8)}px ${ZH}`;
    const gapPx = f.R * k * (f.span || 1) / Math.max(1, f.leaves); if (gapPx < 8.5) return;
    const showZh = !study && (small || (gapPx > 30 && avail().w > 760)); ctx.lineJoin = 'round';
    const taken = [], order = small ? f.nodes : [...f.nodes].sort((a, b) => b.n._lv - a.n._lv);
    for (const o of order) {
      if (sel === o.n || (hover && hover.n === o.n && !study)) { if (sel === o.n) continue; }
      const on = !rel || rel.has(o.n.id), a = al * (on ? 1 : .42), th = rot + o.th, X = cx + (o.x * Math.cos(rot) - o.y * Math.sin(rot)) * k, Y = cy + (o.x * Math.sin(rot) + o.y * Math.cos(rot)) * k;
      if (X < -160 || X > W + 160 || Y < -160 || Y > H + 160) continue;
      const word = o.n.label, zh = showZh && o.n.meaning ? short(o.n.meaning, small ? 9 : 6) : '', ww = width(font, word), zw = zh ? width(zf, zh) + 7 : 0;
      const T = PETAL[o.n.cls] || PETAL.other, off = o.leaf ? o.len * T[2] * 1.1 * k + 7 : 0, C = Math.cos(th), Sg = Math.sin(th), flip = C < 0;
      ctx.save(); ctx.textBaseline = 'middle';
      if (small) {
        const d = o.leaf ? off : o.len * k * .6 + 8; let x = X + C * d, y = Y + Sg * d, total = ww + zw, al2 = Math.abs(C) < .22 ? -total / 2 : C < 0 ? -total : 0;
        if (Math.abs(C) < .22) y += Sg * 6; if (!o.leaf) { x += (C < 0 ? -1 : 1) * 2; }
        ctx.translate(x + al2, y); put(word, zh, font, zf, ww, a, false); hits.push([o, x + al2, y, 0, 0, total, fs]);
      } else {
        const inner = !o.leaf; if (inner) {              // 靠近花心处放不下时，优先保留枝条多的词
          const r1 = o.r * k, r0 = Math.max(4, r1 - ww - zw - 12); if (r0 < f.disc * k) continue;
          if (taken.some(q => { const a0 = Math.max(r0, q[1]), a1 = Math.min(r1, q[2]); if (a0 > a1) return false; const da = Math.abs(((o.th - q[0]) % TAU + TAU * 1.5) % TAU - Math.PI); return da * a0 < fs * .98; })) continue;
          taken.push([o.th, r0, r1]);
        }
        const dist = inner ? -Math.min(1.9 * k, 7) - 5 : off;
        ctx.translate(X, Y); ctx.rotate(flip ? th + Math.PI : th);
        const total = ww + zw, x0 = inner ? (flip ? -dist : dist - total) : (flip ? -dist - total : dist);
        ctx.translate(x0, inner ? 0 : 0); put(word, zh, font, zf, ww, a, inner); hits.push([o, X, Y, flip ? th + Math.PI : th, x0, x0 + total, fs * .62]);
      }
      ctx.restore();
    }
  }
  function put(word, zh, font, zf, ww, a, haloed) {
    ctx.textAlign = 'left'; ctx.globalAlpha = a; ctx.font = font; ctx.strokeStyle = theme.ground; ctx.lineWidth = haloed ? 5 : 3.5; ctx.strokeText(word, 0, 0); ctx.fillStyle = theme.text; ctx.fillText(word, 0, 0);
    if (zh) { ctx.font = zf; ctx.strokeText(zh, ww + 7, .5); ctx.fillStyle = theme.sub; ctx.fillText(zh, ww + 7, .5); }
  }
  const short = (s, n) => { s = s.split(/[，,；;、]/)[0]; return s.length > n ? s.slice(0, n) + '…' : s; };
  function discText(f, cx, cy, k, al) {
    const r = f.disc * .74 * k; if (r < 13) return;
    let vs = f.root.label.split('/').map(s => s.trim()).filter(Boolean); if (r < 34) vs = vs.slice(0, 1); vs = vs.slice(0, 4);
    let fs = 60; const longest = vs.reduce((a, b) => a.length > b.length ? a : b), ref = width(`600 60px ${FONT}`, longest);
    fs = Math.min(60, 60 * r * 1.55 / ref, r * 1.5 / (vs.length * 1.12)); if (fs < 8) return;
    ctx.globalAlpha = al; ctx.fillStyle = theme.discText; ctx.font = `600 ${fs}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    vs.forEach((s, i) => ctx.fillText(s, cx, cy + (i - (vs.length - 1) / 2) * fs * 1.06 + fs * .02));
  }
  function pill(text, zh, x, y, C) {
    const fs = 17, font = `600 ${fs}px ${FONT}`, zf = `400 13.5px ${ZH}`, ww = width(font, text), zw = zh ? width(zf, zh) + 9 : 0, w = ww + zw + 26, h = 34;
    let px = C > .25 ? x : C < -.25 ? x - w : x - w / 2; const l = insets.l + 14, r = W - insets.r - 14; px = clamp(px, l, Math.max(l, r - w)); y = clamp(y, 24, H - 24);
    ctx.globalAlpha = 1; ctx.fillStyle = themeName === 'blue' ? '#fff' : theme.ink; ctx.shadowColor = 'rgba(4,20,50,.35)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 4; ctx.beginPath(); ctx.roundRect(px, y - h / 2, w, h, h / 2); ctx.fill(); ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = themeName === 'blue' ? '#0b3a80' : '#fff'; ctx.font = font; ctx.fillText(text, px + 13, y + .5); if (zh) { ctx.font = zf; ctx.globalAlpha = .72; ctx.fillText(zh, px + 13 + ww + 9, y + 1); }
  }

  /* ---------- 相机 ---------- */
  const avail = () => ({ x: insets.l, y: insets.t, w: Math.max(80, W - insets.l - insets.r), h: Math.max(80, H - insets.t - insets.b) });
  function fitView() { const a = avail(), [x0, y0, x1, y1] = bounds, pad = W < 720 ? 12 : 26, k = Math.min((a.w - pad * 2) / (x1 - x0), (a.h - pad * 2) / (y1 - y0)); return centered((x0 + x1) / 2, (y0 + y1) / 2, k); }
  function centered(x, y, k) { const a = avail(); return { x: x - (a.x + a.w / 2 - W / 2) / k, y: y - (a.y + a.h / 2 - H / 2) / k, k }; }
  function flowerView(f) {
    const a = avail(), small = f.leaves <= 15, tight = Math.min(a.w, a.h) < 480, [bx, by, hw, hh] = f.box, at = (mx, my) => clamp(Math.min(Math.max(60, a.w / 2 - mx) / hw, Math.max(60, a.h / 2 - my) / hh), .6, 6);
    let k = small ? at(Math.min(a.w * .24, 170), 58) : tight ? at(66, 60) : at(106, 106); if (!small && !tight && f.R * k * TAU / f.leaves > 30) k = at(150, 150);   // 带中文的标签更长，多留边
    return centered(f.tx + bx, f.ty + by, k);
  }
  function flyTo(v, ms) {
    if (REDUCE || ms === 0) { Object.assign(cam, v); flight = null; return; }
    const w0 = W / cam.k, w1 = W / v.k, dx = v.x - cam.x, dy = v.y - cam.y, d2 = dx * dx + dy * dy, rho = 1.25, r2 = rho * rho, x0 = cam.x, y0 = cam.y; let S, at;
    if (d2 < 1e-6 * w0 * w0) { S = Math.abs(Math.log(w1 / w0)) / rho; const sg = w1 < w0 ? -1 : 1; at = s => [x0 + dx * (S ? s / S : 1), y0 + dy * (S ? s / S : 1), w0 * Math.exp(sg * rho * s)]; if (S < 1e-4) { Object.assign(cam, v); return; } }
    else { const d1 = Math.sqrt(d2), b0 = (w1 * w1 - w0 * w0 + r2 * r2 * d2) / (2 * w0 * r2 * d1), b1 = (w1 * w1 - w0 * w0 - r2 * r2 * d2) / (2 * w1 * r2 * d1), r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1); S = (r1 - r0) / rho; at = s => { const c = Math.cosh(r0), u = w0 / (r2 * d1) * (c * Math.tanh(rho * s + r0) - Math.sinh(r0)); return [x0 + u * dx, y0 + u * dy, w0 * c / Math.cosh(rho * s + r0)]; }; }
    flight = { t0: performance.now(), ms: ms || clamp(S * 520, 520, 1500), S, at, v };
  }
  const toScreen = (x, y) => [(x - cam.x) * cam.k + W / 2, (y - cam.y) * cam.k + H / 2];

  /* ---------- 帧 ---------- */
  let last = 0, skip = false;
  function frame(t) {
    requestAnimationFrame(frame); if (!W || document.hidden) return;
    slow = t - lastInput > 15000 && !flight; if (slow && (skip = !skip)) return;
    const dt = Math.min(50, t - last || 16); last = t; draw(t, dt);
  }
  function draw(t, dt) {
    if (flight) { const p = clamp((t - flight.t0) / flight.ms, 0, 1), e = ease(p); if (p >= 1) { Object.assign(cam, flight.v); flight = null; hooks.settle && hooks.settle(); } else { const [x, y, w] = flight.at(e * flight.S); cam.x = x; cam.y = y; cam.k = W / w; } }
    else if (pan.vx || pan.vy) { cam.x -= pan.vx * dt / cam.k; cam.y -= pan.vy * dt / cam.k; const d = Math.pow(.994, dt); pan.vx *= d; pan.vy *= d; if (Math.hypot(pan.vx, pan.vy) < .01) pan.vx = pan.vy = 0; }
    const q = 1 - Math.pow(.0025, dt / 1000 * 1.6), k = cam.k; abc = lerp(abc, layout === 'abc' ? 1 : 0, q);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(bg, 0, 0, W, H);
    // 当前“展开”的一株：被选中的，或放大后最靠近中心的
    active = focus; if (!active && !study) { const a = avail(), mx = a.x + a.w / 2, my = a.y + a.h / 2; let bd = 1e9; for (const f of flowers) if (f.R * k > 120) { const [x, y] = toScreen(f.x, f.y), d = Math.hypot(x - mx, y - my) - f.ext * k; if (d < bd && d < 0) { bd = d; active = f; } } }
    if (abc > .02) { ctx.fillStyle = theme.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const s = 88 * k; ctx.font = `500 ${s}px ${FONT}`; ctx.globalAlpha = abc * (active || lights ? .25 : .9); for (const [c, x, y] of letters) { const [X, Y] = toScreen(x, y); if (X > -s && X < W + s) ctx.fillText(c, X, Y); } }
    const vec = []; let baked = 0;
    const px = ptr.x, py = ptr.y, breeze = ptr.on && !active && !REDUCE && Math.hypot(ptr.vx, ptr.vy) > .02;
    for (const f of flowers) {
      if (!started) f.gv = 0; else { const p = clamp((t - (f.bornAt || born) - f.delay) / 900, 0, 1); f.gv = REDUCE ? 1 : p <= 0 ? 0 : outBack(p); f.spin = (1 - Math.min(1, p)) ** 2 * -1.1; }
      if (Math.abs(f.tx - f.x) + Math.abs(f.ty - f.y) > .05) { const qq = REDUCE ? 1 : 1 - Math.pow(1 - q, .55 + .5 * Math.sin(f.seed) ** 2); f.x = lerp(f.x, f.tx, qq); f.y = lerp(f.y, f.ty, qq); }
      const want = active ? (f === active ? 1 : focus ? .13 : .34) : lights ? (lights.roots.has(f.id) ? .62 : .24) : 1; f.a = lerp(f.a, want, q); f.lab = lerp(f.lab, f === active && !flightFar(f) ? 1 : 0, q);
      const [x, y] = toScreen(f.x, f.y), sr = f.ext * k; f.sx = x; f.sy = y;
      if (!REDUCE) { if (breeze) { const dx = x - px, dy = y - py, d = Math.hypot(dx, dy), rr = 130 + sr; if (d < rr) f.om += (dx * ptr.vy - dy * ptr.vx) / (d + 20) * (1 - d / rr) * .0011 * dt / 16; } const tgt = f === active ? 0 : Math.sin(t * .0007 + f.x * .011 + f.y * .006) * .045; f.om += (tgt - f.ang) * .00016 * dt / 16 * 16; f.om *= Math.pow(.955, dt / 16); f.ang = clamp(f.ang + f.om * dt / 16, -1.2, 1.2); }
      if (x + sr < -20 || x - sr > W + 20 || y + sr < -20 || y - sr > H + 20 || f.gv <= 0 || f.a < .01) continue;
      f.vis = true; const useVec = f === active || (k * DPR > spriteK * 1.35 && sr > 26);
      if (useVec) { vec.push(f); continue; }
      if (!f.sprite || f.sprK !== spriteK || f.sprLights !== !!lights) { if (!f.sprite || baked < 60) { bakeSprite(f); baked++; } }
      const S = k * DPR / f.sprK * f.gv, a = f.rot + f.ang + (f.spin || 0), cs = Math.cos(a) * S, sn = Math.sin(a) * S; ctx.setTransform(cs, sn, -sn, cs, x * DPR, y * DPR); ctx.globalAlpha = f.a; ctx.drawImage(f.sprite, -f.sprite.width / 2, -f.sprite.height / 2);
    }
    vec.sort((a, b) => (a === active) - (b === active));
    for (const f of vec) { paint(ctx, f, f.sx * DPR, f.sy * DPR, k * DPR * f.gv, f.rot + f.ang + (f.spin || 0), f.a, t, f === active || f.ext * k > 60); ctx.setTransform(DPR, 0, 0, DPR, 0, 0); discText(f, f.sx, f.sy, k, f.a); }
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (lights) drawLights(t, k);
    // 花园里的词根名
    hits = [];
    if (!active && !lights) { ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; for (const f of flowers) { const sr = f.ext * k; if (sr < 40 || f.disc * .74 * k >= 13 || f.gv < .95) continue; const [x, y] = [f.sx, f.sy]; if (x < -50 || x > W + 50 || y < -50 || y > H + 50) continue; const fs = clamp(sr * .24, 11, 15); ctx.font = `600 ${fs}px ${FONT}`; const s = f.root.label.split('/')[0]; ctx.globalAlpha = clamp((sr - 40) / 3, 0, 1); ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = theme.ground; ctx.strokeText(s, x, y); ctx.fillStyle = theme.text; ctx.fillText(s, x, y); } }
    if (active && active.lab > .05) {
      const f = active, rot = f.rot + f.ang; if (!study) labelsFor(f, f.sx, f.sy, rot, k, f.lab);
      const o = sel && f.idx.get(sel.id);
      if (o) { const C = Math.cos(rot + o.th), S = Math.sin(rot + o.th), X = f.sx + (o.x * Math.cos(rot) - o.y * Math.sin(rot)) * k, Y = f.sy + (o.x * Math.sin(rot) + o.y * Math.cos(rot)) * k, d = (o.leaf ? o.len * 1.35 * k : 0) + 12;
        if (study && !study.open) { const r = o.len * k * .8 + 8 + Math.sin(t * .004) * 4, m = o.leaf ? o.len * k * .5 : 0; ctx.globalAlpha = .9 * f.lab; ctx.strokeStyle = theme.lit; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X + C * m, Y + S * m, r, 0, TAU); ctx.stroke(); }
        else { ctx.save(); pill(sel.label, short(sel.meaning, 10), X + C * d, Y + S * d, C); ctx.restore(); } }
    }
    ctx.globalAlpha = 1; ptr.vx *= .8; ptr.vy *= .8;
  }
  const flightFar = f => flight && f.R * cam.k < 60;
  function drawLights(t, k) {
    if (!halo) { halo = document.createElement('canvas'); halo.width = halo.height = 64; const c = halo.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, theme.halo + '.42)'); g.addColorStop(.4, theme.halo + '.13)'); g.addColorStop(1, theme.halo + '0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }
    for (const l of lights.list) {
      const p = REDUCE ? 1 : clamp((t - lights.t0 - l.d) / 420, 0, 1); if (p <= 0) continue; const f = l.f, rot = f.rot + f.ang, C = Math.cos(rot), S = Math.sin(rot), o = l.o, X = f.sx + (o.x * C - o.y * S) * k, Y = f.sy + (o.x * S + o.y * C) * k; l.X = X; l.Y = Y; if (X < -40 || X > W + 40 || Y < -40 || Y > H + 40) continue;
      const g = outBack(p), th = rot + o.th, L = Math.max(o.len * (o.leaf ? 1 : 1.3) * 1.12, 7 / k) * k * g, hs = Math.min(L * 2.4 + 8, 90) * (1 + (1 - p) * 1.6) * (1 + .06 * Math.sin(t * .003 + o.ph)), on = !active || f === active; if (!on) ctx.globalAlpha = .2; else ctx.globalAlpha = themeName === 'blue' ? .8 : .5;
      ctx.globalCompositeOperation = theme.glow; ctx.drawImage(halo, X + Math.cos(th) * L * .5 - hs / 2, Y + Math.sin(th) * L * .5 - hs / 2, hs, hs); ctx.globalCompositeOperation = 'source-over';
      petal(ctx, o, X * DPR, Y * DPR, th, L * DPR, true, on ? 1 : .3, L > 16, .8 * DPR); ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }
    ctx.globalAlpha = 1;
  }

  /* ---------- 命中 ---------- */
  function pick(x, y, touch) {
    for (let i = hits.length - 1; i >= 0; i--) { const [o, X, Y, a, x0, x1, hh] = hits[i], dx = x - X, dy = y - Y, u = dx * Math.cos(a) + dy * Math.sin(a), v = -dx * Math.sin(a) + dy * Math.cos(a); if (u > x0 - 4 && u < x1 + 4 && Math.abs(v) < hh) return { f: active, n: o.n, o }; }
    if (lights) { let b = null, bd = touch ? 24 : 15; for (const l of lights.list) if (l.X != null && (!active || l.f === active)) { const d = Math.hypot(l.X - x, l.Y - y); if (d < bd) { bd = d; b = l; } } if (b) return { f: b.f, n: b.o.n, o: b.o }; }
    let bf = null, bd = 1e9; for (const f of flowers) { const d = Math.hypot(f.sx - x, f.sy - y) / (f.ext * cam.k); if (d < 1.02 && d < bd) { bd = d; bf = f; } }
    if (!bf) return null; const k = cam.k, f = bf; if (Math.hypot(f.sx - x, f.sy - y) < f.disc * k) return { f, n: f.root };
    if (f.ext * k > 95 && (!focus || f === focus)) { const rot = f.rot + f.ang, dx = (x - f.sx) / k, dy = (y - f.sy) / k, lx = dx * Math.cos(rot) + dy * Math.sin(rot), ly = -dx * Math.sin(rot) + dy * Math.cos(rot); let b = null, m = Math.max(f.len * .62, (touch ? 20 : 9) / k); for (const o of f.nodes) { const e = o.leaf ? o.len * .55 : 0, d = Math.hypot(o.x + Math.cos(o.th) * e - lx, o.y + Math.sin(o.th) * e - ly); if (d < m) { m = d; b = o; } } if (b) return { f, n: b.n, o: b }; if (f === active) return null; }
    return { f, n: f.root };
  }
  /* ---------- 输入 ---------- */
  const pan = { vx: 0, vy: 0 }, touches = new Map(); let drag = null, pinch = null;
  const local = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function zoomAt(x, y, fct) { const k0 = cam.k, k = clamp(k0 * fct, fitK * .7, 14); flight = null; cam.x += (x - W / 2) * (1 / k0 - 1 / k); cam.y += (y - H / 2) * (1 / k0 - 1 / k); cam.k = k; if (focus && !study && k < flowerView(focus).k * .42) hooks.leave(); }
  canvas.addEventListener('pointerdown', e => {
    if (e.button === 2) return; lastInput = performance.now(); canvas.setPointerCapture(e.pointerId); const [x, y] = local(e); touches.set(e.pointerId, [x, y]); pan.vx = pan.vy = 0;
    if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); drag = null; } else drag = { x, y, x0: x, y0: y, moved: false, t: performance.now() };
  });
  canvas.addEventListener('pointermove', e => {
    lastInput = performance.now(); const [x, y] = local(e); if (touches.has(e.pointerId)) touches.set(e.pointerId, [x, y]);
    if (touches.size === 2 && pinch) { const [a, b] = [...touches.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, d / pinch); pinch = d; return; }
    if (drag) { const dx = x - drag.x, dy = y - drag.y; if (!drag.moved && Math.hypot(x - drag.x0, y - drag.y0) > 5) { drag.moved = true; flight = null; canvas.classList.add('grab'); setHover(null); } if (drag.moved) { cam.x -= dx / cam.k; cam.y -= dy / cam.k; const n = performance.now(), d = Math.max(8, n - drag.t); pan.nx = lerp(pan.nx || 0, dx / d, .5); pan.ny = lerp(pan.ny || 0, dy / d, .5); drag.t = n; } drag.x = x; drag.y = y; return; }
    if (e.pointerType === 'touch') return; if (ptr.on) { ptr.vx += (x - ptr.x) * .35; ptr.vy += (y - ptr.y) * .35; } ptr.x = x; ptr.y = y; ptr.on = true; setHover(pick(x, y), x, y);
  });
  const up = e => { touches.delete(e.pointerId); if (touches.size < 2) pinch = null; canvas.classList.remove('grab'); if (!drag) return; const d = drag; drag = null; if (e.type === 'pointercancel') return; if (d.moved) { if (performance.now() - d.t < 60 && !REDUCE) { pan.vx = pan.nx; pan.vy = pan.ny; } pan.nx = pan.ny = 0; return; } if (study) return; const h = pick(d.x, d.y, e.pointerType === 'touch'); setHover(null); hooks.pick(h && h.n); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', () => { ptr.on = false; if (!drag) setHover(null); });
  canvas.addEventListener('wheel', e => { e.preventDefault(); lastInput = performance.now(); const [x, y] = local(e); if (hooks.wheel && hooks.wheel(e)) return; zoomAt(x, y, Math.exp(-clamp(e.deltaY * (e.deltaMode ? 30 : 1), -240, 240) * (e.ctrlKey ? .008 : .0016))); if (!study) setHover(pick(x, y), x, y); }, { passive: false });
  canvas.addEventListener('contextmenu', e => { e.preventDefault(); if (study) return; const [x, y] = local(e), h = pick(x, y); hooks.menu(h && h.n, e.clientX, e.clientY); });
  function setHover(h, x, y) { hover = h; canvas.style.cursor = h ? 'pointer' : ''; hooks.hover(h && !study ? h : null, x, y); }

  /* ---------- 对外 ---------- */
  function computeRel() { rel = null; if (sel && sel.type === 'word') { rel = new Map(); M.path(sel).forEach(n => rel.set(n.id, 1)); M.descendants(sel).forEach(n => rel.set(n.id, 2)); } }
  function setLights(nodes, keep) {
    if (!nodes || !nodes.length) { lights = null; return; }
    const list = [], roots = new Set(), c = toScreen(bounds[0] + (bounds[2] - bounds[0]) / 2, bounds[1] + (bounds[3] - bounds[1]) / 2);
    for (const n of nodes) { const r = n.type === 'root' ? n : n.root; if (!r) continue; const f = byRoot.get(r.id), o = f && f.idx.get(n.id); roots.add(r.id); if (o) { const [x, y] = toScreen(f.tx, f.ty); list.push({ f, o, d: Math.hypot(x - c[0], y - c[1]) * .9 }); } }
    lights = { list, roots, ids: nodes.map(n => n.id), t0: keep && lights ? -1e6 : performance.now() };
  }
  function resize() {
    const nw = plate.clientWidth, nh = plate.clientHeight; if (!nw || !nh) return; const first = !W, ratio = W ? cam.k / fitK : 1, atFit = first || (!focus && Math.abs(ratio - 1) < .05);
    W = nw; H = nh; DPR = Math.min(2, window.devicePixelRatio || 1); canvas.width = W * DPR; canvas.height = H * DPR; if (first) sync(true); bakeGround(); drawMask();
    const v = fitView(); fitK = v.k; const nk = clamp(fitK * DPR * 1.5, .3, 4); if (Math.abs(nk - spriteK) / spriteK > .08) spriteK = nk; if (atFit) Object.assign(cam, v); else if (focus) flyTo(flowerView(focus), 0);
  }
  return {
    resize, sync: () => sync(false), setLights,
    start() { born = performance.now(); started = true; const [x, y] = toScreen((bounds[0] + bounds[2]) / 2, bounds[1]); for (const f of flowers) { const [a, b] = toScreen(f.tx, f.ty); f.delay = Math.hypot(a - x, (b - y) * 1.1) * .95 + Math.sin(f.seed) * 90 + 90; } requestAnimationFrame(frame); },
    focus(n, opt) { const f = byRoot.get(n.root.id); if (!f) return; const same = focus === f; focus = f; sel = n; computeRel(); lastInput = performance.now(); if (!same || (opt && opt.fly)) flyTo(flowerView(f)); },
    clearSel() { sel = null; rel = null; },
    /* 首屏：放大一些，让露出的那一截正好是花园中部 */
    homeView(visible) { focus = null; sel = null; rel = null; const v = fitView(), k = v.k * (W < 720 ? 1.9 : 1.55), cy = (bounds[1] + bounds[3]) / 2; flyTo({ x: (bounds[0] + bounds[2]) / 2, y: cy - (visible / 2 - H / 2) / k, k }, started ? 1000 : 0); },
    overview(ms) { focus = null; sel = null; rel = null; fitK = fitView().k; flyTo(fitView(), ms); lastInput = performance.now(); },
    release() { focus = null; sel = null; rel = null; },
    setInsets(i) { insets = Object.assign({ l: 0, r: 0, t: 0, b: 0 }, i); }, refit() { if (focus) flyTo(flowerView(focus)); },
    setLayout(l) { layout = l; applyLayout(); this.overview(); }, get layout() { return layout; },
    setTheme(name) { themeName = name; theme = THEMES[name]; halo = null; if (W) { bakeGround(); drawMask(); } for (const f of flowers) f.sprite = null; },
    setStudy(s) { study = s; }, lit(n) { const f = byRoot.get((n.root || n).id); if (f) f.sprite = null; }, relight() { for (const f of flowers) f.sprite = null; },
    zoom(f) { const a = avail(); zoomAt(a.x + a.w / 2, a.y + a.h / 2, f); }, get focused() { return focus && focus.root; }, get atFit() { return Math.abs(cam.k / fitK - 1) < .04; },
    screenOf(n) { const f = byRoot.get((n.root || n).id), o = f && f.idx.get(n.id); if (!f) return null; const r = f.rot + f.ang, x = o ? o.x : 0, y = o ? o.y : 0; return [f.sx + (x * Math.cos(r) - y * Math.sin(r)) * cam.k, f.sy + (x * Math.sin(r) + y * Math.cos(r)) * cam.k]; },
    /* 把一株植物印成可保存的标本图 */
    poster(r) {
      const f = byRoot.get(r.id), keep = { ctx, W, H, DPR, bg, insets, sel, rel, active, focus, hits, lights, study, hover, cam: { ...cam } }, w = 1500, h = 2000, m = 90, foot = 330;
      const out = document.createElement('canvas'), tmpMask = document.createElement('canvas'); out.width = w; out.height = h; const c = out.getContext('2d');
      W = w - m * 2; H = h - m - foot; DPR = 1; insets = { l: 0, r: 0, t: 0, b: 0 }; sel = rel = hover = lights = study = null; hits = [];
      bakeGround(); const art = document.createElement('canvas'); art.width = W; art.height = H; ctx = art.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bg, 0, 0, W, H);
      const small = f.leaves <= 15, k = (Math.min(W, H) / 2 - (small ? 230 : 150)) / f.ext, lab = f.lab; f.lab = 1; paint(ctx, f, W / 2, H / 2, k, f.rot, 1, 0, true); discText(f, W / 2, H / 2, k, 1);
      ctx.globalAlpha = 1; labelsFor(f, W / 2, H / 2, f.rot, k, 1); f.lab = lab;
      const paper = getComputedStyle(document.documentElement).getPropertyValue('--paper').trim(); drawMaskOn(tmpMask); c.fillStyle = paper; c.fillRect(0, 0, w, h); c.drawImage(art, m, m); c.drawImage(tmpMask, m, m);
      c.fillStyle = '#0b2f66'; c.textBaseline = 'alphabetic'; let fs = 104; c.font = `600 ${fs}px ${FONT}`; const tw = c.measureText(r.label).width; if (tw > 800) { fs *= 800 / tw; c.font = `600 ${fs}px ${FONT}`; } c.fillText(r.label, m + 14, h - 168);
      c.font = `400 38px ${ZH}`; c.fillStyle = '#5b769c'; c.fillText([r.meaning, r.words.length + ' 词'].filter(Boolean).join('　'), m + 16, h - 100); c.textAlign = 'right'; c.font = `600 40px ${FONT}`; c.fillStyle = '#0b2f66'; c.fillText('Racines', w - m - 14, h - 146); c.font = `400 26px ${ZH}`; c.fillStyle = '#5b769c'; c.fillText('法语词根图谱', w - m - 14, h - 100);
      ({ ctx, W, H, DPR, bg, insets, sel, rel, active, focus, hits, lights, study, hover } = keep); Object.assign(cam, keep.cam); return out;
    },
    _cam: cam, bench(n) { const t = performance.now(); for (let i = 0; i < n; i++) draw(t + i * 16, 16); return (performance.now() - t) / n; }
  };
};
})(window);
