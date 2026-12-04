/* コーチの分析:試合中の出来事を数えて、ハーフタイムと試合後に指摘する。app.js の後に読み込む */
'use strict';
(function () {
  const M = S.Match.prototype;
  const LANE = ['左サイド', '中央', '右サイド'];
  const blank = () => ({ attack: [0, 0, 0], concede: [0, 0, 0], got: new Array(11).fill(0), lost: new Array(11).fill(0) });
  // 自分のチームから見た左・中央・右
  const lane = y => y < 23 ? 0 : y > 45 ? 2 : 1;

  /* ---------- 記録 ---------- */
  const baseStep = M.step;
  M.step = function () {
    baseStep.call(this);
    const o = this.ball.owner;
    if (!o) return;
    if (!this.an) this.an = { half: [blank(), blank()], last: null, entered: false, start: null };
    const a = this.an, h = a.half[this.half - 1], last = a.last;
    if (last !== o) {
      if (o.tm === 0) h.got[o.i]++;
      if (last && last.tm !== o.tm) {
        a.entered = false;
        if (last.tm === 0 && this.view(0, last).x < 55) h.lost[last.i]++; // 自陣寄りで失った
      }
      a.last = o;
    }
    // 相手ゴール前の3分の1に入った回数
    if (!a.entered && this.view(o.tm, o).x > 72) {
      a.entered = true;
      (o.tm === 0 ? h.attack : h.concede)[lane(this.view(0, o).y)]++;
    }
  };
  const baseSecond = M.secondHalf;
  M.secondHalf = function () {
    if (this.an) { this.an.start = JSON.parse(JSON.stringify({ stats: this.stats, score: this.score })); this.an.last = null; this.an.entered = false; }
    baseSecond.call(this);
  };

  /* ---------- 指摘 ---------- */
  const clamp4 = v => Math.max(0, Math.min(4, v));
  const bump = (list, key, d) => list.forEach(i => data.squad[i].s[key] = clamp4(data.squad[i].s[key] + d));
  const sum = a => a.reduce((x, y) => x + y, 0);
  const nm = i => data.squad[i].name;
  const field = () => data.squad.map((p, i) => i).slice(1);
  // そのサイドにいる選手を、後ろから順に
  const onSide = side => field().filter(i => side === 0 ? data.squad[i].y < 27 : side === 2 ? data.squad[i].y > 41 : data.squad[i].y >= 27 && data.squad[i].y <= 41).sort((a, b) => data.squad[a].x - data.squad[b].x);
  const forwards = () => field().sort((a, b) => data.squad[b].x - data.squad[a].x).slice(0, 3);

  function advise(m, h, st) {
    const list = [], me = st[0], op = st[1], T = oppSetup.team;
    const add = (weight, problem, plan, apply) => list.push({ weight, problem, plan, apply });
    const total = sum(h.concede), worst = h.concede.indexOf(Math.max(...h.concede));
    if (total >= 4 && h.concede[worst] / total >= 0.42) {
      const who = onSide(worst).slice(0, 2);
      if (who.length) add(h.concede[worst] / total * 10, `${LANE[worst]}を攻め込まれています(ゴール前まで${total}回中${h.concede[worst]}回)。`,
        `${who.map(nm).join('と')}の戻りを増やし、攻撃参加を抑える。`, () => { bump(who, 'back', 1); bump(who, 'advance', -1); });
    }
    const got = forwards().map(i => ({ i, n: h.got[i] })).sort((a, b) => a.n - b.n)[0];
    const avg = sum(h.got) / 11;
    if (got && avg > 3 && got.n < avg * 0.5) add(6, `${nm(got.i)}が孤立しています(ボールに触ったのは${got.n}回。チーム平均${Math.round(avg)}回)。`,
      `${nm(got.i)}がもっとパスをもらいに動く。`, () => bump([got.i], 'support', 2));
    if (me.offsides >= 3) add(7, `オフサイドが${me.offsides}回。飛び出しが早すぎます。`, '前線の裏への飛び出しを抑える。', () => bump(forwards(), 'behind', -1));
    else if (T.line >= 3 && me.shots <= op.shots) add(5, '相手の守備ラインが高く、裏にスペースがあります。', '前線に裏を狙わせ、縦パスを増やす。', () => { bump(forwards(), 'behind', 1); bump(field().filter(i => data.squad[i].x > 30 && data.squad[i].x < 60), 'risk', 1); });
    const loser = field().sort((a, b) => h.lost[b] - h.lost[a])[0];
    if (h.lost[loser] >= 4) add(3 + h.lost[loser] * 0.5, `${nm(loser)}が低い位置で${h.lost[loser]}回ボールを失っています。`, `${nm(loser)}は安全につなぎ、ドリブルを控える。`, () => { bump([loser], 'risk', -1); bump([loser], 'dribble', -1); });
    const tired = field().filter(i => m.players[i].stamina < (m.half === 1 ? 0.3 : 0.15));
    if (tired.length >= 3) add(4 + tired.length * 0.4, `${tired.slice(0, 3).map(nm).join('、')}など${tired.length}人の体力が落ちています。`, '疲れた選手のプレスを弱める。', () => bump(tired, 'press', -1));
    if (me.shots >= 6 && me.onTarget / me.shots < 0.3) add(4, `シュート${me.shots}本のうち枠内は${me.onTarget}本。遠くから打ちすぎです。`, '遠めのシュートを控える。', () => bump(field(), 'shoot', -1));
    if (me.shots + 4 <= op.shots) add(5.5, `シュート数で大きく負けています(${me.shots}対${op.shots})。`, '中盤の攻撃参加を増やす。', () => bump(field().filter(i => data.squad[i].x > 30 && data.squad[i].x < 60), 'advance', 1));
    if (me.passes > 30 && me.passOk / me.passes < 0.78) add(4.5, `パス成功率が${Math.round(me.passOk / me.passes * 100)}%と低めです。`, '全員のパスを少し短くする。', () => bump(field(), 'long', -1));
    return list.sort((a, b) => b.weight - a.weight).slice(0, 3);
  }
  function praise(h, st) {
    const total = sum(h.attack), best = h.attack.indexOf(Math.max(...h.attack));
    if (total >= 4 && h.attack[best] / total >= 0.42) return `良い点:${LANE[best]}の攻撃が効いています(${total}回中${h.attack[best]}回)。`;
    if (st[0].tackles > st[1].tackles + 3) return `良い点:ボールの奪い合いで勝っています(${st[0].tackles}対${st[1].tackles})。`;
    return '';
  }

  // 前半と後半を比べて、手を打った効果を見せる
  function compare(m) {
    const a = m.an, s0 = a.start;
    const second = [0, 1].map(t => { const o = {}; for (const k in m.stats[t]) o[k] = m.stats[t][k] - s0.stats[t][k]; return o; });
    const poss = s => Math.round(s[0].poss / (s[0].poss + s[1].poss || 1) * 100) + '%';
    const rows = [
      ['得点 - 失点', `${s0.score[0]} - ${s0.score[1]}`, `${m.score[0] - s0.score[0]} - ${m.score[1] - s0.score[1]}`],
      ['保持率', poss(s0.stats), poss(second)],
      ['シュート', s0.stats[0].shots, second[0].shots],
      ['打たれたシュート', s0.stats[1].shots, second[1].shots],
      ...LANE.map((n, i) => [`${n}を攻め込まれた`, a.half[0].concede[i], a.half[1].concede[i]]),
    ];
    return '<h3>前半と後半の比較(あなたのチーム)</h3><table><tr><th></th><th>前半</th><th>後半</th></tr>' + rows.map(r => `<tr><th>${r[0]}</th><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('') + '</table>';
  }

  /* ---------- 画面 ---------- */
  let advice = [];
  const baseOverlay = overlay;
  overlay = function () {
    baseOverlay();
    const o = $('#overlay');
    if (o.style.display === 'none' || !match || !match.an) return;
    const card = o.querySelector('.card'), buttons = card.querySelector('.row.center');
    const box = document.createElement('div');
    box.className = 'coachBox';
    if (match.halfTime) {
      const h = match.an.half[0];
      advice = advise(match, h, match.stats);
      box.innerHTML = '<h3>📋 コーチの分析</h3>' +
        (advice.length ? advice.map((a, i) => `<div class="advice"><div>${esc(a.problem)}</div><div class="note">提案:${esc(a.plan)}</div><button data-advice="${i}">この手を打つ</button></div>`).join('') : '<div class="note">大きな問題は見当たりません。この調子で。</div>') +
        `<div class="note">${esc(praise(h, match.stats))}</div>`;
    } else if (match.an.start) box.innerHTML = compare(match);
    card.insertBefore(box, buttons);
  };
  $('#overlay').addEventListener('click', e => {
    const t = e.target.closest('[data-advice]');
    if (!t || t.disabled) return;
    advice[+t.dataset.advice].apply();
    t.disabled = true; t.textContent = '✓ 指示しました';
    save(); renderPanel();
  });
})();
