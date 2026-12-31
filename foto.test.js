const test = require('node:test'), assert = require('node:assert');
const { rapikan, cariKertas, cariMiring, ratakanCahaya, bacaSemuaArah } = require('./foto.js');
// Kertas terang dengan baris tulisan di meja gelap, separuhnya kena bayangan.
function contoh() {
  const w = 600, h = 800, d = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const kertas = x > 150 && x < 450 && y > 120 && y < 680;
    const tinta = kertas && x > 180 && x < 420 && y > 160 && y < 640 && (y - 160) % 24 < 8 && x % 9 < 6;
    d[y * w + x] = (kertas ? (tinta ? 70 : 220) : 50) * (1 - 0.5 / (1 + Math.exp((x - 300) / 12)));
  }
  return { d, w, h };
}
test('finds the paper, shadow included', () => {
  const k = cariKertas(contoh()), s = 600 / k.w;
  for (const [dapat, benar] of [[k.x0 * s, 150], [k.x1 * s, 450], [k.y0 * s, 120], [k.y1 * s, 680]]) assert.ok(Math.abs(dapat - benar) < 15, `${dapat} vs ${benar}`);
});
test('a photo without a clear sheet is kept whole', () => assert.strictEqual(cariKertas({ d: new Uint8ClampedArray(300 * 400).fill(240), w: 300, h: 400 }), null));
test('light is evened out: paper white, ink dark on both sides of the shadow', () => {
  const g = contoh(), o = ratakanCahaya(g, null), p = (x, y) => o.d[y * g.w + x];
  assert.ok(p(200, 175) > 225 && p(398, 175) > 225, `${p(200, 175)} ${p(398, 175)}`);
  assert.ok(p(200, 187) < 90 && p(398, 187) < 90, `${p(200, 187)} ${p(398, 187)}`);
});
test('measures the tilt', () => {
  const w = 500, h = 500, d = new Uint8ClampedArray(w * h).fill(255), t = Math.tan(6 * Math.PI / 180);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (((Math.round(y - x * t) % 24) + 24) % 24 < 7 && x % 9 < 6) d[y * w + x] = 0;
  assert.ok(Math.abs(cariMiring({ d, w, h }).a - 6) < 0.6);
});
test('other directions are tried only when the first reading is unsure', async () => {
  const g = rapikan(contoh()).g; let n = 0;
  await bacaSemuaArah(g, async () => ({ confidence: 90, n: n++ })); assert.strictEqual(n, 1);
  n = 0;
  const r = await bacaSemuaArah(g, async () => ({ confidence: [30, 40, 88][n], n: n++ }));
  assert.deepStrictEqual([n, r.confidence], [3, 88]);
});
