// Pure bill-splitting logic (amounts in whole rupiah).
function allocate(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return weights.map(() => 0);
  const raw = weights.map(w => total * w / sum), out = raw.map(Math.floor);
  let rest = total - out.reduce((a, b) => a + b, 0);
  raw.map((v, i) => [v - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1])
    .forEach(([, i]) => { if (rest > 0 && weights[i] > 0) { out[i]++; rest--; } });
  return out;
}
// Three ways Indonesian receipts stack the service charge and the tax:
//   service-first: service on the price, tax on price + service
//   separate:      both on the price
//   tax-first:     tax on the price, service on price + tax
const METHODS = ['service-first', 'separate', 'tax-first'];
const ROUNDING_LIMIT = 1000;
function charges(subtotal, discount, servicePct, taxPct, method, serviceOnGross) {
  const net = subtotal - discount, base = serviceOnGross ? subtotal : net;
  const pc = (n, p) => Math.round(n * p / 100);
  let service, tax;
  if (method === 'tax-first') { tax = pc(net, taxPct); service = pc(base + tax, servicePct); }
  else { service = pc(base, servicePct); tax = pc(method === 'separate' ? net : net + service, taxPct); }
  return { service, tax, total: net + service + tax };
}
function splitBill({ people, items, servicePct = 0, taxPct = 0, discount = 0, method = 'service-first', serviceOnGross = false, billTotal = 0 }) {
  const share = people.map(() => 0);
  let unassigned = 0;
  for (const it of items) {
    const who = people.map((p, i) => it.who.includes(p.id) ? 1 : 0);
    if (!who.some(Boolean)) { unassigned += it.price; continue; }
    allocate(it.price, who).forEach((v, i) => share[i] += v);
  }
  const subtotal = share.reduce((a, b) => a + b, 0);
  const disc = Math.min(Math.max(0, discount), subtotal);
  const c = charges(subtotal, disc, servicePct, taxPct, method, serviceOnGross);
  // the receipt total only applies once every item has an owner
  const diff = billTotal > 0 && subtotal && !unassigned ? billTotal - c.total : 0;
  const rounding = Math.abs(diff) <= ROUNDING_LIMIT ? diff : 0;
  const total = c.total + rounding;
  return { share, subtotal, discount: disc, service: c.service, tax: c.tax, rounding, gap: diff - rounding, total, unassigned, pays: allocate(total, share) };
}
// Methods that come within rounding distance of the receipt total, closest first.
function findMethods({ subtotal, discount = 0, servicePct = 0, taxPct = 0, total }) {
  const out = [];
  for (const serviceOnGross of discount ? [false, true] : [false])
    for (const method of METHODS) {
      const diff = total - charges(subtotal, discount, servicePct, taxPct, method, serviceOnGross).total;
      if (Math.abs(diff) <= ROUNDING_LIMIT) out.push({ method, serviceOnGross, diff });
    }
  return out.sort((a, b) => Math.abs(a.diff) - Math.abs(b.diff));
}
// Works out the rates (in steps of 0.5%) and the method from the rupiah amounts on a receipt.
function matchCharges({ subtotal, discount = 0, tax = 0, service = 0, total = 0 }) {
  if (!subtotal || (!tax && !service)) return null;
  const net = subtotal - discount;
  const rate = (amount, base) => Math.round(amount / base * 200) / 2;
  const found = [];
  for (const serviceOnGross of discount ? [false, true] : [false])
    for (const method of METHODS) {
      const base = serviceOnGross ? subtotal : net;
      const servicePct = rate(service, method === 'tax-first' ? base + tax : base);
      const taxPct = rate(tax, method === 'service-first' ? net + service : net);
      const c = charges(subtotal, discount, servicePct, taxPct, method, serviceOnGross);
      const off = Math.abs(c.tax - tax) + Math.abs(c.service - service);
      if (off <= 100) found.push({ off, taxPct, servicePct, method, serviceOnGross, miss: total ? Math.abs(total - c.total) : 0 });
    }
  found.sort((a, b) => a.off - b.off || a.miss - b.miss);
  if (!found.length) return null;
  const { off, miss, ...best } = found[0];
  return best;
}
// How a person's part of one line reads on the receipt, e.g. "1 dari 2 porsi".
function portionLabel(qty = 1, people = 1) {
  if (people <= 1) return qty > 1 ? `${qty} porsi` : '';
  if (qty <= 1) return `dibagi ${people}`;
  return qty === people ? `1 dari ${qty} porsi` : `${qty} porsi dibagi ${people}`;
}
// True when dropping one digit from a gives b: the usual way OCR gets a price wrong.
const oneDigitSlip = (a, b) => { const s = String(a); return [...s].some((_, k) => s.slice(0, k) + s.slice(k + 1) === String(b)); };
// What a receipt row is about, tested in this order. The rest are menu rows.
const ROW_KINDS = [
  ['skip', /total\s*(item|qty|barang|pcs|porsi|pax)|jumlah\s*(item|barang)|npwp|\btel[ph]?\b|telepon|\bjl\b|\bjalan\b|\bmeja\b|\btable\b|\bkasir\b|cashier|\btanggal\b|\bstruk\b|\border\b|\bbill\b|receipt|\bguest\b|\bpax\b|terima\s*kasih|thank/i],
  ['subtotal', /s[uo]b\s*[-.]?\s*t[oa0t]|s\.?b\.?t[o0]ta[l!]|jumlah\s*(harga|pesanan)|taxable/i],
  ['rounding', /pembulatan|\bround(ing|ed)/i],
  ['discount', /\bdis[ck]|diskon|potongan|^\W*(promo|voucher)/i],
  ['service', /servi[cs]e?|layanan|\bs\.?c\.?(?=\s*([(\d:%]|rp|$))|\bs\.?\s?chg\b|svc/i],
  ['tax', /\b(ppn|p[bp][1iln]{1,2}|pbjt|pajak|tax|vat|[pf][.\s]\s?rest\w*)\b/i],
  ['grand', /grand\s*t[o0]t|total\s*(belanja|bayar|tagihan|akhir)|amount\s*due|balance|\bdue\b|harus\s*dibayar/i],
  ['paid', /tunai|\bcash|kembali|change|debi?e?t|kredit|credit|\bcard\b|\bedc\b|qris|gopay|\bovo\b|\bdana\b|shopeepay|bayar|\bpaid\b|\bpay\b|payment|\btendered|visa|master/i],
  ['total', /(^|[^a-z])t\W?[oa0]?ta[l1!|]|^\W*(tl|hold|b\/?fwd)\b/i],
  ['count', /^\W*(items?|pcs|qty)\s*[:.=]?\s*\d/i],
];
const MONEY = /(-\s?)?(?:rp\.?\s*|idr\s*|@\s*)?(\d{1,3}(?:\s?[.,:;]\s?\d{3})+(?!\d)|\d{1,3}(?=\s?k\b)|\d{3,7}(?![\d]))(\s?k\b)?(?:[.,]\d{2}(?!\d))?(?:,-|(-)(?!\d))?/gi;
// Splits a row into its words and its amounts. "loose" also accepts amounts printed without a separator (15000).
function readRow(raw, loose) {
  let s = raw.replace(/\t/g, '  ').replace(/(?<=\d[.,]?[oO]*)[oO](?=[.,oO\d]|\s|$)/g, '0')
    .replace(/\b\d{1,4}[/-]\d{1,2}[/-]\d{2,4}\b/g, ' ').replace(/\b\d{1,2}[:.]\d{2}([:.]\d{2})?\b(?![.,]?\d)/g, ' ')
    .replace(/-?\s?\d+([.,]\d+)?\s*%/g, ' ').replace(/^\W*\d{3,}\s*-\s*(?=\p{L})/u, '');
  const money = [];
  const words = s.replace(MONEY, (m, minus, n, k, tail, at) => {
    const plain = !/[.,:;]/.test(n) && !k, before = s.slice(0, at), after = s.slice(at + m.length);
    if (/[\p{L}\d]$/u.test(before) && !/[x×]$/i.test(before) || /^[\p{L}]{2}/u.test(after) || /^[\d/]/.test(after)) return m;
    const column = /\s{2}$/.test(before) && !/[\p{L}\d]/u.test(after); // a small amount standing alone at the right edge
    if (plain && !loose && !column && !/@/.test(m) || /^0/.test(n)) return m;
    money.push((minus || tail ? -1 : 1) * Number(n.replace(/\D/g, '')) * (k ? 1000 : 1));
    return '\u0001';
  });
  return { words, money };
}
// Reads the text of a receipt, one row per line, into its menu and its charges.
function readReceipt(text) {
  const lines = text.split('\n').map(l => l.replace(/^[^\p{L}\p{N}@+-]+/u, '').trimEnd()).filter(Boolean);
  const loose = !/\d[.,]\s?\d{3}(?!\d)/.test(text);
  const c = {}, items = [], totals = [];
  let names = null, qtyAhead = 0, last = null, closed = false, waiting = '', off = 0;
  const clean = s => s.replace(/\u0001/g, ' ').replace(/[^\p{L}\p{N}&+()'./% -]/gu, ' ').replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}(]+|[^\p{L}\p{N})]+$/gu, '').trim();
  const hasName = s => /\p{L}{2}/u.test(s);
  const setCharge = (kind, v) => {
    if (kind === 'grand') c.grand = v;
    else if (kind === 'total') totals.push(v);
    else if (kind === 'discount') c.discount = (c.discount || 0) + Math.abs(v);
    else if (kind === 'subtotal' || kind === 'count') { if (!c[kind]) c[kind] = v; }
    else if (kind === 'rounding' || kind === 'tax' || kind === 'service') c[kind] = v;
  };
  for (const [at, line] of lines.entries()) {
    const { words, money } = readRow(line, loose), found = ROW_KINDS.find(k => k[1].test(line)), kind = found && found[0];
    if (kind === 'skip') { names = null; waiting = ''; continue; }
    if (kind) {
      const v = money.at(-1);
      waiting = v === undefined && !/\d/.test(words) && kind !== 'paid' ? kind : '';
      if (v !== undefined && kind !== 'paid') setCharge(kind, v);
      if (items.length && !['discount', 'rounding'].includes(kind)) closed = true;
      names = null; last = null;
      continue;
    }
    if (waiting && money.length && !hasName(clean(words))) { setCharge(waiting, money.at(-1)); waiting = ''; continue; }
    waiting = '';
    if (closed) { // the total may be printed under a name nobody can read
      const v = money.at(-1), due = (c.subtotal || 0) - (c.discount || 0) + (c.tax || 0) + (c.service || 0);
      if (v && c.subtotal && (c.tax || c.service) && !totals.length && !c.grand && Math.abs(v - due) <= 1000) totals.push(v);
      continue;
    }
    // an amount below zero between the menus is that menu's discount
    if (money.length && money.at(-1) < 0) { off += -money.at(-1); continue; }
    // "0.264X 98,500" above "IKAN GABUS 26,004": the quantity is printed before the name
    const ahead = money.length === 1 && line.match(/^(\d{1,3}(?:[.,]\d{1,3})?)(?:\s*[x×]\s*|\s+)@?\s*(?:rp\.?\s*)?\d/i), next = ahead && lines[at + 1] && readRow(lines[at + 1], loose);
    if (next && hasName(clean(next.words)) && next.money.length && Math.abs(next.money.at(-1) - Number(ahead[1].replace(',', '.')) * money[0]) <= 100) {
      qtyAhead = Math.max(1, Math.round(Number(ahead[1].replace(',', '.')))); names = null; last = null; continue;
    }
    let label = clean(words).replace(/^0\d{2,}\s+(?=\p{L})/u, '').replace(/(?<=\p{Ll})1$/u, ' 1').replace(/^\p{L}\s+(?=\d{1,2}\s*[x×]?\s+\p{L})/iu, ''), qty = qtyAhead;
    const front = label.match(/^(\d{1,2})(?:\s*[x×]+(?=\s|$)|\s+|(?=\p{Lu}{2}))/iu), only = label.match(/^(?:[x×]\s*)?(\d{1,2})(?:\s*[x×]+)?$/i);
    if (only) { qty = Number(only[1]); label = ''; }
    else if (front && !(money.length && Number(front[1]) > 1 && (qtyAhead || money.at(-1) % Number(front[1])))) { qty = Number(front[1]); label = label.slice(front[0].length).trim(); }
    label = label.replace(/^[x×]+\s+/i, '');
    const back = label.match(/\s(?:[x×]\s*)?(\d{1,2})(?:\s*[x×]+)?$/i);
    if (back && !front && money.length > 1 && money.at(-1) === Number(back[1]) * money.at(-2)) { qty = Number(back[1]); label = label.slice(0, back.index); }
    else if (back && /[x×]/i.test(back[0])) { qty = qty || Number(back[1]); label = label.slice(0, back.index); }
    else if (back && !front && back[1] === '1' && !money[1]) label = label.slice(0, back.index);
    if (hasName(label)) {
      if (!money.length) { names = label; last = null; continue; }
    } else {
      if (!money.length) { // "0" closes a free item such as a plastic bag
        if (/(^|\s)[0oO]\s*$/.test(line)) { names = null; last = null; }
        continue;
      }
      if (last && !names) { // the unit price printed under an item that already has its price
        if (last.price === money.at(-1) || (qty && last.price === qty * money[0])) { if (qty) last.qty = qty; last = null; continue; }
      }
      if (/@/.test(line) && !names && money.length === 1) { qtyAhead = qty || 1; continue; } // "1X @8000", the name comes on the next row
      if (!names && !qty && money.length < 2) continue;
      label = names || 'Pesanan';
    }
    let price = money.at(-1);
    const unit = money.length > 1 ? money.at(-2) : 0;
    if (unit) {
      if (!qty && price % unit === 0 && price / unit < 100) qty = price / unit;
      else if (qty && price !== qty * unit && oneDigitSlip(price, qty * unit)) price = qty * unit;
      else if (price % unit === 0 && price / unit < 100 && qty * unit !== price) qty = price / unit;
    } else if (names && label === names && qty > 1 && /[x×@]/i.test(line)) price *= qty; // "2 x 5.000" without the sum
    // a topping whose price is already inside the item above
    if (last && last.unit && money.length === 1 && !qty && last.price === last.qty * (last.unit + price)) continue;
    names = null; qtyAhead = 0; last = null;
    if (items.length > 1 && !unit && price === items.reduce((t, i) => t + i.price, 0)) { c.subtotal = c.subtotal || price; closed = true; continue; } // a sum under a name we do not know
    if (price < 100 || price > 20000000) continue;
    items.push(last = { name: label, price, qty: Math.max(1, qty || 1), unit });
  }
  items.forEach(i => delete i.unit);
  const sum = items.reduce((t, i) => t + i.price, 0);
  if (off) c.discount = (c.discount || 0) + off;
  if (totals.length > 1 && !c.subtotal && totals[0] !== totals.at(-1)) c.subtotal = totals[0];
  const total = c.grand || totals.at(-1), extra = (c.tax || 0) + (c.service || 0);
  if (!c.subtotal && c.count === sum) c.subtotal = sum;
  if (extra && sum === total) { c.subtotal = sum; c.tax = c.service = 0; } // menu prices already include the tax
  if (!c.subtotal && total && !extra && items.length) c.subtotal = total + (c.discount || 0);
  if (c.subtotal && c.discount && sum - c.discount === c.subtotal) c.subtotal = sum; // printed after the discount
  const charges = {};
  for (const k of ['subtotal', 'discount', 'tax', 'service']) if (c[k]) charges[k] = c[k];
  if (total) charges.total = total;
  return { items, charges };
}
const parseReceipt = text => readReceipt(text).items;
const parseCharges = text => readReceipt(text).charges;
// OCR sometimes adds a stray digit to one price. The printed subtotal shows it:
// fix it only when dropping one digit from exactly one price makes the sum right.
function repairPrices(items, { subtotal, tax = 0, service = 0 } = {}) {
  if (!subtotal) return items;
  // a misread "Total" line can end up in the menu
  const list = items.filter(i => !(items.length > 1 && (tax || service) && i.price === subtotal + tax + service));
  const diff = list.reduce((a, i) => a + i.price, 0) - subtotal;
  if (!diff) return list;
  const fixes = list.flatMap((it, n) => {
    const to = it.price - diff;
    return to >= 500 && oneDigitSlip(it.price, to) ? [[n, to]] : [];
  });
  return fixes.length === 1 ? list.map((it, n) => n === fixes[0][0] ? { ...it, price: fixes[0][1] } : it) : list;
}
if (typeof module !== 'undefined') module.exports = { readReceipt, allocate, splitBill, parseReceipt, portionLabel, parseCharges, matchCharges, findMethods, repairPrices };
