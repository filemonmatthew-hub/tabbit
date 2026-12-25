const test = require('node:test'), assert = require('node:assert');
const { allocate, splitBill, parseReceipt, portionLabel } = require('./split.js');
const people = [{ id: 1 }, { id: 2 }, { id: 3 }];
test('rounding never loses a rupiah', () => assert.deepStrictEqual(allocate(100, [1, 1, 1]), [34, 33, 33]));
test('service then tax, shared by what each person ordered', () => {
  const r = splitBill({ people, servicePct: 5, taxPct: 10, items: [{ price: 30000, who: [1] }, { price: 20000, who: [2] }, { price: 30000, who: [1, 2, 3] }] });
  assert.deepStrictEqual([r.subtotal, r.service, r.tax, r.total], [80000, 4000, 8400, 92400]);
  assert.deepStrictEqual(r.pays, [46200, 34650, 11550]);
});
test('discount applies first; unassigned items are reported', () => {
  const r = splitBill({ people, discount: 10000, taxPct: 10, items: [{ price: 50000, who: [1] }, { price: 7000, who: [] }] });
  assert.deepStrictEqual([r.total, r.unassigned, r.pays], [44000, 7000, [44000, 0, 0]]);
});
test('reads menu lines and skips totals', () => assert.deepStrictEqual(
  parseReceipt('WARUNG MAJU\n2 x Nasi Goreng 50.000\nEs Teh Manis Rp 8.000\nSubtotal 58.000\nPB1 10% 5.800\nTOTAL 63.800\nTunai 100.000'),
  [{ name: 'Nasi Goreng', price: 50000, qty: 2 }, { name: 'Es Teh Manis', price: 8000, qty: 1 }]));
test('reads quantity written with the unit price', () => assert.deepStrictEqual(
  parseReceipt('Kopi Susu 2 x 25.000 50.000'), [{ name: 'Kopi Susu', price: 50000, qty: 2 }]));
test('portion labels', () => assert.deepStrictEqual(
  [[1, 1], [2, 1], [1, 2], [2, 2], [2, 3]].map(a => portionLabel(...a)),
  ['', '2 porsi', 'dibagi 2', '1 dari 2 porsi', '2 porsi dibagi 3']));
