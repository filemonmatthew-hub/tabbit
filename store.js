// Riwayat tagihan, status bayar, dan teks untuk dibagikan. Tidak menyentuh tampilan.
(function (root) {
  const M = typeof module !== 'undefined' ? require('./gabung.js') : root.Gabung;
  const rp = n => 'Rp' + Number(n).toLocaleString('id-ID');
  const text = (v, max) => typeof v === 'string' ? v.slice(0, max) : '';
  const empty = () => ({ bills: [], friends: [], payInfo: '' });
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const copy = v => JSON.parse(JSON.stringify(v));

  // result = hasil splitBill untuk draft ini
  function upsert(app, draft, result, today) {
    const old = app.bills.find(b => b.id === draft.id);
    const id = old ? old.id : draft.id || newId();
    const shares = draft.people.map((p, i) => {
      const before = old && old.shares.find(s => s.id === p.id);
      const payer = String(p.id) === draft.payer, amount = result.pays[i];
      // centang lama berlaku selama nominalnya sama
      return { id: p.id, name: p.name, amount, payer, paid: payer || !!(before && before.paid && !before.payer && before.amount === amount) };
    });
    const bill = { id, date: old ? old.date : today, title: text(draft.title, 40).trim(), total: result.total, shares, draft: copy({ ...draft, id }) };
    if (old) app.bills[app.bills.indexOf(old)] = bill; else app.bills.unshift(bill);
    return bill;
  }
  const togglePaid = (bill, id) => { const s = bill.shares.find(x => x.id === id); if (s && !s.payer) s.paid = !s.paid; };
  const outstanding = bill => bill.shares.reduce((t, s) => t + (s.paid ? 0 : s.amount), 0);
  const isSettled = bill => outstanding(bill) === 0;
  function remember(app, names) {
    const keys = names.map(n => n.toLowerCase());
    app.friends = names.concat(app.friends.filter(f => !keys.includes(f.toLowerCase()))).slice(0, 20);
  }
  const label = bill => bill.title || 'makan bareng';
  function askText(bill, id, payInfo) {
    const s = bill.shares.find(x => x.id === id), payer = bill.shares.find(x => x.payer);
    return [`Halo ${s.name}, bagianmu di ${label(bill)}: *${rp(s.amount)}*`,
      ...(payInfo ? ['', 'Transfer ke:', payInfo] : payer ? ['', `Transfer ke ${payer.name} ya`] : []), '', 'Makasih 🙏'].join('\n');
  }
  function groupText(bill, payInfo) {
    const payer = bill.shares.find(x => x.payer);
    return [`*Tabbit* · ${label(bill)} (total ${rp(bill.total)})`,
      ...bill.shares.map(s => `${s.name}: ${rp(s.amount)}${s.payer ? ' (bayar duluan)' : s.paid ? ' ✅ lunas' : ''}`),
      ...(payInfo ? ['', 'Transfer ke:', payInfo] : payer ? ['', `Transfer ke ${payer.name} ya 🙏`] : [])].join('\n');
  }
  function sanitize(raw) {
    const list = v => Array.isArray(v) ? v : [];
    const ok = b => b && typeof b.id === 'string' && /^\d{4}-\d\d-\d\d$/.test(b.date) && Number.isFinite(b.total) && Array.isArray(b.shares)
      && b.shares.every(s => s && typeof s.name === 'string' && Number.isFinite(s.amount) && Number.isFinite(s.id))
      && b.draft && Array.isArray(b.draft.people) && Array.isArray(b.draft.items);
    return { bills: list(raw && raw.bills).filter(ok), friends: list(raw && raw.friends).filter(f => typeof f === 'string').slice(0, 20), payInfo: text(raw && raw.payInfo, 200) };
  }
  // ---- sinkron antar perangkat
  const newest = (a, b) => b.date.localeCompare(a.date) || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
  // Tagihan yang sama diubah di dua perangkat: isi tagihan ikut satu sisi, centang lunas digabung per orang.
  function mergeBill(b, l, r) {
    b = b || {};
    const main = M.same(l.draft, b.draft) ? r : l, find = (x, id) => (x.shares || []).find(s => s.id === id);
    const shares = main.shares.map(s => {
      const [sb, sl, sr] = [b, l, r].map(x => find(x, s.id));
      if (!sl || !sr || sl.amount !== sr.amount || sl.payer !== sr.payer) return s;
      return { ...s, paid: M.pick(sb && sb.amount === s.amount ? sb.paid : false, sl.paid, sr.paid) };
    });
    return { ...main, shares };
  }
  function merge(b, l, r) {
    if (M.same(l, b)) return r;
    if (M.same(r, b)) return l;
    return sanitize({ bills: M.list(b.bills, l.bills, r.bills, newest, mergeBill), friends: M.set(b.friends, l.friends, r.friends), payInfo: M.pick(b.payInfo, l.payInfo, r.payInfo) });
  }
  // Pertama kali masuk: semua tagihan dari akun dan perangkat ini dipakai.
  const combine = (akun, hp) => sanitize({ bills: M.list([], akun.bills, hp.bills, newest, mergeBill), friends: M.set([], hp.friends, akun.friends), payInfo: akun.payInfo || hp.payInfo });
  const toBackup = app => JSON.stringify({ app: 'tabbit', format: 1, data: app });
  function fromBackup(t) {
    try { const f = JSON.parse(t); return f.app === 'tabbit' && f.data && Array.isArray(f.data.bills) ? sanitize(f.data) : null; }
    catch (e) { return null; }
  }
  const api = { merge, combine, empty, upsert, togglePaid, outstanding, isSettled, remember, askText, groupText, sanitize, toBackup, fromBackup, rp };
  if (typeof module !== 'undefined') module.exports = api; else root.Store = api;
})(this);
