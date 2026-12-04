/* ホーム画面の音楽(自作)と、試合の実況。app.js の後に読み込む */
'use strict';
(function () {
  if (data.music === undefined) data.music = true;

  /* ---------- ホームの音楽 ---------- */
  let actx = null, master = null, timer = null, next = 0, beat = 0;
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  // 8小節: [低音, 和音, 旋律(1小節=8分音符8個、0は休み)]
  const BARS = [
    [48, [60, 64, 67], [72, 0, 76, 0, 79, 0, 76, 77]],
    [43, [59, 62, 67], [79, 0, 0, 74, 0, 0, 71, 74]],
    [45, [60, 64, 69], [76, 0, 72, 0, 81, 0, 79, 76]],
    [41, [60, 65, 69], [77, 0, 0, 0, 72, 74, 76, 77]],
    [48, [60, 64, 67], [79, 0, 79, 0, 84, 0, 83, 79]],
    [52, [59, 64, 67], [83, 0, 0, 79, 0, 0, 76, 79]],
    [41, [60, 65, 69], [81, 0, 79, 77, 0, 76, 74, 0]],
    [43, [62, 67, 71], [74, 0, 76, 0, 79, 0, 0, 0]],
  ];
  const STEP = 60 / 112 / 2;
  function tone(note, at, len, type, vol) {
    const o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.value = hz(note);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(vol, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g); g.connect(master); o.start(at); o.stop(at + len + 0.05);
  }
  function drum(at, from, vol, len) {
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(40, at + len);
    g.gain.setValueAtTime(vol, at); g.gain.exponentialRampToValueAtTime(0.001, at + len);
    o.connect(g); g.connect(master); o.start(at); o.stop(at + len);
  }
  function schedule() {
    while (next < actx.currentTime + 0.3) {
      const bar = BARS[Math.floor(beat / 8) % BARS.length], i = beat % 8;
      if (i === 0) bar[1].forEach(n => tone(n, next, STEP * 8, 'sine', 0.05));
      if (i === 0 || i === 3 || i === 4) tone(bar[0], next, STEP * 1.8, 'triangle', 0.16);
      if (i % 4 === 0) drum(next, 130, 0.22, 0.16);
      if (i % 4 === 2) drum(next, 260, 0.08, 0.09);
      if (bar[2][i]) tone(bar[2][i], next, STEP * 2.4, 'triangle', 0.09);
      next += STEP; beat++;
    }
  }
  function startMusic() {
    if (timer || !data.music || screen !== 'home') return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      actx.resume();
      master = actx.createGain(); master.gain.value = 0.7; master.connect(actx.destination);
      next = actx.currentTime + 0.1; beat = 0;
      timer = setInterval(schedule, 80);
    } catch (e) {}
  }
  function stopMusic() {
    if (!timer) return;
    clearInterval(timer); timer = null;
    master.disconnect();
  }

  const musicBtn = $('#musicBtn');
  const musicLabel = () => musicBtn.textContent = data.music ? '🔊 音楽あり' : '🔇 音楽なし';
  musicBtn.onclick = () => { data.music = !data.music; save(); musicLabel(); data.music ? startMusic() : stopMusic(); };
  musicLabel();
  // ブラウザは最初の操作まで音を出せないので、画面が押されたら鳴らし始める
  document.addEventListener('pointerdown', () => setTimeout(startMusic, 0));
  document.addEventListener('keydown', () => setTimeout(startMusic, 0));

  /* ---------- 実況 ---------- */
  const bar = $('#commentary');
  const pick = a => a[Math.floor(Math.random() * a.length)];
  let seen = 0, current = null, quietSince = 0, lastOwner = null;
  function say(text, important) {
    bar.textContent = '🎙 ' + text;
    bar.className = important ? 'hot' : '';
    quietSince = Date.now();
  }
  function teamName(tm) { return tm === 0 ? data.club.name : S.OPPONENTS[data.opp].name; }
  function lineFor(e) {
    const t = e.text, team = teamName(e.tm), score = `${match.score[0]}対${match.score[1]}`;
    let m;
    if ((m = t.match(/^ゴール! (.+)/))) return [pick([`ゴーール! 決めたのは${m[1]}! ${score}!`, `入ったー! ${m[1]}のゴール! ${team}、やりました! ${score}!`, `${m[1]}だ! ネットが揺れた! ${score}!`]), true];
    if ((m = t.match(/^(.+)がシュート/))) return [pick([`${m[1]}、打った!`, `シュート! ${m[1]}!`, `${m[1]}が狙う!`]), true];
    if ((m = t.match(/^(.+)のヘディング/))) return [pick([`${m[1]}、頭で合わせた!`, `ヘディングシュート、${m[1]}!`]), true];
    if ((m = t.match(/^(.+)がセーブ/))) return [pick([`止めた! ${m[1]}、ナイスセーブ!`, `${m[1]}が立ちはだかる!`]), true];
    if ((m = t.match(/^(.+)がオフサイド/))) return [pick([`${m[1]}はオフサイド。`, `旗が上がった。${m[1]}、飛び出すのが早かった。`]), false];
    if ((m = t.match(/^(.+)のファウル/))) return [pick([`${m[1]}のファウルです。`, `笛が鳴った。${m[1]}、少し激しかったか。`]), false];
    if (/PK/.test(t)) return [`PKだ! ${team}に大きなチャンス!`, true];
    if (/相手監督/.test(t)) return [t.replace('相手監督が動いた:', '相手ベンチが動きました。'), false];
    if (/前半終了/.test(t)) return [`前半終了の笛。${score}で折り返します。`, true];
    if (/試合終了/.test(t)) {
      const d = match.score[0] - match.score[1];
      return [`試合終了! ${score}。` + (d > 0 ? `${data.club.name}の勝利です!` : d < 0 ? `${data.club.name}、悔しい敗戦です。` : '引き分けに終わりました。'), true];
    }
    return null;
  }
  // 出来事がない時のつなぎ
  function filler() {
    const b = match.ball, p = b.owner;
    if (!p || p === lastOwner) return null;
    lastOwner = p;
    const x = match.view(p.tm, p).x, n = p.cfg.name, s = match.stats, tot = s[0].poss + s[1].poss || 1;
    const poss = Math.round(s[0].poss / tot * 100);
    const lines = x > 75 ? [`${n}、ゴール前でボールを持った!`, `チャンスになるか、${n}。`] : x < 30 ? [`${n}、後ろから組み立てます。`, `まずは落ち着いて、${n}。`] : [`中盤で${n}。`, `${n}が前をうかがう。`, `ボールは${n}へ。`];
    if (match.players.indexOf(p) < 11 && p.stamina < 0.25) lines.push(`${n}、かなり疲れが見えます。`);
    if (Math.random() < 0.15 && match.clock() > 10) return `ここまでの${data.club.name}の保持率は${poss}パーセントです。`;
    return pick(lines);
  }
  setInterval(() => {
    if (match !== current) { current = match; seen = 0; lastOwner = null; if (match) say(`さあキックオフ! ${data.club.name}対${S.OPPONENTS[data.opp].name}!`, true); }
    const live = screen === 'match' && match;
    bar.style.display = live ? '' : 'none';
    if (!live) return;
    const fresh = match.events.slice(seen);
    seen = match.events.length;
    if (fresh.length) {
      // まとめて起きた時(スキップなど)は、一番大事なものか最後のものを話す
      const e = (match.over || match.halfTime) ? fresh[fresh.length - 1] : fresh.find(x => x.type === 'goal') || fresh[fresh.length - 1];
      const line = lineFor(e);
      if (line) say(line[0], line[1]);
    } else if (speed && !match.over && !match.halfTime && Date.now() - quietSince > 3500) {
      const t = filler(); if (t) say(t, false);
    }
  }, 150);

  // 画面を切り替えた時に音楽を入り切りする
  const baseGo = go;
  go = function (name) { baseGo(name); name === 'home' ? startMusic() : stopMusic(); };
  $('#home').onclick = () => go('home');
  $('#goTeam').onclick = () => go('team');
  $('#goMatch').onclick = () => go('match');
})();
