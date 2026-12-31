// Beranda, detail tagihan, gambar struk, dan pengaturan. Wizard-nya ada di index.html.
const APPKEY = 'tabbit-app';
let A, akun = null;
function loadApp() {
  A = Store.empty();
  try { const d = JSON.parse(localStorage.getItem(APPKEY)); if (d) A = Store.sanitize(d); }
  catch (e) { try { localStorage.setItem(APPKEY + '-rusak', localStorage.getItem(APPKEY)); localStorage.removeItem(APPKEY); } catch (e2) {} } // yang rusak disimpan terpisah, jangan dianggap "semua dihapus"
}
loadApp();
const saveApp = () => { try { localStorage.setItem(APPKEY, JSON.stringify(A)); if (akun) akun.changed(); } catch (e) { toast('Gagal menyimpan. Cek ruang penyimpanan.'); } };
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const niceDate = d => new Date(d + 'T12:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
let view = 'home', openId = null;

let toastT;
function toast(msg, label, fn) {
  const b = $('toastBtn');
  $('toastText').textContent = msg; b.hidden = !label; b.textContent = label || '';
  b.onclick = () => { $('toast').hidden = true; fn(); };
  $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $('toast').hidden = true, label ? 6000 : 2500);
}
let askYes, askCancel = null;
function closeAsk() { $('ask').hidden = true; const alt = $('askAlt'); if (alt) alt.remove(); const c = askCancel; askCancel = null; if (c) c(); }
// Dialog dengan satu atau dua pilihan; hasilnya nomor pilihan, atau null kalau batal.
const pilih = (title, msg, labels) => new Promise(ok => {
  ask(title, msg, labels[0], () => ok(0)); askCancel = () => ok(null);
  if (labels[1]) $('ask').firstElementChild.append(el('button', { type: 'button', id: 'askAlt', textContent: labels[1], onclick: () => { askCancel = null; closeAsk(); ok(1); } }));
});
function ask(title, msg, yes, fn) { closeAsk(); $('askTitle').textContent = title; $('askText').textContent = msg; $('askYes').textContent = yes; askYes = fn; $('ask').hidden = false; $('askNo').focus(); }

function show(v) {
  view = v;
  for (const k of ['home', 'detail', 'settings']) $('v-' + k).hidden = v !== k;
  $('wizard').hidden = $('bar').hidden = $('tabs').hidden = v !== 'wizard';
  $('homeBtn').hidden = v === 'home'; $('gear').hidden = v !== 'home'; $('demo').hidden = !(v === 'wizard' && step < 3);
  if (v === 'home') renderHome();
  if (v === 'detail') renderDetail();
  if (v === 'settings') renderSettings();
  scrollTo(0, 0);
}

// ---- beranda
const hasDraft = () => (S.people.length || S.items.length) && !S.demo && !A.bills.some(b => b.id === S.id);
function renderHome() {
  const open = A.bills.filter(b => !Store.isSettled(b));
  $('owed').textContent = rp(open.reduce((t, b) => t + Store.outstanding(b), 0));
  $('owedNote').textContent = open.length ? `dari ${open.length} tagihan yang belum lunas` : A.bills.length ? 'Semua tagihan udah lunas 🎉' : 'Belum ada tagihan';
  $('resume').hidden = !hasDraft();
  $('empty').hidden = !!A.bills.length;
  $('billList').replaceChildren(...A.bills.map(b => {
    const done = Store.isSettled(b), paid = b.shares.filter(s => s.paid).length;
    const fill = el('i'); fill.style.width = paid / b.shares.length * 100 + '%';
    return el('button', { type: 'button', className: 'billcard' + (done ? ' done' : ''), onclick: () => { openId = b.id; show('detail'); } },
      el('span', { className: 'btop' }, el('b', { textContent: b.title || 'Makan bareng' }), el('b', { className: 'amt', textContent: rp(b.total) })),
      el('small', { textContent: `${niceDate(b.date)} · ${b.shares.map(s => s.name).join(', ')}` }),
      el('span', { className: 'prog' }, fill),
      el('small', { className: 'state', textContent: done ? 'LUNAS' : `${paid} dari ${b.shares.length} lunas · kurang ${rp(Store.outstanding(b))}` }));
  }));
}
function startNew() {
  const go1 = () => { clearAll(); render(); go(0); show('wizard'); };
  if (hasDraft()) ask('Buang draft?', 'Ada tagihan yang belum selesai. Mulai baru akan menghapusnya.', 'Mulai baru', go1); else go1();
}

// ---- dipanggil wizard setiap angkanya berubah
function onBill(result, ready) {
  $('toDetail').disabled = $('shareImg').disabled = !ready || !!result.unassigned;
  if (view !== 'wizard' || step !== 3 || !ready || result.unassigned || S.demo) return;
  const bill = Store.upsert(A, S, result, today());
  S.id = bill.id;
  Store.remember(A, S.people.map(p => p.name));
  saveApp();
  try { localStorage.setItem('patungan', JSON.stringify(S)); } catch (e) {}
}
function renderFriends() {
  const used = S.people.map(p => p.name.toLowerCase()), rest = A.friends.filter(f => !used.includes(f.toLowerCase())).slice(0, 8);
  $('friendsWrap').hidden = !rest.length;
  $('friends').replaceChildren(...rest.map(name => el('button', { type: 'button', textContent: '＋ ' + name, onclick: () => { S.people.push({ id: S.next++, name }); render(); renderFriends(); } })));
}

// ---- bagikan
async function shareText(t) {
  if (window.Android) return window.Android.share(t);
  if (navigator.share) { try { return await navigator.share({ text: t }); } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(t); toast('Tersalin. Tempel di chat.'); }
  catch (e) { $('copyBox').value = t; $('copySheet').hidden = false; $('copyBox').select(); }
}
function drawReceipt(b) {
  const items = b.draft.items, W = 720, P = 48, c = document.createElement('canvas'), g = c.getContext('2d');
  const mono = (size, bold) => `${bold ? 700 : 400} ${size}px 'Space Mono', monospace`;
  const wrap = (t, max) => { const out = ['']; for (const w of t.split(' ')) { const next = (out.at(-1) + ' ' + w).trim(); if (g.measureText(next).width > max && out.at(-1)) out.push(w); else out[out.length - 1] = next; } return out; };
  g.font = mono(20);
  const rows = b.shares.map(s => ({ s, lines: wrap(items.filter(it => it.price && it.who.includes(s.id)).map(it => it.name || 'Pesanan').join(', ') || '-', W - P * 2) }));
  g.font = mono(22);
  const pay = A.payInfo ? A.payInfo.split('\n').flatMap(l => wrap(l, W - P * 2)) : [];
  c.width = W; c.height = 250 + rows.reduce((t, r) => t + 66 + r.lines.length * 28, 0) + 130 + (pay.length ? 70 + pay.length * 32 : 0) + 60;
  g.fillStyle = '#3d37f0'; g.fillRect(0, 0, W, c.height);
  g.fillStyle = '#fffdf6'; g.fillRect(20, 20, W - 40, c.height - 40);
  let y = 84;
  const text = (t, x, font, color = '#1b231f', align = 'left') => { g.font = font; g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y); };
  const dash = () => { g.strokeStyle = '#b9b6a8'; g.setLineDash([10, 8]); g.lineWidth = 3; g.beginPath(); g.moveTo(P, y); g.lineTo(W - P, y); g.stroke(); y += 44; };
  text('T A B B I T', W / 2, mono(34, true), '#3d37f0', 'center'); y += 44;
  text((b.title || 'Makan bareng').slice(0, 34), W / 2, mono(26, true), '#1b231f', 'center'); y += 34;
  text(niceDate(b.date), W / 2, mono(20), '#6b756f', 'center'); y += 30; dash();
  for (const { s, lines } of rows) {
    text(s.name + (s.payer ? ' (bayar dulu)' : s.paid ? ' (lunas)' : ''), P, mono(26, true)); text(rp(s.amount), W - P, mono(26, true), '#1b231f', 'right'); y += 32;
    for (const l of lines) { text(l, P, mono(20), '#6b756f'); y += 28; }
    y += 34;
  }
  dash();
  text('TOTAL', P, mono(36, true)); text(rp(b.total), W - P, mono(36, true), '#1b231f', 'right'); y += 34;
  text('sudah termasuk pajak dan service', P, mono(18), '#6b756f'); y += 30;
  if (pay.length) { dash(); text('Transfer ke:', P, mono(22, true)); y += 34; for (const l of pay) { text(l, P, mono(22)); y += 32; } }
  // potong sisa kertas di bawah
  const cut = document.createElement('canvas'), x = cut.getContext('2d');
  cut.width = W; cut.height = Math.ceil(y + 40);
  x.fillStyle = '#3d37f0'; x.fillRect(0, 0, W, cut.height);
  x.drawImage(c, 0, 0, W, cut.height - 20, 0, 0, W, cut.height - 20);
  return cut;
}
async function shareImage(b) {
  if (!b) return toast('Lengkapi dulu pesanannya.');
  await document.fonts.ready;
  const canvas = drawReceipt(b), name = 'tabbit-' + b.date + '.png';
  if (window.Android && Android.shareImage) return Android.shareImage(canvas.toDataURL('image/png').split(',')[1]);
  const blob = await new Promise(ok => canvas.toBlob(ok, 'image/png'));
  const file = new File([blob], name, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { return await navigator.share({ files: [file] }); } catch (e) { if (e.name === 'AbortError') return; } }
  download(name, blob);
  toast('Gambar struk diunduh');
}
function download(name, blob) {
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---- detail tagihan
function renderDetail() {
  const b = A.bills.find(x => x.id === openId);
  if (!b) return show('home');
  const done = Store.isSettled(b);
  $('dTitle').textContent = b.title || 'Makan bareng';
  $('dMeta').textContent = `${niceDate(b.date)} · total ${rp(b.total)}`;
  $('dStatus').textContent = done ? 'LUNAS' : 'Kurang ' + rp(Store.outstanding(b));
  $('dStatus').className = 'status' + (done ? ' done' : '');
  $('dList').replaceChildren(...b.shares.map(s => {
    const p = b.draft.people.find(x => x.id === s.id) || s, av = el('span', { className: 'av', textContent: [...s.name][0].toUpperCase() });
    av.style.setProperty('--c', COLORS[Math.max(0, b.draft.people.indexOf(p)) % COLORS.length]);
    const actions = el('div', { className: 'pactions' });
    if (s.payer) actions.append(el('span', { className: 'tag', textContent: 'Bayar duluan' }));
    else {
      if (!s.paid) actions.append(el('button', { type: 'button', textContent: 'Tagih', ariaLabel: 'Tagih ' + s.name, onclick: () => shareText(Store.askText(b, s.id, A.payInfo)) }));
      const t = el('button', { type: 'button', className: 'tick', textContent: s.paid ? '✓ Lunas' : 'Tandai lunas', onclick: () => {
        Store.togglePaid(b, s.id); saveApp(); renderDetail(); if (Store.isSettled(b)) party(); } });
      t.setAttribute('aria-pressed', s.paid); actions.append(t);
    }
    return el('li', {}, av, el('span', { className: 'pname' }, s.name, el('b', { textContent: rp(s.amount) })), actions);
  }));
  $('payHint').hidden = !!A.payInfo || done;
}
function party() {
  for (let i = 0; i < 40; i++) {
    const p = el('i', { className: 'confetti' });
    p.style.cssText = `left:${Math.random() * 100}vw;background:${['#d2fb4e', '#3d37f0', '#ff6a4d', '#15142b'][i % 4]};animation-delay:${Math.random() * .4}s;--x:${Math.random() * 120 - 60}px`;
    document.body.append(p); setTimeout(() => p.remove(), 2300);
  }
  toast('Semua udah bayar. Beres!');
}

// ---- pengaturan & backup
function renderSettings() {
  $('payInfo').value = A.payInfo;
  if ($('installCard')) $('installCard').hidden = !installer; // tidak ada di APK
}
function restore(t) {
  const data = Store.fromBackup(t);
  if (!data) return toast('Ini bukan file backup Tabbit');
  const apply = () => { A = data; saveApp(); show('home'); toast('Data dipulihkan'); };
  if (A.bills.length) ask('Ganti data sekarang?', 'Riwayat di perangkat ini diganti dengan isi file backup.', 'Pulihkan', apply); else apply();
}

$('payInfo').oninput = e => { A.payInfo = e.target.value.slice(0, 200); saveApp(); };
$('backup').onclick = () => {
  const name = 'tabbit-backup-' + today() + '.json', body = Store.toBackup(A);
  if (window.Android && Android.saveFile) return Android.saveFile(name, 'application/json', body);
  download(name, new Blob([body], { type: 'application/json' })); toast('Backup tersimpan');
};
window.fileSaved = () => toast('Backup tersimpan');
$('restore').onclick = () => $('file').click();
$('file').onchange = () => { const f = $('file').files[0]; $('file').value = ''; if (!f) return; if (f.size > 5e6) return toast('File terlalu besar'); f.text().then(restore); };
$('wipe').onclick = () => ask('Hapus semua data?', akun.aktif() ? 'Data di perangkat ini dihapus dan kamu keluar dari akun. Data online tetap ada.' : 'Riwayat tagihan, daftar teman, dan info pembayaran hilang permanen.', 'Hapus', () => { akun.keluar(); wipeLocal(); });
function wipeLocal() {
  A = Store.empty(); clearAll(); render(); try { localStorage.removeItem(APPKEY); localStorage.removeItem('patungan'); } catch (e) {} show('home'); }

$('newBill').onclick = startNew;
$('resume').onclick = () => { render(); go(S.items.length ? 1 : 0); show('wizard'); };
$('tryDemo').onclick = () => { if (hasDraft()) return ask('Buang draft?', 'Contoh akan menggantikan tagihan yang belum selesai.', 'Lihat contoh', () => { loadDemo(); show('wizard'); }); loadDemo(); show('wizard'); };
$('homeBtn').onclick = () => show('home');
$('gear').onclick = () => show('settings');
$('toDetail').onclick = () => { if (S.demo) return toast('Ini cuma contoh, jadi tidak disimpan.'); openId = S.id; show('detail'); };
$('shareImg').onclick = () => shareImage(S.demo ? { title: 'Contoh', date: today(), total: calc().total, draft: S, shares: S.people.map((p, i) => ({ id: p.id, name: p.name, amount: calc().pays[i], payer: String(p.id) === S.payer })) } : A.bills.find(x => x.id === S.id));
$('dImage').onclick = () => shareImage(A.bills.find(x => x.id === openId));
$('dText').onclick = () => shareText(Store.groupText(A.bills.find(x => x.id === openId), A.payInfo));
$('dSetPay').onclick = () => { show('settings'); $('payInfo').focus(); };
$('dEdit').onclick = () => { const b = A.bills.find(x => x.id === openId); S = { ...fresh(), ...JSON.parse(JSON.stringify(b.draft)) }; render(); go(1); show('wizard'); };
$('dDelete').onclick = () => {
  const i = A.bills.findIndex(x => x.id === openId), [b] = A.bills.splice(i, 1);
  if (S.id === b.id) { clearAll(); render(); }
  saveApp(); show('home');
  toast('Tagihan dihapus', 'Urungkan', () => { A.bills.splice(i, 0, b); saveApp(); show('home'); });
};
$('askNo').onclick = closeAsk;
$('askYes').onclick = () => { const fn = askYes; askCancel = null; closeAsk(); fn(); };
$('copyClose').onclick = () => $('copySheet').hidden = true;
addEventListener('keydown', e => { if (e.key === 'Escape') { closeAsk(); $('copySheet').hidden = true; } });

// Tombol kembali Android: true kalau masih ada yang bisa dimundurkan.
backStep = function () {
  if (tutupKamera()) return true;
  if (!$('ask').hidden || !$('copySheet').hidden) { closeAsk(); $('copySheet').hidden = true; return true; }
  if (view === 'home') return false;
  if (view === 'wizard' && step) { go(step - 1); return true; }
  show('home'); return true;
};

let installer;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installer = e; if (view === 'settings') renderSettings(); });
$('install').onclick = () => { installer.prompt(); installer = null; $('installCard').hidden = true; };
if (window.Android) document.querySelectorAll('.webonly').forEach(x => x.remove());
else if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
// hitung jumlah pengunjung web (Vercel Web Analytics), cuma alamat halaman tanpa isi data; tidak jalan di APK
if (!window.Android && location.protocol === 'https:') {
  window.va = window.va || function () { (window.vaq = window.vaq || []).push(arguments); };
  va('beforeSend', e => ({ ...e, url: e.url.split(/[?#]/)[0] }));
  const s = document.createElement('script'); s.defer = true; s.src = '/_vercel/insights/script.js'; document.head.append(s);
}
show('home');

// Tab lain menyimpan data: pakai yang terbaru.
const redraw = () => { if (view !== 'wizard') show(view); };
addEventListener('storage', e => { if (e.key === APPKEY) { loadApp(); redraw(); } });
akun = Akun({
  nama: 'tabbit', label: 'Tabbit', balik: 'com.filemon.patungan://login',
  baca: () => { try { return localStorage.getItem(APPKEY) ? Store.sanitize(JSON.parse(JSON.stringify(A))) : null; } catch (e) { return null; } },
  tulis(doc) { if (!doc) return wipeLocal(); localStorage.setItem(APPKEY, JSON.stringify(doc)); A = Store.sanitize(JSON.parse(JSON.stringify(doc))); redraw(); },
  rapikan: Store.sanitize, gabung: Store.merge, pertama: Store.combine,
  kosong: d => !d.bills.length && !d.friends.length && !d.payInfo,
  sibuk: () => view === 'wizard' || !$('ask').hidden || document.activeElement === $('payInfo') || (!$('toast').hidden && !$('toastBtn').hidden),
  pilih, toast });
akun.start($('akun'), { teks: 'lead', utama: 'main', biasa: '', bahaya: 'danger' }).then(cekKartu);
function cekKartu() { $('akunKartu').hidden = $('akun').hidden; }
new MutationObserver(cekKartu).observe($('akun'), { attributes: true, attributeFilter: ['hidden'] }); cekKartu();
