// Gabung tiga arah: dasar = keadaan terakhir yang sama-sama diketahui, lokal = perangkat ini, jauh = akun.
// Dipakai Nibble dan Tabbit; isi file ini sama di dua repo.
(function (root) {
  // Bentuk tetap untuk membandingkan: urutan kunci diabaikan karena database mengubahnya.
  const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.keys(x).sort().map(n => [n, x[n]])) : x) ?? 'null';
  const same = (a, b) => canon(a ?? null) === canon(b ?? null);
  // Yang berubah menang. Kalau dua-duanya berubah, perangkat ini menang.
  const pick = (b, l, r) => same(l, b) ? r : l;
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

  function map(b, l, r, both = pick) {
    b = isObj(b) ? b : {}; l = isObj(l) ? l : {}; r = isObj(r) ? r : {};
    const out = {};
    for (const k of new Set([...Object.keys(l), ...Object.keys(r)])) {
      const v = same(l[k], b[k]) ? r[k] : same(r[k], b[k]) ? l[k]
        : l[k] === undefined ? r[k] : r[k] === undefined ? l[k] : both(b[k], l[k], r[k]); // ubah menang dari hapus
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  // Daftar berisi {id}. Hapus dihormati, tambahan dari dua sisi dipertahankan.
  function list(b, l, r, order, both) {
    b = b || []; l = l || []; r = r || [];
    if (same(l, b)) return r;
    if (same(r, b)) return l;
    const by = a => Object.fromEntries(a.map(x => [x.id, x]));
    return Object.values(map(by(b), by(l), by(r), both)).sort(order);
  }
  function set(b, l, r) {
    b = b || []; l = l || []; r = r || [];
    if (same(l, b)) return r;
    if (same(r, b)) return l;
    return [...new Set([...l, ...r])].filter(x => !b.includes(x) || (l.includes(x) && r.includes(x)));
  }
  const api = { canon, same, pick, map, list, set };
  if (typeof module !== 'undefined') module.exports = api; else root.Gabung = api;
})(this);
