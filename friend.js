/* 友達対戦:チームをコードにして送り合う。最後に読み込む。
   受け取ったコードは他人が作った文字列なので、決まった項目だけを範囲内に直して使う。 */
'use strict';
(function () {
  const HEAD = 'KB1:';
  const num = (v, a, b, d) => typeof v === 'number' && isFinite(v) ? Math.max(a, Math.min(b, v)) : d;
  const text = (v, n, d) => (typeof v === 'string' ? v.replace(/[<>&"'`\\\u0000-\u001f]/g, '').slice(0, n).trim() : '') || d;
  const color = (v, d) => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : d;
  const oneOf = (v, obj, d) => typeof v === 'string' && Object.prototype.hasOwnProperty.call(obj, v) ? v : d;
  const r2 = v => Math.round(v * 100) / 100;

  function encode() {
    const c = data.club;
    const o = {
      m: data.manager, f: data.formation, u: (() => { try { return JSON.parse(localStorage.getItem('kantoku-online-id')).id; } catch (e) { return undefined; } })(),
      c: [c.name, c.c1, c.c2, c.pattern, c.num, c.gk, c.shorts],
      t: Object.keys(S.TEAM_DEFAULT).map(k => r2(data.team[k])),
      p: data.squad.map(p => [p.num, p.name, r2(p.x), r2(p.y), p.style, S.KEYS.map(k => r2(p.s[k])), p.mark,
        [p.look.skin, p.look.hair, p.look.hairColor, p.look.eyes, p.look.beard], S.ABILITIES.map(([k]) => p.ab[k])]),
    };
    return HEAD + btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o))));
  }
  function decode(code) {
    code = String(code).replace(/\s/g, '');
    if (!code.startsWith(HEAD) || code.length > 20000) throw new Error('チームコードではありません');
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(code.slice(HEAD.length)), ch => ch.charCodeAt(0))));
    if (!o || !Array.isArray(o.p) || o.p.length !== 11 || !Array.isArray(o.c) || !Array.isArray(o.t)) throw new Error('コードが壊れています');
    const formation = oneOf(o.f, S.FORMATIONS, '4-3-3');
    const base = S.makeSquad(formation);
    const squad = o.p.map((a, i) => {
      if (!Array.isArray(a)) throw new Error('コードが壊れています');
      const b = base[i], style = i === 0 ? oneOf(a[4], S.STYLES, 'gk') : oneOf(a[4], S.STYLES, b.style);
      const s = {};
      S.KEYS.forEach((k, j) => s[k] = num((a[5] || [])[j], 0, 4, S.STYLES[style].s[k]));
      const l = a[7] || [];
      const look = {
        skin: Math.round(num(l[0], 0, LOOKS.skin.length - 1, 1)), hair: oneOf(l[1], LOOKS.hair, 'short'),
        hairColor: Math.round(num(l[2], 0, LOOKS.hairColor.length - 1, 0)), eyes: oneOf(l[3], LOOKS.eyes, 'dot'), beard: oneOf(l[4], LOOKS.beard, 'none'),
      };
      // 能力は1項目50まで・合計100まで
      const ab = {};
      let left = 100;
      S.ABILITIES.forEach(([k], j) => { ab[k] = Math.min(left, Math.floor(num((a[8] || [])[j], 0, 50, 0))); left -= ab[k]; });
      return { num: Math.round(num(a[0], 1, 99, i + 1)), name: text(a[1], 8, (i + 1) + '番'), x: num(a[2], 3, 90, b.x), y: num(a[3], 2, 66, b.y), style, s, mark: Math.round(num(a[6], -1, 10, -1)), look, ab };
    });
    const team = {};
    Object.keys(S.TEAM_DEFAULT).forEach((k, j) => {
      const d = S.TEAM_DEFAULT[k];
      team[k] = k === 'overload' ? Math.round(num(o.t[j], -1, 1, d)) : k === 'build' ? Math.round(num(o.t[j], 0, 2, d)) : ['trap', 'gegen', 'funnel', 'fluid', 'waste', 'power'].includes(k) ? (o.t[j] ? 1 : 0) : num(o.t[j], 0, 4, d);
    });
    const c = o.c;
    const kit = { c1: color(c[1], '#c8102e'), c2: color(c[2], '#ffffff'), pattern: oneOf(c[3], PATTERNS, 'solid'), num: color(c[4], '#ffffff'), gk: color(c[5], '#f2cc0c'), shorts: color(c[6], '#222222') };
    const id = typeof o.u === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(o.u) ? o.u : null;
    return { id, name: text(c[0], 12, '友達FC'), manager: text(o.m, 10, '友達'), formation, squad, team, kit };
  }

  window.teamCodec = { encode, decode };
  let friend = null;
  function register(f) {
    friend = f;
    S.OPPONENTS.friend = { name: f.name, desc: `${f.manager}監督のチーム(友達)。送られた時の指示のまま戦います。`, formation: f.formation, team: f.team, color: [f.kit.c1, f.kit.c2] };
  }
  if (data.friend) { try { register(decode(data.friend)); } catch (e) { delete data.friend; } }
  if (data.opp === 'friend' && !friend) data.opp = 'possession';

  const baseOpp = buildOpp;
  buildOpp = function () {
    if (data.opp !== 'friend') return baseOpp();
    const copy = JSON.parse(JSON.stringify(friend));
    return { squad: copy.squad, team: copy.team };
  };
  // ユニフォームの色が似ていると見分けられないので、その時は相手を別の色にする
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const near = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i])) < 110;
  const baseKit = kitOf;
  kitOf = function (tm, i) {
    if (tm === 0 || data.opp !== 'friend') return baseKit(tm, i);
    const k = friend.kit;
    if (i === 0) return { c1: k.gk, c2: k.gk, pattern: 'solid', num: '#000', shorts: '#222' };
    if (!near(k.c1, data.club.c1)) return k;
    const alt = ['#c8102e', '#111111', '#f2cc0c', '#7a1f9d'].find(c => !near(c, data.club.c1));
    return { c1: alt, c2: alt, pattern: 'solid', num: alt === '#f2cc0c' ? '#000' : '#fff', shorts: alt };
  };
  // 友達のチームは自動で作戦を変えない
  const baseCoach = coach;
  coach = function () { if (data.opp !== 'friend') baseCoach(); };

  /* ---------- 画面 ---------- */
  const box = document.createElement('div');
  box.id = 'friend';
  box.style.display = 'none';
  box.innerHTML = `<div class="card">
    <h2>友達対戦</h2>
    <h3>① 自分のチームを友達に送る</h3>
    <textarea id="myCode" readonly aria-label="自分のチームコード"></textarea>
    <div class="row center"><button id="copyCode">コードをコピー</button></div>
    <h3>② 友達から届いたチームと戦う</h3>
    <textarea id="theirCode" placeholder="友達のコード(KB1:で始まる文字)をここに貼る" aria-label="友達のチームコード"></textarea>
    <div class="row center"><button id="loadCode" class="main">読み込んで対戦</button><button id="closeFriend">閉じる</button></div>
    <div id="friendMsg" class="note"></div>
    <div class="note">試合中は自分だけが指示を出せます。友達のチームは、コードを作った時の指示のまま戦います。</div>
  </div>`;
  document.body.appendChild(box);
  const open = document.createElement('button');
  open.id = 'goFriend';
  open.textContent = '🤝 友達対戦';
  $('.homeMenu').appendChild(open);
  const msg = t => $('#friendMsg').textContent = t;
  open.onclick = () => { $('#myCode').value = encode(); $('#theirCode').value = ''; msg(friend ? `読み込み済み:${friend.name}(試合の「相手」タブで選べます)` : ''); box.style.display = 'flex'; };
  $('#closeFriend').onclick = () => box.style.display = 'none';
  $('#copyCode').onclick = () => {
    const t = $('#myCode');
    const fallback = () => { t.select(); msg(document.execCommand('copy') ? 'コピーしました' : 'コードを選んだ状態にしました。Ctrl+Cでコピーしてください'); };
    if (navigator.clipboard) navigator.clipboard.writeText(t.value).then(() => msg('コピーしました'), fallback); else fallback();
  };
  $('#loadCode').onclick = () => {
    if (match && !match.over) return msg('試合の途中です。試合を終えるか、やめてから読み込んでください。');
    const code = $('#theirCode').value.replace(/\s/g, '');
    let f;
    try { f = decode(code); } catch (e) { return msg('読み込めませんでした。コード全体をコピーしたか確認してください。'); }
    register(f);
    data.friend = code; data.opp = 'friend'; data.squad.forEach(p => p.mark = -1); save();
    box.style.display = 'none';
    if (match) reset();
    go('match');
  };
})();
