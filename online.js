/* リアルタイム対戦とレーティング。最後に読み込む。
   部屋を作った側(ホスト)の端末が試合を計算して、位置を相手に送る。
   入った側(ゲスト)は指示だけを送り、自分のチームが右へ攻める向きで表示する。 */
'use strict';
(function () {
  const ID_KEY = 'kantoku-online-id';
  const cfg = window.ONLINE || {};
  const L = S.L, W = S.W;
  if (!S.OPPONENTS[data.opp]) data.opp = 'possession';

  /* ---------- 通信とサーバー(テストでは差し替える) ---------- */
  let sb = null;
  function client() {
    if (sb) return sb;
    sb = new Promise((ok, ng) => {
      const s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
      s.onload = () => ok(window.supabase.createClient(cfg.url, cfg.key));
      s.onerror = () => { sb = null; ng(new Error('通信の部品を読み込めません')); };
      document.head.appendChild(s);
    });
    return sb;
  }
  window.onlineNet = {
    ready: () => !!(cfg.url && cfg.key),
    async join(room, onMessage) {
      const c = await client();
      const ch = c.channel('kb-' + room, { config: { broadcast: { self: false } } });
      ch.on('broadcast', { event: 'm' }, e => onMessage(e.payload));
      await new Promise((ok, ng) => ch.subscribe(st => { if (st === 'SUBSCRIBED') ok(); else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') ng(new Error('接続できません')); }));
      return { send: m => ch.send({ type: 'broadcast', event: 'm', payload: m }), leave: () => c.removeChannel(ch), state: () => ch.state };
    },
    async rpc(name, args) {
      const c = await client(), r = await c.rpc(name, args);
      if (r.error) throw r.error;
      return r.data;
    },
  };

  const uuid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
  const isId = v => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  let me;
  try { me = JSON.parse(localStorage.getItem(ID_KEY)); } catch (e) {}
  if (!me || !isId(me.id) || !isId(me.secret)) { me = { id: uuid(), secret: uuid() }; try { localStorage.setItem(ID_KEY, JSON.stringify(me)); } catch (e) {} }
  async function myRating() {
    const r = await onlineNet.rpc('kb_me', { p_id: me.id, p_secret: me.secret, p_name: data.manager });
    return Array.isArray(r) ? r[0] : r;
  }

  /* ---------- 対戦の状態 ---------- */
  let net = null, on = null; // on = {role, matchId, opp, timers...}
  const send = m => { if (net) net.send(m); };
  const num = v => (typeof v === 'number' && isFinite(v) ? v : 0);
  const r1 = v => Math.round(v * 10) / 10;
  const STATS = ['poss', 'shots', 'onTarget', 'passes', 'passOk', 'offsides', 'fouls', 'tackles', 'corners'];

  const baseOpp = buildOpp;
  buildOpp = function () {
    if (data.opp !== 'online' || !on) return baseOpp();
    return JSON.parse(JSON.stringify({ squad: on.opp.squad, team: on.opp.team }));
  };
  const baseKit = kitOf;
  kitOf = function (tm, i) {
    if (tm === 0 || data.opp !== 'online' || !on) return baseKit(tm, i);
    const k = on.opp.kit;
    if (i === 0) return { c1: k.gk, c2: k.gk, pattern: 'solid', num: '#000', shorts: '#222' };
    const rgb = h => [1, 3, 5].map(j => parseInt(h.slice(j, j + 2), 16));
    const near = (a, b) => Math.hypot(...rgb(a).map((v, j) => v - rgb(b)[j])) < 110;
    if (!near(k.c1, data.club.c1)) return k;
    const alt = ['#c8102e', '#111111', '#f2cc0c', '#7a1f9d'].find(c => !near(c, data.club.c1));
    return { c1: alt, c2: alt, pattern: 'solid', num: '#fff', shorts: alt };
  };
  const baseCoach = coach;
  coach = function () { if (!on) baseCoach(); };
  const baseOverlay = overlay;
  overlay = function () {
    document.body.classList.toggle('half', !!(match && match.halfTime));
    baseOverlay();
    const o = $('#overlay');
    if (!on || !match || !match.halfTime || o.style.display === 'none') return;
    const b = document.createElement('button');
    b.className = 'main readyBtn';
    o.querySelector('.card .row.center').appendChild(b); // スマホでは全面表示になるので、ここにも置く
    paintReady();
  };
  document.addEventListener('click', e => { if (e.target.closest('.readyBtn')) toggleReady(); });

  const tacticsNow = () => teamCodec.encode();

  // キックオフ前とハーフタイムの「準備OK」。2人ともそろえば1分を待たずに始める
  const waiting = () => !!(on && match && (on.pre || match.halfTime));
  function halfText(left) {
    const rest = on.ready.me && !on.ready.other ? '相手の準備を待っています' : !on.ready.me && on.ready.other ? '相手は準備OKです' : '指示を変えられます';
    status(`${on.pre ? 'キックオフ前' : 'ハーフタイム'}:あと${left}秒で${on.pre ? '試合開始' : '後半開始'}。${rest}`);
    if (on.pre) say(`⏳ まだ始まっていません。あと${left}秒でキックオフ`);
    paintReady();
  }
  const say = text => { $('#commentary').textContent = text; };
  const kickoff = () => { whistle(1); say('🎙 さあキックオフ!'); };
  function paintReady() {
    document.querySelectorAll('.readyBtn').forEach(b => {
      const show = waiting();
      b.style.display = show ? '' : 'none';
      if (show) b.textContent = on.ready.me ? '✓ 準備OK(押すと取り消し)' : on.pre ? '試合の準備OK' : '後半の準備OK';
    });
  }
  function toggleReady() {
    if (!waiting()) return;
    on.ready.me = !on.ready.me;
    if (on.role === 'guest') send({ k: 'ready', v: on.ready.me });
    paintReady();
  }

  function setup(oppTeam) {
    on.opp = oppTeam;
    S.OPPONENTS.online = { name: oppTeam.name, desc: `${oppTeam.manager}監督(オンライン対戦中)`, formation: oppTeam.formation, team: oppTeam.team, color: [oppTeam.kit.c1, oppTeam.kit.c2] };
    on.prevOpp = data.opp === 'online' ? 'possession' : data.opp;
    if (match) reset();
    data.opp = 'online';
    data.squad.forEach(p => p.mark = -1);
    document.body.classList.add('online');
    box.style.display = 'none';
    go('match');
    const sound = data.sound;
    data.sound = false; // 笛は、待ち時間が終わって本当に始まる時に鳴らす
    $('#start').onclick(); // 通常のキックオフ処理
    data.sound = sound;
    match.interactive = false; // オンラインではPK/FKの操作画面は出さない
    speed = 0; // 進行はこのファイルで管理する
    header();
  }

  /* ---------- ホスト ---------- */
  function hostStart() {
    let sent = 0, last = Date.now(), acc = 0, halfAt = 0, tick = 0;
    const preAt = Date.now();
    const remain = from => Math.max(0, Math.ceil((HALF_WAIT - (Date.now() - from)) / 1000));
    on.pre = true;
    on.timer = setInterval(() => {
      if (!on || !match) return;
      const now = Date.now(), dt = Math.min(2, (now - last) / 1000); last = now;
      speed = 0;
      if (on.pre) {
        halfText(remain(preAt));
        if (!remain(preAt) || (on.ready.me && on.ready.other)) { on.pre = false; on.ready = { me: false, other: false }; kickoff(); paintReady(); status(''); }
      } else if (match.halfTime) {
        if (!halfAt) { halfAt = now; on.ready = { me: false, other: false }; }
        const left = Math.ceil((HALF_WAIT - (now - halfAt)) / 1000);
        halfText(Math.max(0, left));
        if (left <= 0 || (on.ready.me && on.ready.other)) { halfAt = 0; match.secondHalf(); match.players.forEach(p => p.lx = undefined); whistle(1); header(); overlay(); paintReady(); status(''); }
      } else if (!match.over) {
        acc += dt;
        let stepped = false;
        while (acc >= S.DT && !match.over && !match.halfTime) { match.step(); acc -= S.DT; stepped = true; }
        if (stepped) afterSteps();
        if (match.halfTime) acc = 0;
      }
      // 終了後も少しの間は送り続ける(取りこぼし対策)
      if (match.over && ++tick > 40) return;
      const ev = match.events.slice(Math.max(0, sent - 3)); sent = match.events.length;
      const b = match.ball, f = b.flight;
      send({
        k: 'snap', rd: on.ready.me ? 1 : 0, t: match.t, half: match.half, ht: match.halfTime, over: match.over, score: match.score, pause: r1(match.pause || 0), pre: on.pre ? 1 : 0, left: on.pre ? remain(preAt) : halfAt ? remain(halfAt) : 0,
        b: [r1(b.x), r1(b.y), b.owner ? match.players.indexOf(b.owner) : -1, f ? [f.lofted ? 1 : 0, r1(f.t), r1(f.dur)] : 0],
        p: match.players.map(p => [r1(p.x), r1(p.y), r1(p.vx), r1(p.vy), Math.round(p.stamina * 100), p.kick > 0 ? 1 : 0, p.goals]),
        n: match.events.length, ev, st: match.stats.map(s => STATS.map(k => Math.round(s[k]))),
      });
      if (match.over) report();
    }, 130);
  }
  function applyOrders(code) {
    let t;
    try { t = teamCodec.decode(code); } catch (e) { return; }
    oppSetup.squad.forEach((p, i) => { const n = t.squad[i]; Object.assign(p, { x: n.x, y: n.y, style: n.style, s: n.s, mark: n.mark }); });
    Object.assign(oppSetup.team, t.team);
  }

  /* ---------- ゲスト ---------- */
  function guestStart() {
    let lastCode = tacticsNow(), seen = 0;
    match.step = () => {}; // 計算はホスト側だけが行う
    on.pre = true;
    on.timer = setInterval(() => {
      if (!on) return;
      const c = tacticsNow();
      if (c !== lastCode || Date.now() - (on.sentAt || 0) > 4000) { lastCode = c; on.sentAt = Date.now(); send({ k: 'orders', code: c }); }
    }, 500);
    on.apply = m => {
      if (!match || !Array.isArray(m.p) || m.p.length !== 22 || !Array.isArray(m.b)) return;
      const wasHalf = match.halfTime, wasOver = match.over, wasPre = on.pre;
      on.pre = !!m.pre;
      if (wasPre && !on.pre) { on.ready = { me: false, other: false }; kickoff(); }
      if (m.half === 2 && match.half === 1) { match.players.forEach(p => p.lx = undefined); whistle(1); }
      match.t = num(m.t); match.half = m.half === 2 ? 2 : 1; match.halfTime = !!m.ht; match.over = !!m.over; match.pause = num(m.pause);
      match.score = [num(m.score[1]), num(m.score[0])];
      m.p.forEach((a, i) => { // 相手と自分を入れ替え、180度回す
        const p = match.players[(i + 11) % 22];
        p.x = L - num(a[0]); p.y = W - num(a[1]); p.vx = -num(a[2]); p.vy = -num(a[3]); p.stamina = num(a[4]) / 100; p.kick = a[5] ? 0.2 : 0; p.goals = num(a[6]);
      });
      const b = match.ball, o = num(m.b[2]);
      b.x = L - num(m.b[0]); b.y = W - num(m.b[1]);
      b.owner = o >= 0 && o < 22 ? match.players[(o + 11) % 22] : null;
      b.flight = m.b[3] ? { lofted: !!m.b[3][0], t: num(m.b[3][1]), dur: num(m.b[3][2]) || 1 } : null;
      match.stats = [1, 0].map(t => { const s = {}; STATS.forEach((k, i) => s[k] = num((m.st[t] || [])[i])); return s; });
      // 出来事は通し番号で、まだ受け取っていないものだけ足す
      const first = num(m.n) - (m.ev || []).length;
      (m.ev || []).forEach((e, i) => {
        if (first + i < seen) return;
        match.events.push({ min: num(e.min), tm: e.tm === 0 ? 1 : e.tm === 1 ? 0 : -1, text: String(e.text).slice(0, 40), type: ['goal', 'shot', 'coach'].includes(e.type) ? e.type : '' });
      });
      seen = Math.max(seen, num(m.n));
      ticker(); header(); draw();
      if (on.pre || match.halfTime) {
        if (!on.pre && !wasHalf) on.ready = { me: false, other: false };
        on.ready.other = !!m.rd;
        if (on.ready.me) send({ k: 'ready', v: true }); // 届かなかった時のために送り続ける
        halfText(num(m.left));
      } else {
        paintReady();
        if (!match.over) status('');
      }
      if (match.halfTime !== wasHalf) { if (match.halfTime) { whistle(2); tab = 'stats'; renderPanel(); } overlay(); }
      if (match.over && !wasOver) { whistle(3); finish(); overlay(); report(); }
    };
  }

  /* ---------- 終了・切断 ---------- */
  async function report() {
    if (!on || on.reported) return;
    on.reported = true;
    const before = on.rating;
    status('試合終了。レートを反映しています…');
    try {
      await onlineNet.rpc('kb_report', { p_match: on.matchId, p_id: me.id, p_secret: me.secret, p_opponent: on.oppId, p_my: match.score[0], p_op: match.score[1] });
      for (let i = 0; i < 6; i++) { // 相手の報告が届くと反映される
        await new Promise(r => setTimeout(r, 1500));
        const now = await myRating();
        if (now && before && now.wins + now.draws + now.losses > before.wins + before.draws + before.losses) {
          const d = now.rating - before.rating;
          return status(`レート ${before.rating} → ${now.rating}(${d >= 0 ? '+' : ''}${d})`);
        }
      }
      status('相手の結果報告が届かなかったため、レートは変わりません。');
    } catch (e) { status('レートを反映できませんでした。'); }
  }
  function leave(message) {
    if (!on) return;
    send({ k: 'bye' });
    clearInterval(on.timer); clearInterval(on.watch);
    const prev = on.prevOpp;
    on = null;
    if (net) { net.leave(); net = null; }
    document.body.classList.remove('online');
    status('');
    if (data.opp === 'online') {
      data.opp = prev || 'possession';
      delete S.OPPONENTS.online;
      data.squad.forEach(p => p.mark = -1);
      speed = 1; reset(); save(); go('home');
    }
    if (message) { box.style.display = 'flex'; msg(message); }
  }

  /* ---------- 画面 ---------- */
  const HALF_WAIT = 60000;
  const box = document.createElement('div');
  box.className = 'modal';
  box.id = 'onlineBox';
  box.style.display = 'none';
  box.innerHTML = `<div class="card">
    <h2>オンライン対戦</h2>
    <div class="big" id="rateText">レート -</div>
    <div class="row center"><button id="makeRoom" class="main">部屋を作る</button></div>
    <div class="row center"><input id="roomIn" inputmode="numeric" maxlength="6" placeholder="部屋番号(6けた)" aria-label="部屋番号"><button id="joinRoom">部屋に入る</button></div>
    <div id="onlineMsg" class="big"></div>
    <div class="note">片方が「部屋を作る」を押し、出た番号を相手に伝えます。<br>試合中は2人とも指示を変えられます。停止・早送りはできません。<br>部屋を作った側の画面を閉じたり、別のアプリに切り替えたりすると試合が止まります。</div>
    <div class="row center"><button id="closeOnline">閉じる</button></div>
  </div>`;
  document.body.appendChild(box);
  const bar = document.createElement('div');
  bar.id = 'onlineBar';
  bar.innerHTML = '<span id="onlineStatus"></span><button class="main readyBtn" style="display:none"></button><button id="quitOnline">退出する</button>';
  $('#left').prepend(bar);
  const open = document.createElement('button');
  open.id = 'goOnline';
  open.textContent = '🌐 オンライン対戦';
  $('.homeMenu').appendChild(open);
  const msg = t => $('#onlineMsg').textContent = t;
  const status = t => $('#onlineStatus').textContent = t || 'オンライン対戦中';

  open.onclick = async () => {
    box.style.display = 'flex'; msg('');
    const ready = onlineNet.ready();
    $('#makeRoom').disabled = $('#joinRoom').disabled = !ready;
    if (!ready) return msg('準備中です(サーバーの設定がまだです)');
    try { const r = await myRating(); $('#rateText').textContent = `レート ${r.rating}(${r.wins}勝 ${r.draws}分 ${r.losses}敗)`; } catch (e) { msg('サーバーにつながりません'); }
  };
  $('#closeOnline').onclick = () => { box.style.display = 'none'; if (on && data.opp !== 'online') leave(); };
  $('#quitOnline').onclick = () => { if (match && !match.over && !window.confirm('退出すると試合は中止になります。よろしいですか?')) return; leave(); };

  async function connect(role, room) {
    if (match && !match.over) return msg('進行中の試合を終えるか、やめてから始めてください');
    if (on) leave();
    msg('接続中…');
    on = { role, ready: { me: false, other: false } };
    try {
      on.rating = await myRating();
      net = await onlineNet.join(room, receive);
    } catch (e) { on = null; return msg('接続できませんでした'); }
    on.heard = Date.now();
    on.tx = 0; on.rx = 0; on.err = ''; on.room = room;
    on.watch = setInterval(() => {
      if (!on) return;
      if (data.opp === 'online' && match && !match.over && Date.now() - on.heard > 12000) leave('相手との通信が切れました');
      else if (on.role === 'guest' && data.opp !== 'online') { on.tx++; send(hello()); }
      if (on && data.opp !== 'online') diag();
    }, 2000);
    if (role === 'host') msg(`部屋番号 ${room}:相手を待っています…`);
    else { msg('部屋を探しています…'); on.tx++; send(hello()); }
  }
  // つながらない時に、どこで止まっているかを写真で分かるようにする
  function diag() {
    const head = on.role === 'host' ? `部屋番号 ${on.room}:相手を待っています…` : '部屋を探しています…';
    msg(`${head}(版4 送信${on.tx} 受信${on.rx} 回線:${net && net.state ? net.state() : '-'}${on.err ? ' エラー:' + on.err : ''})`);
  }
  const hello = () => ({ k: 'hello', id: me.id, code: tacticsNow() });
  function receive(m) {
    if (!on || !m || typeof m !== 'object') return;
    on.rx++;
    if (m.k === 'bye') { if (data.opp === 'online' && match && !match.over) leave('相手が退出しました'); return; }
    if (on.role === 'host') {
      if (m.k === 'hello' && isId(m.id) && data.opp !== 'online') {
        let t;
        try { t = teamCodec.decode(m.code); } catch (e) { on.err = '相手のチームを読めません ' + e.message; return; }
        on.oppId = m.id; on.matchId = uuid(); on.heard = Date.now();
        send({ k: 'start', to: m.id, id: me.id, matchId: on.matchId, code: tacticsNow() });
        setup(t); hostStart(); status('');
        if (window.rememberOpponent) rememberOpponent(m.id, m.code);
      } else if (m.k === 'ready' && data.opp === 'online') {
        on.heard = Date.now();
        if (waiting()) on.ready.other = !!m.v;
      } else if (m.k === 'orders' && data.opp === 'online') { on.heard = Date.now(); applyOrders(m.code); }
    } else {
      if (m.k === 'start' && m.to === me.id && isId(m.id) && isId(m.matchId) && data.opp !== 'online') {
        let t;
        try { t = teamCodec.decode(m.code); } catch (e) { on.err = '相手のチームを読めません ' + e.message; return; }
        on.oppId = m.id; on.matchId = m.matchId; on.heard = Date.now();
        setup(t); guestStart(); status('');
        if (window.rememberOpponent) rememberOpponent(m.id, m.code);
      } else if (m.k === 'snap' && data.opp === 'online') { on.heard = Date.now(); on.apply(m); }
    }
  }
  $('#makeRoom').onclick = () => connect('host', String(Math.floor(100000 + Math.random() * 900000)));
  $('#joinRoom').onclick = () => {
    const room = $('#roomIn').value.replace(/\D/g, '');
    if (room.length !== 6) return msg('6けたの番号を入れてください');
    connect('guest', room);
  };
  // 試合後の「結果を閉じる」とホームボタン
  $('#overlay').addEventListener('click', e => { if (on && match && match.over && e.target.closest('[data-ov]')) setTimeout(() => leave(), 0); });
  $('#home').onclick = () => { if (on && data.opp === 'online') return $('#quitOnline').click(); go('home'); };
  window.onlineState = () => on;
})();
