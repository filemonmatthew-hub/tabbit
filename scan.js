// Membaca struk: kamera di dalam app atau foto dari galeri, lalu dibaca di HP ini juga (baca.js, model di folder ocr/).
// Mesinnya dimuat sekali dan dipakai lagi. Di APK filenya sudah ikut, jadi jalan tanpa internet.
const IN_APP = location.hostname === 'patungan.app';
const BATAS_WAKTU = 90000;
let mesin = null, tidur = 0, maju = () => {};

const muatSkrip = src => new Promise((ok, fail) => document.head.append(el('script', { src, onload: ok, onerror: () => fail(new Error('muat')) })));
// Mesin di latar belakang. Bentuknya { baca(gambar), tutup() }.
function mesinLatar() {
  return new Promise((ok, fail) => {
    const w = new Worker('baca-kerja.js'), tunggu = new Map(); let id = 0;
    const gagal = e => { w.terminate(); for (const t of tunggu.values()) t.fail(e); tunggu.clear(); fail(e); };
    w.onerror = () => gagal(new Error('latar'));
    w.onmessage = ({ data: p }) => {
      if (p.muat) return maju('muat', p.muat);
      if (p.gagal) return gagal(new Error(p.gagal));
      if (p.siap) return ok({ tutup: () => w.terminate(), baca: g => new Promise((ok, fail) => { tunggu.set(++id, { ok, fail }); w.postMessage({ id, g }, [g.d.buffer]); }) });
      if (p.maju) return maju('baca', p.maju);
      const t = tunggu.get(p.id); tunggu.delete(p.id);
      if (t) p.salah ? t.fail(new Error(p.salah)) : t.ok(p.teks);
    };
  });
}
// Cadangan untuk HP yang worker-nya tidak jalan: layar tersendat sebentar, tapi struknya tetap terbaca.
async function mesinDepan() {
  if (!window.ort) await muatSkrip('ocr/ort.wasm.min.js');
  if (!window.muatPembaca) await muatSkrip('baca.js');
  const p = await muatPembaca(ort, new URL('ocr/', location.href).href, n => maju('muat', n));
  return { tutup() {}, baca: g => p.baca(g, n => maju('baca', n)) };
}
function siapkanMesin() {
  clearTimeout(tidur);
  if (!mesin) {
    const m = mesin = mesinLatar().catch(mesinDepan);
    m.catch(() => { if (mesin === m) mesin = null; }); // gagal dimuat: boleh dicoba lagi
  }
  return mesin;
}
function matikanMesin() { const m = mesin; mesin = null; if (m) m.then(p => p.tutup()).catch(() => {}); }
const istirahat = () => { clearTimeout(tidur); tidur = setTimeout(matikanMesin, 180000); };
const batasi = (janji, ms) => new Promise((ok, fail) => {
  const t = setTimeout(() => fail(new Error('lama')), ms);
  janji.then(v => { clearTimeout(t); ok(v); }, e => { clearTimeout(t); fail(e); });
});

function bukaFoto(file) {
  return new Promise((ok, fail) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { try { ok(kePiksel(img, 0, 0, img.naturalWidth, img.naturalHeight)); } catch (e) { fail(e); } URL.revokeObjectURL(url); };
    img.onerror = () => { URL.revokeObjectURL(url); fail(new Error('format')); };
    img.src = url;
  });
}
// Foto HP bisa 12 sampai 50 megapiksel; sisi terpanjang 2400 sudah cukup buat tulisan struk.
function kePiksel(sumber, x, y, w, h) {
  const s = Math.min(1, 2400 / Math.max(w, h)), c = el('canvas', { width: Math.round(w * s), height: Math.round(h * s) });
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(sumber, x, y, w, h, 0, 0, c.width, c.height);
  const o = { d: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
  c.width = 0;
  return o;
}
async function bacaStruk(foto) {
  const p = await siapkanMesin();
  const { items, charges } = readReceipt(await p.baca(foto));
  return { c: charges, items: repairPrices(items, charges) };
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
  pesan('Membuka foto...', 5);
  maju = (tahap, n) => tahap === 'baca' ? pesan('Membaca struk...', 30 + n * 68) : pesan('Menyiapkan pembaca struk, cuma sekali di awal...', 8 + n * 20);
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
// Bagian di dalam bingkai (plus sedikit pinggiran) dari gambar video.
function cuplikan() {
  const v = $('camVideo'), a = v.getBoundingClientRect(), b = $('camFrame').getBoundingClientRect();
  const s = Math.max(a.width / v.videoWidth, a.height / v.videoHeight), m = b.width * 0.05; // object-fit: cover
  const kiri = (a.width - v.videoWidth * s) / 2, atas = (a.height - v.videoHeight * s) / 2;
  const x = Math.max(0, (b.left - a.left - m - kiri) / s), y = Math.max(0, (b.top - a.top - m - atas) / s);
  return kePiksel(v, x, y, Math.min(v.videoWidth - x, (b.width + 2 * m) / s), Math.min(v.videoHeight - y, (b.height + 2 * m) / s));
}
// Foto sungguhan dari kamera jauh lebih tajam daripada gambar video. Kalau HP-nya tidak bisa, pakai gambar video.
async function jepret() {
  if (!$('camVideo').videoWidth || $('camShot').disabled) return;
  const ini = bukaKe;
  $('camShot').disabled = true; $('camHint').textContent = 'Tahan sebentar, jangan goyang...';
  let foto = cuplikan();
  const track = aliran.getVideoTracks()[0];
  if (window.ImageCapture && track) {
    try { const besar = await bukaFoto(await batasi(new ImageCapture(track).takePhoto(), 5000)); if (Math.max(besar.w, besar.h) >= Math.max(foto.w, foto.h)) foto = besar; } catch (e) {}
  }
  if (ini !== bukaKe) return; // sudah dibatalkan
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
