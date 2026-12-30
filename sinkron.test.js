const test = require('node:test'), assert = require('node:assert');
const S = require('./store.js'), copy = v => JSON.parse(JSON.stringify(v));
const bill = (id, date = '2026-12-28') => ({ id, date, title: id, total: 30, shares: [1, 2, 3].map(i => ({ id: i, name: 'T' + i, amount: 10, payer: i === 1, paid: i === 1 })), draft: { people: [{ id: 1, name: 'T1' }], items: [] } });
const base = () => S.sanitize({ bills: [bill('b1')], friends: ['Budi'], payInfo: 'BCA' });
test('tagihan baru dari dua perangkat dua-duanya ada', () => {
  const b = base(), l = copy(b), r = copy(b); l.bills.unshift(bill('b2')); r.bills.unshift(bill('b3', '2026-12-29'));
  assert.deepEqual(S.merge(b, l, r).bills.map(x => x.id), ['b3', 'b2', 'b1']);
});
test('centang lunas orang berbeda di dua perangkat digabung', () => {
  const b = base(), l = copy(b), r = copy(b); l.bills[0].shares[1].paid = true; r.bills[0].shares[2].paid = true;
  assert.ok(S.isSettled(S.merge(b, l, r).bills[0]));
});
test('isi tagihan yang diubah dipakai utuh, centang dengan nominal lama tidak ikut', () => {
  const b = base(), l = copy(b), r = copy(b); l.bills[0].shares[1].paid = true;
  r.bills[0].draft.items = [{ name: 'x', price: 60, who: [1, 2, 3] }]; r.bills[0].total = 60; r.bills[0].shares.forEach(s => s.amount = 20);
  const m = S.merge(b, l, r).bills[0]; assert.equal(m.total, 60); assert.deepEqual(m.shares.map(s => s.amount), [20, 20, 20]); assert.equal(m.shares[1].paid, false);
});
test('hapus dihormati dan info pembayaran ikut yang berubah', () => {
  const b = base(), l = copy(b), r = copy(b); l.bills = []; r.payInfo = 'GoPay';
  const m = S.merge(b, l, r); assert.equal(m.bills.length, 0); assert.equal(m.payInfo, 'GoPay');
});
test('pertama masuk menggabungkan semuanya', () => {
  const m = S.combine(base(), S.sanitize({ bills: [bill('z9')], friends: ['Ani'], payInfo: '' }));
  assert.equal(m.bills.length, 2); assert.deepEqual(m.friends.sort(), ['Ani', 'Budi']); assert.equal(m.payInfo, 'BCA');
});
