'use strict';
const S = Soccer, $ = q => document.querySelector(q);
const KEY = 'kantoku-board-v1';
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const SLIDERS = [
  ['攻撃のとき', [['advance','攻撃参加','後ろに残る','どんどん上がる'],['width','ポジションの幅','中へ絞る','外に張る'],['roam','自由に動く','持ち場を守る','どこでも行く'],['support','パスをもらう動き','動かず待つ','何度も顔を出す'],['behind','裏への飛び出し','足元で受ける','常に裏を狙う']]],
  ['ボールを持ったら', [['dribble','ドリブル','すぐ離す','どんどん仕掛ける'],['risk','パスの狙い','安全に回す','決定的な縦パス'],['long','パスの長さ','短くつなぐ','長いボール'],['shoot','シュート','打たない','遠くからも打つ'],['cross','クロス','上げない','どんどん上げる']]],
  ['守備のとき(走るほど疲れる)', [['press','プレス','待って構える','追い回す'],['back','戻り','前に残る','自陣まで戻る'],['tackle','当たりの強さ','慎重(ファウル少)','激しい(ファウル多)']]],
];
const TEAM_SLIDERS = [
  ['line','守備ラインの高さ','深く引く','高く押し上げる'],['press','全体のプレス','引いて待つ','前から奪う'],['compact','守備の密集度','広く守る','中央を固める'],
  ['width','攻撃の幅','中央突破','サイドを広く'],['tempo','攻撃のテンポ','じっくり','速く'],['counter','奪った後・失った後','失ったら即奪回','奪ったら速攻'],
];
// [キー, 名前, 説明, 弱点]
const TACTICS = [
  ['trap','オフサイドトラップ','守備ラインが一斉に上がって裏狙いをオフサイドにする','失敗すると置き去りにされる'],
  ['gegen','即時奪回(ゲーゲンプレス)','失った直後に全員で奪い返しに行く','体力を多く使う'],
  ['funnel','サイドに追い込む守備','中を切ってサイドへ誘い、そこで奪う','中央や逆サイドで勝負されると弱い'],
  ['fluid','ポジションチェンジ','前の選手が入れ替わりながら動く','疲れやすく、陣形が崩れる'],
  ['waste','時間稼ぎ','ゆっくり安全に回して試合を進める','自分も点が取りにくい'],
  ['power','パワープレー','DFも前線に上げ、ゴール前へ放り込む','守りが手薄になる'],
];
const PATTERNS = { solid: '無地', v: '縦じま', h: '横じま', sash: '斜め帯', half: '左右半分' };
const MY_NAMES = ['青山','石田','上野','遠藤','大西','加藤','木村','工藤','小林','佐々木','高橋'];
const OPP_NAMES = ['黒田','堂本','鬼塚','氷室','真壁','獅童','烏丸','嵐山','剣持','蛇原','熊谷'];

function defaults() {
  return { manager: '監督', club: { name: 'マイFC', c1: '#1f6feb', c2: '#ffffff', pattern: 'v', num: '#ffffff', gk: '#2ea043', shorts: '#ffffff' }, formation: '4-3-3', squad: S.makeSquad('4-3-3'), team: {}, opp: 'possession', slots: [null, null, null], record: { w: 0, d: 0, l: 0 }, names: true, sound: true };
}
let data;
try { data = Object.assign(defaults(), JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { data = defaults(); }
// 以前の保存データに足りない項目を補う
data.club = Object.assign(defaults().club, data.club);
data.team = Object.assign({}, S.TEAM_DEFAULT, data.team);
data.squad.forEach((p, i) => { if (!p.name) p.name = MY_NAMES[i]; if (!p.look) p.look = randomLook(i + 3); if (!p.ab) p.ab = S.autoAbility(p.style); });
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) {} };

let screen = 'home', match = null, oppSetup = null, speed = 1, tab = 'player', sel = 9, heat = false, drag = null, shown = 0, acc = 0, last = 0, nextCoach = 20, recorded = false, selUntil = 0;

function buildOpp() {
  const o = S.OPPONENTS[data.opp];
  const squad = S.makeSquad(o.formation);
  const k = Object.keys(S.OPPONENTS).indexOf(data.opp);
  squad.forEach((p, i) => { p.name = OPP_NAMES[(i + k * 3) % 11]; p.look = randomLook(40 + k * 11 + i); p.ab = S.autoAbility(p.style); });
  if (data.opp === 'counter') squad.forEach(p => { if (p.x > 40 && p.x < 60 && Math.abs(p.y - 34) > 20) p.s.behind = 4; });
  return { squad, team: Object.assign({}, S.TEAM_DEFAULT, o.team) };
}
function kitOf(tm, i) {
  if (tm === 0) return i === 0 ? { c1: data.club.gk, c2: data.club.gk, pattern: 'solid', num: '#fff', shorts: data.club.gk } : data.club;
  const c = S.OPPONENTS[data.opp].color;
  return i === 0 ? { c1: '#f2cc0c', c2: '#f2cc0c', pattern: 'solid', num: '#000', shorts: '#222' } : { c1: c[0], c2: c[1], pattern: 'solid', num: c[1], shorts: c[0] };
}

/* ---------- 笛の音 ---------- */
let ac = null;
function whistle(times) {
  if (!data.sound) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    for (let i = 0; i < times; i++) {
      const t = ac.currentTime + i * 0.42, len = i === times - 1 && times > 1 ? 0.8 : 0.28;
      const o = ac.createOscillator(), v = ac.createGain();
      o.type = 'square'; o.frequency.value = 2300;
      v.gain.setValueAtTime(0.06, t); v.gain.exponentialRampToValueAtTime(0.001, t + len);
      o.connect(v); v.connect(ac.destination); o.start(t); o.stop(t + len);
    }
  } catch (e) {}
}

/* ---------- ピッチの描画 ---------- */
const cv = $('#cv'), cx = cv.getContext('2d');
let scale = 8; const MX = 4, MT = 6, MB = 3, FIG = 4;
// 後半はコートチェンジ(画面だけ180度回す)
const flipped = () => screen === 'match' && !!match && match.half === 2;
const toScreen = p => flipped() ? { x: S.L - p.x, y: S.W - p.y } : { x: p.x, y: p.y };
function resize() {
  const w = $('#pitchWrap');
  if (!w.clientWidth) return;
  scale = Math.max(3, Math.min(w.clientWidth / (S.L + MX * 2), w.clientHeight / (S.W + MT + MB)));
  const dpr = window.devicePixelRatio || 1;
  cv.style.width = (S.L + MX * 2) * scale + 'px'; cv.style.height = (S.W + MT + MB) * scale + 'px';
  cv.width = (S.L + MX * 2) * scale * dpr; cv.height = (S.W + MT + MB) * scale * dpr;
  cx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * scale * MX, dpr * scale * MT);
}
function drawPitch() {
  cx.fillStyle = '#1c5b2e'; cx.fillRect(-MX, -MT, S.L + MX * 2, S.W + MT + MB);
  for (let i = 0; i < 10; i++) { cx.fillStyle = i % 2 ? '#2c7d40' : '#318746'; cx.fillRect(i * 10.5, 0, 10.5, 68); }
  cx.strokeStyle = 'rgba(255,255,255,.75)'; cx.lineWidth = 0.25; cx.lineCap = 'butt';
  cx.strokeRect(0, 0, 105, 68);
  cx.beginPath(); cx.moveTo(52.5, 0); cx.lineTo(52.5, 68); cx.stroke();
  cx.beginPath(); cx.arc(52.5, 34, 9.15, 0, 7); cx.stroke();
  for (const x of [0, 105]) {
    const d = x ? -1 : 1;
    cx.strokeRect(x, 13.85, 16.5 * d, 40.3); cx.strokeRect(x, 24.85, 5.5 * d, 18.3); cx.strokeRect(x, 30.34, -2.4 * d, 7.32);
  }
}
function nameTag(x, y, text, mine) {
  cx.font = '1.3px "Yu Gothic UI",sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
  const w = cx.measureText(text).width + 0.5;
  cx.fillStyle = mine ? 'rgba(0,0,0,.65)' : 'rgba(110,0,0,.65)'; cx.fillRect(x - w / 2, y, w, 1.6);
  cx.fillStyle = '#fff'; cx.fillText(text, x, y + 0.85);
}
function caption(text) { cx.font = '2px sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'alphabetic'; cx.fillStyle = 'rgba(255,255,255,.9)'; cx.fillText(text, 52.5, -3.8); }
function draw() {
  if (screen === 'home') return;
  drawPitch();
  const live = screen === 'match' && match;
  if (heat && live) {
    const h = match.players[sel].heat, max = Math.max(1, ...h);
    h.forEach((v, k) => {
      if (!v) return;
      const q = toScreen({ x: (k % 21) * 5 + 2.5, y: (Math.floor(k / 21) + 0.5) * 68 / 14 });
      cx.fillStyle = `rgba(255,150,0,${0.12 + 0.7 * v / max})`; cx.fillRect(q.x - 2.5, q.y - 34 / 14, 5, 68 / 14);
    });
  }
  if (!live) {
    data.squad.map((p, i) => ({ p, i })).sort((a, b) => a.p.y - b.p.y).forEach(({ p, i }) => {
      drawFigure(cx, p.x, p.y + 2, FIG * 1.15, kitOf(0, i), p.look, { sel: i === sel, num: p.num });
      if (data.names) nameTag(p.x, p.y + 2.6, p.name, true);
    });
    caption('作戦ボード:選手をドラッグして基本位置を決める(右が相手ゴール)');
    return;
  }
  // 基本位置の目印は、ドラッグしている間だけ出す
  if (drag && drag.moved) {
    const g = toScreen(drag);
    cx.setLineDash([0.8, 0.6]); cx.strokeStyle = '#ffd33d'; cx.lineWidth = 0.3;
    cx.beginPath(); cx.ellipse(g.x, g.y, 2.4, 1.2, 0, 0, 7); cx.stroke(); cx.setLineDash([]);
  }

  const b = match.ball, f = b.flight;
  const list = match.players.map(p => ({ p, q: toScreen(p) })).sort((a, c) => a.q.y - c.q.y);
  for (const { p, q } of list) {
    const moved = p.lx === undefined ? 0 : Math.hypot(p.x - p.lx, p.y - p.ly);
    if (moved > 0.02) { p.step = (p.step || 0) + Math.min(moved, 1) * 1.7; p.moving = true; } else if (speed) p.moving = false;
    p.lx = p.x; p.ly = p.y;
    const speedNow = Math.hypot(p.vx, p.vy), side = speedNow > 0.5 ? p.vx / speedNow * (flipped() ? -1 : 1) : 0;
    // 黄色い輪は選んだ直後の1.5秒だけ
    drawFigure(cx, q.x, q.y + 0.7, scale < 5 ? FIG * 1.3 : FIG, kitOf(p.tm, p.i), p.cfg.look, { sel: p.tm === 0 && p.i === sel && Date.now() < selUntil, num: p.cfg.num, moving: p.moving && speedNow > 0.4, phase: p.step, run: Math.min(1, speedNow / 7), side, kick: p.kick > 0 });
  }
  // スマホの小さい画面では、ボールを持つ選手と選んだ選手の名前だけを大きく出す
  const small = scale < 5;
  if (data.names) for (const { p, q } of list) {
    if (!small) nameTag(q.x, q.y + 1.05, p.cfg.name, p.tm === 0);
    else if (match.ball.owner === p || (p.tm === 0 && p.i === sel)) { cx.save(); cx.translate(q.x, q.y + 1.2); cx.scale(1.9, 1.9); nameTag(0, 0, p.cfg.name, p.tm === 0); cx.restore(); }
  }
  const lift = f && f.lofted ? Math.sin(Math.PI * Math.min(1, f.t / f.dur)) * 3 : 0;
  const bp = toScreen(b);
  const dir = b.owner ? (b.owner.tm === 0 ? 1 : -1) * (flipped() ? -1 : 1) : 0;
  const bx = bp.x + dir * 1.25, by = bp.y + 0.55;
  cx.fillStyle = 'rgba(0,0,0,.35)'; cx.beginPath(); cx.ellipse(bx, by + 0.35, 0.65, 0.28, 0, 0, 7); cx.fill();
  cx.fillStyle = '#fff'; cx.strokeStyle = '#111'; cx.lineWidth = 0.18; cx.beginPath(); cx.arc(bx, by - lift, 0.6 + lift * 0.1, 0, 7); cx.fill(); cx.stroke();
  cx.fillStyle = '#111'; cx.beginPath(); cx.arc(bx, by - lift, 0.22, 0, 7); cx.fill();
  caption(flipped() ? `← ${data.club.name} の攻撃方向(コートチェンジ)` : `${data.club.name} の攻撃方向 →`);
  drawFlash();
  const e = match.events[match.events.length - 1];
  if (e && e.type === 'goal' && match.pause > 0) { cx.font = 'bold 9px sans-serif'; cx.lineWidth = 1; cx.strokeStyle = '#000'; cx.strokeText('GOAL!', 52.5, 24); cx.fillStyle = '#ffd33d'; cx.fillText('GOAL!', 52.5, 24); }
}

/* ---------- ホーム画面 ---------- */
const hv = $('#homeCv'), hx = hv.getContext('2d');
function drawHome(t) {
  const w = hv.clientWidth, h = hv.clientHeight, dpr = window.devicePixelRatio || 1;
  if (!w) return;
  if (hv.width !== Math.round(w * dpr) || hv.height !== Math.round(h * dpr)) { hv.width = Math.round(w * dpr); hv.height = Math.round(h * dpr); }
  hx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const sky = hx.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, '#07142e'); sky.addColorStop(1, '#1d4373');
  hx.fillStyle = sky; hx.fillRect(0, 0, w, h);
  hx.fillStyle = '#10213d'; hx.fillRect(0, h * 0.38, w, h * 0.24);
  for (let i = 0; i < 420; i++) { hx.fillStyle = `hsla(${(i * 47) % 360},55%,65%,.55)`; hx.fillRect((i * 97.3) % w, h * 0.40 + (i * 31.7) % (h * 0.2), 3, 4); }
  for (const lx of [w * 0.12, w * 0.88]) {
    const r = hx.createRadialGradient(lx, h * 0.1, 4, lx, h * 0.1, h * 0.35);
    r.addColorStop(0, 'rgba(255,255,230,.9)'); r.addColorStop(1, 'rgba(255,255,230,0)');
    hx.fillStyle = r; hx.fillRect(0, 0, w, h);
  }
  hx.fillStyle = '#2c7d40'; hx.fillRect(0, h * 0.62, w, h * 0.38);
  hx.fillStyle = '#318746'; for (let i = 0; i < 8; i += 2) hx.fillRect(i * w / 8, h * 0.62, w / 8, h * 0.38);
  const size = Math.min(h * 0.4, w * 0.2);
  // [選手, 横の位置] 端から順に描いて中央を手前にする
  for (const [i, pos] of [[7, -2], [0, 2], [9, -1], [6, 1], [10, 0]]) {
    const p = data.squad[i], sc = 1 - Math.abs(pos) * 0.12;
    const x = w / 2 + pos * size * 0.72, y = h * (0.86 - Math.abs(pos) * 0.035) + Math.sin(t / 700 + i) * 2;
    drawFigure(hx, x, y, size * sc, kitOf(0, i), p.look, { num: p.num });
    hx.font = 'bold 14px "Yu Gothic UI",sans-serif'; hx.textAlign = 'center';
    hx.fillStyle = '#fff'; hx.strokeStyle = 'rgba(0,0,0,.7)'; hx.lineWidth = 4;
    hx.strokeText(p.name, x, y + 22); hx.fillText(p.name, x, y + 22);
  }
}
function homeText() {
  const r = data.record;
  $('#homeClub').textContent = data.club.name;
  $('#homeSub').textContent = `${data.manager && data.manager !== '監督' ? data.manager + ' 監督' : '監督'} ・ ${r.w}勝 ${r.d}分 ${r.l}敗`;
  $('#goMatch').textContent = match && !match.over ? '⚽ 試合に戻る' : '⚽ 試合へ';
}

/* ---------- 画面の切り替え ---------- */
const TABS = {
  team: [['player','指示'],['ability','能力'],['look','見た目'],['team','戦術'],['club','クラブ']],
  pre: [['opp','相手'],['player','指示'],['ability','能力'],['team','戦術']],
  live: [['player','指示'],['team','戦術'],['stats','記録'],['opp','相手']], // 能力は試合中は変えられない
};
const tabsNow = () => TABS[screen === 'team' ? (match && !match.over ? 'live' : 'team') : match ? 'live' : 'pre'];
function go(name) {
  screen = name; drag = null;
  document.body.dataset.screen = name;
  if (name === 'team') tab = 'player';
  if (name === 'match') tab = match ? 'player' : 'opp';
  if (name === 'home') homeText();
  else { header(); renderPanel(); resize(); draw(); }
  overlay();
}

/* ---------- 操作パネル ---------- */
function slider(id, label, lo, hi, val) {
  return `<div class="slider"><div><b>${label} <em>${Math.round(val * 25)}%</em></b><span>${lo} ⇔ ${hi}</span></div><input type="range" min="0" max="100" step="1" data-k="${id}" value="${Math.round(val * 25)}" aria-label="${label}"></div>`;
}
const staminaColor = st => st > 0.5 ? '#3fb950' : st > 0.25 ? '#d29922' : '#f85149';
function chips() {
  return '<div class="chips">' + data.squad.map((p, i) => {
    const st = match && !match.over ? match.players[i].stamina : 1; // 試合が終わったら全回復
    return `<button class="chip ${i === sel ? 'on' : ''}" data-sel="${i}">${p.num} ${esc(p.name)}<i><b id="st${i}" style="width:${st * 100}%;background:${staminaColor(st)}"></b></i></button>`;
  }).join('') + '</div>';
}
const options = (list, cur) => list.map(([k, v]) => `<option value="${k}" ${String(k) === String(cur) ? 'selected' : ''}>${v}</option>`).join('');
const swatches = (key, colors, cur) => '<div class="row">' + colors.map((c, i) => `<button class="swatch ${i === cur ? 'on' : ''}" data-look="${key}" data-v="${i}" style="background:${c}" aria-label="${key}${i + 1}"></button>`).join('') + '</div>';
const abilityLeft = p => 100 - S.ABILITIES.reduce((a, [k]) => a + p.ab[k], 0);
function renderPanel() {
  if (screen === 'home') return;
  const tabs = tabsNow();
  if (!tabs.some(t => t[0] === tab)) tab = tabs[0][0];
  $('nav').innerHTML = tabs.map(t => `<button class="${t[0] === tab ? 'on' : ''}" data-tab="${t[0]}">${t[1]}</button>`).join('');
  const el = $('#panel'), scroll = el.scrollTop, p = data.squad[sel];
  let h = '';
  if (tab === 'player') {
    h = chips() + `<div class="note">緑の棒は体力</div>
    <div class="row"><label>背番号 <input id="pnum" type="number" min="1" max="99" value="${p.num}" style="width:64px"></label><input id="pname" maxlength="8" placeholder="選手名" value="${esc(p.name)}" style="width:170px"></div>
    <div class="row"><label>プレースタイル <select id="pstyle">${options(Object.entries(S.STYLES).map(([k, v]) => [k, v.name]), p.style)}</select></label></div>
    <h3>すぐ出す指示</h3>
    <div class="row"><button data-q="up">▲ 位置を前へ</button><button data-q="down">▼ 下げる</button><button data-q="left">左サイドへ</button><button data-q="right">右サイドへ</button></div>
    <div class="row"><button data-q="def">もっと守備的に</button><button data-q="att">もっと攻撃的に</button></div>
    <div class="row"><label>マンマーク <select id="pmark">${options([[-1, 'しない']].concat(buildOpp().squad.map((o, i) => [i, `相手の${o.num}番 ${o.name}(${S.STYLES[o.style].name})`]).slice(1)), p.mark)}</select></label></div>` +
      SLIDERS.map(g => `<h3>${g[0]}</h3>` + g[1].map(s => slider(s[0], s[1], s[2], s[3], p.s[s[0]])).join('')).join('');
  } else if (tab === 'ability') {
    h = chips() + `<h3>${esc(p.name)} の能力(持ち点100)</h3><div class="big">残り <span id="abLeft">${abilityLeft(p)}</span> ポイント</div>` +
      S.ABILITIES.map(([k, name, note]) => `<div class="slider"><div><b>${name} <em>${p.ab[k]}</em></b><span>${note}</span></div><input type="range" min="0" max="50" step="1" data-ab="${k}" value="${p.ab[k]}" aria-label="${name}"></div>`).join('') +
      `<div class="row"><button data-abset="auto">役割に合わせて配分</button><button data-abset="even">均等にする</button><button data-abset="zero">全部0にする</button></div>
      <div class="row"><button data-abset="all">全員を役割に合わせて配分</button></div>
      <div class="note">全員の持ち点は同じです。何かを伸ばすと、別の何かが弱くなります。1項目は50まで。試合中は変えられません。</div>`;
  } else if (tab === 'look') {
    const l = p.look;
    h = chips() + `<canvas id="face" width="360" height="300"></canvas>
    <div class="row"><input id="pname" maxlength="8" value="${esc(p.name)}" placeholder="選手名" style="width:170px"><button data-random="1">おまかせで作る</button></div>
    <h3>肌の色</h3>${swatches('skin', LOOKS.skin, l.skin)}
    <h3>髪の色</h3>${swatches('hairColor', LOOKS.hairColor, l.hairColor)}
    <div class="row"><label>髪型 <select data-ls="hair">${options(Object.entries(LOOKS.hair), l.hair)}</select></label></div>
    <div class="row"><label>目 <select data-ls="eyes">${options(Object.entries(LOOKS.eyes), l.eyes)}</select></label></div>
    <div class="row"><label>ひげ <select data-ls="beard">${options(Object.entries(LOOKS.beard), l.beard)}</select></label></div>`;
  } else if (tab === 'team') {
    h = `<div class="row"><label>フォーメーション <select id="form">${options(Object.keys(S.FORMATIONS).map(f => [f, f]), data.formation)}</select></label></div>
    <div class="note">変えると位置と役割が置き換わります(名前・能力・見た目は残る)</div>` +
      TEAM_SLIDERS.map(s => slider('t_' + s[0], s[1], s[2], s[3], data.team[s[0]])).join('') +
      '<h3>チーム全体の約束事</h3>' + TACTICS.map(t => `<label class="tactic"><input type="checkbox" data-tac="${t[0]}" ${data.team[t[0]] ? 'checked' : ''}> <b>${t[1]}</b><div class="note">${t[2]}。<br>弱点:${t[3]}</div></label>`).join('') +
      `<div class="row"><label>組み立て <select data-tsel="build">${options([[0, '状況に任せる'], [1, '後ろから短くつなぐ'], [2, '前線へロングボール']], data.team.build)}</select></label></div>
      <div class="row"><label>攻撃の偏り <select data-tsel="overload">${options([[-1, '左サイドに集める'], [0, '偏らない'], [1, '右サイドに集める']], data.team.overload)}</select></label></div>` +
      '<h3>戦術の保存(3つまで)</h3>' + data.slots.map((s, i) => `<div class="row">枠${i + 1}:${s ? s.formation : '空き'} <button data-save="${i}">今の戦術を保存</button>${s ? `<button data-load="${i}">呼び出す</button>` : ''}</div>`).join('');
  } else if (tab === 'opp') {
    h = '<h3>対戦相手の監督(試合前に選ぶ)</h3>' + Object.entries(S.OPPONENTS).map(([k, o]) => `<div class="row"><button data-opp="${k}" class="${k === data.opp ? 'on' : ''}" ${match ? 'disabled' : ''}>${o.name}</button><span class="note">${o.formation}</span></div><div class="note">${o.desc}</div>`).join('') + '<div class="note" style="margin-top:10px">相手も点差と時間を見て戦い方を変えてきます。</div>';
  } else if (tab === 'club') {
    const c = data.club;
    h = `<div class="row"><label>監督の名前 <input id="mname" maxlength="10" value="${esc(data.manager)}"></label></div>
    <div class="row"><label>クラブ名 <input id="cname" maxlength="12" value="${esc(c.name)}"></label></div>
    <h3>ユニフォーム</h3>
    <div class="row">シャツ <input type="color" data-c="c1" value="${c.c1}"> 柄の色 <input type="color" data-c="c2" value="${c.c2}"> パンツ <input type="color" data-c="shorts" value="${c.shorts}"></div>
    <div class="row">背番号の色 <input type="color" data-c="num" value="${c.num}"> GKの色 <input type="color" data-c="gk" value="${c.gk}"></div>
    <div class="row"><label>柄 <select id="cpat">${options(Object.entries(PATTERNS), c.pattern)}</select></label></div>
    <h3>表示と音</h3>
    <label class="tactic"><input type="checkbox" data-opt="names" ${data.names ? 'checked' : ''}> ピッチに選手名を出す</label>
    <label class="tactic"><input type="checkbox" data-opt="sound" ${data.sound ? 'checked' : ''}> 笛の音を鳴らす</label>
    <div class="note">設定はこの端末のブラウザに自動で保存されます。</div>`;
  } else {
    const r = data.record;
    h = `<div>通算 ${r.w}勝 ${r.d}分 ${r.l}敗</div>`;
    if (match) {
      h += '<h3>この試合</h3>' + statsTable(match.stats);
      h += '<h3>自分の選手</h3><table><tr><th>選手</th><th>得点</th><th>シュート</th><th>パス成功</th><th>奪取</th><th>体力</th></tr>' + match.team(0).map(q => `<tr><td>${q.cfg.num} ${esc(q.cfg.name)}</td><td>${q.goals}</td><td>${q.shots}</td><td>${q.passOk}/${q.passes}</td><td>${q.wins}</td><td>${Math.round(q.stamina * 100)}</td></tr>`).join('') + '</table>';
    }
  }
  el.innerHTML = h; el.scrollTop = scroll;
  preview();
}
function statsTable(s) {
  const tot = s[0].poss + s[1].poss || 1;
  const pct = i => s[i].passes ? Math.round(s[i].passOk / s[i].passes * 100) + '%' : '-';
  const rows = [['保持率', i => Math.round(s[i].poss / tot * 100) + '%'], ['シュート', i => s[i].shots], ['枠内', i => s[i].onTarget], ['パス', i => s[i].passes], ['パス成功率', pct], ['ボール奪取', i => s[i].tackles], ['ファウル', i => s[i].fouls], ['オフサイド', i => s[i].offsides], ['コーナー', i => s[i].corners]];
  return `<table><tr><th>${esc(data.club.name)}</th><th></th><th>相手</th></tr>` + rows.map(r => `<tr><td>${r[1](0)}</td><th>${r[0]}</th><td>${r[1](1)}</td></tr>`).join('') + '</table>';
}
function preview() {
  const f = $('#face'); if (!f) return;
  const g = f.getContext('2d'), p = data.squad[sel];
  g.clearRect(0, 0, 360, 300);
  drawFigure(g, 100, 275, 230, kitOf(0, sel), p.look, { num: p.num });
  g.save(); g.beginPath(); g.rect(200, 40, 150, 190); g.clip();
  g.fillStyle = '#0d1117'; g.fillRect(200, 40, 150, 190);
  drawFigure(g, 275, 500, 420, kitOf(0, sel), p.look, {}); // 顔のアップ
  g.restore();
}

function quick(q) {
  const p = data.squad[sel], c = (v, a, b) => Math.max(a, Math.min(b, v)), s = p.s;
  if (q === 'up') p.x = c(p.x + 5, 3, 90);
  if (q === 'down') p.x = c(p.x - 5, 3, 90);
  if (q === 'left') p.y = c(p.y - 5, 3, 65);
  if (q === 'right') p.y = c(p.y + 5, 3, 65);
  if (q === 'def') { s.advance = c(s.advance - 1, 0, 4); s.back = c(s.back + 1, 0, 4); s.behind = c(s.behind - 1, 0, 4); }
  if (q === 'att') { s.advance = c(s.advance + 1, 0, 4); s.back = c(s.back - 1, 0, 4); s.behind = c(s.behind + 1, 0, 4); }
}
// 戦術だけを写す(名前・能力・見た目は変えない)。試合中の選手が参照しているので中身を書き換える
function copyTactics(from) {
  data.squad.forEach((p, i) => { const n = from[i]; Object.assign(p, { x: n.x, y: n.y, style: n.style, s: Object.assign({}, n.s), mark: n.mark }); });
}
function setAbility(kind) {
  const p = data.squad[sel];
  if (kind === 'auto') p.ab = S.autoAbility(p.style);
  if (kind === 'even') p.ab = S.evenAbility();
  if (kind === 'zero') S.ABILITIES.forEach(([k]) => p.ab[k] = 0);
  if (kind === 'all') data.squad.forEach(q => q.ab = S.autoAbility(q.style));
}

$('aside').addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  const d = t.dataset;
  if (d.tab) tab = d.tab;
  if (d.sel !== undefined) { sel = +d.sel; selUntil = Date.now() + 1500; }
  if (d.q) quick(d.q);
  if (d.abset) setAbility(d.abset);
  if (d.look) data.squad[sel].look[d.look] = +d.v;
  if (d.random) data.squad[sel].look = randomLook(Math.random() * 1000);
  if (d.opp && !match) { data.opp = d.opp; data.squad.forEach(p => p.mark = -1); header(); }
  if (d.save !== undefined) data.slots[+d.save] = JSON.parse(JSON.stringify({ formation: data.formation, squad: data.squad, team: data.team }));
  if (d.load !== undefined) {
    const s = JSON.parse(JSON.stringify(data.slots[+d.load]));
    copyTactics(s.squad); Object.assign(data.team, S.TEAM_DEFAULT, s.team); data.formation = s.formation;
  }
  save(); renderPanel(); draw();
});
$('aside').addEventListener('input', e => {
  const t = e.target, p = data.squad[sel];
  if (t.dataset.k) {
    const k = t.dataset.k, v = t.value / 25; // 画面は0〜100%、内部は0〜4
    t.closest('.slider').querySelector('em').textContent = t.value + '%';
    if (k.startsWith('t_')) data.team[k.slice(2)] = v; else p.s[k] = v;
  } else if (t.dataset.ab) {
    const k = t.dataset.ab, v = Math.min(+t.value, p.ab[k] + abilityLeft(p)); // 持ち点を超えない
    p.ab[k] = v; t.value = v;
    t.closest('.slider').querySelector('em').textContent = v;
    $('#abLeft').textContent = abilityLeft(p);
  } else if (t.dataset.c) data.club[t.dataset.c] = t.value;
  else if (t.id === 'pname') p.name = t.value;
  else if (t.id === 'pnum') p.num = Math.max(1, Math.min(99, parseInt(t.value, 10) || 1));
  else if (t.id === 'cname') { data.club.name = t.value; header(); }
  else if (t.id === 'mname') data.manager = t.value;
  else return;
  save(); draw(); preview();
});
$('aside').addEventListener('change', e => {
  const t = e.target, p = data.squad[sel], d = t.dataset;
  if (t.id === 'pstyle') { p.style = t.value; Object.assign(p.s, S.STYLES[t.value].s); }
  else if (t.id === 'pmark') p.mark = +t.value;
  else if (t.id === 'form') { copyTactics(S.makeSquad(t.value)); data.formation = t.value; }
  else if (t.id === 'cpat') data.club.pattern = t.value;
  else if (d.ls) p.look[d.ls] = t.value;
  else if (d.tac) data.team[d.tac] = t.checked ? 1 : 0;
  else if (d.tsel) data.team[d.tsel] = +t.value;
  else if (d.opt) data[d.opt] = t.checked;
  else if (t.id !== 'pname' && t.id !== 'pnum') return;
  save(); renderPanel(); draw();
});

/* ---------- ピッチ上のドラッグ ---------- */
// 画面の位置を、自分のチームから見た位置に直す
function toPitch(e) { const r = cv.getBoundingClientRect(); return toScreen({ x: (e.clientX - r.left) / scale - MX, y: (e.clientY - r.top) / scale - MT }); }
cv.addEventListener('pointerdown', e => {
  const q = toPitch(e), live = match && screen === 'match';
  const up = flipped() ? -2 : 2; // 体の中心あたりを押せるように
  let best = -1, bd = 4;
  data.squad.forEach((c, i) => { const p = live ? match.players[i] : c; const d = Math.hypot(p.x - q.x, p.y - up - q.y); if (d < bd) { bd = d; best = i; } });
  if (best < 0) return;
  sel = best; selUntil = Date.now() + 1500; drag = { x: q.x, y: q.y, sx: q.x, sy: q.y, moved: false };
  cv.setPointerCapture(e.pointerId);
  if (tab !== 'look' && tab !== 'ability') tab = 'player';
  renderPanel(); draw();
});
cv.addEventListener('pointermove', e => {
  if (!drag) return;
  const q = toPitch(e);
  if (Math.hypot(q.x - drag.sx, q.y - drag.sy) > 1.5) drag.moved = true;
  if (!drag.moved) return;
  drag.x = Math.max(3, Math.min(90, q.x)); drag.y = Math.max(2, Math.min(66, q.y));
  if (!match || screen === 'team') { data.squad[sel].x = drag.x; data.squad[sel].y = drag.y; }
  draw();
});
const endDrag = () => { if (drag && drag.moved) { data.squad[sel].x = drag.x; data.squad[sel].y = drag.y; save(); } drag = null; draw(); };
cv.addEventListener('pointerup', endDrag);
cv.addEventListener('pointercancel', endDrag);

/* ---------- 試合の進行 ---------- */
function header() {
  $('#n0').textContent = data.club.name; $('#n1').textContent = S.OPPONENTS[data.opp].name;
  const live = screen === 'match';
  $('#board').style.display = live ? '' : 'none';
  $('#title').style.display = live ? 'none' : '';
  if (!match) { $('#score').textContent = '0 - 0'; $('#clock').textContent = '試合前'; }
  else {
    $('#score').textContent = match.score[0] + ' - ' + match.score[1];
    $('#clock').textContent = match.over ? '試合終了' : match.halfTime ? '前半終了' : (match.half === 1 ? '前半 ' : '後半 ') + match.clock() + '分';
  }
  const st = $('#start');
  st.style.display = live && (!match || match.halfTime || match.over) ? '' : 'none';
  st.textContent = !match ? 'キックオフ' : match.halfTime ? '後半を始める' : '次の試合の準備';
  const running = live && match && !match.over;
  $('#quit').style.display = $('#skip').style.display = running ? '' : 'none';
  document.querySelectorAll('[data-sp]').forEach(b => { b.className = +b.dataset.sp === speed ? 'on' : ''; b.style.display = running ? '' : 'none'; });
  $('#heatBtn').style.display = live && match ? '' : 'none';
  $('#heatBtn').className = heat ? 'on' : '';
}
// 前半終了・試合終了の合図
function overlay() {
  const o = $('#overlay');
  const show = screen === 'match' && match && (match.halfTime || (match.over && !match.closed));
  o.style.display = show ? '' : 'none';
  if (!show) return;
  o.innerHTML = `<div class="card"><h2>${match.over ? '試合終了' : '前半終了'}</h2>
    <div class="big">${esc(data.club.name)} ${match.score[0]} - ${match.score[1]} ${S.OPPONENTS[data.opp].name}</div>
    ${statsTable(match.stats)}
    <div class="note">${match.over ? esc(data.manager) + '監督、お疲れさまでした。' : '後半はコートチェンジします。'}</div>
    <div class="row center">${match.over ? '' : '<button data-ov="hide">指示を変える</button>'}<button class="main" data-ov="go">${match.over ? '結果を閉じる' : '後半を始める'}</button></div></div>`;
}
$('#overlay').addEventListener('click', e => {
  const t = e.target.closest('[data-ov]'); if (!t) return;
  if (t.dataset.ov === 'hide') { $('#overlay').style.display = 'none'; tab = 'player'; renderPanel(); }
  else if (match.over) { match.closed = true; overlay(); }
  else $('#start').click();
});
function reset() { flash = null; match = null; shown = 0; $('#ticker').innerHTML = ''; tab = 'opp'; header(); renderPanel(); overlay(); draw(); }
$('#start').onclick = () => {
  if (!match) {
    oppSetup = buildOpp();
    match = new S.Match([{ squad: data.squad, team: data.team }, oppSetup], Date.now() % 1e9);
    nextCoach = 20; recorded = false; shown = 0; acc = 0; if (!speed) speed = 1;
    $('#ticker').innerHTML = ''; tab = 'player'; whistle(1);
  } else if (match.halfTime) { match.secondHalf(); match.players.forEach(p => p.lx = undefined); if (!speed) speed = 1; whistle(1); }
  else return reset();
  header(); renderPanel(); overlay(); draw();
};
$('#quit').onclick = () => { if (confirm('この試合をやめて試合前に戻りますか?')) reset(); };
$('#heatBtn').onclick = () => { heat = !heat; header(); draw(); };
$('#home').onclick = () => go('home');
$('#goTeam').onclick = () => go('team');
$('#goMatch').onclick = () => go('match');
document.querySelectorAll('[data-sp]').forEach(b => b.onclick = () => { speed = +b.dataset.sp; header(); });

// 相手監督の駆け引き
function coach() {
  const m = match, min = m.clock();
  if (min < nextCoach) return;
  nextCoach = min + 15;
  const diff = m.score[1] - m.score[0], T = oppSetup.team, base = S.OPPONENTS[data.opp].team;
  const up = v => Math.min(4, v + 1), down = v => Math.max(0, v - 1);
  if (diff < 0 && min >= 80) {
    T.power = 1; T.trap = 0;
    m.log(1, '相手監督が動いた:パワープレー! DFも前に上がる', 'coach');
  } else if (diff < 0 && min >= 55) {
    T.line = up(T.line); T.press = up(T.press); T.tempo = up(T.tempo);
    oppSetup.squad.slice(5).forEach(p => p.s.advance = up(p.s.advance));
    m.log(1, '相手監督が動いた:前がかりに攻めてくる(裏が空くかも)', 'coach');
  } else if (diff > 0 && min >= 70) {
    T.line = down(T.line); T.compact = up(T.compact); T.counter = 4; T.waste = min >= 80 ? 1 : 0;
    m.log(1, '相手監督が動いた:引いて守りを固め、速攻狙い', 'coach');
  } else if (diff === 0 && min >= 65) {
    T.press = up(T.press);
    m.log(1, '相手監督が動いた:プレスを強めてきた', 'coach');
  } else if (m.stats[1].shots + 4 < m.stats[0].shots) {
    T.line = down(base.line); T.compact = up(base.compact);
    m.log(1, '相手監督が動いた:ラインを下げて中央を固める', 'coach');
  }
}
// オフサイドやファウルを、ピッチ上に一瞬だけ大きく出す
let flash = null;
function flashFor(e) {
  const m = e.text.match(/^(.+)(がオフサイド|のファウル)$/);
  const title = m ? (m[2] === 'がオフサイド' ? 'オフサイド' : 'ファウル') : /PK/.test(e.text) ? 'PK!' : null;
  if (!title) return;
  const who = (e.tm === 0 ? data.club.name : S.OPPONENTS[data.opp].name) + (m ? ' ' + m[1] : '');
  flash = { title, who, until: Date.now() + 1500 };
  setTimeout(draw, 1550); // 停止中でも消えるように描き直す
}
function drawFlash() {
  if (!flash || Date.now() >= flash.until || match.over || match.halfTime) return;
  cx.fillStyle = 'rgba(0,0,0,.7)'; cx.fillRect(30, 10, 45, 13);
  cx.fillStyle = flash.title === 'オフサイド' ? '#ffd33d' : '#ff7b72'; cx.fillRect(30, 10, 1.2, 13);
  cx.textAlign = 'center'; cx.textBaseline = 'middle';
  cx.font = 'bold 6px "Yu Gothic UI",sans-serif'; cx.fillText(flash.title, 52.5, 15.5);
  cx.fillStyle = '#fff'; cx.font = '2.2px "Yu Gothic UI",sans-serif'; cx.fillText(flash.who, 52.5, 20.8);
}
function ticker() {
  const el = $('#ticker');
  while (shown < match.events.length) {
    const e = match.events[shown++];
    const d = document.createElement('div');
    d.className = e.type;
    d.textContent = e.tm < 0 ? `―― ${e.text} ――` : `${e.min}分 [${e.tm === 0 ? data.club.name : '相手'}] ${e.text}`;
    el.prepend(d);
    flashFor(e);
  }
}
// 戦績をつけて記録タブを開く(1試合1回)
function finish() {
  if (recorded) return;
  recorded = true;
  const d = match.score[0] - match.score[1];
  data.record[d > 0 ? 'w' : d < 0 ? 'l' : 'd']++; save();
  tab = 'stats'; renderPanel();
}
function afterSteps() {
  ticker(); header(); draw();
  if (match.over) { whistle(3); finish(); overlay(); }
  else if (match.halfTime) { acc = 0; whistle(2); tab = 'stats'; renderPanel(); overlay(); }
}
// 残りを今の指示のまま一気に進める
$('#skip').onclick = () => {
  if (!match || match.over) return;
  while (!match.over) { if (match.halfTime) match.secondHalf(); match.step(); coach(); }
  acc = 0; afterSteps();
};
let panelT = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000 || 0); last = now;
  if (screen === 'home') drawHome(now);
  // 試合は試合画面を開いている間だけ進む
  else if (screen === 'match' && match && !match.over && !match.halfTime && speed) {
    acc += dt * speed;
    let stepped = false;
    while (acc >= S.DT && !match.over && !match.halfTime) { match.step(); acc -= S.DT; stepped = true; }
    if (stepped) { coach(); afterSteps(); }
    panelT += dt;
    if (panelT > 1) { // 操作の邪魔をしないよう、数字だけ更新する
      panelT = 0;
      if (tab === 'stats') renderPanel();
      else if (tab === 'player') match.team(0).forEach((p, i) => { const b = $('#st' + i); if (b) { b.style.width = p.stamina * 100 + '%'; b.style.background = staminaColor(p.stamina); } });
    }
  }
  requestAnimationFrame(frame);
}
// 一時停止中でも、輪が消えるように描き直す
setInterval(() => { if (screen === 'match' && match && !speed && Date.now() - selUntil < 600) draw(); }, 200);
window.addEventListener('resize', () => { resize(); draw(); });
// 実況欄の出し入れなどで枠の大きさが変わった時も合わせ直す
if (window.ResizeObserver) new ResizeObserver(() => { resize(); draw(); }).observe($('#pitchWrap'));
save(); go('home'); requestAnimationFrame(frame);

// 動作確認用: ?screen=team|match&tab=..、?demo=秒数
const query = new URLSearchParams(location.search);
if (query.get('screen')) { go(query.get('screen')); if (query.get('tab')) { tab = query.get('tab'); renderPanel(); } }
const demo = +query.get('demo');
if (demo) { data.sound = false; go('match'); $('#start').click(); for (let i = 0; i < demo * 10; i++) { if (match.halfTime) { if (query.get('half')) break; match.secondHalf(); } match.step(); coach(); } speed = 0; ticker(); header(); renderPanel(); overlay(); resize(); draw(); }
