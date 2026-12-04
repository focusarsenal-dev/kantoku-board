/* 対戦相手の履歴。サーバーがつながっていれば、相手が変えたチームを取り込む。最後に読み込む */
'use strict';
(function () {
  const MAX = 30, ID_KEY = 'kantoku-online-id';
  const isId = v => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
  const myId = () => { try { return JSON.parse(localStorage.getItem(ID_KEY)); } catch (e) { return null; } };
  if (!Array.isArray(data.history)) data.history = [];

  // 相手を覚える。同じ相手(IDか、名前と監督名)は1件にまとめる
  window.rememberOpponent = function (id, code) {
    let t;
    try { t = teamCodec.decode(code); } catch (e) { return; }
    id = isId(id) ? id : t.id;
    const mine = myId();
    if (mine && id === mine.id) return;
    const i = data.history.findIndex(h => id ? h.id === id : !h.id && h.name === t.name && h.manager === t.manager);
    const old = i >= 0 ? data.history.splice(i, 1)[0] : { w: 0, d: 0, l: 0 };
    data.history.unshift({ id: id || null, code, name: t.name, manager: t.manager, at: Date.now(), w: old.w, d: old.d, l: old.l });
    data.history.length = Math.min(data.history.length, MAX);
    save();
  };

  // 最新のチームを取り込む。変わった件数を返す
  async function refresh() {
    if (!onlineNet.ready()) return 0;
    const ids = data.history.map(h => h.id).filter(isId);
    if (!ids.length) return 0;
    const rows = await onlineNet.rpc('kb_teams_get', { p_ids: ids });
    let changed = 0;
    for (const row of rows || []) {
      const h = data.history.find(x => x.id === row.id);
      if (!h || h.code === row.code) continue;
      let t;
      try { t = teamCodec.decode(row.code); } catch (e) { continue; }
      // 読み込み済みの友達チームも新しくする
      if (data.friend === h.code) data.friend = row.code;
      Object.assign(h, { code: row.code, name: t.name, manager: t.manager, fresh: true });
      changed++;
    }
    if (changed) save();
    return changed;
  }
  // 自分のチームが変わったら、サーバーの控えを新しくする(相手の履歴に反映される)
  let published = '', busy = false;
  async function publish() {
    const me = myId();
    if (busy || !onlineNet.ready() || !me) return;
    const code = teamCodec.encode();
    if (code === published) return;
    busy = true;
    try {
      await onlineNet.rpc('kb_me', { p_id: me.id, p_secret: me.secret, p_name: data.manager });
      await onlineNet.rpc('kb_publish', { p_id: me.id, p_secret: me.secret, p_code: code });
      published = code;
    } catch (e) { /* 次の回にやり直す */ }
    busy = false;
  }
  setInterval(publish, 10000);
  setTimeout(publish, 1500);

  // 戦績を相手ごとにも残す
  const baseFinish = finish;
  finish = function () {
    const first = !recorded;
    baseFinish();
    if (!first || (data.opp !== 'friend' && data.opp !== 'online')) return;
    const name = S.OPPONENTS[data.opp].name;
    const h = data.history.find(x => data.opp === 'friend' ? x.code === data.friend : x.name === name);
    if (!h) return;
    const d = match.score[0] - match.score[1];
    h[d > 0 ? 'w' : d < 0 ? 'l' : 'd']++;
    save();
  };

  /* ---------- 画面 ---------- */
  const box = document.createElement('div');
  box.className = 'modal';
  box.id = 'historyBox';
  box.style.display = 'none';
  box.innerHTML = '<div class="card"><h2>対戦相手</h2><div id="histMsg" class="note"></div><div id="histList"></div><div class="row center"><button id="histClose">閉じる</button></div></div>';
  document.body.appendChild(box);
  const open = document.createElement('button');
  open.id = 'goHistory';
  open.textContent = '📒 対戦相手';
  $('.homeMenu').appendChild(open);
  const msg = t => $('#histMsg').textContent = t;
  function list() {
    $('#histList').innerHTML = data.history.length ? data.history.map((h, i) => `<div class="advice"><div><b>${esc(h.name)}</b>(${esc(h.manager)}監督)${h.fresh ? ' <b style="color:#ffd33d">チーム更新あり</b>' : ''}</div>
      <div class="note">対戦成績 ${h.w}勝 ${h.d}分 ${h.l}敗</div>
      <div class="row"><button class="main" data-play="${i}">対戦する</button><button data-del="${i}">削除</button></div></div>`).join('') : '<div class="note">まだ相手がいません。「友達対戦」でコードを読み込むか、「オンライン対戦」で戦うと、ここに残ります。</div>';
  }
  open.onclick = async () => {
    box.style.display = 'flex'; list();
    if (!onlineNet.ready()) return msg('相手のチームは、最後に受け取った内容で戦います。');
    msg('最新のチームを確認しています…');
    try { const n = await refresh(); msg(n ? `${n}人のチームを新しくしました。` : 'すべて最新です。'); list(); }
    catch (e) { msg('確認できませんでした。保存してある内容で戦えます。'); }
  };
  $('#histClose').onclick = () => { box.style.display = 'none'; data.history.forEach(h => delete h.fresh); save(); };
  $('#histList').addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.del !== undefined) {
      if (!window.confirm('この相手を履歴から消しますか?')) return;
      data.history.splice(+t.dataset.del, 1); save(); return list();
    }
    if (match && !match.over) return msg('試合の途中です。試合を終えるか、やめてから選んでください。');
    const h = data.history[+t.dataset.play];
    box.style.display = 'none';
    delete h.fresh;
    $('#theirCode').value = h.code;
    $('#loadCode').click(); // 友達対戦の読み込みと同じ処理
  });
  // コードで読み込んだ相手も覚える
  const baseLoad = $('#loadCode').onclick;
  $('#loadCode').onclick = () => {
    const code = $('#theirCode').value.replace(/\s/g, '');
    baseLoad();
    if (data.friend === code) rememberOpponent(null, code);
  };
  if (data.friend) rememberOpponent(null, data.friend);
  window.historyApi = { refresh, publish };
})();
