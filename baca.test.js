const test = require('node:test'), assert = require('node:assert');
const { susunBaris, persegi, kotakDari, putarGambar } = require('./baca.js');
const D = Math.PI / 180;
test('finds a tilted text box', () => {
  const t = []; for (let u = -100; u <= 100; u++) for (const v of [-10, 10]) t.push([200 + u * Math.cos(8 * D) - v * Math.sin(8 * D), 100 + u * Math.sin(8 * D) + v * Math.cos(8 * D)]);
  const k = persegi(t);
  assert.ok(Math.abs(k.a / D - 8) < 0.5 && Math.abs(k.w - 201) < 2 && Math.abs(k.h - 21) < 2 && Math.abs(k.cx - 200) < 1, JSON.stringify(k));
});
test('turns the text map into boxes and skips noise', () => {
  const W = 100, H = 60, p = new Float32Array(W * H);
  for (let y = 20; y < 28; y++) for (let x = 10; x < 70; x++) p[y * W + x] = 0.9;
  p[5 * W + 5] = 0.9;
  const k = kotakDari(p, W, H, 2, 2);
  assert.strictEqual(k.length, 1);
  assert.ok(Math.abs(k[0].cx - 80) < 2 && Math.abs(k[0].cy - 48) < 2 && k[0].w > 120 && k[0].h > 16);
});
// Rows bend: the text leans on the left and is flat on the right, as on a curled receipt.
test('keeps each price on its own row on curved paper', () => {
  const y = (x, r) => 100 + r * 34 - 0.09 * x + 0.00006 * x * x, a = x => Math.atan(-0.09 + 0.00012 * x), kotak = [];
  for (let r = 0; r < 6; r++) {
    kotak.push({ cx: 150, cy: y(150, r), w: 260, h: 26, a: a(150), n: 'menu' + r });
    kotak.push({ cx: 700, cy: y(700, r), w: 80, h: 26, a: a(700), n: 'harga' + r });
  }
  assert.deepStrictEqual(susunBaris(kotak).map(b => b.map(k => k.n).join()), [0, 1, 2, 3, 4, 5].map(r => `menu${r},harga${r}`));
});
test('rotating four times gives the photo back', () => {
  let g = { d: Uint8ClampedArray.from({ length: 2 * 3 * 4 }, (_, i) => i), w: 2, h: 3 }; const awal = [...g.d];
  for (let i = 0; i < 4; i++) g = putarGambar(g, 90);
  assert.deepStrictEqual([...g.d], awal);
  assert.deepStrictEqual([...putarGambar(putarGambar(g, 90), 270).d], awal);
  assert.deepStrictEqual([...putarGambar(putarGambar(g, 180), 180).d], awal);
});
