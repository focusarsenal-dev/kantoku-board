/* PKと近距離フリーキックを自分で蹴る画面。app.js の後に読み込む。
   座標はゴール中央の地面が (0,0)。ゴールは幅7.32m・高さ2.44m。 */
'use strict';
(function () {
  const M = S.Match.prototype;
  const WALL_H = 1.9;

  /* ---------- 試合の側の処理 ---------- */
  // 自分のチームの反則獲得のうち、蹴らせる場面なら止める
  M.offerKick = function (victim) {
    if (!this.interactive || victim.tm !== 0) return false;
    const v = this.view(0, victim), dist = Math.hypot(S.L - v.x, 34 - v.y);
    const pk = v.x > S.L - 16.5 && Math.abs(v.y - 34) < 20;
    if (!pk && (dist > 30 || v.x < 72)) return false;
    const side = v.y < 34 ? -1 : v.y > 34 ? 1 : (this.rnd() < 0.5 ? -1 : 1);
    this.setShot = { type: pk ? 'pk' : 'fk', dist: pk ? 11 : Math.round(dist), spot: pk ? { x: S.L - 11, y: 34 } : { x: v.x, y: v.y }, side };
    if (pk) this.log(0, 'PK獲得!', 'shot');
    return true;
  };
  // 壁がふさぐ横の範囲(蹴る側に近いポスト寄り)
  M.wallRange = function () { const s = this.setShot.side; return s < 0 ? [-3.2, -0.5] : [0.5, 3.2]; };

  // aim: {x, y}、power: 'place' | 'power'
  M.takeKick = function (index, aim, power) {
    const k = this.setShot, p = this.players[index], gk = this.team(1)[0];
    const skill = key => p.cfg.ab ? Math.max(-0.5, Math.min(1, (p.cfg.ab[key] - 100 / 6) / 33)) : 0;
    const keep = gk.cfg.ab ? Math.max(-0.5, Math.min(1, (gk.cfg.ab.defense - 100 / 6) / 33)) : 0;
    const gauss = () => (this.rnd() + this.rnd() + this.rnd() - 1.5) * 1.4;
    let spread = (power === 'power' ? 0.5 : 0.24) * (1 - 0.45 * skill('shoot')) * (0.85 + 0.3 * (1 - p.stamina));
    if (k.type === 'fk') spread *= (power === 'power' ? 1.5 : 2) * (1 + Math.max(0, k.dist - 18) / 22);
    const hit = { x: aim.x + gauss() * spread, y: Math.max(0.1, aim.y + gauss() * spread * 0.6) };
    let dive, result = null;
    if (k.type === 'pk') {
      // GKは山を張って飛ぶ
      const col = Math.floor(this.rnd() * 3) - 1;
      dive = { x: col * 2.4, y: this.rnd() < 0.65 ? 0.6 : 1.7 };
      if (col === 0) dive.y = 1;
    } else {
      const [a, b] = this.wallRange();
      if (hit.x > a && hit.x < b && hit.y < WALL_H) result = 'wall';
      // GKは壁のない側に立ち、コースを見てから飛ぶ
      const stand = -k.side * 1.2, reach = Math.max(0, 2.6 + keep * 0.8 + (k.dist - 20) * 0.1 - (power === 'power' ? 0.7 : 0)) * (0.35 + this.rnd() * 1.1); // 反応は毎回ばらつく
      dive = { x: stand + Math.max(-reach, Math.min(reach, hit.x - stand)), y: Math.min(1.35 + this.rnd() * 0.9, hit.y) }; // 上の隅には届きにくい
    }
    if (!result) {
      const ax = Math.abs(hit.x);
      if ((Math.abs(ax - 3.66) < 0.13 && hit.y < 2.55) || (Math.abs(hit.y - 2.44) < 0.1 && ax < 3.7)) result = 'post';
      else if (ax > 3.66 || hit.y > 2.44) result = 'miss';
      else {
        const gap = Math.hypot(hit.x - dive.x, (hit.y - dive.y) * 1.2);
        const arm = (power === 'power' ? 0.85 : 1.3) * (1 + 0.3 * keep) * (k.type === 'fk' ? 0.8 : 1);
        result = gap < arm ? 'save' : 'goal';
      }
    }
    k.shot = { index, hit, dive, result, power };
    return k.shot;
  };
  M.applyKick = function () {
    const k = this.setShot, r = k.shot, p = this.players[r.index], gk = this.team(1)[0];
    this.setShot = null;
    this.ball.flight = null;
    p.x = k.spot.x; p.y = k.spot.y; p.vx = p.vy = 0;
    this.stats[0].shots++; p.shots++;
    if (r.result === 'goal' || r.result === 'save') this.stats[0].onTarget++;
    const name = this.who(p);
    this.log(0, name + 'がシュート!', 'shot');
    if (r.result === 'goal') {
      this.score[0]++; p.goals++;
      this.log(0, 'ゴール! ' + name, 'goal');
      this.kickoff(1); this.pause = 2.5;
      return;
    }
    if (r.result === 'save') this.log(1, this.who(gk) + 'がセーブ');
    gk.x = S.L - 4; gk.y = 34;
    this.restart(1, { x: S.L - 6, y: 34 }, 'goalkick');
  };
  // おまかせで蹴る(スキップした時など)
  M.autoKick = function () {
    const best = this.team(0).slice(1).sort((a, b) => ((b.cfg.ab || {}).shoot || 0) - ((a.cfg.ab || {}).shoot || 0))[0];
    const side = this.rnd() < 0.5 ? -1 : 1;
    this.takeKick(best.i, this.setShot.type === 'pk' ? { x: side * 2.7, y: 0.7 } : { x: -this.setShot.side * 2.6, y: 1.8 }, 'place');
    this.applyKick();
  };

  // 反則の処理に割り込む
  const baseTackles = M.tackles;
  M.tackles = function () {
    const c = this.ball.owner, fouls = this.stats[1].fouls;
    if (!this.interactive || !c || c.tm !== 0) return baseTackles.call(this);
    const keepRestart = this.restart, keepFly = this.fly;
    let offered = false;
    // 反則の直後に行われる再開(またはPK)を、蹴る画面に置き換える
    this.restart = (tm, spot, label) => {
      if (this.stats[1].fouls > fouls && label === 'free' && this.offerKick(c)) offered = true; else keepRestart.call(this, tm, spot, label);
    };
    this.fly = (from, to, speed, data) => {
      if (this.stats[1].fouls > fouls && data.kind === 'shot') {
        this.stats[0].shots--; this.stats[0].onTarget--; from.shots--;
        this.events.pop(); // 自動PKの「PK獲得!」は offerKick で出し直す
        if (this.offerKick(c)) { offered = true; return; }
      }
      keepFly.call(this, from, to, speed, data);
    };
    baseTackles.call(this);
    delete this.restart; delete this.fly;
    if (offered) { this.ball.flight = null; this.ball.owner = c; }
  };
  // 蹴り終わるまで試合は止まる
  const baseStep = M.step;
  M.step = function () {
    if (this.setShot) return;
    const decide = this.decide;
    this.decide = p => { if (!this.setShot) decide.call(this, p); };
    baseStep.call(this);
    delete this.decide;
  };

  /* ---------- 蹴る画面 ---------- */
  const box = document.createElement('div');
  box.id = 'kick';
  box.style.display = 'none';
  box.innerHTML = '<div class="row center"><b id="kickTitle"></b><label>キッカー <select id="kicker"></select></label><button data-pw="place" class="on">コースを狙う</button><button data-pw="power">強く蹴る</button><button id="kickAuto">おまかせ</button></div><canvas id="kickCv" width="900" height="520"></canvas><div id="kickMsg"></div>';
  $('#pitchWrap').appendChild(box);
  const cv = $('#kickCv'), g = cv.getContext('2d');
  const U = 80, CX = 450, GY = 300; // 1m = 80px
  const px = p => ({ x: CX + p.x * U, y: GY - p.y * U });
  let open = null, power = 'place', aim = null, anim = 0, shot = null;

  function scene(t) {
    const k = open.setShot || open.kicked;
    g.fillStyle = '#132a4a'; g.fillRect(0, 0, 900, 150);
    g.fillStyle = '#10213d'; g.fillRect(0, 60, 900, 200);
    for (let i = 0; i < 500; i++) { g.fillStyle = `hsla(${(i * 47) % 360},50%,62%,.55)`; g.fillRect((i * 97.3) % 900, 70 + (i * 31.7) % 180, 5, 6); }
    g.fillStyle = '#2c7d40'; g.fillRect(0, 260, 900, 260);
    g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, GY); g.lineTo(900, GY); g.stroke();
    const L = px({ x: -3.66, y: 2.44 }), R = px({ x: 3.66, y: 0 });
    g.strokeStyle = 'rgba(255,255,255,.25)'; g.lineWidth = 1;
    for (let x = L.x; x <= R.x; x += 22) { g.beginPath(); g.moveTo(x, L.y); g.lineTo(x, GY); g.stroke(); }
    for (let y = L.y; y <= GY; y += 22) { g.beginPath(); g.moveTo(L.x, y); g.lineTo(R.x, y); g.stroke(); }
    g.strokeStyle = '#fff'; g.lineWidth = 9; g.beginPath(); g.moveTo(L.x, GY); g.lineTo(L.x, L.y); g.lineTo(R.x, L.y); g.lineTo(R.x, GY); g.stroke();
    const ease = shot ? Math.min(1, t / 0.75) : 0;
    // GK
    const gk = open.team(1)[0];
    const stand = k.type === 'fk' ? -k.side * 1.2 : 0;
    const dx = shot ? stand + (shot.dive.x - stand) * ease : stand;
    const lean = shot ? Math.max(-1.2, Math.min(1.2, (shot.dive.x - stand) * 0.5)) * ease : 0;
    const base = px({ x: dx, y: shot ? Math.max(0, shot.dive.y - 1) * ease * 0.8 : 0 });
    g.save(); g.translate(base.x, base.y - 60); g.rotate(lean); drawFigure(g, 0, 60, 135, kitOf(1, 0), gk.cfg.look, { num: gk.cfg.num }); g.restore();
    if (k.type === 'fk') {
      const [a, b] = open.wallRange ? [k.side < 0 ? -3.2 : 0.5, k.side < 0 ? -0.5 : 3.2] : [0, 0];
      for (let i = 0; i < 4; i++) {
        const q = open.team(1)[i + 1];
        drawFigure(g, CX + (a + (b - a) * (i + 0.5) / 4) * U, GY + 8, WALL_H * U * 1.05, kitOf(1, i + 1), q.cfg.look, { num: q.cfg.num });
      }
    }
    // ねらい
    if (aim && !shot) {
      const q = px(aim);
      g.strokeStyle = '#ffd33d'; g.lineWidth = 3; g.beginPath(); g.arc(q.x, q.y, power === 'power' ? 34 : 18, 0, 7); g.moveTo(q.x - 26, q.y); g.lineTo(q.x + 26, q.y); g.moveTo(q.x, q.y - 26); g.lineTo(q.x, q.y + 26); g.stroke();
    }
    // キッカーとボール
    const kicker = open.players[+$('#kicker').value];
    drawFigure(g, CX - 85, 505, 190, kitOf(0, kicker.i), kicker.cfg.look, { num: kicker.cfg.num, kick: shot && t < 0.4, side: 1 });
    const from = { x: CX, y: 470 };
    let bx = from.x, by = from.y, r = 17;
    if (shot) {
      const to = shot.result === 'wall' ? px({ x: shot.hit.x, y: Math.max(0.9, shot.hit.y) }) : px(shot.hit);
      bx = from.x + (to.x - from.x) * ease; by = from.y + (to.y - from.y) * ease - Math.sin(Math.PI * ease) * (k.type === 'fk' ? 70 : 20); r = 17 - 6 * ease;
    }
    g.fillStyle = '#fff'; g.strokeStyle = '#111'; g.lineWidth = 2; g.beginPath(); g.arc(bx, by, r, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#111'; g.beginPath(); g.arc(bx, by, r * 0.38, 0, 7); g.fill();
    if (shot && t > 0.8) {
      const text = { goal: 'ゴール!!', save: 'セーブされた…', wall: '壁に当たった', post: 'ポストを叩いた!', miss: '枠の外…' }[shot.result];
      g.font = 'bold 76px "Yu Gothic UI",sans-serif'; g.textAlign = 'center'; g.lineWidth = 10; g.strokeStyle = '#000'; g.strokeText(text, CX, 100);
      g.fillStyle = shot.result === 'goal' ? '#ffd33d' : '#fff'; g.fillText(text, CX, 100);
    }
  }
  function show() {
    const k = match.setShot;
    open = match; shot = null; aim = null; power = 'place';
    $('#kickTitle').textContent = k.type === 'pk' ? 'PK' : `フリーキック(ゴールまで約${k.dist}m)`;
    const order = match.team(0).slice(1).sort((a, b) => ((b.cfg.ab || {}).shoot || 0) - ((a.cfg.ab || {}).shoot || 0));
    $('#kicker').innerHTML = order.map(p => `<option value="${p.i}">${p.cfg.num} ${esc(p.cfg.name)}(シュート${(p.cfg.ab || {}).shoot || '-'})</option>`).join('');
    box.querySelectorAll('[data-pw]').forEach(b => b.className = b.dataset.pw === power ? 'on' : '');
    $('#kickAuto').disabled = false;
    $('#kickMsg').textContent = 'ゴールの中の、蹴りたい場所をクリック(タップ)してください';
    box.style.display = 'flex';
    flash = null;
    scene(0);
  }
  function close() { box.style.display = 'none'; open = null; shot = null; cancelAnimationFrame(anim); }
  function run() {
    const m = open, k = m.setShot;
    shot = k.shot; m.kicked = k;
    $('#kickAuto').disabled = true; $('#kickMsg').textContent = '';
    whistle(1);
    const start = performance.now();
    const loop = now => {
      if (open !== m) return;
      const t = (now - start) / 1000;
      scene(t);
      if (t < 2.4) anim = requestAnimationFrame(loop);
    };
    anim = requestAnimationFrame(loop);
    setTimeout(() => { if (open === m) done(m); }, 2500); // 描画が止まっていても必ず試合に戻る
  }
  function done(m) {
    if (m.setShot) m.applyKick();
    close();
    if (match === m) afterSteps();
  }
  cv.addEventListener('pointerdown', e => {
    if (!open || shot) return;
    const r = cv.getBoundingClientRect();
    const x = ((e.clientX - r.left) * 900 / r.width - CX) / U, y = (GY - (e.clientY - r.top) * 520 / r.height) / U;
    if (Math.abs(x) > 4.6 || y > 3.2 || y < -0.3) return;
    aim = { x, y: Math.max(0.1, y) };
    open.takeKick(+$('#kicker').value, aim, power);
    run();
  });
  cv.addEventListener('pointermove', e => {
    if (!open || shot || e.pointerType !== 'mouse') return;
    const r = cv.getBoundingClientRect();
    const x = ((e.clientX - r.left) * 900 / r.width - CX) / U, y = (GY - (e.clientY - r.top) * 520 / r.height) / U;
    aim = Math.abs(x) > 4.6 || y > 3.2 || y < -0.3 ? null : { x, y: Math.max(0.1, y) };
    scene(0);
  });
  box.addEventListener('click', e => {
    const t = e.target;
    if (t.dataset.pw && !shot) { power = t.dataset.pw; box.querySelectorAll('[data-pw]').forEach(b => b.className = b.dataset.pw === power ? 'on' : ''); scene(0); }
    if (t.id === 'kickAuto' && open && !shot) { const m = open; m.autoKick(); close(); afterSteps(); }
  });
  $('#kicker').addEventListener('change', () => open && scene(0));

  const baseSkip = $('#skip').onclick;
  $('#skip').onclick = () => {
    if (match) { match.interactive = false; if (match.setShot) { if (match.setShot.shot) match.applyKick(); else match.autoKick(); } }
    close(); baseSkip();
  };
  let seenMatch = null, waiting = 0;
  setInterval(() => {
    if (match !== seenMatch) { seenMatch = match; waiting = 0; close(); if (match && match.interactive === undefined) match.interactive = true; }
    if (!match || !match.setShot || screen !== 'match' || open) { waiting = 0; return; }
    // ファウルの表示を一瞬見せてから切り替える
    if (!waiting) waiting = Date.now();
    else if (Date.now() - waiting > 900) show();
  }, 100);
  // キックオフ直後から有効にする
  const baseStart = $('#start').onclick;
  $('#start').onclick = () => { baseStart(); if (match && match.interactive === undefined) match.interactive = true; };
})();
