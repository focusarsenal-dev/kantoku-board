/* 人の形の選手を描く。(x, y) は足元、h は身長(描画先の単位) */
'use strict';
const LOOKS = {
  skin: ['#ffe0c2', '#f1c49a', '#d9a273', '#a86f47', '#6e4529'],
  hairColor: ['#17120f', '#4a2c17', '#8a5a2b', '#d9b25f', '#b23a2a', '#d8d8d8', '#2b5fd9'],
  hair: { short: '短髪', spiky: 'ツンツン', part: '七三分け', long: 'ロング', afro: 'アフロ', mohawk: 'モヒカン', bun: '結び髪', bald: '丸刈り' },
  eyes: { dot: 'ぱっちり', line: '細目', sharp: 'キリッと' },
  beard: { none: 'なし', stubble: '無精ひげ', full: 'あごひげ', mustache: '口ひげ' },
};
function randomLook(n) {
  const pick = (a, k) => a[Math.floor(Math.abs(Math.sin(n * 91.7 + k * 13.3) * 10000)) % a.length];
  return { skin: pick([0, 1, 1, 2, 2, 3, 4], 1), hair: pick(['short', 'short', 'short', 'spiky', 'spiky', 'part', 'part', 'long', 'afro', 'bun', 'bald', 'mohawk', 'short', 'spiky', 'part', 'long'], 2), hairColor: pick([0, 0, 0, 1, 1, 2, 3], 3), eyes: pick(Object.keys(LOOKS.eyes), 4), beard: pick(['none', 'none', 'none', 'none', 'stubble', 'full', 'mustache'], 5) };
}

function drawFigure(g, x, y, h, kit, look, o) {
  o = o || {};
  const skin = LOOKS.skin[look.skin], hc = LOOKS.hairColor[look.hairColor];
  const swing = o.moving ? Math.sin(o.phase || 0) : 0;
  const ell = (cx, cy, rx, ry, color, a, b) => { g.fillStyle = color; g.beginPath(); g.ellipse(cx, cy, rx, ry, 0, a === undefined ? 0 : a, b === undefined ? Math.PI * 2 : b); g.fill(); };
  const limb = (x1, y1, x2, y2, w, color) => { g.strokeStyle = color; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
  g.save();
  g.translate(x, y);
  g.scale(h / 100, h / 100); // 以下は身長100として描く
  const run = o.run || 0, side = o.side || 0; // run: 0〜1 の速さ、side: 横方向の向き(-1〜1)
  ell(0, 0, 22, 6, 'rgba(0,0,0,.3)');
  if (o.sel) { g.strokeStyle = '#ffd33d'; g.lineWidth = 5; g.beginPath(); g.ellipse(0, 0, 28, 10, 0, 0, Math.PI * 2); g.stroke(); }
  // 脚・靴下・靴
  for (const d of [-1, 1]) {
    // 横に走る時は脚を前後に、縦に走る時は上下に動かす
    const kicking = o.kick && d === (side < 0 ? -1 : 1);
    const stride = swing * d * (0.4 + run * 0.6);
    const fx = d * 8 + stride * (5 + Math.abs(side) * 15) + (kicking ? (side || d) * 22 : 0);
    const fy = -4 - Math.max(0, stride) * (7 + run * 9) - (kicking ? 14 : 0);
    limb(d * 7, -32, fx, fy - 10, 9, skin);
    limb((d * 7 + fx) / 2, (-32 + fy - 10) / 2 + 5, fx, fy, 9.5, kit.c1);
    ell(fx + d * 1.5, fy + 1, 7, 4.5, '#151515');
  }
  // 上半身は走る向きに傾き、少し弾む
  g.translate(side * run * 7, -Math.abs(swing) * run * 4);
  g.transform(1, 0, -side * run * 0.12, 1, 0, 0);
  // パンツ
  g.fillStyle = kit.shorts || '#ffffff';
  g.beginPath(); g.moveTo(-14, -42); g.lineTo(14, -42); g.lineTo(16, -25); g.lineTo(2, -25); g.lineTo(0, -32); g.lineTo(-2, -25); g.lineTo(-16, -25); g.fill();
  // 腕
  for (const d of [-1, 1]) {
    const hx = d * 24 - swing * d * side * run * 12, hy = -43 + swing * d * (5 + run * 10) - run * 5;
    limb(d * 13, -63, hx, hy, 7, skin);
    limb(d * 13, -63, d * 18, -55 + swing * d * 3, 10, kit.c1);
  }
  // シャツ
  g.save();
  g.beginPath(); g.moveTo(-15, -68); g.quadraticCurveTo(0, -72, 15, -68); g.lineTo(14, -40); g.lineTo(-14, -40); g.closePath(); g.clip();
  g.fillStyle = kit.c1; g.fillRect(-20, -74, 40, 36);
  g.fillStyle = kit.c2;
  if (kit.pattern === 'v') for (const k of [-10, 0, 10]) g.fillRect(k - 2.5, -74, 5, 36);
  if (kit.pattern === 'h') for (const k of [-64, -54, -44]) g.fillRect(-20, k, 40, 5);
  if (kit.pattern === 'half') g.fillRect(0, -74, 20, 36);
  if (kit.pattern === 'sash') { g.translate(0, -55); g.rotate(-0.8); g.fillRect(-30, -5, 60, 10); }
  g.restore();
  if (o.num !== undefined) {
    g.font = 'bold 17px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.6)'; g.strokeText(o.num, 0, -53); g.fillStyle = kit.num; g.fillText(o.num, 0, -53);
  }
  // 後ろ髪
  if (look.hair === 'long') { g.fillStyle = hc; g.beginPath(); g.ellipse(0, -82, 19, 21, 0, 0, Math.PI * 2); g.fill(); }
  if (look.hair === 'afro') ell(0, -90, 24, 21, hc);
  if (look.hair === 'bun') ell(0, -105, 7, 7, hc);
  // 頭
  ell(-15, -83, 3.5, 5, skin); ell(15, -83, 3.5, 5, skin);
  ell(0, -85, 15.5, 17, skin);
  // 髪
  const top = (ry, lift) => ell(0, -90 - (lift || 0), 16.5, ry, hc, Math.PI, Math.PI * 2);
  if (look.hair === 'short' || look.hair === 'long' || look.hair === 'bun') top(14);
  if (look.hair === 'afro') top(12);
  if (look.hair === 'bald') { g.globalAlpha = 0.5; ell(0, -91, 14, 11, hc, Math.PI, Math.PI * 2); g.globalAlpha = 1; }
  if (look.hair === 'part') {
    // 七三分け:向かって左寄りに分け目。7割を横へ流し、3割はなでつける
    const poly = draw => { g.fillStyle = hc; g.beginPath(); draw(); g.closePath(); g.fill(); };
    poly(() => { g.moveTo(-7, -103); g.bezierCurveTo(4, -112, 21, -105, 17, -83); g.lineTo(14, -82); g.quadraticCurveTo(14, -92, 9, -93); g.quadraticCurveTo(-1, -93, -7, -99); });
    poly(() => { g.moveTo(-9, -102); g.quadraticCurveTo(-19, -99, -16.5, -83); g.lineTo(-13.5, -83); g.quadraticCurveTo(-14, -94, -9, -97); });
    limb(-7.7, -100.8, -7.1, -97, 1.6, skin); // 分け目
    g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1.1;
    for (const k of [0, 4]) { g.beginPath(); g.moveTo(-5, -101 + k); g.quadraticCurveTo(7, -106 + k * 1.6, 14, -94 + k); g.stroke(); }
  }
  if (look.hair === 'spiky') { top(8); g.fillStyle = hc; g.beginPath(); g.moveTo(-16, -90); for (let i = 0; i < 5; i++) { g.lineTo(-13 + i * 6.5, -112 + Math.abs(i - 2) * 3); g.lineTo(-10 + i * 6.5, -98); } g.lineTo(16, -90); g.fill(); }
  if (look.hair === 'mohawk') { g.fillStyle = hc; g.beginPath(); g.moveTo(-6, -98); g.lineTo(-3, -113); g.lineTo(3, -113); g.lineTo(6, -98); g.fill(); }
  // 顔
  if (look.eyes === 'dot') { ell(-6, -83, 2.4, 3, '#1a1a1a'); ell(6, -83, 2.4, 3, '#1a1a1a'); }
  else if (look.eyes === 'line') { limb(-9, -83, -3, -83, 2, '#1a1a1a'); limb(3, -83, 9, -83, 2, '#1a1a1a'); }
  else { limb(-10, -88, -3, -85, 2.4, '#1a1a1a'); limb(10, -88, 3, -85, 2.4, '#1a1a1a'); ell(-6, -82, 1.9, 2, '#1a1a1a'); ell(6, -82, 1.9, 2, '#1a1a1a'); }
  if (look.beard === 'stubble') { g.globalAlpha = 0.3; ell(0, -79, 12, 10, hc, 0.1, Math.PI - 0.1); g.globalAlpha = 1; }
  if (look.beard === 'full') ell(0, -77, 11, 11, hc, 0, Math.PI);
  if (look.beard === 'mustache') limb(-6, -76, 6, -76, 3.5, hc);
  limb(-3.5, -73.5, 3.5, -73.5, 1.6, '#8a3b32');
  g.restore();
}
