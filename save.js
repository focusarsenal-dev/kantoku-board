/* セーブコード:自分の全データを書き出して、別の端末や消えた後に戻せるようにする。friend.js の後に読み込む */
'use strict';
(function () {
  const HEAD = 'KS1:';
  const pack = o => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o))));
  const unpack = t => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t), c => c.charCodeAt(0))));

  // 1チーム分をチームコードの形にする
  function teamCode(formation, squad, team) {
    const keep = { formation: data.formation, squad: data.squad, team: data.team };
    Object.assign(data, { formation, squad, team: Object.assign({}, S.TEAM_DEFAULT, team) });
    try { return teamCodec.encode(); } finally { Object.assign(data, keep); }
  }
  function make() {
    return HEAD + pack({
      team: teamCode(data.formation, data.squad, data.team),
      slots: data.slots.map(s => s ? teamCode(s.formation, s.squad, s.team) : null),
      record: data.record, opp: data.opp, friend: data.friend || null,
      names: data.names, sound: data.sound, music: data.music,
      history: (data.history || []).map(h => [h.id, h.code, h.w, h.d, h.l]),
    });
  }
  // 読み込んだ中身は検査してから使う
  function parse(code) {
    code = String(code).replace(/\s/g, '');
    if (!code.startsWith(HEAD) || code.length > 100000) throw new Error('セーブコードではありません');
    const o = unpack(code.slice(HEAD.length));
    const t = teamCodec.decode(o.team);
    const count = v => Number.isInteger(v) && v >= 0 && v < 1e6 ? v : 0;
    const r = o.record || {};
    const slots = [0, 1, 2].map(i => {
      if (!o.slots || !o.slots[i]) return null;
      const s = teamCodec.decode(o.slots[i]);
      return { formation: s.formation, squad: s.squad, team: s.team };
    });
    let friend;
    try { if (o.friend) { teamCodec.decode(o.friend); friend = o.friend; } } catch (e) {}
    const next = {
      manager: t.manager, club: Object.assign({ name: t.name }, t.kit), formation: t.formation, squad: t.squad, team: t.team, slots,
      record: { w: count(r.w), d: count(r.d), l: count(r.l) },
      opp: o.opp === 'friend' ? (friend ? 'friend' : 'possession') : Object.prototype.hasOwnProperty.call(S.OPPONENTS, o.opp) ? o.opp : 'possession',
      names: o.names !== false, sound: o.sound !== false, music: o.music !== false,
    };
    if (friend) next.friend = friend;
    next.history = [];
    for (const a of Array.isArray(o.history) ? o.history.slice(0, 30) : []) {
      try { const h = teamCodec.decode(a[1]); next.history.push({ id: h.id, code: a[1], name: h.name, manager: h.manager, at: 0, w: count(a[2]), d: count(a[3]), l: count(a[4]) }); } catch (e) {}
    }
    return next;
  }

  const box = document.createElement('div');
  box.id = 'saveBox';
  box.className = 'modal';
  box.style.display = 'none';
  box.innerHTML = `<div class="card">
    <h2>セーブ</h2>
    <div class="note">遊んだ内容は、この端末に自動で保存されています。<br>下のコードは、端末を変える時や、データが消えた時に戻すための控えです。</div>
    <h3>① 今のデータを控える</h3>
    <textarea id="saveOut" readonly aria-label="セーブコード"></textarea>
    <div class="row center"><button id="saveCopy">コードをコピー</button><button id="saveFile">ファイルに保存</button></div>
    <h3>② 控えから戻す</h3>
    <textarea id="saveIn" placeholder="KS1:で始まるセーブコードを貼る" aria-label="戻すセーブコード"></textarea>
    <div class="row center"><button id="saveLoad" class="main">このコードで復元</button><button id="saveClose">閉じる</button></div>
    <div id="saveMsg" class="note"></div>
  </div>`;
  document.body.appendChild(box);
  const open = document.createElement('button');
  open.id = 'goSave';
  open.textContent = '💾 セーブ';
  $('.homeMenu').appendChild(open);
  const msg = t => $('#saveMsg').textContent = t;
  open.onclick = () => { $('#saveOut').value = make(); $('#saveIn').value = ''; msg(''); box.style.display = 'flex'; };
  $('#saveClose').onclick = () => box.style.display = 'none';
  $('#saveCopy').onclick = () => {
    const t = $('#saveOut');
    const fallback = () => { t.select(); msg(document.execCommand('copy') ? 'コピーしました' : 'コードを選んだ状態にしました。コピーしてください'); };
    if (navigator.clipboard) navigator.clipboard.writeText(t.value).then(() => msg('コピーしました。メモ帳などに貼って保管してください'), fallback); else fallback();
  };
  $('#saveFile').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([$('#saveOut').value], { type: 'text/plain' }));
    a.download = 'kantoku-save.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    msg('kantoku-save.txt を保存しました');
  };
  $('#saveLoad').onclick = () => {
    let next;
    try { next = parse($('#saveIn').value); } catch (e) { return msg('読み込めませんでした。コード全体を貼ったか確認してください。'); }
    if (!window.confirm('今のデータを、このコードの内容に置き換えます。よろしいですか?')) return;
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch (e) { return msg('この端末には保存できませんでした。'); }
    location.reload();
  };
  window.saveCodec = { make, parse };
  // 対応するブラウザには、データを勝手に消さないよう頼む
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
})();