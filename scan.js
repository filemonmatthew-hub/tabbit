// Membaca struk: kamera di dalam app atau foto dari galeri, dirapikan (foto.js), lalu dibaca di HP ini juga.
// Mesin bacanya dimuat sekali dan dipakai lagi. Di APK filenya sudah ikut (lihat android/), jadi jalan offline.
const IN_APP = location.hostname === 'patungan.app';
const local = path => new URL(path, location.href).href;
const OCR_OPTS = IN_APP ? { workerPath: local('ocr/worker.min.js'), corePath: local('ocr'), langPath: local('ocr') } : {};
const BATAS_WAKTU = 60000;
let mesin = null, tidur = 0, maju = () => {};

function loadOCR() {
  return window.Tesseract ? Promise.resolve() : new Promise((ok, fail) => {
    document.head.append(el('script', { src: IN_APP ? 'ocr/tesseract.min.js' : 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js', onload: ok, onerror: fail }));
  });
}
function siapkanMesin() {
  clearTimeout(tidur);
  if (!mesin) {
    const m = mesin = loadOCR().then(() => Tesseract.createWorker('ind', 1, { ...OCR_OPTS, logger: p => maju(p) }));
    m.catch(() => { if (mesin === m) mesin = null; }); // gagal dimuat: boleh dicoba lagi
  }
  return mesin;
}
function matikanMesin() { const m = mesin; mesin = null; if (m) m.then(w => w.terminate()).catch(() => {}); }
const istirahat = () => { clearTimeout(tidur); tidur = setTimeout(matikanMesin, 180000); };
const batasi = (janji, ms) => new Promise((ok, fail) => {
  const t = setTimeout(() => fail(new Error('lama')), ms);
  janji.then(v => { clearTimeout(t); ok(v); }, e => { clearTimeout(t); fail(e); });
});

function bukaFoto(file) {
  return new Promise((ok, fail) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { try { ok(keAbu(img, 0, 0, img.naturalWidth, img.naturalHeight)); } catch (e) { fail(e); } URL.revokeObjectURL(url); };
    img.onerror = () => { URL.revokeObjectURL(url); fail(new Error('format')); };
    img.src = url;
  });
}
// Foto HP bisa 12 sampai 50 megapiksel; sisi terpanjang 2200 sudah cukup buat tulisan struk.
function keAbu(sumber, x, y, w, h) {
  const s = Math.min(1, 2200 / Math.max(w, h)), c = el('canvas', { width: Math.round(w * s), height: Math.round(h * s) });
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(sumber, x, y, w, h, 0, 0, c.width, c.height);
  const p = g.getImageData(0, 0, c.width, c.height).data, o = { d: new Uint8ClampedArray(c.width * c.height), w: c.width, h: c.height };
  for (let i = 0; i < o.d.length; i++) o.d[i] = p[i * 4] * 0.299 + p[i * 4 + 1] * 0.587 + p[i * 4 + 2] * 0.114;
  c.width = 0;
  return o;
}
function keKanvas(g) {
  const c = el('canvas', { width: g.w, height: g.h }), k = c.getContext('2d'), im = k.createImageData(g.w, g.h);
  for (let i = 0; i < g.d.length; i++) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = g.d[i]; im.data[i * 4 + 3] = 255; }
  k.putImageData(im, 0, 0);
  return c;
}
const uraikan = text => { const c = parseCharges(text); return { c, items: repairPrices(parseReceipt(text), c) }; };
const selisih = h => h.c.subtotal && h.items.length ? Math.abs(h.items.reduce((a, i) => a + i.price, 0) - h.c.subtotal) : Infinity;

async function bacaStruk(foto) {
  await new Promise(ok => setTimeout(ok, 30)); // biar tulisan "Merapikan foto" sempat tampil
  const rapi = rapikan(foto), w = await siapkanMesin();
  const baca = async g => (await w.recognize(keKanvas(g))).data;
  // kertasnya tidak ketemu berarti fotonya ramai; memutarnya cuma bikin lama
  const satu = await bacaSemuaArah(rapi.g, baca, rapi.kertas ? undefined : [0]);
  let hasil = uraikan(satu.text);
  // jumlahnya belum cocok: baca sekali lagi dengan ukuran lain, lalu pakai yang paling cocok
  if (selisih(hasil) && satu.confidence >= 60) {
    const lagi = uraikan((await bacaSemuaArah(rapi.g, baca, [satu.arah], 1200)).text);
    if (selisih(lagi) < selisih(hasil) || (selisih(lagi) === selisih(hasil) && lagi.items.length > hasil.items.length)) hasil = lagi;
  }
  return hasil;
}

let sibukBaca = false;
const TEKS_AWAL = 'Lalu ketuk nama yang ikut makan di tiap menu.';
function pesan(teks, persen) {
  $('scanMsg').textContent = teks;
  $('scanProg').hidden = persen === undefined;
  if (persen !== undefined) $('scanProg').firstElementChild.style.width = Math.round(persen) + '%';
}
async function proses(ambil) {
  if (sibukBaca) return;
  sibukBaca = true;
  $('scanBtn').disabled = $('galleryBtn').disabled = true;
  const tagihan = S;
  pesan('Merapikan foto...', 8);
  maju = p => {
    if (p.status === 'recognizing text') pesan('Membaca struk...', 35 + p.progress * 60);
    else if (/load|initializ/.test(p.status)) pesan('Menyiapkan pembaca struk, cuma sekali di awal...', 12 + (p.progress || 0) * 18);
  };
  try {
    const { c, items } = await batasi(ambil().then(bacaStruk), BATAS_WAKTU);
    maju = () => {};
    if (S !== tagihan) return; // sudah ganti tagihan selagi membaca
    if (!items.length) { pesan('Belum ada menu yang kebaca. Dekatkan kamera sampai struk memenuhi bingkai, jangan goyang, lalu coba lagi.'); return; }
    if (S.items.some(i => i.price)) {
      const mau = await pilih('Sudah ada pesanan', 'Ganti dengan hasil foto ini, atau tambahkan karena struknya panjang?', ['Ganti', 'Tambahkan']);
      if (mau === null || S !== tagihan) { pesan(TEKS_AWAL); return; }
      if (mau === 0) { S.items = []; S.rSub = S.rTax = S.rSvc = S.rTotal = S.discount = ''; }
    } else S.items = [];
    items.forEach(f => addItem(f.name, f.price, f.qty));
    for (const [k, v] of [['rSub', c.subtotal], ['rTax', c.tax], ['rSvc', c.service], ['rTotal', c.total], ['discount', c.discount]]) if (v) S[k] = String(v);
    render();
    const sub = num(S.rSub), sum = allItems();
    pesan(sub && sub !== sum ? `⚠️ Jumlah menu ${rp(sum)}, tapi subtotal di struk ${rp(sub)}. Ada menu yang salah baca atau terlewat, cek lagi.`
      : sub ? `✅ ${items.length} menu kebaca, jumlahnya cocok dengan subtotal struk ${rp(sub)}.` : `${items.length} menu kebaca. Cek lagi angkanya, bisa salah baca.`);
  } catch (e) {
    matikanMesin();
    pesan(e && e.message === 'format' ? 'File ini tidak bisa dibuka. Pakai foto JPG atau PNG.'
      : e && e.message === 'lama' ? 'Kelamaan membaca, jadi dihentikan. Coba foto lebih dekat, atau isi manual.'
      : IN_APP ? 'Gagal membaca struk. Coba lagi, atau isi manual.' : 'Pembaca struk gagal dimuat. Cek internet, lalu coba lagi.');
  } finally {
    maju = () => {}; sibukBaca = false;
    $('scanProg').hidden = true;
    $('scanBtn').disabled = $('galleryBtn').disabled = false;
    istirahat();
  }
}

// ---- kamera di dalam app
let aliran = null, bukaKe = 0;
function tutupKamera() {
  bukaKe++;
  if ($('cam').hidden) return false;
  if (aliran) aliran.getTracks().forEach(t => t.stop());
  aliran = null; $('camVideo').srcObject = null; $('cam').hidden = true;
  document.body.style.overflow = '';
  $('scanBtn').focus();
  return true;
}
async function bukaKamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { $('scanCam').click(); return; }
  const ini = ++bukaKe;
  $('cam').hidden = false; $('camShot').disabled = true; $('camTorch').hidden = true;
  $('camHint').textContent = 'Membuka kamera...';
  document.body.style.overflow = 'hidden';
  $('camClose').focus();
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1920 } } });
    if (ini !== bukaKe) { s.getTracks().forEach(t => t.stop()); return; } // keburu ditutup
    aliran = s;
    $('camVideo').srcObject = s;
    await $('camVideo').play();
    if (ini !== bukaKe) return;
    const track = s.getVideoTracks()[0], bisa = track.getCapabilities ? track.getCapabilities() : {};
    if ((bisa.focusMode || []).includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
    $('camTorch').hidden = !bisa.torch;
    $('camTorch').setAttribute('aria-pressed', false);
    $('camShot').disabled = false;
    $('camHint').textContent = 'Paskan struk di dalam bingkai';
  } catch (e) {
    if (ini !== bukaKe) return;
    tutupKamera();
    const ditolak = e && e.name === 'NotAllowedError';
    pesan(ditolak ? 'Izin kamera belum diberikan. Izinkan di pengaturan, atau pakai Dari galeri.' : 'Kamera tidak bisa dibuka. Pakai Dari galeri dulu.');
    if (!IN_APP) toast('Kamera di app belum bisa dipakai', 'Kamera HP', () => $('scanCam').click());
  }
}
// Hanya bagian di dalam bingkai (plus sedikit pinggiran) yang diambil.
function jepret() {
  const v = $('camVideo'), a = v.getBoundingClientRect(), b = $('camFrame').getBoundingClientRect();
  if (!v.videoWidth) return;
  const s = Math.max(a.width / v.videoWidth, a.height / v.videoHeight), m = b.width * 0.05; // object-fit: cover
  const kiri = (a.width - v.videoWidth * s) / 2, atas = (a.height - v.videoHeight * s) / 2;
  const x = Math.max(0, (b.left - a.left - m - kiri) / s), y = Math.max(0, (b.top - a.top - m - atas) / s);
  const w = Math.min(v.videoWidth - x, (b.width + 2 * m) / s), h = Math.min(v.videoHeight - y, (b.height + 2 * m) / s);
  const foto = keAbu(v, x, y, w, h);
  tutupKamera();
  proses(async () => foto);
}
$('scanBtn').onclick = bukaKamera;
$('galleryBtn').onclick = () => $('scan').click();
$('camClose').onclick = tutupKamera;
$('camShot').onclick = jepret;
$('camTorch').onclick = async () => {
  const nyala = $('camTorch').getAttribute('aria-pressed') !== 'true';
  try { await aliran.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: nyala }] }); $('camTorch').setAttribute('aria-pressed', nyala); } catch (e) {}
};
for (const id of ['scan', 'scanCam']) $(id).onchange = e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (file) proses(() => bukaFoto(file));
};
addEventListener('keydown', e => { if (e.key === 'Escape') tutupKamera(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && aliran) tutupKamera(); });
