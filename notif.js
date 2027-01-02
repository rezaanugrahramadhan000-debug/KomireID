// Kotak notifikasi per akun, daftar komik yang diikuti, dan pengecekan chapter baru.
import { readFileSync } from 'node:fs';
import { siapa, simpan, semuaUser, itemSeason, belumBaca, sidikSesi } from './akun.js';
import { kirimFcm } from './fcm.js';

const PENGUMUMAN = new URL('./pengumuman.json', import.meta.url);
const pengumuman = () => { try { return JSON.parse(readFileSync(PENGUMUMAN, 'utf8')); } catch { return []; } };
const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); return true; };

// Item dengan kunci sama (mis. pesan dari teman yang sama) diganti, bukan ditumpuk.
export function dorong(u, { kunci, jenis = 'umum', judul, isi, tujuan = '', ...tambahan }) {
  if (!u) return;
  const id = kunci || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const item = { id, jenis, judul, isi: String(isi).slice(0, 120), tujuan, t: Date.now(), ...tambahan };
  u.kotak = [item, ...(u.kotak || []).filter((x) => x.id !== id)].slice(0, 50);
  simpan(u);
  kirimKe(u, item);
}
// Hanya perangkat yang sesinya masih login yang menerima push.
async function kirimKe(u, item) {
  for (const p of (u.fcm || []).filter((x) => u.sesi.includes(x.sesi))) {
    if (!await kirimFcm({ token: p.token }, item)) { u.fcm = u.fcm.filter((x) => x !== p); simpan(u); }
  }
}
export const kirimUmum = (item) => kirimFcm({ topic: 'umum' }, item);

// Pengingat streak: pukul 20.00 WIB kalau hari ini belum membaca.
function itemStreak(u) {
  const hari = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
  const t = Date.parse(hari + 'T20:00:00+07:00');
  return u && Date.now() >= t && belumBaca(u) ? [{ id: 'streak' + hari, jenis: 'streak', judul: 'Jaga streak bacamu', isi: 'Hari ini kamu belum membaca. Baca satu chapter yuk.', tujuan: 'beranda', t }] : [];
}

// Season dan streak tidak disimpan, jadi dipush berkala. Yang sudah dikirim diingat selama server hidup
// (dengan waktu kirim, supaya catatannya bisa dibuang lagi dan tidak menumpuk di memori).
const terkirim = new Map();
export async function cekTerjadwal() {
  if (terkirim.size > 2000) {
    const kedaluwarsa = Date.now() - 86400000;
    for (const [k, t] of terkirim) { if (t < kedaluwarsa) terkirim.delete(k); else break; }
  }
  const baru = (x, kunci) => Date.now() - x.t < 3600000 && !terkirim.has(kunci) && (terkirim.set(kunci, Date.now()), true);
  for (const x of itemSeason()) if (baru(x, x.id)) await kirimUmum(x);
  for (const u of semuaUser()) for (const x of itemStreak(u)) if (baru(x, x.id + u.sesi[0])) await kirimKe(u, x);
}

export async function notif(req, res, path, versi) {
  if (path !== '/api/notif' && path !== '/api/pantau' && path !== '/api/fcm') return false;
  const u = siapa(req);
  if (path === '/api/notif') {
    const umum = pengumuman().map((x) => ({ id: 'p' + x.id, jenis: 'umum', judul: x.judul, isi: x.isi, tujuan: 'beranda', t: x.t }));
    return json(res, 200, { kini: Date.now(), versi: versi(), daftar: [...(u?.kotak || []), ...umum, ...itemSeason(), ...itemStreak(u)].sort((a, b) => b.t - a.t).slice(0, 50) });
  }
  if (!u) return json(res, 401, { error: 'Login dulu' });
  if (req.method !== 'POST' || !String(req.headers['content-type']).startsWith('application/json')) return json(res, 400, { error: 'Tidak valid' });
  let s = '', d;
  for await (const c of req) { s += c; if (s.length > 60000) return json(res, 413, { error: 'Kepanjangan' }); }
  try { d = JSON.parse(s); } catch { return json(res, 400, { error: 'Tidak valid' }); }
  if (path === '/api/fcm') {
    const token = String(d.token || '');
    if (!/^[\w:-]{20,4096}$/.test(token)) return json(res, 400, { error: 'Token tidak valid' });
    // Satu perangkat hanya untuk akun yang terakhir login.
    for (const x of semuaUser()) if (x.fcm) x.fcm = x.fcm.filter((p) => p.token !== token);
    u.fcm = [...(u.fcm || []), { token, sesi: sidikSesi(req) }].slice(-5);
    simpan();
    return json(res, 200, {});
  }
  const lama = u.pantau || {};
  u.pantau = Object.fromEntries((Array.isArray(d.komik) ? d.komik : []).slice(0, 100)
    .filter((x) => x && /^[\w%-]{1,180}$/.test(x.id))
    .map((x) => [x.id, { judul: String(x.judul || '').slice(0, 150), ch: lama[x.id]?.ch ?? null }]));
  simpan(u);
  return json(res, 200, {});
}

// terbaru(id) mengembalikan nomor chapter tertinggi. Tiap komik dicek sekali per putaran, satu per satu.
let jalan = false;
export async function cekKomikBaru(terbaru) {
  if (jalan) return;
  jalan = true;
  try {
    const ids = new Set(semuaUser().flatMap((u) => Object.keys(u.pantau || {})));
    for (const id of ids) {
      let n;
      try { n = await terbaru(id); } catch (e) { console.error('cek komik', id, e.message); continue; }
      if (!Number.isFinite(n)) continue;
      for (const u of semuaUser()) {
        const p = u.pantau?.[id];
        if (!p) continue;
        if (p.ch !== null && n > p.ch) dorong(u, { kunci: 'k' + id, jenis: 'chapter', judul: p.judul || 'Komik favorit', isi: `Chapter ${n} sudah tersedia`, tujuan: 'komik-' + id });
        if (p.ch === null || n > p.ch) { p.ch = n; simpan(u); }
      }
      await new Promise((r) => setTimeout(r, 1500));
    }
  } finally { jalan = false; }
}
