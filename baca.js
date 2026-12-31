// Membaca tulisan di foto dengan PP-OCRv6: cari letak tulisan, luruskan tiap potongan, baca, lalu susun jadi baris.
// Gambar masuk sebagai {d, w, h} berisi RGBA. "ort" dikirim dari luar supaya bisa dites tanpa browser.
const TINGGI = 48;

// Mengubah ukuran jadi tensor BGR -1..1, dengan rata-rata kotak kalau mengecil dan bilinear kalau membesar.
function keTensor(g, W, H) {
  const o = new Float32Array(3 * W * H), sx = g.w / W, sy = g.h / H, n = W * H, besar = sx > 1.3 || sy > 1.3;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, k = 0, b = 0;
    if (besar) {
      const x0 = Math.floor(x * sx), x1 = Math.min(g.w, Math.max(x0 + 1, Math.floor((x + 1) * sx))), y0 = Math.floor(y * sy), y1 = Math.min(g.h, Math.max(y0 + 1, Math.floor((y + 1) * sy)));
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const p = (j * g.w + i) * 4; r += g.d[p]; k += g.d[p + 1]; b += g.d[p + 2]; }
      const c = (x1 - x0) * (y1 - y0); r /= c; k /= c; b /= c;
    } else [r, k, b] = ambil(g, (x + 0.5) * sx - 0.5, (y + 0.5) * sy - 0.5);
    const p = y * W + x;
    o[p] = b / 127.5 - 1; o[n + p] = k / 127.5 - 1; o[2 * n + p] = r / 127.5 - 1;
  }
  return o;
}
const px = [0, 0, 0];
function ambil(g, x, y) {
  x = Math.min(g.w - 1, Math.max(0, x)); y = Math.min(g.h - 1, Math.max(0, y));
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, i1 = Math.min(g.w - 1, i + 1), j1 = Math.min(g.h - 1, j + 1);
  const p = (j * g.w + i) * 4, q = (j * g.w + i1) * 4, r = (j1 * g.w + i) * 4, s = (j1 * g.w + i1) * 4;
  for (let c = 0; c < 3; c++) px[c] = (g.d[p + c] * (1 - a) + g.d[q + c] * a) * (1 - b) + (g.d[r + c] * (1 - a) + g.d[s + c] * a) * b;
  return px;
}
// Persegi terkecil (boleh miring) yang memuat semua titik: {cx, cy, w, h, a} dengan w sisi yang searah tulisan.
function persegi(t) {
  t.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const silang = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const separuh = l => { const s = []; for (const p of l) { while (s.length > 1 && silang(s[s.length - 2], s[s.length - 1], p) <= 0) s.pop(); s.push(p); } s.pop(); return s; };
  const kulit = t.length > 2 ? [...separuh(t), ...separuh([...t].reverse())] : t;
  let best = null;
  for (let i = 0; i < kulit.length; i++) {
    const p = kulit[i], q = kulit[(i + 1) % kulit.length], a = Math.atan2(q[1] - p[1], q[0] - p[0]), c = Math.cos(a), s = Math.sin(a);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, y] of kulit) { const u = x * c + y * s, v = y * c - x * s; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const luas = (u1 - u0 + 1) * (v1 - v0 + 1);
    if (!best || luas < best.luas) { const u = (u0 + u1) / 2, v = (v0 + v1) / 2; best = { luas, cx: u * c - v * s, cy: u * s + v * c, w: u1 - u0 + 1, h: v1 - v0 + 1, a }; }
  }
  // arahkan sudutnya ke -45..45 derajat
  let { cx, cy, w, h, a } = best;
  while (a > Math.PI / 4) { a -= Math.PI / 2; [w, h] = [h, w]; }
  while (a < -Math.PI / 4) { a += Math.PI / 2; [w, h] = [h, w]; }
  return { cx, cy, w, h, a };
}
// Peta kemungkinan "di sini ada tulisan" jadi daftar kotak.
function kotakDari(peta, W, H, skalaX, skalaY) {
  const sudah = new Uint8Array(W * H), out = [];
  for (let i = 0; i < W * H; i++) {
    if (sudah[i] || peta[i] <= 0.3) continue;
    const antre = [i], tepi = []; sudah[i] = 1; let n = 0, jml = 0;
    while (antre.length) {
      const p = antre.pop(), x = p % W, y = (p - x) / W; n++; jml += peta[p]; let pinggir = false;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= W || Y >= H) { pinggir = true; continue; }
        const q = Y * W + X;
        if (peta[q] <= 0.3) { pinggir = true; continue; }
        if (!sudah[q]) { sudah[q] = 1; antre.push(q); }
      }
      if (pinggir) tepi.push([x, y]);
    }
    if (n < 12 || jml / n < 0.5) continue;
    const k = persegi(tepi);
    if (Math.min(k.w, k.h) < 3) continue;
    const lebih = k.w * k.h * 1.6 / (2 * (k.w + k.h)); // kotaknya sengaja dilonggarkan, modelnya memberi inti tulisan saja
    out.push({ cx: (k.cx + 0.5) * skalaX, cy: (k.cy + 0.5) * skalaY, w: (k.w + 2 * lebih) * skalaX, h: (k.h + 2 * lebih) * skalaY, a: k.a });
  }
  return out;
}
function potongan(g, k) {
  const W = Math.max(16, Math.min(1600, Math.ceil(k.w / k.h * TINGGI))), c = Math.cos(k.a), s = Math.sin(k.a), kecil = Math.max(1, Math.round(k.h / TINGGI)), n = W * TINGGI, o = new Float32Array(3 * n);
  for (let y = 0; y < TINGGI; y++) for (let x = 0; x < W; x++) {
    let r = 0, h = 0, b = 0;
    for (let j = 0; j < kecil; j++) for (let i = 0; i < kecil; i++) {
      const u = ((x + (i + 0.5) / kecil) / W - 0.5) * k.w, v = ((y + (j + 0.5) / kecil) / TINGGI - 0.5) * k.h;
      ambil(g, k.cx + u * c - v * s - 0.5, k.cy + u * s + v * c - 0.5); r += px[0]; h += px[1]; b += px[2];
    }
    const q = kecil * kecil * 127.5, p = y * W + x;
    o[p] = b / q - 1; o[n + p] = h / q - 1; o[2 * n + p] = r / q - 1;
  }
  return { data: o, W };
}
// Kemiringan tulisan di tiap titik kertas, dari semua kotak yang panjang. Struk yang melengkung miringnya beda-beda,
// jadi dicocokkan ke bidang a + b*x + c*y (kuadrat terkecil, berbobot panjang kotak).
function medanMiring(kotak) {
  const l = kotak.filter(k => k.w > k.h * 2.5), n = kotak.length || 1, S = Math.max(1, ...kotak.map(k => Math.max(k.cx, k.cy)));
  const mx = kotak.reduce((t, k) => t + k.cx, 0) / n / S, my = kotak.reduce((t, k) => t + k.cy, 0) / n / S;
  const urut = l.map(k => k.a).sort((p, q) => p - q), umum = urut.length ? urut[urut.length >> 1] : 0;
  const M = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]];
  for (const k of l) {
    if (Math.abs(k.a - umum) > 0.15) continue;
    const v = [1, k.cx / S - mx, k.cy / S - my], w = k.w / k.h;
    for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) M[i][j] += w * v[i] * v[j]; M[i][3] += w * v[i] * (Math.tan(k.a) - Math.tan(umum)); }
  }
  M[0][0] += 0.5; M[1][1] += 1; M[2][2] += 1; // data sedikit: tetap dekat kemiringan umum
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (j !== i) { const f = M[j][i] / M[i][i]; for (let c = i; c < 4; c++) M[j][c] -= f * M[i][c]; }
  const [a, b, c] = M.map((r, i) => r[3] / r[i]);
  return (x, y) => Math.tan(umum) + a + b * (x / S - mx) + c * (y / S - my);
}
// Menyusun kotak jadi baris: garis tulisan ditarik dari tiap kotak ke kanan, lalu dicari kotak yang dilewatinya.
function susunBaris(kotak) {
  const miring = medanMiring(kotak), baris = [];
  for (const k of [...kotak].sort((p, q) => p.cx - p.w / 2 - (q.cx - q.w / 2))) {
    let best = null, jarak = Infinity;
    for (const b of baris) {
      const z = b[b.length - 1];
      if (k.cx - k.w / 2 < z.cx + z.w / 2 - Math.min(k.w, z.w) * 0.5) continue; // bertumpuk, berarti baris lain
      const duga = z.cy + (k.cx - z.cx) * miring((k.cx + z.cx) / 2, (k.cy + z.cy) / 2), d = Math.abs(k.cy - duga) / Math.min(k.h, z.h);
      if (d < 0.6 && d < jarak) { jarak = d; best = b; }
    }
    if (best) best.push(k); else baris.push([k]);
  }
  const kiri = Math.min(...kotak.map(k => k.cx)), y = b => b[0].cy - (b[0].cx - kiri) * miring((b[0].cx + kiri) / 2, b[0].cy);
  return baris.sort((p, q) => y(p) - y(q));
}
function putarGambar(g, arah) { // 90, 180, 270 searah jarum jam
  const W = arah === 180 ? g.w : g.h, H = arah === 180 ? g.h : g.w, s = new Uint32Array(g.d.buffer, g.d.byteOffset, g.w * g.h), o = new Uint32Array(W * H);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++)
    o[arah === 180 ? (H - 1 - y) * W + W - 1 - x : arah === 90 ? x * W + W - 1 - y : (H - 1 - x) * W + y] = s[y * g.w + x];
  return { d: new Uint8ClampedArray(o.buffer), w: W, h: H };
}
class Pembaca {
  constructor(ort, det, rec, huruf) { Object.assign(this, { ort, det, rec, huruf }); }
  async cari(g) {
    const s = Math.min(Math.max(1, 736 / Math.min(g.w, g.h)), 1600 / Math.max(g.w, g.h)), kecil = Math.min(s, 960 / Math.min(g.w, g.h), 1600 / Math.max(g.w, g.h));
    const W = Math.max(32, Math.round(g.w * kecil / 32) * 32), H = Math.max(32, Math.round(g.h * kecil / 32) * 32);
    const r = await this.det.run({ x: new this.ort.Tensor('float32', keTensor(g, W, H), [1, 3, H, W]) });
    return kotakDari(r[this.det.outputNames[0]].data, W, H, g.w / W, g.h / H);
  }
  async bacaSatu(g, k) {
    const { data, W } = potongan(g, k), r = (await this.rec.run({ x: new this.ort.Tensor('float32', data, [1, 3, TINGGI, W]) }))[this.rec.outputNames[0]];
    const [, T, C] = r.dims; let teks = '', skor = 0, n = 0, lalu = 0;
    for (let t = 0; t < T; t++) {
      let m = 0; for (let c = 1; c < C; c++) if (r.data[t * C + c] > r.data[t * C + m]) m = c;
      if (m && m !== lalu) { teks += this.huruf[m]; skor += r.data[t * C + m]; n++; }
      lalu = m;
    }
    return { teks: teks.trim(), skor: n ? skor / n : 0 };
  }
  // Hasilnya baris-baris; antar kolom dipisah tab.
  async baca(g, maju = () => {}) {
    let kotak = await this.cari(g); maju(0.3);
    const panjang = kotak.filter(k => Math.max(k.w, k.h) > Math.min(k.w, k.h) * 2);
    if (panjang.length > 2 && panjang.filter(k => k.h > k.w).length > panjang.length * 0.6) { g = putarGambar(g, 90); kotak = await this.cari(g); } // fotonya rebah
    kotak = kotak.sort((a, b) => b.w - a.w).slice(0, 150);
    // beberapa tulisan terpanjang dibaca dulu untuk memastikan fotonya tidak terbalik
    const uji = kotak.slice(0, 5), nilai = async (g, l) => { let s = 0; for (const k of l) s += (k.hasil = await this.bacaSatu(g, k)).skor; return s / (l.length || 1); };
    if (uji.length) {
      const a = await nilai(g, uji);
      if (a < 0.8) {
        const b = putarGambar(g, 180), lain = uji.map(k => ({ ...k, cx: g.w - k.cx, cy: g.h - k.cy }));
        if (await nilai(b, lain) > a + 0.05) { kotak = kotak.map(k => ({ ...k, cx: g.w - k.cx, cy: g.h - k.cy, hasil: null })); g = b; }
      }
    }
    let n = 0;
    for (const k of kotak) { if (!k.hasil) k.hasil = await this.bacaSatu(g, k); maju(0.3 + 0.7 * ++n / kotak.length); }
    return susunBaris(kotak.filter(k => k.hasil.teks && k.hasil.skor > 0.5)).map(b => b.map(k => k.hasil.teks).join('\t')).join('\n');
  }
}
// Memuat mesin dan modelnya dari folder ocr/. maju(0..1) dipanggil selama mengunduh.
async function muatPembaca(ort, folder, maju = () => {}) {
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = folder; ort.env.logLevel = 'error';
  const ambil = async nama => { const r = await fetch(folder + nama); if (!r.ok) throw new Error('unduh ' + nama); return r; };
  const [det, rec, huruf] = await Promise.all([ambil('det.onnx').then(r => r.arrayBuffer()), ambil('rec.onnx').then(r => r.arrayBuffer()), ambil('huruf.json').then(r => r.json())]);
  maju(0.4);
  const o = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
  const d = await ort.InferenceSession.create(new Uint8Array(det), o); maju(0.8);
  return new Pembaca(ort, d, await ort.InferenceSession.create(new Uint8Array(rec), o), huruf);
}
if (typeof module !== 'undefined') module.exports = { medanMiring, Pembaca, susunBaris, persegi, kotakDari, putarGambar };
