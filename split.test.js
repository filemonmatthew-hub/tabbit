const test = require('node:test'), assert = require('node:assert');
const { allocate, splitBill, parseReceipt, portionLabel, parseCharges, matchCharges, findMethods, repairPrices } = require('./split.js');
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

// Real receipt: 370.000, PPN 37.000, service 12.210 (3% of price + tax), total 419.210
const bill = { people, items: [{ price: 370000, who: [1, 2, 3] }], servicePct: 3, taxPct: 10 };
test('service charged on top of tax', () => {
  const r = splitBill({ ...bill, method: 'tax-first' });
  assert.deepStrictEqual([r.tax, r.service, r.total], [37000, 12210, 419210]);
});
test('tax and service both from the price', () => {
  const r = splitBill({ ...bill, method: 'separate' });
  assert.deepStrictEqual([r.tax, r.service, r.total], [37000, 11100, 418100]);
});
test('service before or after discount', () => {
  const o = { people, items: [{ price: 100000, who: [1] }], servicePct: 5, taxPct: 10, discount: 20000 };
  assert.strictEqual(splitBill(o).total, 92400);
  assert.strictEqual(splitBill({ ...o, serviceOnGross: true }).total, 93500);
});
test('small rounding follows the receipt total, a big gap is only reported', () => {
  const near = splitBill({ ...bill, method: 'tax-first', billTotal: 419200 });
  assert.deepStrictEqual([near.total, near.rounding, near.gap, near.pays.reduce((a, b) => a + b)], [419200, -10, 0, 419200]);
  const far = splitBill({ ...bill, billTotal: 500000 });
  assert.deepStrictEqual([far.rounding, far.gap], [0, 500000 - far.total]);
});
test('works out rate and method from receipt amounts', () => {
  assert.deepStrictEqual(matchCharges({ subtotal: 370000, tax: 37000, service: 12210, total: 419210 }),
    { taxPct: 10, servicePct: 3, method: 'tax-first', serviceOnGross: false });
  assert.deepStrictEqual(matchCharges({ subtotal: 80000, tax: 8400, service: 4000 }),
    { taxPct: 10, servicePct: 5, method: 'service-first', serviceOnGross: false });
  assert.strictEqual(matchCharges({ subtotal: 370000, tax: 12345, service: 0 }), null);
});
// 1.03 x 1.1 is the same either way round, so a total alone cannot tell these two apart
test('the total alone narrows the method down', () => assert.deepStrictEqual(
  findMethods({ subtotal: 370000, servicePct: 3, taxPct: 10, total: 419210 }).map(m => m.method), ['service-first', 'tax-first']));
test('reads charges printed on a receipt', () => assert.deepStrictEqual(
  parseCharges('Subtotal (10) 370.000\nPPN 37.000\nService Charge 12.210\n----\nTotal 419.210\nTunai 500.000'),
  { subtotal: 370000, tax: 37000, service: 12210, total: 419210 }));
test('repairs one stray OCR digit using the printed subtotal', () => {
  const read = prices => repairPrices(prices.map(price => ({ price })), { subtotal: 370000, tax: 37000, service: 12210 }).map(i => i.price);
  assert.deepStrictEqual(read([715000, 70000, 110000, 90000, 25000]), [75000, 70000, 110000, 90000, 25000]);
  assert.deepStrictEqual(read([75000, 710000, 110000, 90000, 25000, 419210]), [75000, 70000, 110000, 90000, 25000]);
  assert.deepStrictEqual(read([715000, 710000, 110000, 90000, 25000]), [715000, 710000, 110000, 90000, 25000]);
});
test('joins a name with the quantity line printed under it', () => assert.deepStrictEqual(
  parseReceipt('Meja: 7 Kasir: Rina\nAir Mineral\n2 Xx 56,000 112,000\nAyam Bakar Madu\n2 x 38,000 716,000\n| Ikan Gurame\n| 1 x 14,000 14, 000 |\nTeh Tawar\n2 x 5.000\nSubtotal 212,000'),
  [{ name: 'Air Mineral', price: 112000, qty: 2 }, { name: 'Ayam Bakar Madu', price: 76000, qty: 2 }, { name: 'Ikan Gurame', price: 14000, qty: 1 }, { name: 'Teh Tawar', price: 10000, qty: 2 }]));
test('a quantity line under an already priced item only sets its quantity', () => assert.deepStrictEqual(
  parseReceipt('Nasi Goreng 50.000\n2 x 25.000\nEs Teh 5.OOO'), [{ name: 'Nasi Goreng', price: 50000, qty: 2 }, { name: 'Es Teh', price: 5000, qty: 1 }]));
test('ignores the date, the time and the closing words', () => assert.deepStrictEqual(
  parseReceipt('Warung Maju\n12/12/2026 19:20\nNo 004512\nKopi 18.000,-\nTerima kasih'), [{ name: 'Kopi', price: 18000, qty: 1 }]));
test('a misread tax label is still not a menu', () => {
  const t = 'Ikan 72.000\nSubtotal 72.000\nPB1i 10$ 7.200\nTOTAL 79.200';
  assert.deepStrictEqual([parseReceipt(t).length, parseCharges(t).tax], [1, 7200]);
});
test('drops a stray letter read from the paper edge', () => assert.deepStrictEqual(
  parseReceipt('i 2 Cah Kangkung 118.000'), [{ name: 'Cah Kangkung', price: 118000, qty: 2 }]));
