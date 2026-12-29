/* 界面：首屏、索引、详情、搜索、练习、编辑 */
(function () {
'use strict';
const M = window.Model, $ = s => document.querySelector(s), body = document.body;
const esc = s => (s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ic = n => `<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;
const narrow = () => innerWidth <= 760, REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const petal = (cls, lit) => `<svg class="pt${lit ? ' lit' : ''}" viewBox="-.14 -.64 1.28 1.28" aria-hidden="true"><path d="${PETAL_PATHS[cls] || PETAL_PATHS.other}" transform="rotate(-90 .5 0)"/></svg>`;
const first = s => s.split(/[；;]/)[0];
const pref = { get: k => { try { return localStorage.getItem('fwr_' + k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem('fwr_' + k, v); } catch (e) {} } };
const kindName = n => n.type === 'root' ? '词根' : n.type === 'affix' ? (n.affixType === 'prefix' ? '前缀' : '后缀') : M.CLASS_NAME[n.cls];
const affixName = a => a.affixType === 'prefix' ? a.label.split('/').join('- / ') + '-' : '-' + a.label.split('/').join(' / -');

let cur = null, drawer = null, affix = null, cls = null, session = null, home = true;

const garden = createGarden($('#plate'), $('#field'), $('#mask'), {
  pick(n) { if (home) { enter(!n); if (n) open(n); return; } if (!n) { if (cur) closePanel(true); return; } open(n); },
  leave() { closePanel(true); garden.release(); },
  hover: showTip, menu: showMenu,
  wheel() { if (home) { enter(true); return true; } return performance.now() < wheelLock; }
});
let wheelLock = 0;

/* ---------- 发音 ---------- */
let voices = [], warned = false;
const synth = window.speechSynthesis;
if (synth) { const load = () => voices = synth.getVoices().filter(v => /^fr/i.test(v.lang)); load(); synth.addEventListener && synth.addEventListener('voiceschanged', load); }
function say(text) {
  if (!synth) return toast('这个浏览器不支持朗读');
  if (!voices.length && !warned) { warned = true; toast('没有找到法语语音，可在系统语言设置里添加'); }
  synth.cancel(); const u = new SpeechSynthesisUtterance(text.split('/')[0]); u.lang = 'fr-FR'; u.rate = .9;
  const v = voices.find(v => /natural|online/i.test(v.name) && /fr-FR/i.test(v.lang)) || voices.find(v => /google/i.test(v.name)) || voices.find(v => /fr-FR/i.test(v.lang)) || voices[0]; if (v) u.voice = v; synth.speak(u);
}

/* ---------- 拆词 ---------- */
const segs = (seg, click) => seg.map(s => `<${click && s.affixes.length ? `button data-affix="${esc(s.affixes[0])}" title="看含这个词缀的词"` : 'span'} class="sg ${s.k}"><span class="tx">${esc(s.t)}</span><span class="br"></span><span class="cp">${esc(first(s.cap).split(/[，,]/).slice(0, 2).join('，'))}</span></${click && s.affixes.length ? 'button' : 'span'}>`).join('');

/* ---------- 首屏 ---------- */
const HERO = ['insupportable', 'prévision', 'transmettre', 'inspecteur', 'convention', 'invisible', 'construction', 'réfutable', 'progression', 'imprévisible', 'déporter', 'diversifier'];
let heroList = [], heroI = 0, heroTimer = 0;
function heroShow(w, instant) {
  const el = $('#heroWord'); el.dataset.id = w.id; el.innerHTML = segs(w.seg); el.classList.remove('open', 'swap');
  el.style.fontSize = ''; const sgs = [...el.children], gap = narrow() ? 8 : 18;
  let need = 0; const ms = sgs.map(s => { const t = s.children[0], c = s.children[2]; s.style.width = 'max-content'; const r = document.createRange(); r.selectNodeContents(t); const tw = r.getBoundingClientRect().width; r.selectNodeContents(c); const cw = r.getBoundingClientRect().width; const m = [tw, Math.max(tw + gap, cw + gap)]; need += m[1]; return m; });
  const room = $('#hero').clientWidth - parseFloat(getComputedStyle($('#hero')).paddingLeft) * 2, f = Math.min(1, room / need); if (f < 1) el.style.fontSize = parseFloat(getComputedStyle(el).fontSize) * f * .97 + 'px';
  const k = f < 1 ? f * .97 : 1; sgs.forEach((s, i) => { s.style.width = ms[i][0] * k + 'px'; s.dataset.w = Math.max(ms[i][1] * k, f < 1 ? s.children[2].scrollWidth : 0); });
  const go = () => { sgs.forEach(s => s.style.width = s.dataset.w + 'px'); el.classList.add('open'); }; instant || REDUCE ? go() : setTimeout(go, 620);
}
function heroStart() {
  heroList = HERO.map(l => M.words.find(w => w.label === l && w.seg && w.seg.every(s => s.cap))).filter(Boolean); if (!heroList.length) heroList = M.words.filter(w => w.seg && w.seg.length > 2).slice(0, 5); if (!heroList.length) return;
  $('#heroSub').textContent = `${M.words.length.toLocaleString('en')} 个法语单词，长在 ${M.roots.length} 个词根上。每一株是一个词根，每一瓣是一个单词。`;
  heroShow(heroList[heroI % heroList.length]); clearInterval(heroTimer); if (REDUCE) return;
  heroTimer = setInterval(() => { if (!home || document.hidden) return; const el = $('#heroWord'); el.classList.remove('open'); el.classList.add('swap'); setTimeout(() => home && heroShow(heroList[++heroI % heroList.length]), 420); }, 5200);
}
function enter(refit) { if (!home) return; home = false; wheelLock = performance.now() + 900; body.classList.remove('home'); clearInterval(heroTimer); insets(); if (refit) garden.overview(1100); }
function goHome() { endSession(); closeDrawer(); closePanel(); clearLights(); home = true; body.classList.add('home'); insets(); homeCam(); heroStart(); setHash(''); }

const homeCam = () => garden.homeView($('#plate').clientHeight - $('#hero').offsetHeight);

/* ---------- 布局让位 ---------- */
function insets() {
  const p = $('#panel').classList.contains('on'), d = $('#drawer').classList.contains('on'); body.classList.toggle('panel', p); body.classList.toggle('drawer', d); body.classList.toggle('study', !!session);
  if (home) return garden.setInsets({}); const h = innerHeight - $('#bar').offsetHeight;
  if (narrow()) garden.setInsets({ b: p ? $('#panel').offsetHeight + 8 : d ? h * .72 : 104, t: session ? 0 : 0 }); else garden.setInsets({ r: p ? 424 : 0, l: d ? 360 : 0, b: cur || session ? 34 : 70 });
  $('#status').style.setProperty('--sx', narrow() ? '0px' : ((d ? 360 : 0) - (p ? 424 : 0)) / 2 + 'px');
}
const sheet = (el, on) => { el.classList.toggle('on', on); el.inert = !on; };

/* ---------- 地址栏 ---------- */
let hashLock = '';
function setHash(h, replace) { const u = h ? '#/' + h : location.pathname + location.search; if ((location.hash || '') === (h ? '#/' + h : '')) return; hashLock = h ? '#/' + h : ''; history[replace ? 'replaceState' : 'pushState'](null, '', u); }
const slug = n => encodeURIComponent(n.label) + '~' + (n.user ? encodeURIComponent(n.id) : n.order);
function fromHash() {
  const m = /^#\/(.+)~(.+)$/.exec(location.hash); if (!m) return null; const lab = decodeURIComponent(m[1]), id = decodeURIComponent(m[2]), all = [...M.byId.values()];
  return all.find(n => n.label === lab && (n.user ? n.id === id : String(n.order) === id)) || all.find(n => n.label === lab) || null;
}
addEventListener('popstate', () => { const n = fromHash(); if (n) { enter(); open(n, true); } else if (!home) { closePanel(); clearLights(); garden.overview(); } });

/* ---------- 打开节点 ---------- */
function open(n, silent) {
  if (home) enter(); if (session) endSession();
  if (n.type === 'affix') return openAffix(n, silent);
  cur = n; if (!affix && !cls) garden.setLights(null);
  renderPanel(n); sheet($('#panel'), true); if (narrow() || innerWidth < 1240) closeDrawer(); insets(); garden.focus(n); markIndex(); if (!silent) setHash(slug(n));
}
function closePanel(stay) { if (session) endSession(); cur = null; sheet($('#panel'), false); insets(); garden.clearSel(); if (stay) setHash('', true); markIndex(); }
function overview() { closePanel(); garden.overview(); setHash(''); }

const row = (n, d, extra) => `<button class="row${cur === n ? ' on' : ''}" data-id="${esc(n.id)}"${d != null ? ` style="--d:${d}"` : ''}>${petal(n.cls, M.isLit(n))}<b>${esc(n.label)}</b><span>${esc(n.meaning)}</span>${extra || ''}</button>`;
const tags = n => `<div class="tags">${n.cls && n.cls !== 'other' ? `<span class="tag">${petal(n.cls)}${M.CLASS_NAME[n.cls]}</span>` : ''}${n.user ? '<span class="tag">我添加的</span>' : ''}</div>`;
function renderPanel(n) {
  const P = $('#panel'), lit = M.isLit(n), path = M.path(n).slice(0, -1), kids = M.children(n); let h;
  h = `<div class="top"><div class="crumb">${path.length ? path.map(p => `<button data-id="${esc(p.id)}">${esc(p.label)}</button>`).join('<em>›</em>') : `<em>${n.rootKind === 'simple' ? '词根，本身也是单词' : '词根'}</em>`}</div><button class="ic" data-act="close" aria-label="关闭">${ic('x')}</button></div><div class="body">`;
  if (n.type === 'root') {
    const L = M.litCount(n.words), c = n.words.length;
    h += `<div class="big">${esc(n.label)}</div>${n.meaning ? `<div class="mean">${esc(n.meaning)}</div>` : ''}${n.cls !== 'other' ? tags(n) : ''}${n.note ? `<div class="note">${esc(n.note)}</div>` : ''}`;
    if (c) h += `<div class="meter" title="已记住 ${L} / ${c}"><i style="width:${L / c * 100}%"></i></div>`;
    h += `<div class="acts">${n.words.some(w => w.meaning) ? `<button class="btn sm pri" data-act="study">练习这一族</button>` : ''}<button class="ic" data-act="say" title="朗读" aria-label="朗读">${ic('say')}</button><button class="ic" data-act="poster" title="存成标本图" aria-label="存成标本图">${ic('img')}</button><button class="ic" data-act="edit" title="修改" aria-label="修改">${ic('edit')}</button><button class="ic" data-act="add" title="添加派生词" aria-label="添加派生词">${ic('plus')}</button></div>`;
    h += `<div class="sec">家族<span>${L ? `已记住 ${L} / ` : ''}${c} 词</span></div><div class="tree">${n.words.map(w => row(w, w.depth - 1)).join('') || '<p style="color:var(--mid)">还没有派生词。点上面的加号添加第一个。</p>'}</div>`;
  } else {
    const sg = n.seg && n.seg.length > 1 ? n.seg : null, len = n.label.length, sib = M.children(M.parentOf(n)).filter(x => x !== n), fs = Math.max(27, Math.min(46, 330 / (len * .56)));
    h += sg ? `<div class="word anat" style="font-size:${fs}px">${segs(sg, true)}</div>` : `<div class="big" style="font-size:${Math.max(30, fs)}px">${esc(n.label)}</div>`;
    h += `<div class="mean">${esc(n.meaning) || '<span style="color:var(--weak)">还没有释义</span>'}</div>${tags(n)}${n.note ? `<div class="note">${esc(n.note)}</div>` : ''}`;
    h += `<div class="acts"><button class="btn sm${lit ? ' lit' : ''}" data-act="lit" aria-pressed="${lit}">${ic('check')}${lit ? '已记住' : '标为记住'}</button><button class="ic" data-act="say" title="朗读（P）" aria-label="朗读">${ic('say')}</button><button class="ic" data-act="edit" title="修改" aria-label="修改">${ic('edit')}</button><button class="ic" data-act="add" title="添加派生词" aria-label="添加派生词">${ic('plus')}</button><button class="ic" data-act="menu" title="更多" aria-label="更多">${ic('more')}</button></div>`;
    if (kids.length) h += `<div class="sec">派生出<span>${kids.length}</span></div>${kids.map(k => row(k)).join('')}`;
    if (sib.length) h += `<div class="sec">同源<span>${sib.length}</span></div>${sib.map(k => row(k)).join('')}`;
    h += `<div class="sec">词根</div>${rootRow(n.root)}`;
  }
  P.innerHTML = h + '</div>';
}
const rootRow = r => `<button class="row" data-id="${esc(r.id)}"><b>${esc(r.label)}</b><span>${esc(r.meaning)}</span><span class="n" style="flex:none">${r.words.length}</span></button>`;

/* ---------- 词缀 / 词性点亮 ---------- */
function lightUp(words, title, note) { garden.setLights(words); const s = $('#status'); s.hidden = true; void s.offsetWidth; s.hidden = false; s.innerHTML = `${title}<span>${note}</span><button class="ic" aria-label="取消点亮">${ic('x')}</button>`; s.querySelector('button').onclick = () => { clearLights(); if (drawer) renderDrawer(); }; }
function clearLights() { affix = cls = null; garden.setLights(null); $('#status').hidden = true; legend(); markIndex(); }
function openAffix(a, silent) {
  if (cur) closePanel(); affix = a; cls = null; drawer = 'affix'; legend(); renderDrawer(); sheet($('#drawer'), true); nav(); insets(); garden.release(); garden.overview();
  const ws = M.wordsWith(a); if (ws.length) lightUp(ws, `<b>${esc(affixName(a))}</b>`, `${ws.length} 个词`); else { garden.setLights(null); $('#status').hidden = true; } if (!silent) setHash(slug(a));
}
const affixCard = (a, ws) => `<div class="top"><div class="crumb"><button data-act="backAffix">‹ <em>全部词缀</em></button></div><button class="ic" data-act="closeDrawer" aria-label="关闭">${ic('x')}</button></div><div class="body"><div class="big" style="font-size:${a.label.length > 8 ? 32 : 46}px">${esc(affixName(a))}</div><div class="mean">${esc(M.affixCap(a))}</div><div class="tags">${esc(a.group)}</div><div class="acts">${ws.length ? '<button class="btn sm pri" data-act="studyAffix">练习这些词</button>' : ''}<button class="ic" data-act="editAffix" title="修改" aria-label="修改">${ic('edit')}</button></div><div class="sec">含它的单词<span>${ws.length}</span></div>${ws.length ? ws.map(w => row(w)).join('') : '<p style="color:var(--mid)">收录的单词里暂时没有拆出这个词缀。</p>'}</div>`;
function legend() {
  const L = M.litCount(); $('#legend').innerHTML = [['nf', '阴性名词'], ['nm', '阳性名词'], ['v', '动词'], ['adj', '形容词'], ['adv', '副词']].map(([k, t]) => `<button data-cls="${k}" class="${cls === k ? 'on' : ''}" title="点亮${t}">${petal(k)}<em style="font-style:normal">${t}</em></button>`).join('') + (L ? `<i></i><button data-cls="lit" class="${cls === 'lit' ? 'on' : ''}" title="点亮已记住的词">${petal('nf', true)}已记住 ${L}</button>` : '');
}
$('#legend').onclick = e => {
  const b = e.target.closest('button'); if (!b) return; const k = b.dataset.cls; if (cls === k) return clearLights();
  affix = null; cls = k; const ws = M.words.filter(w => k === 'lit' ? M.isLit(w) : w.cls === k); if (!cur) garden.overview();
  lightUp(ws, '', `${k === 'lit' ? '已记住' : M.CLASS_NAME[k]} ${ws.length} 个`); legend();
};

/* ---------- 索引 ---------- */
function openDrawer(tab) {
  if (home) enter(true); if (session) { endSession(); closePanel(); } if (drawer === tab) return closeDrawer(); if (narrow() || (cur && innerWidth < 1240)) closePanel(true); if (affix) clearLights();
  drawer = tab; renderDrawer(); sheet($('#drawer'), true); nav(); insets(); cur ? garden.refit() : garden.overview();
}
function closeDrawer() { if (!drawer) return; drawer = null; if (affix && !cur) clearLights(); sheet($('#drawer'), false); nav(); insets(); if (!home) cur ? garden.refit() : garden.atFit && garden.overview(); }
function nav() { document.querySelectorAll('#bar nav button').forEach(b => b.classList.toggle('on', session ? b.dataset.nav === 'study' : b.dataset.nav === drawer)); $('#dueDot').hidden = !M.due().length; }
function renderDrawer() {
  const D = $('#drawer'); let h, L = ''; const keep = D.dataset.tab === drawer && !D.dataset.card, y = keep ? D.querySelector('.body').scrollTop : D.dataset.y || 0;
  if (keep) D.dataset.y = y; D.classList.toggle('half', !!affix); if (drawer === 'affix' && affix) { const b = D.dataset.card === affix.id && D.querySelector('.body').scrollTop; D.dataset.tab = 'affix'; D.dataset.card = affix.id; D.innerHTML = affixCard(affix, M.wordsWith(affix)); D.querySelector('.body').scrollTop = b || 0; return; }
  if (!D.dataset.card && !keep) D.dataset.y = 0; delete D.dataset.card;
  if (drawer === 'roots') {
    const ls = []; h = `<div class="top"><h2>词根</h2><button class="ic" data-act="dice" title="随便看一个" aria-label="随便看一个">${ic('dice')}</button><button class="ic" data-act="newRoot" title="新建词根" aria-label="新建词根">${ic('plus')}</button><button class="ic" data-act="closeDrawer" aria-label="关闭">${ic('x')}</button></div><div class="idx"><div class="body">`;
    for (const r of [...M.roots].sort((a, b) => a.letter < b.letter ? -1 : a.letter > b.letter ? 1 : 0)) { if (r.letter !== L) { L = r.letter; ls.push(L); h += `<div class="ltr" data-l="${L}">${L}</div>`; } h += rootRow(r); }
    h += `</div><div class="rail">${ls.map(l => `<button data-l="${l}">${l}</button>`).join('')}</div></div>`;
  } else {
    h = `<div class="top"><h2>词缀</h2><button class="ic" data-act="closeDrawer" aria-label="关闭">${ic('x')}</button></div><div class="idx"><div class="body">`;
    for (const a of M.affixes) { const g = a.group || '其他'; if (g !== L) { L = g; h += `<div class="ltr zh">${esc(g)}</div>`; } h += `<button class="row" data-id="${esc(a.id)}"><b>${esc(affixName(a))}</b><span>${esc(M.affixCap(a))}</span><span class="n" style="flex:none">${M.wordsWith(a).length || ''}</span></button>`; }
    h += '</div></div>';
  }
  D.dataset.tab = drawer; D.innerHTML = h; D.querySelector('.body').scrollTop = +y; markIndex(true);
}
function markIndex(scroll) { if (!drawer) return; const id = affix ? (cur ? cur.id : '') : cur ? cur.root.id : ''; $('#drawer').querySelectorAll('.row').forEach(r => { const on = r.dataset.id === id; r.classList.toggle('on', on); if (on && scroll) r.scrollIntoView({ block: 'center' }); }); }
$('#bar nav').onclick = e => { const b = e.target.closest('button'); if (!b) return; b.dataset.nav === 'study' ? studyHome() : openDrawer(b.dataset.nav); };

/* ---------- 卡片内点击 ---------- */
document.querySelector('#ui').addEventListener('click', e => {
  const l = e.target.closest('.rail [data-l]'); if (l) { const b = $('#drawer .body'), t = b.querySelector(`.ltr[data-l="${l.dataset.l}"]`); const n = t.nextElementSibling; b.scrollTo({ top: n.offsetTop - b.offsetTop - t.offsetHeight, behavior: REDUCE ? 'auto' : 'smooth' }); return; }
  const af = e.target.closest('[data-affix]'); if (af) return open(M.node(af.dataset.affix));
  const r = e.target.closest('[data-id]'); if (r) { const n = M.node(r.dataset.id); if (n) open(n); return; }
  const a = e.target.closest('[data-act]'); if (!a) return; const act = a.dataset.act;
  ({
    close() { closePanel(true); if (affix) garden.overview(); }, closeDrawer, backAffix() { clearLights(); renderDrawer(); setHash('', true); }, say: () => say(cur.label), study: () => startSession(pickNew(cur.root.words, 99, true), cur.root),
    lit() { const on = !M.isLit(cur); M.setLit(cur, on); garden.lit(cur); renderPanel(cur); legend(); }, edit: () => editDialog(cur), add: () => addDialog(cur), menu() { const b = a.getBoundingClientRect(); showMenu(cur, b.left, b.bottom + 6); },
    poster: () => poster(cur.root), dice: dice, newRoot: () => addDialog(null), editAffix: () => editDialog(affix), studyAffix: () => startSession(pickNew(M.wordsWith(affix), 12, true)),
    due: () => startSession(shuffle(M.due()).slice(0, 30)), fresh: () => startSession(freshWords()), dirA: () => setDir('fr'), dirB: () => setDir('zh'), reveal, quit: () => { const r = session && session.cur && session.cur.root; endSession(); r ? open(r) : closePanel(true); }, again: () => startSession(freshWords()), back: overview, g0: () => grade(0), g1: () => grade(1), g2: () => grade(2), sayCard: () => say(session.cur.label)
  }[act] || (() => {}))();
});
const dice = () => { const p = M.roots.filter(r => r.words.length > 5); open(p[Math.random() * p.length | 0]); };

/* ---------- 练习 ---------- */
let dir = pref.get('dir') === 'zh' ? 'zh' : 'fr';
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0;[a[i], a[j]] = [a[j], a[i]]; } return a; };
function pickNew(list, n, any) { const seen = new Set(), ok = list.filter(w => w.meaning && !seen.has(w.key) && seen.add(w.key)), f = ok.filter(w => !M.isLit(w)); return (f.length ? f : any ? ok : []).slice(0, n); }
function freshWords() { const c = M.roots.filter(r => r.words.length >= 5 && r.words.some(w => w.meaning && !M.isLit(w))), started = c.filter(r => M.litCount(r.words)); const p = started.length && Math.random() < .6 ? started : c; return p.length ? pickNew(p[Math.random() * p.length | 0].words, 10) : []; }
function setDir(d) { dir = d; pref.set('dir', d); studyHome(); }
function studyHome() {
  if (home) enter(true); endSession(); closeDrawer(); clearLights(); cur = null; const due = M.due().length, L = M.litCount(), st = M.streak(), tc = M.todayCount();
  $('#panel').innerHTML = `<div class="top"><div class="crumb"><em>练习</em></div><button class="ic" data-act="close" aria-label="关闭">${ic('x')}</button></div><div class="body"><div class="stat"><div><b>${L}</b>已记住</div><div><b>${tc}</b>今天练过</div>${st > 1 ? `<div><b>${st}</b>连续天数</div>` : ''}</div>
  <div class="meter"><i style="width:${Math.max(L ? 1 : 0, L / Math.max(1, M.words.length) * 100)}%"></i></div>
  <div style="height:14px"></div><button class="opt${due ? ' pri' : ''}" data-act="due" ${due ? '' : 'disabled'}><b>复习 ${due || ''}</b><span>${due ? '这些词到了该再看一眼的时候' : '现在没有到期的词'}</span></button><button class="opt${due ? '' : ' pri'}" data-act="fresh"><b>学一族新词</b><span>随机挑一个词根，一次最多 10 个词</span></button>
  <div class="sec">出题方式</div><div class="seg segw"><button data-act="dirA" class="${dir === 'fr' ? 'on' : ''}">看法语，想中文</button><button data-act="dirB" class="${dir === 'zh' ? 'on' : ''}">看中文，想法语</button></div><p style="color:var(--mid);font-size:14px;margin-top:22px">记住的词会在花园里变成黄色花瓣。也可以在任意词根的卡片上点“练习这一族”。</p></div>`;
  sheet($('#panel'), true); insets(); garden.overview(); document.querySelectorAll('#bar nav button').forEach(b => b.classList.toggle('on', b.dataset.nav === 'study')); setHash('', true);
}
function startSession(list) {
  if (!list.length) return toast('没有可练的词了'); closeDrawer(); clearLights(); session = { q: [...list], total: list.length, done: 0, lit: 0, cur: null, open: false }; sheet($('#panel'), true); insets(); nav(); next();
}
function next() {
  const s = session; if (!s.q.length) return finish(); s.cur = s.q.shift(); s.open = false; cur = null; garden.setStudy({ open: false }); renderCard(); insets(); garden.focus(s.cur); if (dir === 'fr') say2(s.cur.label);
}
const say2 = t => { if (voices.length) say(t); };
function renderCard() {
  const s = session, w = s.cur, fs = Math.max(30, Math.min(52, 330 / (w.label.length * .54))), fr = `<div class="big" style="font-size:${fs}px">${esc(w.label)}</div>`, sg = w.seg && w.seg.length > 1; let h = `<div class="top"><div class="prog"><i style="width:${s.done / s.total * 100}%"></i></div><span class="count">${s.done} / ${s.total}</span><button class="ic" data-act="quit" aria-label="结束练习">${ic('x')}</button></div><div class="card"><div class="ask">`;
  if (!s.open) h += dir === 'fr' ? `<div class="hint">这个词是什么意思？</div>${fr}<div class="acts"><button class="ic" data-act="sayCard" aria-label="朗读" title="朗读">${ic('say')}</button></div>` : `<div class="hint">用法语怎么说？${w.cls !== 'other' ? M.CLASS_NAME[w.cls] : ''}</div><div class="big" style="font:600 32px/1.35 var(--ui);letter-spacing:0">${esc(w.meaning)}</div><div class="note">词根 <b style="font:600 17px var(--fr)">${esc(w.root.label)}</b>　${esc(w.root.meaning)}</div>`;
  else h += `<div class="ans">${sg ? `<div class="word anat" style="font-size:${fs}px">${segs(w.seg)}</div>` : fr}<div class="mean" style="font-size:23px;font-weight:600">${esc(w.meaning)}</div>${tags(w)}<div class="note">${w.note ? esc(w.note) : '来自 ' + M.path(w).slice(0, -1).map(p => `<b style="font:600 16px var(--fr)">${esc(p.label)}</b> ${esc(first(p.meaning).split(/[，,]/)[0])}`).join(' › ')}</div><div class="acts"><button class="ic" data-act="sayCard" aria-label="朗读" title="朗读">${ic('say')}</button></div></div>`;
  h += '</div>' + (s.open ? `<div class="grades">${[['忘了', 0], ['模糊', 1], ['记得', 2]].map(([t, g]) => `<button class="g${g}" data-act="g${g}">${t}<small>${M.gapText(w, g)}</small></button>`).join('')}</div>` : `<button class="btn pri wide" data-act="reveal">看答案 <kbd>空格</kbd></button>`) + '</div>'; $('#panel').innerHTML = h;
}
function reveal() { if (!session || !session.cur || session.open) return; session.open = true; garden.setStudy({ open: true }); renderCard(); if (dir === 'zh') say2(session.cur.label); }
function grade(g) {
  const s = session; if (!s || !s.open || s.lock) return; const w = s.cur, was = M.isLit(w); M.grade(w, g); if (g === 0) s.q.splice(Math.min(3, s.q.length), 0, w); else { s.done++; if (!was) s.lit++; } garden.lit(w); s.lock = true;
  $('#panel .prog i').style.width = s.done / s.total * 100 + '%'; setTimeout(() => { if (session !== s) return; s.lock = false; next(); }, g ? 420 : 200);
}
function finish() {
  const s = session, r = s.cur && s.cur.root; session = null; garden.setStudy(null); garden.clearSel(); legend(); nav(); $('#panel').innerHTML = `<div class="top"><div class="crumb"><em>练习完成</em></div><button class="ic" data-act="close" aria-label="关闭">${ic('x')}</button></div><div class="card"><div class="ask"><div class="big" style="font-size:88px">${s.total}</div><div class="mean">${s.lit ? `这一组练完了，花园里多了 ${s.lit} 片黄色花瓣。` : '这一组复习完了。'}</div></div><button class="btn pri wide" data-act="again">再来一组</button><button class="btn wide" style="margin-top:9px" data-act="back">回到花园</button></div>`; insets(); if (r) garden.focus(r);
}
function endSession() { if (!session) { garden.setStudy(null); return; } session = null; garden.setStudy(null); garden.clearSel(); legend(); nav(); }

/* ---------- 搜索 ---------- */
const pal = $('#palette'), q = $('#q'); let found = [], at = 0, before = null, qt = 0;
function openSearch() { if (!pal.hidden) return; if (home) enter(true); if (session) return toast('先结束这次练习再搜索'); before = { affix, cls }; pal.hidden = false; $('#qx').textContent = narrow() ? '关闭' : 'Esc'; q.value = ''; $('#res').innerHTML = ''; found = []; q.focus(); }
function closeSearch() { if (pal.hidden) return; pal.hidden = true; q.blur(); if (affix) garden.setLights(M.wordsWith(affix)); else if (cls) garden.setLights(M.words.filter(w => cls === 'lit' ? M.isLit(w) : w.cls === cls)); else garden.setLights(null); }
const mark = (s, t) => { const i = t ? M.fold(s).indexOf(t) : -1; return i < 0 ? esc(s) : esc(s.slice(0, i)) + '<mark>' + esc(s.slice(i, i + t.length)) + '</mark>' + esc(s.slice(i + t.length)); };
function runSearch() {
  let t = M.fold(q.value.trim()); if (!t) { found = []; $('#res').innerHTML = ''; garden.setLights(null); return; } let all;
  if (/^-|-$/.test(t)) { const suf = t[0] === '-', k = t.replace(/^-+|-+$/g, ''); if (!k) return; const af = M.affixes.filter(a => (a.affixType === 'suffix') === suf && a.label.split('/').some(v => M.fold(v) === k)); all = [...af, ...M.words.filter(w => suf ? w.key.endsWith(k) : w.key.startsWith(k))]; t = k; } else all = M.search(t);
  found = all.slice(0, 60); at = 0; clearTimeout(qt); qt = setTimeout(() => { if (!pal.hidden && !garden.focused) garden.setLights(all.filter(n => n.type !== 'affix').slice(0, 1500)); }, 90);
  $('#res').innerHTML = found.map((n, i) => `<button class="row${i ? '' : ' cur'}" data-i="${i}">${n.type === 'word' ? petal(n.cls, M.isLit(n)) : ''}<b>${mark(n.type === 'affix' ? affixName(n) : n.label, t)}</b><span>${mark(n.type === 'affix' ? M.affixCap(n) : n.meaning, t)}</span><span class="n" style="flex:none">${n.type === 'word' ? esc(n.root.label) : `<i style="font:400 13px var(--ui)">${kindName(n)}${n.type === 'root' ? ' ' + n.words.length + ' 词' : ''}</i>`}</span></button>`).join('') || `<div class="none">没有找到“${esc(q.value.trim())}”。换个拼写或中文试试。</div>`; $('#res').scrollTop = 0;
}
q.oninput = runSearch; q.addEventListener('keydown', e => { if (e.isComposing) return; const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (d && found.length) { e.preventDefault(); at = (at + d + found.length) % found.length; $('#res').querySelectorAll('.row').forEach((r, i) => { r.classList.toggle('cur', i === at); if (i === at) r.scrollIntoView({ block: 'nearest' }); }); } if (e.key === 'Enter' && found[at]) goFound(at); });
function goFound(i) { const n = found[i]; affix = cls = null; closeSearch(); $('#status').hidden = true; legend(); open(n); }
$('#res').onclick = e => { const r = e.target.closest('[data-i]'); if (r) goFound(+r.dataset.i); }; $('#qx').onclick = e => { e.preventDefault(); closeSearch(); }; pal.addEventListener('pointerdown', e => { if (e.target === pal) closeSearch(); }); $('#openSearch').onclick = openSearch;

/* ---------- 悬停提示与菜单 ---------- */
const tip = $('#tip');
function showTip(h, x, y) {
  if (!h || home && h.n.type !== 'root') { tip.classList.remove('on'); return; } const n = h.n, r = $('#field').getBoundingClientRect(); tip.innerHTML = `<b>${esc(n.label)}</b><span>${esc([n.meaning, n.type === 'root' ? n.words.length + ' 词' : ''].filter(Boolean).join('　'))}</span>`; tip.classList.add('on');
  const w = tip.offsetWidth, ht = tip.offsetHeight; let X = r.left + x + 16, Y = r.top + y + 18; if (X + w > innerWidth - 10) X -= w + 30; if (Y + ht > innerHeight - 10) Y -= ht + 34; tip.style.transform = `translate(${X}px,${Y}px)`;
}
const menu = $('#menu');
function showMenu(n, x, y) {
  if (home) return; const it = []; if (n) { it.push(`<div class="hd">${esc(n.label)}</div><button data-m="open">打开</button><button data-m="add">添加派生词</button><button data-m="edit">修改</button>`); if (n.type === 'root') it.push('<button data-m="poster">存成标本图</button>'); it.push('<hr><button class="bad" data-m="del">删除</button>'); } else it.push('<button data-m="newRoot">新建词根</button><button data-m="dice">随便看一个词根</button><button data-m="fit">看全部</button>'); popMenu(it.join(''), x, y, k => ({ open: () => open(n), add: () => addDialog(n), edit: () => editDialog(n), poster: () => poster(n), del: () => remove(n), newRoot: () => addDialog(null), dice, fit: overview }[k]()));
}
function popMenu(html, x, y, fn) { tip.classList.remove('on'); menu.innerHTML = html; menu.hidden = false; menu.style.left = Math.min(x, innerWidth - menu.offsetWidth - 8) + 'px'; menu.style.top = Math.min(y, innerHeight - menu.offsetHeight - 8) + 'px'; menu.onclick = e => { const b = e.target.closest('[data-m]'); if (b) { menu.hidden = true; fn(b.dataset.m); } }; }
addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target)) menu.hidden = true; }, true); addEventListener('blur', () => menu.hidden = true);
$('#more').onclick = e => { const b = e.currentTarget.getBoundingClientRect(); popMenu(`<button data-m="dice">随便看一个词根</button><button data-m="new">新建词根</button><button data-m="theme">切换蓝晒 / 白描</button><hr><button data-m="exp">导出备份</button><button data-m="imp">导入备份</button><hr><button data-m="about">关于这份词表</button>`, b.right - 200, b.bottom + 6, k => ({ dice, new: () => { enter(true); addDialog(null); }, theme: toggleTheme, exp: exportAll, imp: () => $('#file').click(), about }[k]())); };

/* ---------- 编辑 ---------- */
const dlg = $('#dlg'); let dlgFn = null; dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); }); dlg.addEventListener('submit', e => { e.preventDefault(); dlgFn && dlgFn(); });
function form(title, sub, label, raw, ok, fn, affixMode) {
  dlg.innerHTML = `<form><h2>${title}</h2><p>${sub}</p><label>法语<input class="fr" type="text" id="fl" autocomplete="off" spellcheck="false" value="${esc(label)}"></label><label>释义<input type="text" id="fm" autocomplete="off" value="${esc(raw)}" placeholder="n.f 农学"></label><p style="font-size:13.5px">名词在释义前写 n.f 或 n.m，花瓣会跟着变形。</p><div class="err" hidden></div><div class="end"><button type="button" class="btn sm" id="fc">取消</button><button class="btn sm pri">${ok}</button></div></form>`;
  $('#fc').onclick = () => dlg.close(); dlgFn = () => { const l = $('#fl').value.trim(), m = $('#fm').value.trim(), er = dlg.querySelector('.err'); if (!l) { er.hidden = false; er.textContent = '请填写法语拼写'; $('#fl').focus(); return; } dlg.close(); fn(l, m); }; dlg.showModal(); $('#fl').focus();
}
function addDialog(p) { form(p ? '添加派生词' : '新建词根', p ? `派生自 ${esc(p.label)}` : '会作为新的一株种在花园里', '', '', '添加', (l, m) => { const { id, undo } = M.add(p, l, m); after(); open(M.node(id)); toast(`已添加 ${l}`, undoing(undo)); }); }
function editDialog(n) { form(`修改${kindName(n) === '其他' ? '单词' : n.type === 'word' ? '单词' : kindName(n)}`, '只保存在这个浏览器里，不改动原始词表', n.label, n.raw, '保存', (l, m) => { const undo = M.edit(n, l, m); after(); const x = M.node(n.id); if (x) open(x, true); toast('已保存', undoing(undo)); }); }
function remove(n) { const c = M.descendants(n).length, p = M.parentOf(n), undo = M.remove(n); after(); if (p) open(M.node(p.id)); else overview(); toast(`已删除 ${n.label}${c ? ` 和它的 ${c} 个派生词` : ''}`, undoing(undo, n.id)); }
const undoing = (undo, id) => ({ text: '撤销', fn() { undo(); after(); const n = id ? M.node(id) : cur && M.node(cur.id); if (n) open(n); else overview(); } });
function after() { garden.sync(); if (drawer) renderDrawer(); legend(); if (cls || affix) clearLights(); }
let tt = 0; function toast(t, a) { const el = $('#toast'); el.innerHTML = `<span>${esc(t)}</span>` + (a ? `<button>${a.text}</button>` : ''); if (a) el.querySelector('button').onclick = () => { el.classList.remove('on'); a.fn(); }; el.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => el.classList.remove('on'), a ? 7000 : 3200); }
function download(name, url) { const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000); }
function exportAll() { download(`racines-备份-${M.today()}.json`, URL.createObjectURL(new Blob([M.exportAll()], { type: 'application/json' }))); toast('备份已导出，含你的修改和练习进度'); }
$('#file').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return; const text = await f.text(); let d; try { d = JSON.parse(text); if (d.app !== 'racines') throw 0; } catch (x) { return toast('这个文件不是 Racines 导出的备份'); }
  dlg.innerHTML = `<form><h2>用这份备份替换当前内容？</h2><p>备份日期 ${esc((d.date || '').slice(0, 10)) || '未知'}。现在的修改和练习进度会被它覆盖。</p><div class="end"><button type="button" class="btn sm" id="fc">取消</button><button class="btn sm pri">替换</button></div></form>`; $('#fc').onclick = () => dlg.close();
  dlgFn = () => { dlg.close(); try { M.importAll(text); } catch (x) { return toast(x.message); } enter(); after(); garden.relight(); overview(); nav(); toast('备份已导入'); }; dlg.showModal();
};
function poster(r) { toast('正在制作标本图'); setTimeout(() => garden.poster(r).toBlob(b => { download(`racines-${r.label.replace(/[^a-zà-ÿ-]+/gi, '_')}.png`, URL.createObjectURL(b)); toast('标本图已保存'); }, 'image/png'), 60); }
function about() { dlg.innerHTML = `<form><h2>关于这份词表</h2><p>词根与单词由李雨澄整理，初版写于 2020 年：${M.roots.length} 个词根，${M.words.length} 个单词，${M.affixes.length} 个词缀。</p><p>画面参照 19 世纪的蓝晒植物标本。单词的拆分和部分词性由程序推断，可能有误。</p><p>修改和练习进度只保存在这个浏览器里，换电脑前请先导出备份。</p><div class="end"><button class="btn sm pri">好</button></div></form>`; dlgFn = () => dlg.close(); dlg.showModal(); }

/* ---------- 主题与控件 ---------- */
let theme = pref.get('theme') === 'white' ? 'white' : 'blue'; function toggleTheme() { theme = theme === 'blue' ? 'white' : 'blue'; pref.set('theme', theme); garden.setTheme(theme); }
$('#theme').onclick = toggleTheme; $('#brand').onclick = goHome; $('#enter').onclick = () => enter(true); $('#heroStudy').onclick = studyHome; $('#heroWord').onclick = e => { const n = M.node(e.currentTarget.dataset.id); enter(); open(n); };
$('#zin').onclick = () => garden.zoom(1.5); $('#zout').onclick = () => garden.zoom(1 / 1.5); $('#zfit').onclick = overview;
$('#zoom .seg').onclick = e => { const b = e.target.closest('button'); if (!b || b.classList.contains('on')) return; $('#zoom .seg').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); closePanel(true); garden.setLayout(b.dataset.layout); };
$('#hero').addEventListener('wheel', e => { if (e.deltaY > 0) enter(true); }, { passive: true }); let ty = 0; $('#hero').addEventListener('touchstart', e => ty = e.touches[0].clientY, { passive: true }); $('#hero').addEventListener('touchmove', e => { if (ty - e.touches[0].clientY > 40) enter(true); }, { passive: true });

/* ---------- 键盘 ---------- */
addEventListener('keydown', e => {
  if (e.isComposing) return; const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
  if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) { e.preventDefault(); return openSearch(); } if (dlg.open) return;
  if (e.key === 'Escape') { if (!menu.hidden) { menu.hidden = true; return; } if (!pal.hidden) return closeSearch(); if (session) { const r = session.cur.root; endSession(); return open(r); } if (drawer && !cur && !affix) return closeDrawer(); if (affix || cls) { clearLights(); if (drawer) renderDrawer(); return; } if (!home) return overview(); return; }
  if (typing || e.ctrlKey || e.metaKey || e.altKey || !pal.hidden) return;
  if (session) { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); session.open ? grade(2) : reveal(); } else if (session.open && '123'.includes(e.key)) grade(+e.key - 1); else if (e.key === 'p') say(session.cur.label); return; }
  if (cur && /^Arrow/.test(e.key)) { e.preventDefault(); const p = M.parentOf(cur), k = M.children(cur); let t = null; if (e.key === 'ArrowUp') t = p; else if (e.key === 'ArrowDown') t = k[0]; else { const l = p ? M.children(p) : M.roots, d = e.key === 'ArrowRight' ? 1 : -1; t = l[(l.indexOf(cur) + d + l.length) % l.length]; } if (t) open(t); } else if (cur && e.key === 'p') say(cur.label); else if (home && e.key === 'Enter' && document.activeElement === body) enter(true);
});

/* ---------- 启动 ---------- */
async function boot() {
  body.classList.add('boot'); const n0 = fromHash(); if (n0) { home = false; body.classList.remove('home'); } legend(); nav();
  try { await Promise.race([Promise.all([document.fonts.load("600 20px 'Racines Serif'", 'aé'), document.fonts.load("500 20px 'Racines Serif'", 'aé')]), new Promise(r => setTimeout(r, 1500))]); } catch (e) {}
  if (theme === 'white') garden.setTheme('white'); insets(); garden.resize(); if (home) homeCam(); new ResizeObserver(() => { insets(); garden.resize(); if (home) homeCam(); }).observe($('#plate')); garden.start(); requestAnimationFrame(() => body.classList.remove('boot')); if (n0) open(n0, true); else heroStart();
  let rz = 0; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => home && heroList.length && heroShow(heroList[heroI % heroList.length], true), 200); });
}
window.__app = { garden, M }; boot();
})();
