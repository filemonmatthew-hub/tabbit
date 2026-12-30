// Login Google opsional dan sinkron lewat Supabase. Tanpa login, file ini tidak mengirim apa pun soal data.
// Dipakai Nibble dan Tabbit; isi file ini sama di dua repo.
(function (root) {
  const URL_ = 'https://tozapthygvqcebepanel.supabase.co', API = 'sb_publishable_QcQSQ3h7Cd_mgVJLrc3ikQ_eaY5L0Vt';
  const M = root.Gabung;

  // app: { nama, label, balik, baca(), tulis(doc), rapikan(doc), gabung(b,l,r), pertama(akun, hp), kosong(doc), sibuk(), pilih(judul, teks, tombol), toast }
  root.Akun = function (app) {
    const K = n => app.nama + '-akun-' + n;
    const get = n => { try { return JSON.parse(localStorage.getItem(K(n))); } catch (e) { return null; } };
    const set = (n, v) => v == null ? localStorage.removeItem(K(n)) : localStorage.setItem(K(n), JSON.stringify(v));
    const native = root.Android && root.Android.openLogin ? root.Android : null;
    let status = '', timer = 0, running = null, box = null, cls = {}, ready = false;

    class Putus extends Error {}  // tidak ada internet atau server bermasalah: coba lagi nanti
    class Keluar extends Error {} // sesi sudah tidak berlaku
    async function call(path, body, token) {
      const stop = new AbortController(), t = setTimeout(() => stop.abort(), 20000);
      let res, data;
      try {
        res = await fetch(URL_ + path, { method: body ? 'POST' : 'GET', signal: stop.signal, cache: 'no-store',
          headers: { apikey: API, 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body && JSON.stringify(body) });
        const text = await res.text(); data = text ? JSON.parse(text) : null;
      } catch (e) { throw new Putus('Tidak tersambung'); } finally { clearTimeout(t); }
      if (res.ok) return data;
      if (res.status === 401 || res.status === 403) throw new Keluar('Sesi habis');
      if (res.status >= 500 || res.status === 429) throw new Putus('Server sibuk');
      throw new Error((data && (data.message || data.msg || data.error_code)) || 'Gagal ' + res.status);
    }

    // ---- masuk (PKCE: kode dari Google cuma bisa ditukar oleh perangkat yang memulai)
    const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    async function login() {
      const verifier = b64(crypto.getRandomValues(new Uint8Array(48)));
      const challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
      set('masuk', { verifier, at: Date.now() });
      const u = URL_ + '/auth/v1/authorize?' + new URLSearchParams({ provider: 'google', redirect_to: native ? app.balik : location.origin + location.pathname,
        code_challenge: challenge, code_challenge_method: 's256', prompt: 'select_account' });
      if (native) native.openLogin(u); else location.assign(u);
    }
    async function finish(href) {
      const u = new URL(href), q = u.searchParams, h = new URLSearchParams(u.hash.slice(1)), start = get('masuk');
      if (!q.get('code') && !q.get('error') && !h.get('error')) return;
      if (!native) history.replaceState(null, '', location.pathname);
      set('masuk', null);
      if (!q.get('code')) return app.toast('Login dibatalkan');
      if (!start || Date.now() - start.at > 6e5) return app.toast('Login kedaluwarsa. Coba lagi ya.');
      try { keep(await call('/auth/v1/token?grant_type=pkce', { auth_code: q.get('code'), code_verifier: start.verifier })); }
      catch (e) { return app.toast('Login gagal. Coba lagi ya.'); }
      app.toast('Masuk sebagai ' + get('sesi').email); sync();
    }
    function keep(t) {
      set('sesi', { uid: t.user.id, email: t.user.email || '', access: t.access_token, refresh: t.refresh_token, exp: Date.now() + t.expires_in * 1000 });
      return t.access_token;
    }
    async function token() {
      const s = get('sesi'); if (!s) throw new Keluar();
      if (s.exp - Date.now() > 60000) return s.access;
      let t;
      try { t = await call('/auth/v1/token?grant_type=refresh_token', { refresh_token: s.refresh }); }
      catch (e) { throw e instanceof Putus ? e : new Keluar(); }
      const now = get('sesi'); if (!now || now.uid !== s.uid) throw new Keluar(); // keburu keluar
      return keep(t);
    }
    // Data di perangkat dibiarkan. "dasar" dan "pemilik" diingat, supaya masuk lagi langsung nyambung
    // dan tidak tercampur ke akun orang lain. bersih = lupakan semuanya.
    function forget(bersih) { ['sesi', 'jam', ...(bersih ? ['dasar', 'kirim', 'pemilik'] : [])].forEach(k => set(k, null)); clearTimeout(timer); status = ''; draw(); }

    // ---- sinkron
    const newId = () => b64(crypto.getRandomValues(new Uint8Array(12)));
    async function pull(tok) {
      const r = await call('/rest/v1/dokumen?select=versi,isi,kiriman&app=eq.' + app.nama, null, tok);
      return r[0] ? { versi: r[0].versi, isi: app.rapikan(r[0].isi), kiriman: r[0].kiriman || [] } : null;
    }
    // Data hasil gabungan dan dasarnya disimpan berurutan tanpa jeda. Kalau tidak, selisih saldo bisa terhitung dua kali.
    function put(doc, remote, uid) {
      if (!M.same(app.baca(), doc)) app.tulis(doc);
      set('dasar', { uid, versi: remote.versi, isi: remote.isi });
    }
    async function round() {
      for (let i = 0; i < 5; i++) {
        const tok = await token(), uid = get('sesi').uid, remote = await pull(tok);
        if (!get('sesi') || get('sesi').uid !== uid) return;
        let base = get('dasar'); if (base && base.uid !== uid) base = null;
        const sent = get('kirim');
        if (sent && sent.uid === uid && remote && remote.kiriman.includes(sent.id)) base = { uid, versi: remote.versi, isi: app.rapikan(sent.isi) };
        if (base && !remote) { forget(true); app.toast('Data online sudah dihapus. Data di perangkat ini tetap ada.'); return; }
        let local = app.baca();
        if (local && app.kosong(local) && !base) local = null;

        const owner = get('pemilik');
        if (local && !base && owner && owner !== uid) {
          const ok = await app.pilih('Data ini dari akun lain', 'Catatan di perangkat ini terakhir dipakai akun Google yang berbeda. Masukkan ke akun yang sekarang?', ['Masukkan']);
          if (ok !== 0) { await logout(true); app.toast('Tidak jadi masuk'); return; }
          set('pemilik', null); continue;
        }
        if (!local && !remote) { set('pemilik', uid); return done(); }
        let merged;
        if (!local) merged = remote.isi;
        else if (!remote) merged = local;
        else if (base) merged = app.gabung(base.isi, local, remote.isi);
        else if (M.same(local, remote.isi)) merged = local;
        else {
          merged = await app.pertama(remote.isi, local);
          if (!merged) { await logout(true); app.toast('Tidak jadi masuk'); return; }
          if (!M.same(app.baca(), local)) continue; // berubah selagi ditanya
        }
        if (remote) {
          if (!M.same(local, merged) && app.sibuk()) { schedule(2000); return; }
          put(merged, remote, uid);
        }
        set('pemilik', uid);
        if (remote && M.same(merged, remote.isi)) { set('kirim', null); return done(); }
        const id = newId(); set('kirim', { uid, id, isi: merged });
        const versi = await call('/rest/v1/rpc/simpan', { p_app: app.nama, p_versi: remote ? remote.versi : 0, p_isi: merged, p_kiriman: id }, tok);
        if (!get('sesi') || get('sesi').uid !== uid) return;
        if (versi) { set('dasar', { uid, versi, isi: merged }); set('kirim', null); if (!M.same(app.baca(), merged)) schedule(1000); return done(); }
      }
      throw new Putus('Terlalu ramai');
    }
    const done = () => { set('jam', Date.now()); status = ''; };
    // Satu tab saja yang bekerja pada satu waktu.
    const alone = fn => navigator.locks ? navigator.locks.request(app.nama + '-sinkron', fn) : fn();
    function sync() {
      if (!get('sesi')) return Promise.resolve();
      if (running) return running;
      clearTimeout(timer); timer = 0; status = 'Menyinkronkan…'; draw();
      return running = alone(round).catch(e => {
        if (e instanceof Keluar) { if (get('sesi')) { forget(); app.toast('Sesi login habis. Masuk lagi untuk lanjut sinkron.'); } }
        else if (e instanceof Putus) { status = 'Belum tersambung. Data aman di perangkat ini dan dikirim nanti.'; schedule(60000); }
        else { console.error(e); status = 'Gagal sinkron. Data di perangkat ini tetap aman.'; }
      }).finally(() => { running = null; if (status === 'Menyinkronkan…') status = ''; draw(); });
    }
    function schedule(ms) { clearTimeout(timer); timer = setTimeout(() => { timer = 0; running ? schedule(1000) : sync(); }, ms); }
    // Dipanggil setiap data disimpan.
    function changed() { if (get('sesi')) schedule(3000); }

    async function logout(quiet, bersih) {
      const s = get('sesi'); forget(bersih);
      if (s) call('/auth/v1/logout?scope=local', {}, s.access).catch(() => {});
      if (!quiet) app.toast('Sudah keluar. Data di perangkat ini tetap ada.');
    }
    async function askLogout() {
      const n = await app.pilih('Keluar dari akun?', 'Data online tetap tersimpan di akunmu. Kalau ini bukan perangkatmu, hapus juga datanya dari sini.', ['Keluar saja', 'Keluar dan hapus dari perangkat ini']);
      if (n === null) return;
      if (n === 1) {
        await sync();
        const b = get('dasar'), l = app.baca();
        if (get('sesi') && l && !(b && M.same(b.isi, l))) return app.toast('Masih ada data yang belum terkirim. Coba lagi saat ada internet.');
      }
      await logout(n === 1, n === 1);
      if (n === 1) { app.tulis(null); app.toast('Sudah keluar dan data dihapus dari perangkat ini'); }
    }
    async function erase() {
      const n = await app.pilih('Hapus data online?', 'Data ' + app.label + ' di akunmu dihapus permanen dan sinkron berhenti. Data di perangkat ini tetap ada.', ['Hapus data online']);
      if (n !== 0) return;
      try { await running; await call('/rest/v1/rpc/hapus_data', { p_app: app.nama }, await token()); forget(true); app.toast('Data online sudah dihapus'); }
      catch (e) { app.toast(e instanceof Putus ? 'Butuh internet untuk menghapus' : 'Gagal menghapus. Coba lagi ya.'); }
    }

    // ---- tampilan
    function button(text, c, fn) { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.className = c || ''; b.onclick = fn; return b; }
    function draw() {
      if (!box) return;
      const s = get('sesi'), p = document.createElement('p'), jam = get('jam');
      box.hidden = !s && !ready; p.className = cls.teks || ''; p.setAttribute('role', 'status');
      if (!s) {
        p.textContent = 'Opsional. Masuk supaya catatanmu tersimpan di akun, sama di semua perangkat, dan bisa kembali kalau HP hilang.';
        box.replaceChildren(p, button('Masuk dengan Google', cls.utama, () => login().catch(() => app.toast('Login tidak bisa dibuka di sini'))));
        return;
      }
      p.textContent = s.email + '. ' + (status || (jam ? 'Tersinkron ' + new Date(jam).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + '.' : ''));
      box.replaceChildren(p, button('Sinkronkan sekarang', cls.utama, sync), button('Keluar', cls.biasa, askLogout), button('Hapus data online', cls.bahaya, erase));
    }
    async function start(el, classes) {
      box = el; cls = classes; ready = !!get('siap'); draw();
      document.addEventListener('visibilitychange', () => document.hidden ? timer && sync() : get('sesi') && schedule(300));
      addEventListener('online', () => get('sesi') && schedule(300));
      addEventListener('storage', e => { if (e.key === K('sesi')) draw(); });
      root.akunKembali = () => { const u = native && native.takeLogin(); if (u) finish(u); };
      if (native) root.akunKembali(); else await finish(location.href);
      if (get('sesi')) sync();
      // Tombol masuk baru muncul kalau login Google memang sudah aktif di server.
      try { const c = await call('/auth/v1/settings'); ready = !!(c.external && c.external.google); set('siap', ready || null); draw(); } catch (e) {}
    }
    return { start, sync, changed, aktif: () => !!get('sesi'), keluar: () => logout(true, true) };
  };
})(this);
