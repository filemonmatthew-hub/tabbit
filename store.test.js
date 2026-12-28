const test = require('node:test'), assert = require('node:assert');
const T = require('./store.js');
const draft = (o = {}) => ({ id: '', title: 'Warung Maju', people: [{ id: 1, name: 'Filemon' }, { id: 2, name: 'Budi' }, { id: 3, name: 'Sari' }],
  items: [{ id: 4, name: 'Nasi', price: 30000, qty: 1, who: [1, 2, 3] }], service: '', taxKind: '0', payer: '1', ...o });
const calc = () => ({ total: 30000, pays: [10000, 10000, 10000] });

test('simpan membuat satu catatan, simpan lagi memperbarui', () => {
  const app = T.empty(), d = draft();
  const a = T.upsert(app, d, calc(), '2026-12-28'); d.id = a.id;
  T.upsert(app, { ...d, title: 'Baru' }, calc(), '2026-12-29');
  assert.equal(app.bills.length, 1); assert.equal(app.bills[0].title, 'Baru'); assert.equal(app.bills[0].date, '2026-12-28');
});
test('yang bayar duluan dianggap lunas, sisanya belum', () => {
  const app = T.empty(), b = T.upsert(app, draft(), calc(), '2026-12-28');
  assert.equal(T.outstanding(b), 20000); assert.equal(T.isSettled(b), false);
  T.togglePaid(b, 2); assert.equal(T.outstanding(b), 10000);
  T.togglePaid(b, 3); assert.equal(T.isSettled(b), true);
  T.togglePaid(b, 3); assert.equal(T.isSettled(b), false);
});
test('centang lunas tetap ada setelah tagihan diubah, kecuali nominalnya berubah', () => {
  const app = T.empty(), d = draft(), b = T.upsert(app, d, calc(), '2026-12-28'); d.id = b.id;
  T.togglePaid(b, 2); T.togglePaid(b, 3);
  const c = T.upsert(app, d, { total: 35000, pays: [10000, 10000, 15000] }, '2026-12-28');
  assert.deepEqual(c.shares.map(s => s.paid), [true, true, false]);
});
test('teman diingat tanpa dobel, yang terbaru di depan', () => {
  const app = T.empty();
  T.remember(app, ['Budi', 'Sari']); T.remember(app, ['budi', 'Tono']);
  assert.deepEqual(app.friends, ['budi', 'Tono', 'Sari']);
});
test('teks tagih menyebut nominal dan rekening', () => {
  const app = T.empty(), b = T.upsert(app, draft(), calc(), '2026-12-28');
  const one = T.askText(b, 2, 'BCA 123 a.n. Filemon');
  assert.match(one, /Budi/); assert.match(one, /Rp10\.000/); assert.match(one, /BCA 123/); assert.match(one, /Warung Maju/);
  const all = T.groupText(b, '');
  assert.match(all, /Filemon: Rp10\.000 \(bayar duluan\)/); assert.match(all, /Transfer ke Filemon/);
});
test('backup bolak-balik dan file salah ditolak', () => {
  const app = T.empty(); T.upsert(app, draft(), calc(), '2026-12-28'); app.payInfo = 'GoPay 08';
  assert.deepEqual(T.fromBackup(T.toBackup(app)), app);
  for (const bad of ['', 'x', '{}', '{"app":"nibble","data":{}}']) assert.equal(T.fromBackup(bad), null, bad);
  assert.equal(T.fromBackup('{"app":"tabbit","data":{"bills":[null,{"id":1}],"friends":[5,"A"]}}').bills.length, 0);
});
