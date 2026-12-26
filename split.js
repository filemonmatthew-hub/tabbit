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
// Reads the printed subtotal, discount, tax, service and total from OCR text.
function parseCharges(text) {
  const kinds = [['subtotal', /sub\s*-?\s*total/i], ['discount', /disc|diskon|potongan/i], ['service', /servi[cs]e|layanan/i],
    ['tax', /\b(ppn|pb1|pbjt|pajak|tax)\b/i], ['total', /^\W*(grand\s*)?total\b/i]];
  const out = {};
  for (const line of text.split('\n')) {
    const kind = kinds.find(k => k[1].test(line));
    const nums = line.match(/\d{1,3}(?:[.,]\s?\d{3})+|\d{3,7}/g);
    if (kind && nums) out[kind[0]] = Number(nums.at(-1).replace(/\D/g, ''));
  }
  return out;
}
// How a person's part of one line reads on the receipt, e.g. "1 dari 2 porsi".
function portionLabel(qty = 1, people = 1) {
  if (people <= 1) return qty > 1 ? `${qty} porsi` : '';
  if (qty <= 1) return `dibagi ${people}`;
  return qty === people ? `1 dari ${qty} porsi` : `${qty} porsi dibagi ${people}`;
}
// Reads OCR text of a receipt into [{name, price, qty}], skipping totals, tax and payment lines.
function parseReceipt(text) {
  const skip = /(sub\s*total|total|pajak|\bppn\b|\bpb1\b|\btax\b|service|layanan|pembulatan|diskon|disc|tunai|cash|kembali|change|debit|kredit|qris|bayar|npwp|telp|jl\.|jalan|meja|kasir|tanggal|struk|order|bill)/i;
  const out = [];
  for (const line of text.split('\n')) {
    const m = line.trim().match(/^(.*?)[\s:]+(?:rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})+|\d{4,7})(?:[.,]00)?$/i);
    if (!m || skip.test(line)) continue;
    // quantity is written before the name ("2 x Nasi") or with the unit price ("Nasi 2 x 25.000")
    const q = m[1].match(/^(\d{1,2})\s*[x×]?\s+/i) || m[1].match(/\s(\d{1,2})\s*[x×]\s*@?\s*(?:rp\.?\s*)?[\d.,]+$/i);
    const qty = Math.max(1, q ? Number(q[1]) : 1);
    const name = m[1].replace(/^\d+\s*[x×]?\s+/i, '').replace(/\s+\d{1,2}\s*[x×]\s*@?\s*(rp\.?\s*)?[\d.,]+$/i, '').replace(/\s+@?\s*(rp\.?\s*)?[\d.,]+$/i, '').replace(/[^\p{L}\p{N}&+()' -]/gu, '').trim();
    const price = Number(m[2].replace(/[.,]/g, ''));
    if (/\p{L}{2}/u.test(name) && price >= 500 && price <= 5000000) out.push({ name, price, qty });
  }
  return out;
}
// OCR sometimes adds a stray digit to one price. The printed subtotal shows it:
// fix it only when dropping one digit from exactly one price makes the sum right.
function repairPrices(items, { subtotal, tax = 0, service = 0 } = {}) {
  if (!subtotal) return items;
  // a misread "Total" line can end up in the menu
  const list = items.filter(i => !(items.length > 1 && (tax || service) && i.price === subtotal + tax + service));
  const diff = list.reduce((a, i) => a + i.price, 0) - subtotal;
  if (!diff) return list;
  const fixes = list.flatMap((it, n) => {
    const from = String(it.price), to = it.price - diff;
    const slip = to >= 500 && [...from].some((_, k) => from.slice(0, k) + from.slice(k + 1) === String(to));
    return slip ? [[n, to]] : [];
  });
  return fixes.length === 1 ? list.map((it, n) => n === fixes[0][0] ? { ...it, price: fixes[0][1] } : it) : list;
}
if (typeof module !== 'undefined') module.exports = { allocate, splitBill, parseReceipt, portionLabel, parseCharges, matchCharges, findMethods, repairPrices };
