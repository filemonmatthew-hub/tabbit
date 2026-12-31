// Membaca struk di latar belakang (Web Worker), supaya layar tidak macet. Isinya sama dengan yang dipakai scan.js kalau worker tidak bisa jalan.
importScripts('ocr/ort.wasm.min.js', 'baca.js');
const siap = muatPembaca(ort, new URL('ocr/', self.location.href).href, n => postMessage({ muat: n }));
siap.then(() => postMessage({ siap: true }), e => postMessage({ gagal: String(e && e.message || e) }));
onmessage = async ({ data: { id, g } }) => {
  try { postMessage({ id, teks: await (await siap).baca(g, n => postMessage({ id, maju: n })) }); }
  catch (e) { postMessage({ id, salah: String(e && e.message || e) }); }
};
