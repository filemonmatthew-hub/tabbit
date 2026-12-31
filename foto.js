// Merapikan foto struk sebelum dibaca: cari kertasnya, ratakan cahaya, luruskan, kecilkan.
// Semua fungsi memakai gambar abu-abu {d, w, h} (satu byte per piksel), tanpa DOM, supaya bisa dites.
const abu = (w, h) => ({ d: new Uint8ClampedArray(w * h), w, h });

// Mengecilkan dengan rata-rata kotak, jadi bintik foto ikut hilang.
function kecilkan(g, w) {
  if (w >= g.w) return g;
  const h = Math.max(1, Math.round(g.h * w / g.w)), o = abu(w, h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * g.h / h), y1 = Math.max(y0 + 1, Math.floor((y + 1) * g.h / h));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * g.w / w), x1 = Math.max(x0 + 1, Math.floor((x + 1) * g.w / w));
      let s = 0;
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) s += g.d[j * g.w + i];
      o.d[y * w + x] = s / ((y1 - y0) * (x1 - x0));
    }
  }
  return o;
}
// Rata-rata di sekitar tiap piksel (radius r), lewat tabel jumlah.
function rata(g, r) {
  const { d, w, h } = g, W = w + 1, s = new Float64Array(W * (h + 1)), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let baris = 0;
    for (let x = 0; x < w; x++) { baris += d[y * w + x]; s[(y + 1) * W + x + 1] = s[y * W + x + 1] + baris; }
  }
  for (let y = 0; y < h; y++) {
    const a = Math.max(0, y - r), b = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const c = Math.max(0, x - r), e = Math.min(w, x + r + 1);
      o[y * w + x] = (s[b * W + e] - s[a * W + e] - s[b * W + c] + s[a * W + c]) / ((b - a) * (e - c));
    }
  }
  return o;
}
// Terang tertinggi (atau terendah) di sekitar tiap piksel; dipakai untuk menghapus tulisan dari kertas.
function ujung(d, w, h, r, f) {
  const t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = d[y * w + x];
    for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) v = f(v, d[y * w + i]);
    t[y * w + x] = v;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = t[y * w + x];
    for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++) v = f(v, t[j * w + x]);
    o[y * w + x] = v;
  }
  return o;
}
// Kertas struk = bidang mulus dan terang yang luas. Bayangan berubah pelan jadi tetap satu bidang,
// sedangkan tepi kertas berubah mendadak. Hasilnya masker kecil, atau null kalau kertasnya tidak menonjol.
function cariKertas(g) {
  // batas yang longgar menyatukan kertas yang kena bayangan tajam, tapi bisa merembes ke meja;
  // jadi dipakai yang paling longgar selama bentuknya masih seperti lembaran
  for (const batas of [0.16, 0.13, 0.11, 0.09, 0.07, 0.055, 0.045]) { const k = bidangTerang(g, batas); if (k && k.penuh < 0.93 && k.padat > 0.6) return k; }
  return null;
}
function bidangTerang(g, batas) {
  const k = kecilkan(g, Math.max(80, Math.round(260 * Math.min(1, g.w / g.h)))), { w, h } = k;
  const halus = ujung(ujung(rata(k, 1), w, h, 2, Math.max), w, h, 2, Math.min).map(v => Math.log(v + 8));
  const naik = ujung(halus, w, h, 1, Math.max), turun = ujung(halus, w, h, 1, Math.min);
  const kasar = i => naik[i] - turun[i] > batas; // tepi atau motif meja, bukan kertas
  const tanda = new Int32Array(w * h);
  let besar = 0, id = 0, n = 0, luas = 0;
  for (let i = 0; i < w * h; i++) {
    if (tanda[i] || kasar(i)) continue;
    const antre = [i]; tanda[i] = ++n; let isi = 0, terang = 0;
    while (antre.length) {
      const p = antre.pop(), x = p % w; isi++; terang += Math.exp(halus[p]);
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w])
        if (q >= 0 && q < w * h && !tanda[q] && !kasar(q)) { tanda[q] = n; antre.push(q); }
    }
    const nilai = isi * (terang / isi) ** 1.5;
    if (nilai > besar) { besar = nilai; id = n; luas = isi; }
  }
  if (luas < w * h * 0.1) return null;
  const m = new Uint8Array(w * h);
  let isiMasker = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
  for (let y = 0; y < h; y++) {
    let a = -1, b = -1;
    for (let x = 0; x < w; x++) if (tanda[y * w + x] === id) { if (a < 0) a = x; b = x; }
    if (a < 0) continue;
    a = Math.max(0, a - 1); b = Math.min(w - 1, b + 1);
    isiMasker += b - a + 1;
    m.fill(1, y * w + a, y * w + b + 1); // tulisan di dalam kertas ikut
    x0 = Math.min(x0, a); x1 = Math.max(x1, b); y0 = Math.min(y0, y); y1 = y;
  }
  const kotak = (x1 - x0 + 1) * (y1 - y0 + 1);
  return { m, w, h, x0, x1, y0, y1, penuh: kotak / (w * h), padat: isiMasker / kotak };
}
function potong(g, k) {
  const sx = g.w / k.w, sy = g.h / k.h;
  const x0 = Math.floor(k.x0 * sx), y0 = Math.floor(k.y0 * sy), w = Math.min(g.w, Math.ceil((k.x1 + 1) * sx)) - x0, h = Math.min(g.h, Math.ceil((k.y1 + 1) * sy)) - y0;
  const o = abu(w, h), luar = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    o.d[y * w + x] = g.d[(y + y0) * g.w + x + x0];
    if (!k.m[Math.min(k.h - 1, Math.floor((y + y0) / sy)) * k.w + Math.min(k.w - 1, Math.floor((x + x0) / sx))]) luar[y * w + x] = 1;
  }
  return { g: o, luar };
}
// Membagi tiap piksel dengan terang di sekitarnya: bayangan hilang, tinta tetap gelap.
function ratakanCahaya(g, luar) {
  const { w, h } = g, r = Math.max(8, Math.round(Math.min(w, h) / 28)), o = abu(w, h);
  const isi = { d: g.d, w, h };
  let latar = rata(isi, r);
  if (luar) { // di luar kertas dianggap putih, jangan sampai tepinya jadi garis hitam
    const masuk = rata({ d: Uint8Array.from(luar, v => v ? 0 : 1), w, h }, r), nilai = rata({ d: g.d.map((v, i) => luar[i] ? 0 : v), w, h }, r);
    latar = latar.map((v, i) => masuk[i] ? nilai[i] / masuk[i] : v);
  }
  const rasio = new Float32Array(w * h), his = new Array(101).fill(0);
  let n = 0;
  for (let i = 0; i < w * h; i++) {
    const v = luar && luar[i] ? 1 : Math.min(1, g.d[i] / (latar[i] || 1));
    rasio[i] = v;
    if (!(luar && luar[i])) { his[Math.floor(v * 100)]++; n++; }
  }
  // tinta tipis dan tinta tebal sama-sama ditarik sampai hitam
  let c = 0, gelap = 0;
  while (gelap < 80 && (c += his[gelap]) < n * 0.03) gelap++;
  gelap = Math.min(0.8, Math.max(0.3, gelap / 100));
  const terang = gelap + (1 - gelap) * 0.75;
  for (let i = 0; i < w * h; i++) o.d[i] = 255 * (rasio[i] - gelap) / (terang - gelap);
  return o;
}
// Seberapa "berbaris" tulisannya kalau diputar sebesar a derajat.
function skorBaris(titik, h, a) {
  const t = Math.tan(a * Math.PI / 180), jml = new Float64Array(3 * h);
  for (let i = 0; i < titik.length; i += 2) { const y = Math.round(titik[i + 1] - titik[i] * t) + h; if (y >= 0 && y < 3 * h) jml[y]++; }
  let s = 0;
  for (let i = 1; i < jml.length; i++) s += (jml[i] - jml[i - 1]) ** 2;
  return s;
}
function cariMiring(g) {
  const k = kecilkan(g, Math.min(500, g.w)), titik = [];
  for (let y = 0; y < k.h; y++) for (let x = 0; x < k.w; x++) if (k.d[y * k.w + x] < 140) titik.push(x - k.w / 2, y);
  let best = -1, a = 0;
  const coba = s => { const v = skorBaris(titik, k.h, s); if (v > best) { best = v; a = s; } };
  for (let s = -20; s <= 20; s++) coba(s);
  const kasar = a;
  for (let s = kasar - 0.8; s <= kasar + 0.8; s += 0.2) coba(s);
  return { a, skor: best / (titik.length || 1) ** 2 * k.h };
}
const putar90 = g => {
  const o = abu(g.h, g.w);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) o.d[x * o.w + g.h - 1 - y] = g.d[y * g.w + x];
  return o;
};
const balik = g => ({ d: g.d.slice().reverse(), w: g.w, h: g.h });
// Memutar a derajat sekaligus mengubah ukuran; daerah kosong jadi putih.
function putar(g, a, skala) {
  const r = a * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  const w = Math.round((Math.abs(g.w * c) + Math.abs(g.h * s)) * skala), h = Math.round((Math.abs(g.h * c) + Math.abs(g.w * s)) * skala), o = abu(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = (x - w / 2) / skala, Y = (y - h / 2) / skala, u = X * c - Y * s + g.w / 2, v = X * s + Y * c + g.h / 2;
    const i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= g.w - 1 || j >= g.h - 1) { o.d[y * w + x] = 255; continue; }
    const p = j * g.w + i, fx = u - i, fy = v - j;
    o.d[y * w + x] = (g.d[p] * (1 - fx) + g.d[p + 1] * fx) * (1 - fy) + (g.d[p + g.w] * (1 - fx) + g.d[p + g.w + 1] * fx) * fy;
  }
  return o;
}
// Membuang pinggiran kosong supaya tulisannya sebesar mungkin.
function pangkas(g) {
  const kol = new Uint32Array(g.w), bar = new Uint32Array(g.h);
  for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) if (g.d[y * g.w + x] < 110) { kol[x]++; bar[y]++; }
  const tepi = (a, min) => { let i = 0, j = a.length - 1; while (i < j && a[i] < min) i++; while (j > i && a[j] < min) j--; return [i, j]; };
  let [x0, x1] = tepi(kol, g.h * 0.004), [y0, y1] = tepi(bar, g.w * 0.004);
  if (x1 - x0 < g.w * 0.2 || y1 - y0 < 20) return g;
  const m = Math.round(g.w * 0.02);
  x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(g.w - 1, x1 + m); y1 = Math.min(g.h - 1, y1 + m);
  const o = abu(x1 - x0 + 1, y1 - y0 + 1);
  for (let y = 0; y < o.h; y++) o.d.set(g.d.subarray((y + y0) * g.w + x0, (y + y0) * g.w + x1 + 1), y * o.w);
  return o;
}
const LEBAR = 850; // lebar yang paling jarang salah baca angka di uji foto struk
// Hasil akhirnya gambar yang siap dibaca, dalam posisi tegak seperti fotonya.
function rapikan(g, { tanpaKertas = false } = {}) {
  const k = tanpaKertas ? null : cariKertas(g);
  const p = k ? potong(g, k) : { g, luar: null };
  let b = ratakanCahaya(p.g, p.luar);
  // foto rebah sekaligus miring: barisnya tegak, jadi kemiringannya diukur dari gambar yang direbahkan
  const m = cariMiring(b), n = cariMiring(putar90(b));
  b = pangkas(putar(b, Math.abs(m.a - n.a) < 1.5 || m.skor >= n.skor ? m.a : n.a, 1));
  return { g: b, kertas: !!k, sudut: m.a };
}
const ukur = (g, lebar) => g.w > lebar ? kecilkan(g, lebar) : g.w < lebar * 0.7 ? putar(g, 0, Math.min(2, lebar * 0.8 / g.w)) : g;
// Membaca posisi tegak dulu; posisi lain hanya dicoba kalau hasilnya tidak meyakinkan.
async function bacaSemuaArah(g, baca, arahnya = [0, 90, 270, 180], lebar = LEBAR) {
  let best = null;
  for (const arah of arahnya) {
    const p = arah === 0 ? g : arah === 180 ? balik(g) : arah === 90 ? putar90(g) : balik(putar90(g));
    const hasil = await baca(ukur(p, lebar));
    if (!best || hasil.confidence > best.confidence) best = { text: hasil.text, confidence: hasil.confidence, arah };
    if (best.confidence >= 65) break;
  }
  return best;
}
if (typeof module !== 'undefined') module.exports = { rapikan, bacaSemuaArah, balik, cariKertas, cariMiring, ratakanCahaya, kecilkan, putar, putar90 };
