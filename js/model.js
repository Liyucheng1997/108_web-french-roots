/* 数据模型：合并原始图谱与本地修改，提供词性、拆词、词缀匹配、学习进度 */
(function (root) {
'use strict';
const USER_KEY = 'fwr_user_v1';     // 与旧版兼容：{added:[{node,parent}],edits:{id:{label,meaning}},deleted:[id]}
const LEARN_KEY = 'fwr_learn_v1';   // {id:{b:盒子,t:到期时间戳}}
const LOG_KEY = 'fwr_log_v1';       // {'2026-01-01': 次数}
const DAY = 864e5, GAPS = [0, 2, 4, 9, 20, 45, 90];

const store = (() => { try { const k = '__t'; localStorage.setItem(k, k); localStorage.removeItem(k); return localStorage; } catch (e) { return null; } })();
const mem = {};
const readRaw = k => { try { return JSON.parse((store ? store.getItem(k) : mem[k]) || 'null'); } catch (e) { return null; } };
const writeRaw = (k, v) => { const s = JSON.stringify(v); try { if (store) store.setItem(k, s); else mem[k] = s; return true; } catch (e) { return false; } };

/* ---------- 文本工具 ---------- */
const FOLD = { 'œ': 'o', 'æ': 'a', '’': "'" };
function fold(s) {                                   // 去音符且保持长度不变，便于按下标切分
  let o = '';
  for (const c of (s || '').toLowerCase()) o += FOLD[c] || c.normalize('NFD')[0];
  return o;
}
const POS_RE = /^\s*(n\s*\.?\s*[fme](?![a-zà-ÿ])|adj|adv|prep|pron|conj|interj|v(?![a-zà-ÿ]))\.?\s*/i;
function splitPos(m) {
  const x = POS_RE.exec(m || '');
  if (!x) return ['', (m || '').trim()];
  return [x[1].toLowerCase().replace(/[\s.]/g, ''), m.slice(x[0].length).replace(/^[\s.，,]+/, '').trim()];
}
/* 原文档里少数条目漏了斜杠（如「démarragen.m 起动」），显示前补上 */
function repair(label, meaning) {
  const parts = label.split('/'), zh = parts.filter(p => !/[a-zà-ÿœ]/i.test(p) && /[\u4e00-\u9fff]/.test(p));   // 「am/做/爱」：中文段归入释义
  if (zh.length && zh.length < parts.length) { label = parts.filter(p => !zh.includes(p)).join('/'); meaning = [...zh, meaning].filter(Boolean).join('，'); }
  if (meaning) return [label, meaning];
  let m = /^([a-zà-ÿœ' -]+?)(n\.[fme]\b.*)$/i.exec(label) || /^([a-zà-ÿœ' -]+?)([（(]?[\u4e00-\u9fff].*)$/i.exec(label);
  return m ? [m[1].trim(), m[2].trim()] : [label, meaning];
}
function letterOf(s) { const c = fold(s).match(/[a-z]/); return c ? c[0].toUpperCase() : '#'; }

/* ---------- 词缀补充：同化形式与常见词尾 ---------- */
const ASSIM = {
  a: ['ac', 'af', 'ag', 'al', 'ap', 'ar', 'as', 'at', 'ad', 'an'], in: ['il', 'ir', 'im'], 'em/in': ['en'],
  'co/con/com': ['col', 'cor', 'coo'], re: ['r', 'res'], 'dé': ['des', 'd'], dis: ['dif', 'di'], tran: ['trans', 'tra', 'tres'],
  'sé/sub/sou': ['sous', 'suc', 'suf', 'sup', 'sus', 'su', 's'], ab: ['abs'], 'e/é/ex/ess/em': ['ef', 'es', 'ec'], sur: ['super'], entre: ['entr'], 'mi/médi': ['mid'],
  contre: ['contra', 'contr'], extra: ['extr'], pro: ['pour', 'por'], pré: ['pres'], inter: ['intel'], sys: ['syn', 'sym'], anti: ['ant']
};
const SUFFIX_FORMS = {
  ance: ['ence', 'ances', 'ences'], ion: ['ation', 'ition', 'tion', 'sion', 'ition'], ment: ['ement', 'iment', 'amment', 'emment'], ure: ['ature', 'iture'], if: ['ive', 'atif', 'itif'],
  eux: ['euse', 'ueux', 'ieux'], 'ique/ic': ['atique', 'istique'], uel: ['uelle', 'el', 'elle'], al: ['ale', 'ial'], ant: ['ent', 'ante', 'ente'],
  iser: ['aliser'], ifier: ['fier'], oire: ['atoire', 'itoire'], ité: ['té', 'abilité', 'ibilité', 'alité'], age: ['issage'], logie: ['ologie'], ude: ['itude'], ien: ['ienne'],
  ier: ['ière'], isme: ['alisme'], iste: ['aliste'], ateur: ['iteur'], eau: ['elle'], ul: ['ule', 'cule']
};
const COMMON = [['able', '可…的'], ['ible', '可…的'], ['eur', '人 / 器具'], ['teur', '人 / 器具'], ['euse', '人（阴性）'], ['trice', '人（阴性）'], ['er', '动词'], ['ir', '动词'], ['re', '动词'], ['oir', '动词 / 处所'], ['ivre', '动词'], ['r', ''], ['ie', '名词'], ['erie', '店铺 / 行业'], ['é', '过去分词'], ['ée', '名词 · 阴'], ['e', ''], ['s', ''], ['es', ''], ['i', ''], ['is', ''], ['ard', '…的人'], ['eté', '性质'], ['ois', '…的'], ['ain', '…的'], ['aine', '…的'], ['ais', '…的']];

const CLASS_NAME = { nf: '阴性名词', nm: '阳性名词', ne: '名词', v: '动词', adj: '形容词', adv: '副词', other: '其他' };

/* ---------- 构建 ---------- */
const M = { byId: new Map(), roots: [], words: [], affixes: [], kids: new Map(), CLASS_NAME, fold };
const PRISTINE = root.GRAPH.nodes;
let user, learn, log;

function build() {
  const u = user, dead = new Set(u.deleted);
  const nodes = [], byId = new Map(), kids = new Map();
  const push = n => { nodes.push(n); byId.set(n.id, n); kids.set(n.id, []); };
  for (const o of PRISTINE) {
    if (dead.has(o.id)) continue;
    const e = u.edits[o.id];
    let [label, meaning] = o.type === 'affix' ? [o.label, o.meaning] : repair(o.label, o.meaning);
    if (e) { if (e.label != null) label = e.label; if (e.meaning != null) meaning = e.meaning; }
    push({ id: o.id, type: o.type, label, raw: meaning, parent: o.parent || null, rootKind: o.rootKind, affixType: o.affixType, group: o.group || '', order: o.order });
  }
  for (const a of u.added) {
    const n = a.node; if (!n || byId.has(n.id)) continue;
    if (n.type !== 'root' && !byId.has(a.parent)) continue;      // 上游已不在：保留在存储里，不显示
    push({ id: n.id, type: n.type, label: n.label, raw: n.meaning || '', parent: a.parent || null, rootKind: n.rootKind, group: '', user: true, order: 1e6 + nodes.length });
  }
  for (const n of nodes) if (n.parent && byId.has(n.parent)) kids.get(n.parent).push(n);
  for (const n of nodes) {
    const [pos, rest] = splitPos(n.raw);
    const note = /【([^】]*)】?/.exec(rest);
    n.meaning = rest.replace(/【[^】]*】?/, '').trim();
    n.note = note ? note[1].trim() : '';
    n.pos = pos; n.letter = letterOf(n.label);
    n.key = fold(n.label);
  }
  M.byId = byId; M.kids = kids;
  const cmp = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : a.order - b.order;
  M.roots = nodes.filter(n => n.type === 'root').sort(cmp);
  M.affixes = nodes.filter(n => n.type === 'affix');
  M.words = [];
  for (const r of M.roots) {
    r.root = r; r.depth = 0; r.words = []; r.maxDepth = 0;
    (function walk(p) { for (const k of kids.get(p.id)) { k.root = r; k.depth = p.depth + 1; r.maxDepth = Math.max(r.maxDepth, k.depth); r.words.push(k); M.words.push(k); walk(k); } })(r);
  }
  for (const n of M.words) n.cls = classify(n);
  for (const n of M.roots) n.cls = n.pos ? classify(n) : 'other';
  buildAffixIndex();
  for (const n of M.words) n.seg = segment(n);
  indexAffixWords();
}
function classify(n) {
  const p = n.pos;
  if (p === 'nf' || p === 'nm' || p === 'ne') return p;
  if (p === 'adj' || p === 'adv' || p === 'v') return p;
  if (p) return 'other';
  const first = n.meaning.split(/[，,；;、（(]/)[0].trim(), l = n.key;
  if (/ment$/.test(l) && /地$/.test(first)) return 'adv';
  if (/的$/.test(first)) return 'adj';
  if (/地$/.test(first) && !/(er|ir|re)$/.test(l)) return 'adv';
  if (/^(se |s')/.test(l) || /(er|ir|re|oir)$/.test(l.split('/')[0])) return 'v';
  if (/的$/.test(n.meaning)) return 'adj';
  return 'other';
}

/* ---------- 拆词 ---------- */
let PRE, SUF;                                         // 变体 → {affixes:[...], cap}
function variants(label) { return label.split('/').map(s => fold(s.trim())).filter(s => /^[a-z]+$/.test(s)); }
function buildAffixIndex() {
  PRE = new Map(); SUF = new Map();
  const put = (map, k, a) => { k = fold(k); if (!map.has(k)) map.set(k, { affixes: [] }); const e = map.get(k); if (a && !e.affixes.includes(a)) e.affixes.push(a); return e; };
  for (const a of M.affixes) {
    const map = a.affixType === 'prefix' ? PRE : SUF, extra = a.affixType === 'prefix' ? ASSIM : SUFFIX_FORMS;
    for (const v of variants(a.label)) put(map, v, a);
  }
  // 同化形式只在没有更直接的词缀条目时才挂上去
  for (const a of M.affixes) {
    const map = a.affixType === 'prefix' ? PRE : SUF, extra = (a.affixType === 'prefix' ? ASSIM : SUFFIX_FORMS)[a.label] || [];
    for (const v of extra) { const k = fold(v), e = map.get(k); if (!e || e.derived) put(map, k, a).derived = true; }
  }
  for (const [k, cap] of COMMON) { const f = fold(k); if (!SUF.has(f)) SUF.set(f, { affixes: [], cap }); }
}
const GROUP_CAP = { '否定性前缀': '否定', '程度性前缀': '程度', '形容词性后缀': '形容词', '动词性后缀': '动词', '副词性后缀': '副词' };
function affixCap(a) {
  const [pos, m] = splitPos(a.raw);
  if (m) return m;
  if (GROUP_CAP[a.group]) return GROUP_CAP[a.group];
  if (/指人/.test(a.group)) return '人';
  return pos === 'nf' ? '阴性名词' : pos === 'nm' ? '阳性名词' : /名词/.test(a.group) ? '名词' : '';
}
function prefixCap(p, e) {
  let caps = [...new Set(e.affixes.map(affixCap).filter(c => /[\u4e00-\u9fff]/.test(c)))];
  if (/^re?s?$/.test(p)) caps = caps.filter(c => c !== '否定');
  return caps.slice(0, 2).join(' / ');
}
function suffixPart(t, suf, e, cls) {
  const l = t.toLowerCase();
  if (cls === 'v' && l === 'r') return { t, k: 'suf', cap: '动词', affixes: [] };
  if (cls === 'v' && /(er|ir|re|oir)$/.test(l) && !/^(if|is)i?er$|(oy|ifi|is)er$/.test(suf)) return { t, k: 'suf', cap: '动词', affixes: [] };
  if (/é$/.test(l) && suf === 'e') return { t, k: 'suf', cap: cls === 'adj' ? '过去分词' : '名词', affixes: [] };
  if (suf === 'e' && cls !== 'nf') return { t, k: 'suf', cap: '', affixes: [] };
  const as = pickSuffix(e, cls);
  return { t, k: 'suf', cap: as.length ? affixCap(as[0]) : (e.cap || ''), affixes: as.map(a => a.id) };
}
function pickSuffix(entry, cls) {
  const list = entry.affixes; if (!list.length) return [];
  const want = cls === 'adj' ? /形容词/ : cls === 'v' ? /动词/ : cls === 'adv' ? /副词/ : /^名词/;
  const hit = list.filter(a => want.test(a.group) && !(cls === 'v' && /副/.test(a.group)));
  return hit.length ? hit : list;
}
function parsePrefix(s) {                              // 左侧能否完整拆成至多两个前缀
  if (!s) return [];
  if (PRE.has(s)) return [s];
  for (let i = s.length - 1; i > 0; i--) { const a = s.slice(0, i), b = s.slice(i); if (a.length > 1 && b.length > 1 && PRE.has(a) && PRE.has(b)) return [a, b]; }
  return null;
}
function parseSuffix(s) {                              // → [前置残段, 后缀] ；残段≤2 字母并入后缀
  if (!s) return { link: '', suf: '' };
  for (let i = 0; i < s.length; i++) { const t = s.slice(i); if (SUF.has(t)) return { link: s.slice(0, i), suf: t }; }
  return { link: s, suf: '' };
}
function segment(n) {
  let shown = n.label.split('/')[0].trim(), lead = '';
  const m = /^(se |s['’])/i.exec(shown); if (m) { lead = m[0]; shown = shown.slice(lead.length); }
  if (/[\s\d]/.test(shown) || shown.length < 3) return null;
  const w = fold(shown), vs = variants(n.root.label);
  let best = null;
  for (const v of vs) for (let i = w.indexOf(v); i >= 0; i = w.indexOf(v, i + 1)) {
    const pre = parsePrefix(w.slice(0, i)), sf = parseSuffix(w.slice(i + v.length));
    let score = v.length * 2 + (pre ? 4 - pre.length * .5 : -i) - sf.link.length * .8 + (sf.suf ? 1 : 0);
    if (!best || score > best.score) best = { score, i, len: v.length, pre, sf };
  }
  if (!best) {                                         // 词根有音变：取与词根的最长公共片段
    for (const v of vs) for (let len = v.length - 1; len >= 3 && len >= v.length * .6; len--) {
      for (let a = 0; a + len <= v.length; a++) { const i = w.indexOf(v.slice(a, a + len)); if (i >= 0) { const pre = parsePrefix(w.slice(0, i)); if (!pre) continue; best = { i, len, pre, sf: parseSuffix(w.slice(i + len)) }; break; } }
      if (best) break;
    }
  }
  if (!best) return null;
  const { i, len, pre, sf } = best, segs = [];
  let at = 0;
  if (pre) for (const p of pre) { const e = PRE.get(p); segs.push({ t: shown.slice(at, at + p.length), k: 'pre', cap: prefixCap(p, e), affixes: e.affixes.map(a => a.id) }); at += p.length; }
  else segs.push({ t: shown.slice(0, i), k: 'x', cap: '', affixes: [] });
  let end = i + len;
  const rest = shown.slice(end);
  segs.push({ t: shown.slice(i, end), k: 'root', cap: n.root.meaning || '词根', affixes: [] });
  if (rest) {
    let { link, suf } = sf;
    const e = suf && SUF.get(suf);
    if (!suf || link.length > 2) { segs.push({ t: rest.slice(0, link.length), k: 'x', cap: '', affixes: [] }); if (suf) link = ''; else link = null; end = i + len + (sf.link.length); }
    if (link !== null && suf) segs.push(suffixPart(shown.slice(end), suf, e, n.cls));
  }
  if (lead) segs.unshift({ t: lead.trim(), k: 'x', cap: '自反', affixes: [], lead: true });
  return segs.filter(s => s.t);
}
function indexAffixWords() {
  const map = new Map(M.affixes.map(a => [a.id, []]));
  for (const w of M.words) if (w.seg) { const seen = new Set(); for (const s of w.seg) for (const id of s.affixes) if (!seen.has(id)) { seen.add(id); map.get(id).push(w); } }
  M.affixWords = map;
}

/* ---------- 本地修改 ---------- */
function loadUser() {
  let s = readRaw(USER_KEY) || {};
  if (Array.isArray(s)) s = { added: s };
  user = { added: s.added || [], edits: s.edits || {}, deleted: s.deleted || [] };
  learn = readRaw(LEARN_KEY) || {}; log = readRaw(LOG_KEY) || {};
}
function commit() { const ok = writeRaw(USER_KEY, user); build(); return ok; }
const clone = o => JSON.parse(JSON.stringify(o));

Object.assign(M, {
  affixCap,
  node: id => M.byId.get(id),
  children: n => M.kids.get(n.id) || [],
  parentOf: n => n.parent ? M.byId.get(n.parent) : null,
  path(n) { const p = [n]; while ((n = M.parentOf(n))) p.unshift(n); return p; },
  descendants(n) { const o = []; (function f(x) { for (const k of M.children(x)) { o.push(k); f(k); } })(n); return o; },
  wordsWith: a => M.affixWords.get(a.id) || [],
  search(q, limit) {
    q = fold(q.trim()); if (!q) return [];
    const zh = /[\u4e00-\u9fff]/.test(q), out = [];
    const rate = n => {
      if (zh) { const i = n.meaning.indexOf(q); return i < 0 ? 0 : (n.meaning === q || n.meaning.split(/[，,；;、\s]/).includes(q) ? 90 : i === 0 ? 60 : 40); }
      if (n.key === q) return 100; const vs = n.key.split('/').map(s => s.trim());
      if (vs.includes(q)) return 95; if (vs.some(v => v.startsWith(q))) return 70; return n.key.includes(q) ? 40 : 0;
    };
    for (const list of [M.roots, M.words, M.affixes]) for (const n of list) { let s = rate(n); if (s) { if (n.type === 'root') s += 4; if (n.type === 'affix') s -= 10; out.push([s - n.label.length * .05, n]); } }
    out.sort((a, b) => b[0] - a[0]);
    return (limit ? out.slice(0, limit) : out).map(x => x[1]);
  },
  /* 编辑：每次返回撤销函数 */
  _undo() { const snap = clone(user); return () => { user = snap; commit(); }; },
  add(parent, label, raw) {
    const undo = M._undo(), id = 'user::' + label + '::' + Date.now();
    const node = { id, label, meaning: raw, pos: (splitPos(raw)[0]), type: parent ? 'word' : 'root', letter: letterOf(label), user: true, rootId: parent ? parent.root.id : id };
    if (!parent) node.rootKind = 'simple';
    user.added.push({ node, parent: parent ? parent.id : null }); commit();
    return { id, undo };
  },
  edit(n, label, raw) {
    const undo = M._undo();
    const a = n.user && user.added.find(x => x.node.id === n.id);
    if (a) Object.assign(a.node, { label, meaning: raw, letter: letterOf(label), pos: splitPos(raw)[0] }); else user.edits[n.id] = { label, meaning: raw };
    commit(); return undo;
  },
  remove(n) {
    const undo = M._undo(), ids = new Set([n, ...M.descendants(n)].map(x => x.id));
    user.added = user.added.filter(a => !ids.has(a.node.id));
    for (const id of ids) { if (!M.byId.get(id).user) user.deleted.push(id); delete user.edits[id]; }
    commit(); return undo;
  },
  hasEdits: () => user.added.length + user.deleted.length + Object.keys(user.edits).length,
  exportAll: () => JSON.stringify({ app: 'racines', version: 2, date: new Date().toISOString(), user, learn, log }, null, 1),
  importAll(text) {
    const d = JSON.parse(text); if (!d || d.app !== 'racines' || !d.user || !Array.isArray(d.user.added) || !Array.isArray(d.user.deleted)) throw new Error('不是本应用导出的备份文件');
    user = { added: d.user.added, edits: d.user.edits || {}, deleted: d.user.deleted }; learn = d.learn || {}; log = d.log || {};
    writeRaw(LEARN_KEY, learn); writeRaw(LOG_KEY, log); commit();
  },
  /* 学习 */
  isLit: n => !!(learn[n.id] && learn[n.id].b > 0),
  card: n => learn[n.id],
  grade(n, g) {                                        // 0 忘了 1 模糊 2 记得
    const c = learn[n.id] || { b: 0, t: 0 }, now = Date.now();
    c.b = g === 0 ? 0 : g === 1 ? Math.max(1, Math.min(c.b, 2)) : Math.min(GAPS.length - 1, c.b + 1);
    c.t = now + (g === 0 ? 6e5 : g === 1 ? DAY : GAPS[c.b] * DAY);
    learn[n.id] = c; const d = M.today(); log[d] = (log[d] || 0) + 1;
    writeRaw(LEARN_KEY, learn); writeRaw(LOG_KEY, log); return c;
  },
  setLit(n, on) { if (on) learn[n.id] = { b: 3, t: Date.now() + GAPS[3] * DAY }; else delete learn[n.id]; writeRaw(LEARN_KEY, learn); },
  gapText(n, g) { const c = learn[n.id] || { b: 0 }; return g === 0 ? '稍后' : g === 1 ? '1 天后' : GAPS[Math.min(GAPS.length - 1, c.b + 1)] + ' 天后'; },
  today: (t) => { const d = new Date(t || Date.now()); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); },
  due: () => { const now = Date.now(); return M.words.filter(w => learn[w.id] && learn[w.id].t <= now && w.meaning); },
  litCount: list => (list || M.words).reduce((s, w) => s + (M.isLit(w) ? 1 : 0), 0),
  streak() { let s = 0, t = Date.now(); if (!log[M.today(t)]) t -= DAY; while (log[M.today(t)]) { s++; t -= DAY; } return s; },
  todayCount: () => log[M.today()] || 0
});
loadUser(); build();
root.Model = M;
})(window);
