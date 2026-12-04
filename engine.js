/* 試合エンジン。全選手の能力は同じで、差は監督の指示だけで生まれる。
   座標は「そのチームから見た向き」: x=0が自陣ゴール、x=105が相手ゴール。 */
(function (G) {
  'use strict';
  const L = 105, W = 68, HALF = 270, DT = 0.1; // 前半270秒 = 画面上の45分

  const KEYS = ['advance','width','roam','support','behind','dribble','risk','long','shoot','cross','press','back','tackle'];
  // 値は0〜4。width は 0=中へ絞る 4=外に張る
  function S(a) { const o = {}; KEYS.forEach((k, i) => o[k] = a[i]); return o; }
  const STYLES = {
    //                      攻参 幅 自由 顔出 裏抜 ドリ 勝負 長 シュ クロス プレス 戻り 激
    gk:        { name: 'ゴールキーパー',          s: S([0,2,0,0,0,0,1,2,0,0,0,2,2]) },
    sweeperGk: { name: '飛び出すGK',              s: S([1,2,1,1,0,1,2,1,0,0,2,2,2]) },
    stopper:   { name: 'ストッパー',              s: S([0,1,0,1,0,0,1,3,0,0,2,4,3]) },
    builder:   { name: '組み立てるCB',            s: S([1,3,1,3,0,1,3,2,0,0,2,3,2]) },
    defSB:     { name: '守備的サイドバック',      s: S([1,3,0,2,0,1,1,2,0,1,2,4,2]) },
    attSB:     { name: '攻撃的サイドバック',      s: S([4,4,1,2,3,2,2,2,1,4,2,3,2]) },
    invSB:     { name: '偽サイドバック(中へ)',    s: S([2,0,2,4,0,1,2,1,1,0,2,3,2]) },
    anchor:    { name: 'アンカー(底で舵取り)',    s: S([0,2,0,3,0,0,1,2,0,0,2,4,2]) },
    playmaker: { name: '司令塔(パサー)',          s: S([2,2,3,4,0,1,4,3,1,1,1,2,1]) },
    b2b:       { name: 'ボックス・トゥ・ボックス', s: S([3,2,2,3,2,2,2,2,2,1,3,4,3]) },
    presser:   { name: '潰し屋(ボール狩り)',      s: S([1,2,2,2,0,0,1,1,1,0,4,4,4]) },
    shadow:    { name: '飛び込む攻撃的MF',        s: S([4,1,2,2,4,2,2,1,3,0,2,2,2]) },
    free:      { name: 'フリーマン(どこでも)',    s: S([3,2,4,4,2,3,3,2,2,2,1,1,1]) },
    dribbler:  { name: 'ドリブラー',              s: S([3,4,2,2,2,4,2,1,2,2,1,2,1]) },
    winger:    { name: 'クロッサー(大外)',        s: S([3,4,0,2,3,2,2,2,1,4,2,2,2]) },
    inverted:  { name: '切れ込むウイング',        s: S([3,1,2,2,3,4,2,1,4,1,2,2,2]) },
    poacher:   { name: '点取り屋(中央に残る)',    s: S([4,0,0,0,2,1,2,1,4,0,0,0,1]) },
    runner:    { name: '裏抜けストライカー',      s: S([4,2,1,1,4,2,2,1,3,0,2,1,2]) },
    target:    { name: 'ポストプレーヤー',        s: S([2,1,0,3,0,0,1,1,2,0,1,1,3]) },
    false9:    { name: '偽9番(下りて受ける)',     s: S([1,1,3,4,0,2,3,1,2,0,2,2,1]) },
    chaser:    { name: '前線の追い回し役',        s: S([3,2,2,2,2,1,2,1,2,1,4,3,3]) },
  };

  // [x, y, スタイル]  y=0側が攻撃方向に向かって左
  const FORMATIONS = {
    '4-3-3':   [[5,34,'gk'],[25,9,'attSB'],[20,25,'builder'],[20,43,'stopper'],[25,59,'defSB'],[36,34,'anchor'],[50,22,'playmaker'],[50,46,'b2b'],[72,9,'dribbler'],[76,34,'runner'],[72,59,'inverted']],
    '4-4-2':   [[5,34,'gk'],[24,9,'defSB'],[20,25,'stopper'],[20,43,'stopper'],[24,59,'defSB'],[48,9,'winger'],[44,26,'presser'],[44,42,'b2b'],[48,59,'winger'],[72,27,'target'],[74,41,'runner']],
    '4-2-3-1': [[5,34,'gk'],[25,9,'attSB'],[20,25,'builder'],[20,43,'stopper'],[25,59,'defSB'],[39,26,'anchor'],[39,42,'b2b'],[62,10,'dribbler'],[60,34,'playmaker'],[62,58,'inverted'],[77,34,'poacher']],
    '3-5-2':   [[5,34,'gk'],[20,18,'stopper'],[18,34,'builder'],[20,50,'stopper'],[45,6,'attSB'],[36,34,'anchor'],[50,23,'b2b'],[50,45,'playmaker'],[45,62,'attSB'],[73,27,'target'],[75,41,'runner']],
    '5-4-1':   [[5,34,'gk'],[26,7,'defSB'],[18,20,'stopper'],[17,34,'stopper'],[18,48,'stopper'],[26,61,'defSB'],[42,12,'winger'],[38,27,'presser'],[38,41,'anchor'],[42,56,'dribbler'],[68,34,'runner']],
    '3-4-3':   [[5,34,'gk'],[21,18,'builder'],[19,34,'stopper'],[21,50,'builder'],[44,8,'attSB'],[41,27,'anchor'],[41,41,'b2b'],[44,60,'attSB'],[70,14,'inverted'],[76,34,'chaser'],[70,54,'inverted']],
  };

  // チーム方針(0〜4)
  const TEAM_DEFAULT = { line: 2, press: 2, compact: 2, tempo: 2, width: 2, counter: 2,
    trap: 0, gegen: 0, funnel: 0, build: 0, overload: 0, fluid: 0, waste: 0, power: 0 };

  const OPPONENTS = {
    possession: { name: 'パス回しの教授', desc: '短いパスで保持して崩す。奪った瞬間の素早い攻めは苦手。', formation: '4-3-3', team: { line: 3, press: 3, compact: 2, tempo: 1, width: 3, counter: 0, build: 1 }, color: ['#7a1f3d','#f2d16b'] },
    counter:    { name: '速攻の策士',     desc: '引いて守り、奪ったら前線へ一気に送る。', formation: '4-4-2', team: { line: 1, press: 1, compact: 3, tempo: 4, width: 2, counter: 4, build: 2 }, color: ['#1d1d1d','#ffb000'] },
    gegen:      { name: '嵐のハイプレス', desc: '高い位置で奪いに来る。裏のスペースと後半の体力が弱点。', formation: '4-2-3-1', team: { line: 4, press: 4, compact: 3, tempo: 3, width: 2, counter: 3, gegen: 1, trap: 1 }, color: ['#c8102e','#ffffff'] },
    wall:       { name: '鉄壁の門番',     desc: '5バックで中央を固める。攻撃の人数は少ない。', formation: '5-4-1', team: { line: 0, press: 1, compact: 4, tempo: 2, width: 1, counter: 3 }, color: ['#0b3d2e','#e8e8e8'] },
    wings:      { name: 'サイドの鬼',     desc: '幅を広く使い、クロスを多く入れる。', formation: '3-4-3', team: { line: 2, press: 2, compact: 1, tempo: 3, width: 4, counter: 2 }, color: ['#4b2a85','#ffffff'] },
  };

  function makeSquad(formation) {
    return FORMATIONS[formation].map((f, i) => ({ num: i + 1, name: '', x: f[0], y: f[1], style: f[2], s: Object.assign({}, STYLES[f[2]].s), mark: -1 }));
  }

  // 能力は1人100ポイント。均等(約17)が基準で、多いと強く、少ないと弱い
  const ABILITIES = [['pass','パス','正確さ'],['dribble','ドリブル','抜く・奪われにくい'],['shoot','シュート','枠に飛び、決まる'],['speed','スピード','走る速さ'],['stamina','スタミナ','疲れにくい'],['defense','守備','奪う・GKはセーブ']];
  const alloc = a => { const o = {}; ABILITIES.forEach((k, i) => o[k[0]] = a[i]); return o; };
  const evenAbility = () => alloc([17, 17, 17, 17, 16, 16]);
  function autoAbility(style) {
    const s = STYLES[style].s;
    if (style === 'gk' || style === 'sweeperGk') return alloc([18, 4, 2, 14, 12, 50]);
    // 役割の指示が強い項目ほど多く配る
    const w = [1.5 + s.risk + s.support * 0.5, 1 + s.dribble * 1.4, 0.8 + s.shoot * 1.4, 2 + s.behind * 0.7 + s.advance * 0.3, 1.5 + (s.press + s.back) * 0.4, 0.8 + s.back * 0.7 + s.tackle * 0.5];
    const sum = w.reduce((a, v) => a + v, 0), v = w.map(x => Math.floor(x / sum * 100));
    let rest = 100 - v.reduce((a, x) => a + x, 0);
    for (let i = 0; rest > 0; i = (i + 1) % 6, rest--) v[i]++;
    return alloc(v);
  }
  // 基準からの差(-0.5〜1)
  const skill = (p, k) => { const a = p.cfg.ab; return a ? Math.max(-0.5, Math.min(1, (a[k] - 100 / 6) / 33)) : 0; };

  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  function segDist(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
    const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l2, 0, 1);
    return { d: Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t), t };
  }

  class Match {
    // teams: [{squad:[11], team:{...}}, ...]  設定オブジェクトは参照なので試合中の変更がそのまま効く
    constructor(teams, seed) {
      this.seed = (seed || 1) >>> 0;
      this.teams = teams;
      this.score = [0, 0];
      this.t = 0; this.half = 1; this.over = false; this.halfTime = false;
      this.events = [];
      this.stats = [0, 1].map(() => ({ poss: 0, shots: 0, onTarget: 0, passes: 0, passOk: 0, offsides: 0, fouls: 0, tackles: 0, corners: 0 }));
      this.players = [];
      for (let tm = 0; tm < 2; tm++) for (let i = 0; i < 11; i++) {
        this.players.push({ tm, i, cfg: teams[tm].squad[i], x: 0, y: 0, stamina: 1, cool: 0, vx: 0, vy: 0, kick: 0, hold: 0, runT: 0, tx: 0, ty: 0, think: 0, goals: 0, passes: 0, passOk: 0, shots: 0, wins: 0, heat: new Array(21 * 14).fill(0) });
      }
      this.ball = { x: L / 2, y: W / 2, owner: null, flight: null, lastTm: 0 };
      this.turnover = [-99, -99];
      this.kickoff(0);
    }
    rnd() { // 再現できる乱数
      let a = this.seed = (this.seed + 0x6D2B79F5) >>> 0;
      a = Math.imul(a ^ (a >>> 15), a | 1);
      a ^= a + Math.imul(a ^ (a >>> 7), a | 61);
      return ((a ^ (a >>> 14)) >>> 0) / 4294967296;
    }
    // 盤面座標(チーム0向き)との変換
    view(tm, p) { return tm === 0 ? { x: p.x, y: p.y } : { x: L - p.x, y: W - p.y }; }
    clock() { const m = (this.t / HALF) * 45 + (this.half - 1) * 45; return Math.floor(m); }
    log(tm, text, type) { this.events.push({ min: this.clock() + 1, tm, text, type: type || '' }); }
    who(p) { return p.cfg.name || (p.cfg.num + '番'); }
    team(tm) { return this.players.slice(tm * 11, tm * 11 + 11); }

    kickoff(tm) {
      for (const p of this.players) {
        const v = this.view(p.tm, { x: Math.min(p.cfg.x * 0.62 + 3, 50), y: p.cfg.y });
        p.x = v.x; p.y = v.y; p.vx = p.vy = 0; p.kick = 0; p.hold = 0; p.runT = 0; p.think = 0;
      }
      const taker = this.team(tm).slice(1).sort((a, b) => b.cfg.x - a.cfg.x)[0];
      taker.x = L / 2; taker.y = W / 2;
      this.ball.flight = null;
      this.give(taker, true);
      this.pause = 1.2;
    }
    give(p, quiet) {
      const b = this.ball;
      if (!quiet && b.lastTm !== p.tm) { this.turnover[p.tm] = this.t; p.wins++; }
      b.owner = p; b.lastTm = p.tm; b.flight = null; b.x = p.x; b.y = p.y;
      p.hold = 0; p.think = 0.25 + this.rnd() * 0.2;
    }
    restart(tm, spot, label) {
      let best = null, bd = 1e9;
      for (const p of this.team(tm)) {
        if (p.i === 0 && label !== 'goalkick') continue;
        const d = dist(p, spot); if (d < bd) { bd = d; best = p; }
      }
      if (label === 'goalkick') best = this.team(tm)[0];
      best.x = spot.x; best.y = spot.y; best.vx = best.vy = 0;
      for (const o of this.team(1 - tm)) {
        const d = dist(o, spot);
        if (d < 8 && o.i !== 0) { const a = Math.atan2(o.y - spot.y, o.x - spot.x); o.x = clamp(spot.x + Math.cos(a) * 8, 0, L); o.y = clamp(spot.y + Math.sin(a) * 8, 0, W); }
      }
      this.ball.lastTm = tm;
      this.give(best, true);
      best.think = 0.4;
      this.pause = 0.7;
      this.setPiece = label;
    }

    // 守備側から2番目に深い選手の位置(攻撃側の座標)
    offsideLine(tm) {
      const xs = this.team(1 - tm).map(o => this.view(tm, o).x).sort((a, b) => b - a);
      return Math.max(xs[1], L / 2, this.view(tm, this.ball).x);
    }
    nearestOpp(p) {
      let best = null, bd = 1e9;
      for (const o of this.team(1 - p.tm)) { const d = dist(p, o); if (d < bd) { bd = d; best = o; } }
      return { o: best, d: bd };
    }
    laneRisk(from, to, tm) { // 0=安全 1=ほぼ取られる
      let risk = 0;
      const len = dist(from, to);
      for (const o of this.team(1 - tm)) {
        const r = segDist(o, from, to);
        const reach = 1.0 + r.t * len * 0.13;
        if (r.t > 0.08 && r.d < reach + 1.5) risk = Math.max(risk, clamp((reach + 1.5 - r.d) / (reach + 0.5), 0, 1));
      }
      return risk;
    }

    /* ---------- ボールを持っていない時の動き ---------- */
    attackTarget(p) {
      const tm = p.tm, c = p.cfg, s = c.s, T = this.teams[tm].team;
      const ball = this.view(tm, this.ball), me = this.view(tm, p);
      if (p.i === 0) return { x: clamp(c.x + (ball.x - 20) * 0.1 * (1 + s.advance), 3, 28), y: 34 + (ball.y - 34) * 0.15, sp: 0.6 };
      let x = c.x + (ball.x - 38) * 0.62 + s.advance * 3.6 - 4;
      const wide = (s.width - 2) * 0.13 + (T.width - 2) * 0.09;
      let y = 34 + (c.y - 34) * (1.08 + wide);
      if (Math.abs(c.y - 34) < 4 && s.width >= 3) y = 34 + (p.i % 2 ? -1 : 1) * (s.width - 2) * 8;
      if (T.overload && c.x > 30) y += T.overload * 9; // 片側に人を集める
      if (T.power && c.x < 32 && p.i % 2 === 0) x += 28; // DFを前線に上げる
      if (T.fluid && c.x > 33) { // 前の選手が入れ替わりながら動く
        const ph = (this.t + (this.half - 1) * HALF) / 3.5 + p.i * 2.1;
        y += Math.sin(ph) * 10; x += Math.cos(ph) * 5;
        p.stamina = Math.max(0.05, p.stamina - 0.00012);
      }
      // 自由に動く: ボールのある側へ寄る
      x += (ball.x - x) * s.roam * 0.07;
      y += (ball.y - y) * s.roam * 0.11;
      const line = this.offsideLine(tm);
      const carrier = this.ball.owner;
      let sp = 0.62 + (T.tempo - 2) * 0.04;
      const countering = this.t - this.turnover[tm] < 6 && T.counter >= 3;
      if (countering && s.advance >= 2) { x += T.counter * 3 + s.behind * 2; sp = 0.95; }
      // 裏抜け
      if (p.runT > 0) {
        p.runT -= DT;
        return { x: clamp(line + 9, 20, 101), y: y + (34 - y) * 0.35, sp: 1 };
      }
      if (s.behind > 0 && carrier && carrier.tm === tm && carrier !== p && me.x > line - 16 && me.x > ball.x - 5 && this.rnd() < s.behind * 0.0065 * (1 + Math.max(0, 80 - line) / 11)) p.runT = 2.4;
      // 顔を出す: パスが通る空きスペースを探す
      if (s.support > 0 && carrier && carrier.tm === tm && carrier !== p) {
        p.think -= DT;
        if (p.think <= 0) {
          p.think = 0.5 + this.rnd() * 0.4;
          let best = -1e9, bx = 0, by = 0;
          const rad = 3 + s.support * 2.4;
          for (let k = 0; k < 9; k++) {
            const a = k / 8 * Math.PI * 2, rr = k === 8 ? 0 : rad;
            const q = { x: clamp(x + Math.cos(a) * rr, 2, 103), y: clamp(y + Math.sin(a) * rr, 2, 66) };
            const w = this.view(tm, q);
            let near = 15;
            for (const o of this.team(1 - tm)) near = Math.min(near, dist(o, w));
            const dc = dist(w, carrier);
            const score = near * 0.5 - this.laneRisk(carrier, w, tm) * 8 - Math.abs(dc - (22 - s.support * 2.5)) * 0.15 * s.support;
            if (score > best) { best = score; bx = q.x - x; by = q.y - y; }
          }
          p.tx = bx; p.ty = by;
        }
        x += p.tx; y += p.ty;
        sp += s.support * 0.03;
      }
      // 味方と重ならない
      for (const q of this.team(tm)) {
        if (q === p) continue;
        const d = dist(p, q);
        if (d < 7) { const v = this.view(tm, q); x += (me.x - v.x) * 0.5; y += (me.y - v.y) * 0.5; }
      }
      x = Math.min(x, line - 0.5 + (s.behind >= 3.9 ? 0.8 : 0)); // オフサイドを避ける
      return { x: clamp(x, 8, 100), y: clamp(y, 2, 66), sp: clamp(sp, 0.45, 1) };
    }

    defendTarget(p, pressers) {
      const tm = p.tm, c = p.cfg, s = c.s, T = this.teams[tm].team;
      const ball = this.view(tm, this.ball);
      if (p.i === 0) {
        const out = s.press >= 2 ? 6 + T.line * 2 : 3;
        const free = !this.ball.owner && ball.x < 8 + s.press * 5 && Math.abs(ball.y - 34) < 18;
        if (free) return { x: ball.x, y: ball.y, sp: 1 };
        return { x: clamp(out * clamp(ball.x / 60, 0.2, 1), 1.5, 22), y: 34 + clamp((ball.y - 34) * 0.22, -3.2, 3.2), sp: 0.8 };
      }
      if (pressers.has(p)) { p.stamina = Math.max(0.05, p.stamina - (T.press + s.press) * 0.000085); return { x: ball.x - 0.5, y: ball.y + (T.funnel ? (ball.y > 34 ? -1.6 : 1.6) : 0), sp: 0.94 }; }
      if (c.mark >= 0) {
        const o = this.view(tm, this.players[(1 - tm) * 11 + c.mark]);
        return { x: clamp(o.x - 1.4, 3, 100), y: o.y + (ball.y - o.y) * 0.08, sp: 0.95 };
      }
      // ブロックを作る。戻りが弱い選手は前に残る
      const lineX = clamp(17.5 + T.line * 4.8 + (ball.x - 52) * 0.5, 10, 58);
      const stretch = 1.0 - T.compact * 0.09;
      let x = lineX + (c.x - 20) * stretch * 0.72;
      const stay = (4 - s.back) / 4;
      x += (Math.max(c.x - 8, x) - x) * stay;
      if (T.trap && c.x < 32 && ball.x > x + 6) x += 3;
      else if (c.x < 32 && ball.x < x + 3) x = Math.max(6, ball.x - (4.5 - T.line)); // DFは裏を取られないよう下がる。高いラインほど反応がぎりぎり // DFは裏を取られない
      let y = 34 + (c.y - 34) * (1.0 - T.compact * 0.11) + (ball.y - 34) * (0.22 + T.compact * 0.05 + (T.funnel ? 0.2 : 0));
      let sp = 0.6 + s.back * 0.07;
      // 近くの相手を捕まえる
      let near = null, nd = 11;
      for (const o of this.team(1 - tm)) {
        const v = this.view(tm, o), d = Math.hypot(v.x - x, v.y - y);
        if (d < nd) { nd = d; near = v; }
      }
      if (near && s.back >= 2) { x += (near.x - 1.5 - x) * 0.45; y += (near.y - y) * 0.5; }
      return { x: clamp(x, 3, 95), y: clamp(y, 2, 66), sp };
    }

    move(p, tx, ty, sp) {
      const dx = tx - p.x, dy = ty - p.y, d = Math.hypot(dx, dy);
      const tired = 0.62 + 0.38 * clamp(p.stamina * 1.5, 0, 1);
      const v = 7.6 * clamp(sp, 0, 1) * tired * (p.cool > 0 ? 0.35 : 1) * (1 + 0.16 * skill(p, 'speed'));
      // 目的地が近いほどゆっくり。急には加速も方向転換もできない
      const want = Math.min(v, d * (sp >= 0.9 ? 5 : 1.7));
      const wx = d > 0.01 ? dx / d * want : 0, wy = d > 0.01 ? dy / d * want : 0;
      const ax = wx - p.vx, ay = wy - p.vy, a = Math.hypot(ax, ay), max = (want < Math.hypot(p.vx, p.vy) ? 14 : 9) * DT;
      const k = a > max ? max / a : 1;
      p.vx += ax * k; p.vy += ay * k;
      p.x = clamp(p.x + p.vx * DT, 0, L); p.y = clamp(p.y + p.vy * DT, 0, W);
      const step = Math.hypot(p.vx, p.vy) * DT;
      // 速く走るほど疲れる
      const effort = step / (7.6 * DT * (1 + 0.16 * skill(p, 'speed'))); // 足が速くても疲れ方は同じ
      p.stamina = clamp(p.stamina - (effort > 0.6 ? (effort - 0.6) * 0.0053 * (1 - 0.6 * skill(p, 'stamina')) : -0.00012) * (p.i === 0 ? 0.2 : 1), 0.05, 1);
    }

    /* ---------- ボールを持った時の判断 ---------- */
    pressureOn(p) { const n = this.nearestOpp(p).d; return clamp((4.5 - n) / 3.5, 0, 1); }

    decide(p) {
      const tm = p.tm, s = p.cfg.s, T = this.teams[tm].team;
      const me = this.view(tm, p);
      const goal = { x: L, y: 34 };
      const dg = dist(me, goal);
      const press = this.pressureOn(p);
      const countering = this.t - this.turnover[tm] < 6 && T.counter >= 3;
      const options = [];
      // 保持が長いほど、前へ仕掛けたくなる
      const impatience = clamp((this.t - this.turnover[tm] - 8) / 20, 0, 1);

      // シュート
      const range = 14 + s.shoot * 3.6;
      if (p.i !== 0 && dg < range && Math.abs(me.y - 34) < 8 + (L - me.x) * 0.95) {
        const blocked = this.laneRisk(p, this.view(tm, goal), tm);
        const v = (range - dg) / range * 3.4 + 0.5 + s.shoot * 0.35 - blocked * 1.1 + (dg < 12 ? 2 : 0);
        options.push({ v, act: () => this.shoot(p, false) });
      }
      // クロス
      const wideArea = Math.abs(me.y - 34) > 17 && me.x > 76;
      if (wideArea && s.cross > 0) {
        const inBox = this.team(tm).filter(q => q !== p && (() => { const v = this.view(tm, q); return v.x > 86 && Math.abs(v.y - 34) < 15; })());
        if (inBox.length) options.push({ v: s.cross * 0.55 + inBox.length * 0.45, act: () => this.cross(p, inBox) });
      }
      // パス
      const line = this.offsideLine(tm);
      for (const q of this.team(tm)) {
        if (q === p) continue;
        const v = this.view(tm, q);
        const through = q.runT > 0 && v.x > me.x - 3;
        const aim = through ? { x: clamp(v.x + clamp((100 - line) * 0.42, 8, 21), 0, 100), y: v.y + (34 - v.y) * 0.15 } : v;
        const w = this.view(tm, aim);
        const len = dist(p, w);
        if (len < 4 || len > 58) continue;
        const offside = v.x > line + 0.3 && this.setPiece !== 'throw';
        if (offside && this.rnd() > 0.04) continue;
        const risk = this.laneRisk(p, w, tm);
        let space = 12;
        for (const o of this.team(1 - tm)) space = Math.min(space, dist(o, w));
        const gain = aim.x - me.x;
        const wantLen = 9 + s.long * 7 + (T.tempo - 2) * 1.5;
        let val = 1.1
          + gain * (0.018 + s.risk * 0.012 + (countering ? 0.05 : 0) + impatience * 0.035)
          + space * 0.12
          - risk * (4.0 - s.risk * 0.7)
          - Math.abs(len - wantLen) * 0.035
          - Math.max(0, len - 25) * 0.025;
        if (through) val += s.risk * 0.32 + (space > 5 ? 0.6 : 0) + Math.max(0, 82 - line) * 0.06;
        if (aim.x > 84 && Math.abs(aim.y - 34) < 16) val += 0.9;
        if (q.i === 0) val -= 1.4;
        if (T.build === 1 && me.x < 40) val += len < 20 ? 0.8 : -0.7; // 後ろからつなぐ
        if (T.build === 2 && me.x < 40) val += v.x > 55 ? 1.6 : -0.3; // 前線へ蹴る
        if (T.overload && (aim.y - 34) * T.overload > 8) val += 0.55;
        if (T.power && aim.x > 78) val += 1.0;
        if (T.waste) val += -Math.max(0, gain) * 0.04 - risk * 1.5;
        options.push({ v: val, act: () => this.pass(p, q, w, through, offside) });
      }
      // ドリブル
      const ahead = { x: Math.min(me.x + 8, 104), y: me.y + (34 - me.y) * (me.x > 78 ? 0.35 : 0) };
      let crowd = 0;
      for (const o of this.team(1 - tm)) { const v = this.view(tm, o); if (Math.hypot(v.x - ahead.x, v.y - ahead.y) < 7) crowd++; }
      if (p.i !== 0) options.push({ v: 0.2 + s.dribble * 0.58 - crowd * 0.75 - (me.x < 35 ? 0.9 : 0) - Math.max(0, p.hold - 1.5 - s.dribble * 0.7) * 0.8, act: () => { p.think = 0.45; } });
      // 追い込まれた自陣ではクリア
      if (me.x < 30 && press > 0.6 && T.build !== 1) options.push({ v: 1.1 + (2 - Math.min(2, s.risk)) * 0.5, act: () => this.clear(p) });

      let best = null, bv = -1e9;
      for (const o of options) { const v = o.v + this.rnd() * 1.0; if (v > bv) { bv = v; best = o; } }
      if (best) best.act(); else p.think = 0.3;
    }

    fly(from, to, speed, data) {
      this.ball.owner = null;
      this.ball.flight = Object.assign({ fx: from.x, fy: from.y, tx: to.x, ty: to.y, t: 0, dur: Math.max(0.15, dist(from, to) / speed), from: from, tried: new Set() }, data);
      from.cool = 0.25; from.kick = 0.35;
      this.setPiece = null;
    }
    pass(p, q, aim, through, offside) {
      const len = dist(p, aim);
      const dt = 1 - p.tm;
      if (this.teams[dt].team.trap && through && !offside && this.view(p.tm, q).x > this.offsideLine(p.tm) - 2) {
        // 持ち手に寄せていれば成功しやすい。失敗すると守備陣が置き去りになる
        if (this.rnd() < (this.pressureOn(p) > 0.2 ? 0.3 : 0.12)) offside = true;
        else for (const d of this.team(dt)) if (d.i && d.cfg.x < 32) d.cool = Math.max(d.cool, 0.9);
      }
      const err = (0.03 + len * 0.0015 + this.pressureOn(p) * 0.07) * len * (1 - 0.7 * skill(p, 'pass'));
      const to = { x: aim.x + (this.rnd() - 0.5) * err * 2, y: aim.y + (this.rnd() - 0.5) * err * 2 };
      this.stats[p.tm].passes++; p.passes++;
      this.fly(p, to, len > 28 ? 22 : 18, { kind: 'pass', to: q, lofted: len > 28, through, offside });
    }
    cross(p, inBox) {
      const q = inBox[Math.floor(this.rnd() * inBox.length)];
      const to = { x: q.x + (this.rnd() - 0.5) * 6, y: q.y + (this.rnd() - 0.5) * 6 };
      this.stats[p.tm].passes++; p.passes++;
      this.fly(p, to, 20, { kind: 'cross', to: q, lofted: true });
    }
    clear(p) {
      const v = this.view(p.tm, p);
      const to = this.view(p.tm, { x: v.x + 30 + this.rnd() * 18, y: this.rnd() * W });
      this.fly(p, to, 23, { kind: 'clear', lofted: true });
    }
    shoot(p, header) {
      const tm = p.tm, me = this.view(tm, p);
      const dg = Math.hypot(L - me.x, 34 - me.y);
      const angle = Math.abs(me.y - 34) / (L - me.x + 4);
      const press = this.pressureOn(p);
      const onP = clamp(0.8 - dg * 0.016 - press * 0.22 - angle * 0.09 - (header ? 0.2 : 0) + 0.09 * skill(p, 'shoot'), 0.08, 0.88);
      const gk = this.team(1 - tm)[0];
      const onTarget = this.rnd() < onP;
      const gy = onTarget ? 34 + (this.rnd() - 0.5) * 6.6 : 34 + (this.rnd() < 0.5 ? -1 : 1) * (4.2 + this.rnd() * 6);
      const target = this.view(tm, { x: L, y: gy });
      this.stats[tm].shots++; p.shots++;
      if (onTarget) this.stats[tm].onTarget++;
      let goal = false;
      if (onTarget) {
        const off = segDist(gk, p, target).d; // GKがコースから外れているほど入る
        // 周りに守備が多いほど決まりにくい。独走なら決まりやすい
        const near = this.team(1 - tm).filter(o => o.i !== 0 && dist(o, p) < 6).length;
        const ability = (1 + 0.32 * skill(p, 'shoot')) * (1 - 0.3 * skill(gk, 'defense'));
        const pg = clamp(ability * (0.45 - dg * 0.013 + off * 0.1 - press * 0.08 - (header ? 0.08 : 0)) * (near === 0 ? 1.3 : 1 - Math.min(3, near - 1) * 0.2), 0.04, 0.9);
        goal = this.rnd() < pg;
      }
      this.log(tm, this.who(p) + (header ? 'のヘディング!' : 'がシュート!'), 'shot');
      this.fly(p, target, header ? 20 : 27, { kind: 'shot', onTarget, goal });
    }

    stepFlight() {
      const b = this.ball, f = b.flight;
      f.t += DT;
      const k = clamp(f.t / f.dur, 0, 1);
      b.x = f.fx + (f.tx - f.fx) * k; b.y = f.fy + (f.ty - f.fy) * k;
      const from = f.from, tm = from.tm;
      // 途中で相手が触る(浮き球は出だしと落ち際だけ)
      const reachable = !f.lofted || k < 0.12 || k > 0.82;
      if (reachable && k < 0.97) {
        for (const o of this.team(1 - tm)) {
          if (f.tried.has(o) || o.cool > 0 || dist(o, b) > (f.kind === 'shot' ? 0.9 : 1.9)) continue;
          if (f.kind === 'shot' && o.i === 0) continue;
          f.tried.add(o);
          if (this.rnd() < (f.kind === 'shot' ? 0.4 : 0.74 + 0.18 * skill(o, 'defense'))) {
            if (f.kind === 'shot') {
              if (this.rnd() < 0.4) return this.corner(tm);
              b.flight = null; b.lastTm = 1 - tm; return this.give(o);
            }
            return this.give(o);
          }
        }
      }
      if (k < 1) return;
      b.flight = null;
      if (f.kind === 'shot') {
        const gk = this.team(1 - tm)[0];
        if (f.goal) {
          this.score[tm]++; from.goals++;
          this.log(tm, 'ゴール! ' + this.who(from), 'goal');
          this.kickoff(1 - tm); this.pause = 2.5;
        } else if (f.onTarget) {
          this.log(1 - tm, this.who(gk) + 'がセーブ');
          if (this.rnd() < 0.3) this.corner(tm); else { b.lastTm = 1 - tm; gk.x = this.view(1 - tm, { x: 4, y: 34 }).x; this.restart(1 - tm, { x: gk.x, y: 34 }, 'goalkick'); }
        } else this.restart(1 - tm, this.view(1 - tm, { x: 6, y: 34 }), 'goalkick');
        return;
      }
      if (f.offside && f.to) {
        this.stats[tm].offsides++;
        this.log(tm, this.who(f.to) + 'がオフサイド');
        return this.restart(1 - tm, { x: f.to.x, y: f.to.y }, 'free');
      }
      if (b.x < 0 || b.x > L || b.y < 0 || b.y > W) {
        const spot = { x: clamp(b.x, 0.5, L - 0.5), y: clamp(b.y, 0.5, W - 0.5) };
        if (b.y < 0 || b.y > W) return this.restart(1 - tm, spot, 'throw');
        const v = this.view(tm, b);
        if (v.x > L) return this.restart(1 - tm, this.view(1 - tm, { x: 6, y: 34 }), 'goalkick');
        return this.corner(1 - tm);
      }
      // 落下点の競り合い
      const near = this.players.map(p => ({ p, d: dist(p, b) - (p === f.to ? 0.9 : 0) - (p.i === 0 ? 0.6 : 0) })).filter(o => o.p !== from).sort((a, c) => a.d - c.d)[0];
      if (near.d < 2.6) {
        const p = near.p;
        if (p.tm === tm) { this.stats[tm].passOk++; from.passOk++; }
        if (f.kind === 'cross' && p.tm === tm) { b.lastTm = tm; return this.shoot(p, true); }
        return this.give(p);
      }
      b.lastTm = tm; b.owner = null; // こぼれ球
    }
    corner(tm) {
      this.stats[tm].corners++;
      const spot = this.view(tm, { x: L - 0.5, y: this.rnd() < 0.5 ? 0.5 : W - 0.5 });
      // 攻撃参加の高い選手がエリアに入る
      const up = this.team(tm).slice(1).sort((a, b) => b.cfg.s.advance - a.cfg.s.advance).slice(0, 5);
      const down = this.team(1 - tm).slice(1).sort((a, b) => b.cfg.s.back - a.cfg.s.back).slice(0, 7);
      up.concat(down).forEach(p => { const v = this.view(tm, { x: 89 + this.rnd() * 11, y: 24 + this.rnd() * 20 }); p.x = v.x; p.y = v.y; });
      this.restart(tm, spot, 'corner');
    }

    tackles() {
      const c = this.ball.owner;
      if (!c || this.pause > 0 || c.i === 0 && this.view(c.tm, c).x < 17) return;
      const around = this.team(1 - c.tm).filter(o => dist(o, c) < 1.95 && o.cool <= 0);
      for (const o of around) {
        const s = o.cfg.s;
        const helpers = this.team(1 - c.tm).filter(q => q !== o && dist(q, c) < 4).length;
        const D = this.teams[o.tm].team;
        const trapSide = D.funnel ? (Math.abs(c.y - 34) > 17 ? 0.11 : -0.05) : 0;
        const win = 0.27 + s.tackle * 0.035 + helpers * 0.14 - c.cfg.s.dribble * 0.025 + trapSide + 0.18 * (skill(o, 'defense') - skill(c, 'dribble'));
        const foul = 0.025 + s.tackle * s.tackle * 0.009;
        const r = this.rnd();
        o.cool = 0.9;
        if (r < foul) {
          this.stats[o.tm].fouls++;
          this.log(o.tm, this.who(o) + 'のファウル');
          const v = this.view(c.tm, c);
          if (v.x > L - 16.5 && Math.abs(v.y - 34) < 20) {
            this.log(c.tm, 'PK獲得!', 'shot');
            const spot = this.view(c.tm, { x: L - 11, y: 34 });
            c.x = spot.x; c.y = spot.y;
            this.stats[c.tm].shots++; this.stats[c.tm].onTarget++; c.shots++;
            const goal = this.rnd() < 0.74;
            return this.fly(c, this.view(c.tm, { x: L, y: 31.5 + this.rnd() * 5 }), 27, { kind: 'shot', onTarget: true, goal, lofted: true });
          }
          return this.restart(c.tm, { x: c.x, y: c.y }, 'free');
        }
        if (r < foul + win) {
          this.stats[o.tm].tackles++;
          c.cool = 0.9;
          return this.give(o);
        }
        // かわされた
        o.cool = 1.3;
      }
    }

    collide() {
      const R = 1.5, a = this.players;
      for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
        const p = a[i], q = a[j], dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
        if (d >= R) continue;
        const push = (R - d) * 0.35, nx = d > 0.01 ? dx / d : 0, ny = d > 0.01 ? dy / d : 1;
        p.x = clamp(p.x - nx * push, 0, L); p.y = clamp(p.y - ny * push, 0, W);
        q.x = clamp(q.x + nx * push, 0, L); q.y = clamp(q.y + ny * push, 0, W);
      }
    }

    step() {
      if (this.over || this.halfTime) return;
      const b = this.ball;
      for (const p of this.players) { if (p.cool > 0) p.cool -= DT; if (p.kick > 0) p.kick -= DT; }
      if (this.pause > 0) { this.pause -= DT; if (b.owner) { b.x = b.owner.x; b.y = b.owner.y; } return; }
      this.t += DT;
      const poss = b.owner ? b.owner.tm : b.lastTm;
      this.stats[poss].poss += DT;

      // 誰がボールに寄せるか
      const pressers = new Set();
      for (let tm = 0; tm < 2; tm++) {
        if (tm === poss && b.owner) continue;
        const T = this.teams[tm].team;
        const list = this.team(tm).slice(1).map(p => ({ p, d: dist(p, b) })).sort((a, c) => a.d - c.d);
        const ballX = this.view(tm, b).x;
        const justLost = this.t - this.turnover[1 - tm] < (T.gegen ? 5 : 4) && (T.counter <= 1 || !!T.gegen); // 即時奪回
        let n = 0;
        for (const { p, d } of list) {
          const s = p.cfg.s;
          const range = 2 + s.press * 3.6 + (T.press - 2) * 3 + (justLost ? (T.gegen ? 12 : 8) : 0);
          if (d < range && ballX < 35 + (T.press + s.press) * 9.5 && p.cfg.mark < 0) { pressers.add(p); n++; }
          if (n >= 1 + (T.press >= 3 ? 1 : 0) + (T.press >= 4 ? 1 : 0) + (justLost && T.gegen ? 1 : 0)) break;
        }
        if (justLost && T.gegen) for (const q of pressers) if (q.tm === tm) q.stamina = Math.max(0.05, q.stamina - 0.0006);
        {
        }
        if (n === 0 && list.length) { // 最低1人は寄せる
          const first = list.find(o => o.p.cfg.mark < 0 && (o.p.cfg.x > 30 || ballX < 50 + T.line * 7));
          if (first && (first.d < 26 || ballX < 30)) pressers.add(first.p);
        }
      }
      // こぼれ球は両チームの一番近い選手が追う
      const chasers = new Set();
      if (!b.owner) {
        for (let tm = 0; tm < 2; tm++) chasers.add(this.team(tm).slice().sort((a, c) => dist(a, b) - dist(c, b))[0]);
        if (b.flight && b.flight.to) chasers.add(b.flight.to);
      }

      for (const p of this.players) {
        if (b.owner === p) {
          p.hold += DT;
          const me = this.view(p.tm, p), s = p.cfg.s;
          let ty = me.y + (34 - me.y) * (me.x > 76 ? 0.5 : s.width <= 1 ? 0.2 : 0);
          if (s.cross >= 3 && Math.abs(me.y - 34) > 14) ty = me.y;
          const n = this.nearestOpp(p);
          if (n.d < 5) { const o = this.view(p.tm, n.o); ty += (me.y >= o.y ? 1 : -1) * 5; }
          const keeper = p.i === 0;
          const to = this.view(p.tm, { x: keeper ? me.x : Math.min(me.x + 6, s.cross >= 3 ? 97 : 101), y: clamp(ty, 2, 66) });
          this.move(p, to.x, to.y, keeper ? 0.2 : 0.4 + s.dribble * 0.1);
          continue;
        }
        let tgt;
        if (chasers.has(p)) {
          const f = b.flight;
          const to = f && f.to === p ? { x: f.tx, y: f.ty } : b;
          // 裏へのパスは走り出した受け手が有利(高いラインの弱点)
          this.move(p, to.x, to.y, f && f.through ? (f.to === p ? 1 : 0.84) : 0.95);
          continue;
        }
        tgt = p.tm === poss ? this.attackTarget(p) : this.defendTarget(p, pressers);
        const w = this.view(p.tm, tgt);
        this.move(p, w.x, w.y, tgt.sp);
      }

      this.collide();

      if (b.owner) {
        const c = b.owner;
        b.x = c.x; b.y = c.y;
        c.think -= DT;
        this.tackles();
        if (b.owner === c) {
          if (this.setPiece === 'corner' && c.think <= 0) {
            const box = this.team(c.tm).filter(q => q !== c && this.view(c.tm, q).x > 85);
            if (box.length) this.cross(c, box); else this.decide(c);
          } else if (c.think <= 0) {
            const T = this.teams[c.tm].team;
            this.decide(c);
            if (b.owner === c) c.think = Math.max(c.think, 0.3);
            else c.think = 0;
            if (b.owner === c) c.think *= (1.2 - T.tempo * 0.1) * (T.waste ? 2.2 : 1);
          }
        }
      } else if (b.flight) this.stepFlight();
      else {
        const p = this.players.find(q => q.cool <= 0 && dist(q, b) < 1.4);
        if (p) this.give(p);
      }

      // 動きの記録(攻撃方向を右にそろえる)
      if (Math.floor(this.t * 10) % 10 === 0) for (const p of this.players) {
        const v = this.view(p.tm, p);
        p.heat[clamp(Math.floor(v.y / W * 14), 0, 13) * 21 + clamp(Math.floor(v.x / L * 21), 0, 20)]++;
      }

      if (this.t >= HALF && !(b.flight && b.flight.kind === 'shot')) {
        if (this.half === 1) { this.halfTime = true; this.log(-1, '前半終了'); }
        else { this.over = true; this.log(-1, '試合終了'); }
      }
    }
    secondHalf() {
      this.halfTime = false; this.half = 2; this.t = 0; this.turnover = [-99, -99];
      for (const p of this.players) p.stamina = Math.min(1, p.stamina + 0.15);
      this.kickoff(1);
    }
    runAll() { while (!this.over) { if (this.halfTime) this.secondHalf(); this.step(); } return this; }
  }

  G.Soccer = { L, W, HALF, DT, STYLES, FORMATIONS, TEAM_DEFAULT, OPPONENTS, KEYS, makeSquad, Match, ABILITIES, evenAbility, autoAbility };
})(typeof window !== 'undefined' ? window : globalThis);
