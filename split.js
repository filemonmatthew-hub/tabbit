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
function splitBill({ people, items, servicePct = 0, taxPct = 0, discount = 0 }) {
  const share = people.map(() => 0);
  let unassigned = 0;
  for (const it of items) {
    const who = people.map((p, i) => it.who.includes(p.id) ? 1 : 0);
    if (!who.some(Boolean)) { unassigned += it.price; continue; }
    allocate(it.price, who).forEach((v, i) => share[i] += v);
  }
  const subtotal = share.reduce((a, b) => a + b, 0);
  const disc = Math.min(Math.max(0, discount), subtotal);
  const service = Math.round((subtotal - disc) * servicePct / 100);
  const tax = Math.round((subtotal - disc + service) * taxPct / 100);
  const total = subtotal - disc + service + tax;
  return { share, subtotal, discount: disc, service, tax, total, unassigned, pays: allocate(total, share) };
}
// Reads OCR text of a receipt into [{name, price}], skipping totals, tax and payment lines.
function parseReceipt(text) {
  const skip = /(sub\s*total|total|pajak|\bppn\b|\bpb1\b|\btax\b|service|diskon|disc|tunai|cash|kembali|change|debit|kredit|qris|bayar|npwp|telp|jl\.|jalan|meja|kasir|tanggal|struk|order|bill)/i;
  const out = [];
  for (const line of text.split('\n')) {
    const m = line.trim().match(/^(.*?)[\s:]+(?:rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})+|\d{4,7})(?:[.,]00)?$/i);
    if (!m || skip.test(line)) continue;
    const name = m[1].replace(/^\d+\s*[x×]?\s+/i, '').replace(/\s+@?\s*(rp\.?\s*)?[\d.,]+$/i, '').replace(/[^\p{L}\p{N}&+()' -]/gu, '').trim();
    const price = Number(m[2].replace(/[.,]/g, ''));
    if (/\p{L}{2}/u.test(name) && price >= 500 && price <= 5000000) out.push({ name, price });
  }
  return out;
}
if (typeof module !== 'undefined') module.exports = { allocate, splitBill, parseReceipt };
