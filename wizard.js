const $ = id => document.getElementById(id);
const rp = n => 'Rp' + n.toLocaleString('id-ID');
const num = v => Number(String(v).replace(/\D/g, '')) || 0;
const pct = v => Math.min(100, Math.max(0, parseFloat(String(v).replace(',', '.')) || 0));
const fresh = () => ({ people: [], items: [], service: '', taxKind: '10', taxCustom: '', discount: '', payer: '', next: 1, method: 'service-first', gross: false, rTax: '', rSvc: '', rTotal: '', rSub: '', sig: '', id: '', title: '', demo: false });
const COLORS = ['#f0553a', '#3d37f0', '#a13fd6', '#d97a00', '#0a8f73', '#e0357e', '#4f7a14', '#1479b8'];
const METHOD_TEXT = [
  ['service-first', 'Service dulu, baru pajak', 'Pajak dihitung dari harga + service. Sesuai aturan PBJT.'],
  ['separate', 'Dua-duanya dari harga awal', 'Pajak dan service tidak saling dihitung.'],
  ['tax-first', 'Pajak dulu, baru service', 'Service dihitung dari harga + pajak.']];
const TAXES = [['10', '10%', 'Restoran'], ['11', '11%', 'PPN belanja'], ['12', '12%', 'PPN barang mewah'], ['0', '0%', 'Sudah termasuk'], ['c', 'Lainnya', 'Isi sendiri']];
let S = fresh();
try { const d = JSON.parse(localStorage.getItem('patungan')); if (d && Array.isArray(d.people)) S = { ...S, ...d }; } catch (e) {}

function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
}
const taxPct = () => pct(S.taxKind === 'c' ? S.taxCustom : S.taxKind);
function calc() {
  return splitBill({ people: S.people, items: S.items, servicePct: pct(S.service), taxPct: taxPct(), discount: num(S.discount),
    method: S.method, serviceOnGross: S.gross, billTotal: num(S.rTotal) });
}
const allItems = () => S.items.reduce((a, i) => a + i.price, 0);
// Re-reads the rates when the receipt amounts or the orders change, so manual choices are kept otherwise.
function autoMatch() {
  const subtotal = allItems(), discount = Math.min(num(S.discount), subtotal);
  const sig = [subtotal, discount, S.rTax, S.rSvc, S.rTotal].join();
  if (sig === S.sig) return false;
  S.sig = sig;
  if (!subtotal) return false;
  const tax = num(S.rTax), service = num(S.rSvc), total = num(S.rTotal);
  let m = matchCharges({ subtotal, discount, tax, service, total });
  if (m) {
    const t = String(m.taxPct);
    if (['10', '11', '12', '0'].includes(t)) S.taxKind = t;
    else { S.taxKind = 'c'; S.taxCustom = t; }
    S.service = m.servicePct ? String(m.servicePct) : '';
  } else if (total && !tax && !service) {
    m = findMethods({ subtotal, discount, servicePct: pct(S.service), taxPct: taxPct(), total })[0];
  }
  if (!m) return false;
  S.method = m.method; S.gross = m.serviceOnGross;
  return true;
}
function matchMessage(r) {
  const tax = num(S.rTax), service = num(S.rSvc), total = num(S.rTotal);
  if (!tax && !service && !total) return '';
  if (!allItems()) return 'Isi pesanannya dulu.';
  if (num(S.rSub) && num(S.rSub) !== allItems()) return `⚠️ Jumlah menu ${rp(allItems())}, subtotal di struk ${rp(num(S.rSub))}. Cek harga di langkah Pesanan.`;
  if (r.unassigned) return 'Pilih dulu siapa yang makan tiap menu.';
  const off = [[tax, r.tax, 'pajak'], [service, r.service, 'service'], [total, r.total, 'total']].filter(([a, b]) => a && a !== b);
  if (off.length) return '⚠️ Belum sama: ' + off.map(([a, b, n]) => `${n} ${rp(b)} vs struk ${rp(a)}`).join(', ') + '. Cek lagi harga menunya.';
  return r.rounding ? `✅ Sama dengan struk (pembulatan ${rp(r.rounding)})` : '✅ Sama persis dengan struk';
}
const color = p => COLORS[S.people.indexOf(p) % COLORS.length];
function avatar(p) {
  const a = el('span', { className: 'av', textContent: [...p.name][0].toUpperCase(), ariaHidden: 'true' });
  a.style.setProperty('--c', color(p));
  return a;
}
function toggle(p, on, click) {
  const b = el('button', { type: 'button', onclick: click }, avatar(p), p.name);
  b.style.setProperty('--c', color(p));
  b.setAttribute('aria-pressed', on);
  return b;
}
function renderPeople() {
  $('people').replaceChildren(...S.people.map(p => el('button', { type: 'button', className: 'friend', ariaLabel: 'Hapus ' + p.name, onclick: () => {
    S.people = S.people.filter(x => x !== p);
    S.items.forEach(i => i.who = i.who.filter(id => id !== p.id));
    if (S.payer === String(p.id)) S.payer = '';
    render();
  } }, avatar(p), el('span', { textContent: p.name }))));
  $('payers').replaceChildren(...(S.people.length ? S.people.map(p => toggle(p, S.payer === String(p.id), () => {
    S.payer = S.payer === String(p.id) ? '' : String(p.id);
    render();
  })) : [el('span', { className: 'hint', textContent: 'Tambah teman dulu.' })]));
}
function renderItems() {
  $('items').replaceChildren(...S.items.map(it => {
    const name = el('input', { className: 'grow', value: it.name, placeholder: 'Nama pesanan', ariaLabel: 'Nama pesanan', oninput: e => { it.name = e.target.value; update(); } });
    const price = el('input', { className: 'price', inputMode: 'numeric', value: it.price ? it.price.toLocaleString('id-ID') : '', placeholder: 'Harga', ariaLabel: 'Harga',
      oninput: e => { it.price = num(e.target.value); e.target.value = it.price ? it.price.toLocaleString('id-ID') : ''; update(); } });
    const del = el('button', { type: 'button', className: 'x', textContent: '✕', ariaLabel: 'Hapus pesanan', onclick: () => { S.items = S.items.filter(x => x !== it); render(); } });
    const who = el('div', { className: 'who' }, ...S.people.map(p => toggle(p, it.who.includes(p.id), () => {
      it.who = it.who.includes(p.id) ? it.who.filter(i => i !== p.id) : [...it.who, p.id];
      render();
    })));
    if (S.people.length > 1) who.append(el('button', { type: 'button', className: 'all', textContent: 'Semua', onclick: () => { it.who = S.people.map(p => p.id); render(); } }));
    if (!it.who.length) who.append(el('span', { className: 'need', textContent: S.people.length ? 'Ketuk siapa yang makan ini' : 'Tambah teman dulu di langkah Teman' }));
    const step = d => () => { it.qty = Math.min(99, Math.max(1, (it.qty || 1) + d)); render(); };
    const qty = el('div', { className: 'qty' }, el('span', { textContent: 'Porsi' }),
      el('button', { type: 'button', textContent: '−', ariaLabel: 'Kurangi porsi', onclick: step(-1) }),
      el('b', { textContent: it.qty || 1 }),
      el('button', { type: 'button', textContent: '＋', ariaLabel: 'Tambah porsi', onclick: step(1) }));
    return el('div', { className: 'item' }, el('div', { className: 'row' }, name, price, del), qty, who);
  }));
}
function renderTax() {
  $('taxSeg').replaceChildren(...TAXES.map(([v, big, small]) => {
    const b = el('button', { type: 'button', onclick: () => { S.taxKind = v; render(); } }, el('b', { textContent: big }), el('small', { textContent: small }));
    b.setAttribute('aria-pressed', S.taxKind === v);
    return b;
  }));
  $('methodSeg').replaceChildren(...METHOD_TEXT.map(([v, title, note]) => {
    const b = el('button', { type: 'button', onclick: () => { S.method = v; render(); } }, title, el('small', { textContent: note }));
    b.setAttribute('aria-pressed', S.method === v);
    return b;
  }));
  $('taxCustomWrap').hidden = S.taxKind !== 'c';
  $('taxCustomWrap').style.display = S.taxKind === 'c' ? 'block' : 'none';
}
const line = (a, b, cls = '') => el('div', { className: 'line ' + cls }, el('span', { textContent: a }), el('b', { textContent: b }));
const dash = () => el('div', { className: 'dash' });
function update() {
  if (autoMatch()) { renderTax(); $('service').value = S.service; $('taxCustom').value = S.taxCustom; }
  $('grossWrap').hidden = !num(S.discount);
  $('gross').checked = S.gross;
  const r = calc(), box = $('result'), ready = S.people.length && r.subtotal;
  box.replaceChildren();
  if (!ready) box.append(dash(), el('p', { className: 'center', textContent: 'Struknya masih kosong. Tambah teman dan pesanan, atau ketuk "Coba contoh".' }));
  else {
    box.append(el('p', { className: 'center', textContent: new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) }), dash());
    S.people.forEach((p, i) => {
      const eaten = S.items.filter(it => it.price && it.who.includes(p.id)).map(it => {
        const part = portionLabel(it.qty, it.who.length);
        return (it.name || 'Pesanan') + (part ? ` (${part})` : '');
      });
      const head = line(p.name, rp(r.pays[i]));
      if (S.payer === String(p.id)) head.firstChild.append(el('span', { className: 'stamp', textContent: 'BAYAR DULU' }));
      box.append(el('div', { className: 'person' }, avatar(p), el('div', {}, head, el('small', { textContent: eaten.join(', ') || 'tidak pesan apa-apa' }))));
    });
    box.append(dash(), line('Subtotal', rp(r.subtotal)));
    if (r.discount) box.append(line('Diskon', '-' + rp(r.discount)));
    const service = r.service && line(`Service ${pct(S.service)}%` + (S.method === 'tax-first' ? ' (dari harga+pajak)' : ''), rp(r.service));
    const tax = r.tax && line(`Pajak ${taxPct()}%`, rp(r.tax));
    box.append(...(S.method === 'tax-first' ? [tax, service] : [service, tax]).filter(Boolean));
    if (r.rounding) box.append(line('Pembulatan', (r.rounding < 0 ? '-' : '+') + rp(Math.abs(r.rounding))));
    box.append(dash(), line('TOTAL', rp(r.total), 'total'));
  }
  if (r.unassigned) box.append(el('p', { className: 'warn', textContent: rp(r.unassigned) + ' belum ada yang pilih, jadi belum dihitung.' }));
  if (r.gap) box.append(el('p', { className: 'warn', textContent: 'Total struk ' + rp(num(S.rTotal)) + ', beda ' + rp(Math.abs(r.gap)) + '. Cek langkah Biaya.' }));
  $('matchMsg').textContent = matchMessage(r);
  $('barTotal').textContent = rp(r.total);
  if (window.onBill) onBill(r, ready);
  try { localStorage.setItem('patungan', JSON.stringify(S)); } catch (e) {}
}
// One step per screen; the bottom bar moves between them.
const STEPS = ['Teman', 'Pesanan', 'Biaya', 'Struk'];
let step = 0;
function go(n) {
  step = Math.min(3, Math.max(0, n));
  document.querySelectorAll('.step').forEach((x, i) => x.hidden = i !== step);
  $('tabs').replaceChildren(...STEPS.map((t, i) => {
    const b = el('button', { type: 'button', textContent: t, className: i < step ? 'done' : '', onclick: () => go(i) });
    if (i === step) b.setAttribute('aria-current', 'step');
    return b;
  }));
  $('back').hidden = step === 0;
  if (window.onBill) $('bar').hidden = step === 3;
  if (window.onBill) { $('demo').hidden = step === 3; if (step === 0) renderFriends(); update(); }
  $('next').hidden = step === 3;
  scrollTo(0, 0);
}
// Used by the Android back button: true when there was a previous step.
function backStep() { if (!step) return false; go(step - 1); return true; }
function render() {
  renderPeople(); renderItems(); renderTax();
  for (const k of ['service', 'taxCustom', 'discount']) $(k).value = S[k];
  for (const k of ['rTax', 'rSvc', 'rTotal']) $(k).value = S[k] ? num(S[k]).toLocaleString('id-ID') : '';
  $('title').value = S.title;
  update();
}
function addItem(name = '', price = 0, qty = 1) { S.items.push({ id: S.next++, name, price, qty, who: [] }); }

$('title').oninput = e => { S.title = e.target.value; update(); };
$('addPerson').onsubmit = e => {
  e.preventDefault();
  const name = $('pname').value.trim();
  if (name) { S.people.push({ id: S.next++, name }); $('pname').value = ''; render(); renderFriends(); }
};
$('addItem').onclick = () => { addItem(); render(); $('items').lastChild.querySelector('input').focus(); };
for (const k of ['service', 'taxCustom', 'discount']) $(k).oninput = e => { S[k] = e.target.value; update(); };
for (const k of ['rTax', 'rSvc', 'rTotal']) $(k).oninput = e => {
  S[k] = String(num(e.target.value) || '');
  e.target.value = S[k] ? Number(S[k]).toLocaleString('id-ID') : '';
  update();
};
$('gross').onchange = e => { S.gross = e.target.checked; update(); };
$('back').onclick = () => go(step - 1);
$('next').onclick = () => {
  if (step === 0 && !S.people.length) { $('pname').focus(); $('pname').placeholder = 'Isi nama dulu ya'; return; }
  go(step + 1);
};
function confirmTwice(b, label, action) {
  if (b.dataset.sure) { delete b.dataset.sure; b.textContent = label; action(); return; }
  b.dataset.sure = 1; b.textContent = 'Yakin ganti semua?';
  setTimeout(() => { delete b.dataset.sure; b.textContent = label; }, 3000);
}
function clearAll() { S = fresh(); $('copyMsg').textContent = ''; $('scanMsg').textContent = 'Lalu ketuk nama yang ikut makan di tiap menu.'; }
function loadDemo() {
  clearAll();
  S.demo = true; S.title = 'Contoh';
  S.people = ['Filemon', 'Budi', 'Sari'].map(name => ({ id: S.next++, name }));
  const [a, b, c] = S.people.map(p => p.id);
  [['Nasi Goreng', 50000, [a, b], 2], ['Ayam Bakar', 32000, [c], 1], ['Es Teh Manis', 15000, [a, b, c], 3]].forEach(([n, p, who, q]) => { addItem(n, p, q); S.items.at(-1).who = who; });
  S.service = '5'; S.payer = String(a);
  render();
  go(3);
}
$('demo').onclick = e => S.people.length || S.items.length ? confirmTwice(e.target, '✨ Contoh', loadDemo) : loadDemo();
$('reset').onclick = e => confirmTwice(e.target, 'Mulai baru', () => { clearAll(); render(); go(0); });
$('copy').onclick = async () => {
  const r = calc();
  if (!r.total) { $('copyMsg').textContent = 'Belum ada yang bisa disalin.'; return; }
  const payer = S.people.find(p => String(p.id) === S.payer);
  const text = ['*Tabbit*' + (S.title ? ' · ' + S.title : '') + ' (total ' + rp(r.total) + ')',
    ...S.people.map((p, i) => p === payer ? `${p.name}: ${rp(r.pays[i])} (sudah bayar duluan)` : `${p.name}: ${rp(r.pays[i])}`),
    ...(A.payInfo ? ['', 'Transfer ke:', A.payInfo] : payer ? ['', 'Transfer ke ' + payer.name + ' ya 🙏'] : []),
    ...(r.unassigned ? ['', 'Belum dihitung: ' + rp(r.unassigned)] : [])].join('\n');
  shareText(text);
};

// Receipt photo: OCR runs in the browser; the library is loaded only when needed.
// The Android app ships the OCR files itself (see android/), so it works offline.
const IN_APP = location.hostname === 'patungan.app';
const local = path => new URL(path, location.href).href;
const OCR_OPTS = IN_APP ? { workerPath: local('ocr/worker.min.js'), corePath: local('ocr'), langPath: local('ocr') } : {};
function loadOCR() {
  return window.Tesseract ? Promise.resolve() : new Promise((ok, fail) => {
    document.head.append(el('script', { src: IN_APP ? 'ocr/tesseract.min.js' : 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js', onload: ok, onerror: fail }));
  });
}
$('scanBtn').onclick = () => $('scan').click();
$('scan').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  $('scanBtn').disabled = true;
  $('scanMsg').textContent = 'Membaca struk... pertama kali agak lama.';
  try {
    await loadOCR();
    const worker = await Tesseract.createWorker('ind', 1, OCR_OPTS);
    const { data } = await worker.recognize(file);
    await worker.terminate();
    const found = parseReceipt(data.text);
    const c = parseCharges(data.text);
    repairPrices(found, c).forEach(f => addItem(f.name, f.price, f.qty));
    if (c.subtotal) S.rSub = String(c.subtotal);
    for (const [k, v] of [['rTax', c.tax], ['rSvc', c.service], ['rTotal', c.total], ['discount', c.discount]]) if (v) S[k] = String(v);
    render();
    const sub = num(S.rSub), sum = allItems();
    $('scanMsg').textContent = found.length ? (sub && sub !== sum ? `⚠️ Jumlah menu ${rp(sum)}, tapi subtotal di struk ${rp(sub)}. Ada harga yang salah baca, cek lagi.`
      : sub ? `✅ Pesanan terbaca, jumlahnya cocok dengan subtotal struk ${rp(sub)}.` : 'Pesanan terbaca. Cek lagi angkanya, bisa salah baca.') : 'Tidak ada pesanan yang terbaca. Coba foto lebih terang dan lurus, atau isi manual.';
  } catch (err) {
    $('scanMsg').textContent = 'Gagal membaca struk. Cek internet, atau isi manual.';
  }
  $('scanBtn').disabled = false; e.target.value = '';
};
if (window.Android) $('copy').textContent = 'Bagikan teks';
render();
go(0);
