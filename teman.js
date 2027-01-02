// Pertemanan dan chat pribadi. Teman disimpan di akun, pesan di dm.json / koleksi "dm".
import { readFileSync, writeFile } from 'node:fs';
import { siapa, idPublik, profilPublik, userDariPid, simpan, pantauHapus } from './akun.js';
import { pakaiDb, muat, simpanDb } from './db.js';
import { dorong } from './notif.js';

const FILE = new URL('./dm.json', import.meta.url);
let dm = {};
if (pakaiDb) dm = await muat('dm', FILE);
else try { dm = JSON.parse(readFileSync(FILE, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
const simpanPesan = () => pakaiDb ? simpanDb('dm', dm) : writeFile(FILE, JSON.stringify(dm), (e) => e && console.error(e.message));
const kunci = (a, b) => [a, b].sort().join('_');
pantauHapus((pid) => {
  for (const k of Object.keys(dm)) if (k.split('_').includes(pid)) delete dm[k];
  simpanPesan();
});
const terakhir = new Map();
const tanpa = (l, x) => (l || []).filter((y) => y !== x);
const json = (res, status, body) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); return true; };
async function badan(req) {
  if (!String(req.headers['content-type']).startsWith('application/json')) throw new Error('tipe');
  let s = '';
  for await (const c of req) { s += c; if (s.length > 4000) throw new Error('kebesaran'); }
  return JSON.parse(s);
}

const DIAM = 70000; // tanpa ping selama ini dianggap tidak online
const terakhirDilihat = (o) => o.privasi?.dilihat === false || !o.aktif ? null : { t: o.aktif, online: Date.now() - o.aktif < DIAM };
// Pesan dihitung "diterima" (centang dua) begitu perangkat penerima mengambil data.
function tandaiDiterima(u, saya) {
  for (const id of u.teman || []) {
    const t = dm[kunci(saya, id)]?.at(-1)?.t || 0;
    if (t > (u.diterimaDm?.[id] || 0)) { (u.diterimaDm ||= {})[id] = t; simpan(); }
  }
}

export async function teman(req, res, path) {
  if (path === '/api/notif' || path === '/api/aktif') {
    const u = siapa(req);
    if (u) tandaiDiterima(u, idPublik(u));
    if (path === '/api/notif') return false;
    // Dipanggil hanya saat aplikasi sedang dibuka di layar.
    if (u && req.method === 'POST') { u.aktif = Date.now(); simpan(); }
    return json(res, 200, {});
  }
  const m = /^\/api\/(teman|dm)(?:\/([a-f0-9]{12}))?$/.exec(path);
  if (!m) return false;
  const u = siapa(req);
  if (!u) return json(res, 401, { error: 'Login dulu' });
  const saya = idPublik(u);
  let d = {};
  if (req.method === 'POST') try { d = await badan(req); } catch { return json(res, 400, { error: 'Tidak valid' }); }
  const [, jenis] = m, pid = m[2] || String(d?.pid || '');
  const orang = (id) => { const o = userDariPid(id); return o && { ...profilPublik(o), pid: id }; };

  if (jenis === 'teman' && req.method === 'GET' && !pid) {
    const daftar = (u.teman || []).map((id) => {
      const o = orang(id), l = dm[kunci(saya, id)] || [], p = l.at(-1);
      if (p && p.t > (u.diterimaDm?.[id] || 0)) { (u.diterimaDm ||= {})[id] = p.t; simpan(); }
      // Centang pesan terakhir, hanya kalau kita yang mengirim.
      const lawan = userDariPid(id);
      const centang = p?.dari !== saya ? '' : p.t <= (lawan?.dibacaDm?.[saya] || 0) ? 'dibaca' : p.t <= (lawan?.diterimaDm?.[saya] || 0) ? 'diterima' : 'terkirim';
      return o && { ...o, online: !!terakhirDilihat(lawan || {})?.online, centang, akhir: p?.teks || '', t: p?.t || 0, belum: l.filter((x) => x.dari === id && x.t > (u.dibacaDm?.[id] || 0)).length };
    }).filter(Boolean).sort((a, b) => b.t - a.t);
    return json(res, 200, { teman: daftar, minta: (u.minta || []).map(orang).filter(Boolean) });
  }
  const lain = userDariPid(pid);
  if (!lain) return json(res, 404, { error: 'User tidak ada' });
  const berteman = () => !!u.teman?.includes(pid) && !!lain.teman?.includes(saya);

  if (jenis === 'teman') {
    if (req.method === 'POST') {
      if (lain === u) return json(res, 400, { error: 'Itu akunmu sendiri' });
      const jadi = () => {
        u.teman = [...tanpa(u.teman, pid), pid]; lain.teman = [...tanpa(lain.teman, saya), saya];
        u.minta = tanpa(u.minta, pid); lain.minta = tanpa(lain.minta, saya);
      };
      if (d.aksi === 'terima' && u.minta?.includes(pid)) jadi();
      else if (d.aksi === 'tambah' && !berteman()) {
        if (u.minta?.includes(pid)) jadi();
        else if (lain.privasi?.profil === false) return json(res, 403, { error: 'Akun ini privat' });
        else if ((lain.minta || []).length >= 100) return json(res, 429, { error: 'Permintaannya sudah penuh' });
        else {
          lain.minta = [...tanpa(lain.minta, saya), saya];
          dorong(lain, { kunci: 'm' + saya, jenis: 'sosial', judul: 'Permintaan teman', isi: profilPublik(u).nama + ' mau berteman', tujuan: 'teman' });
        }
      } else if (d.aksi === 'tolak') u.minta = tanpa(u.minta, pid);
      else if (d.aksi === 'hapus') { u.teman = tanpa(u.teman, pid); lain.teman = tanpa(lain.teman, saya); }
      simpan();
    }
    return json(res, 200, { status: lain === u ? 'diri' : berteman() ? 'teman' : u.minta?.includes(pid) ? 'masuk' : lain.minta?.includes(saya) ? 'terkirim' : 'bukan' });
  }

  if (!berteman()) return json(res, 403, { error: 'Hanya untuk teman' });
  const k = kunci(saya, pid);
  if (req.method === 'POST') {
    const teks = String(d.teks || '').trim().slice(0, 500);
    if (!teks) return json(res, 400, { error: 'Pesan kosong' });
    if (Date.now() - (terakhir.get(saya) || 0) < 700) return json(res, 429, { error: 'Pelan-pelan' });
    terakhir.set(saya, Date.now());
    const b = (dm[k] || []).find((x) => x.t === d.balas);
    dm[k] = [...(dm[k] || []), { dari: saya, teks, t: Date.now(), ...(b && { balas: { dari: b.dari, teks: b.teks.slice(0, 80) } }) }].slice(-100);
    simpanPesan();
    // Pesan yang belum dibaca ditumpuk dalam satu notifikasi.
    const belum = dm[k].filter((x) => x.dari === saya && x.t > (lain.dibacaDm?.[saya] || 0)).slice(-5);
    dorong(lain, { foto: '/foto/' + saya, baris: belum.map((x) => x.teks.replace(/\s+/g, ' ').slice(0, 100)).join('\n'), kunci: 'd' + saya, jenis: 'sosial', judul: profilPublik(u).nama, isi: teks, tujuan: 'dm-' + saya });
  }
  const t = dm[k]?.at(-1)?.t || 0;
  if (t > (u.dibacaDm?.[pid] || 0)) { (u.dibacaDm ||= {})[pid] = t; simpan(); }
  return json(res, 200, { orang: orang(pid), dilihat: terakhirDilihat(lain), saya, pesan: dm[k] || [], diterima: lain.diterimaDm?.[saya] || 0, dibaca: lain.dibacaDm?.[saya] || 0 });
}
