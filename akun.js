// Akun Google, EXP, koin, leaderboard, dan toko border. Data di MongoDB (kalau MONGODB_URI diisi) atau users.json.
import { randomBytes, createHash } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { pakaiDb, muat, simpanDb } from './db.js';
import { dorong } from './notif.js';

const CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '102384719584-ghi78e9rhpf1ffd7ao21t9jgjqh21cfc.apps.googleusercontent.com';
const FILE = process.env.USERS_FILE || new URL('./users.json', import.meta.url);
const XP = 20, KOIN = 10, JEDA = 20000;
// Hanya akun Google dengan email ini yang bisa membuka admin panel.
const OWNER = 'rezaanugrahramadhan34@gmail.com';
const owner = (u) => !!u && u.email === OWNER;
export const BORDER = [
  { id: 'polos', nama: 'Polos', kat: 'Dasar', desk: 'Tanpa hiasan', harga: 0 },
  { id: 'ombak', nama: 'Kristal Es', kat: 'Elemen', desk: 'Kepingan salju dan kristal dingin', harga: 300 },
  { id: 'emas', nama: 'Madu Lebah', kat: 'Taman', desk: 'Lebah, madu, dan bunga', harga: 300 },
  { id: 'sihir', nama: 'Daun Kristal', kat: 'Fantasi', desk: 'Daun kristal biru dan permata', harga: 350 },
  { id: 'akatsuki', nama: 'Gagak Senja', kat: 'Fantasi', desk: 'Bulu gagak dan bulan merah', harga: 400 },
  { id: 'sakura', nama: 'Sakura', kat: 'Taman', desk: 'Bunga sakura dan kelopak berguguran', harga: 350 },
  { id: 'kitsune', nama: 'Kitsune', kat: 'Fantasi', desk: 'Topeng rubah, ekor, dan api biru', harga: 500 },
  { id: 'imlek', nama: 'Imlek', kat: 'Perayaan', desk: 'Lampion, koin, dan kembang api', harga: 450 },
  { id: 'natal', nama: 'Natal', kat: 'Perayaan', desk: 'Karangan cemara, lampu, dan salju', harga: 450 },
  { id: 'hutan', nama: 'Hutan', kat: 'Alam', desk: 'Daun, jamur, dan kunang-kunang', harga: 350 },
  { id: 'hujan', nama: 'Hujan', kat: 'Elemen', desk: 'Awan, petir, dan tetesan air', harga: 400 },
  { id: 'anjing', nama: 'Anjing', kat: 'Hewan', desk: 'Telinga, ekor goyang, dan tulang', harga: 300 },
  { id: 'kucing', nama: 'Kucing', kat: 'Hewan', desk: 'Telinga, kumis, dan lonceng', harga: 300 },
  { id: 'bunga', nama: 'Bunga', kat: 'Taman', desk: 'Aneka bunga dan kupu-kupu', harga: 350 },];
const EKSKLUSIF = BORDER.filter((b) => b.kat === 'Eksklusif').map((b) => b.id);

// Kartu nama: latar animasi di belakang nama. Id diawali 'kn-'.
export const KARTU = [
  { id: 'kn-polos', nama: 'Polos', desk: 'Tanpa kartu', harga: 0 },
  { id: 'kn-sakura', nama: 'Daun Sakura', desk: 'Kelopak sakura berjatuhan', harga: 500 },
  { id: 'kn-kitsune', nama: 'Kitsune', desk: 'Torii, topeng rubah, dan api biru', harga: 700 },
  { id: 'kn-gugur', nama: 'Daun Gugur', desk: 'Daun maple musim gugur', harga: 500 },
  { id: 'kn-hujan', nama: 'Hujan', desk: 'Kota diguyur hujan dan petir', harga: 550 },
  { id: 'kn-salju', nama: 'Salju', desk: 'Bukit salju di bawah bulan', harga: 550 },
  { id: 'kn-imlek', nama: 'Imlek', desk: 'Lampion, koin, dan kembang api', harga: 650 },
  { id: 'kn-forest', nama: 'Forest', desk: 'Hutan, jamur, dan kunang-kunang', harga: 550 },
  { id: 'kn-bintang', nama: 'Bintang', desk: 'Langit malam dan bintang jatuh', harga: 600 }
];

// Musim leaderboard: 60 hari, dihitung dari 28 Des 2026 (WIB). Level, koin, dan border tidak direset.
const AWAL = Date.parse('2026-12-28T00:00:00+07:00'), MUSIM = 60 * 86400000;
const musim = () => Math.floor((Date.now() - AWAL) / MUSIM);
const skor = (u) => u.musim === undefined ? (musim() === 0 ? u.xp : 0) : u.musim === musim() ? u.xpMusim : 0;
// EXP per hari (WIB) untuk tab Harian/Mingguan/Bulanan. Disimpan 30 hari.
const hari = (mundur = 0) => new Date(Date.now() + 7 * 3600000 - mundur * 86400000).toISOString().slice(0, 10);
function catatHarian(u, n) {
  u.harian ||= {};
  u.harian[hari()] = (u.harian[hari()] || 0) + n;
  for (const t of Object.keys(u.harian)) if (t < hari(29)) delete u.harian[t];
}
const RENTANG = { harian: 1, mingguan: 7, bulanan: 30 };
function ringkasPapan(periode) {
  const n = RENTANG[periode];
  const nilai = (u) => n ? Object.entries(u.harian || {}).reduce((a, [t, v]) => (t >= hari(n - 1) ? a + v : a), 0) : u.xp;
  return Object.values(users).map((u) => ({ ...publik(u), skor: nilai(u) }))
    .filter((u) => u.skor > 0).sort((a, b) => b.skor - a.skor).slice(0, 5);
}
function papan(saya) {
  const urut = Object.values(users).sort((a, b) => skor(b) - skor(a) || b.xp - a.xp);
  const posisi = urut.indexOf(saya), atas = urut[posisi - 1]; // tamu: saya kosong, posisi -1
  const baris = (u) => ({ ...publik(u), skor: skor(u), saya: u === saya });
  return {
    total: urut.length,
    sisa: Math.ceil((AWAL + (musim() + 1) * MUSIM - Date.now()) / 86400000),
    posisi: posisi + 1,
    skor: saya ? skor(saya) : 0,
    kejar: atas ? { nama: publik(atas).nama, skor: skor(atas) } : null,
    daftar: urut.slice(0, 50).map(baris)
  };
}

let users = {};
if (pakaiDb) users = await muat('users', FILE);
else try { users = JSON.parse(readFileSync(FILE, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
// Dulu Sakura gratis: cabut dari akun lama yang belum pernah membelinya.
for (const u of Object.values(users)) {
  if (u.punya.includes('polos')) continue;
  u.punya = ['polos', ...u.punya.filter((b) => b !== 'sakura')];
  if (u.border === 'sakura') u.border = 'polos';
}
// Username unik untuk tag @username. Akun yang belum punya dibuatkan dari namanya.
const POLA_USER = /^[a-z0-9_]{3,20}$/;
const userDipakai = (nama, kecuali) => Object.values(users).some((u) => u !== kecuali && u.username === nama);
function buatUsername(u) {
  if (u.username) return false;
  let dasar = String(u.namaSendiri || u.nama || '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 16);
  if (dasar.length < 3) dasar = 'pembaca';
  let nama = dasar, i = 1;
  while (userDipakai(nama, u)) nama = dasar + ++i;
  u.username = nama;
  return true;
}
let adaBaru = false;
for (const u of Object.values(users)) adaBaru = buatUsername(u) || adaBaru;
// Kode redeem dikelola owner dan disimpan terpisah dari data pengguna.
let redeemCodes = {};
if (pakaiDb) redeemCodes = await muat('redeem_codes', new URL('./redeem.json', import.meta.url));
else try { redeemCodes = JSON.parse(readFileSync(new URL('./redeem.json', import.meta.url), 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
function simpanRedeem() {
  if (pakaiDb) return simpanDb('redeem_codes', redeemCodes);
  const file = new URL('./redeem.json', import.meta.url), tmp = new URL('./redeem.json.tmp', import.meta.url);
  writeFileSync(tmp, JSON.stringify(redeemCodes)); renameSync(tmp, file);
}
if (adaBaru) queueMicrotask(() => simpan());
// Daftar id akun yang berubah sejak simpanan terakhir: yang ditulis ke MongoDB cuma itu.
const kotor = new Set();
let simpanTertunda = null;
function tulisUsersFile() {
  const tmp = new URL(FILE instanceof URL ? FILE.href + '.tmp' : 'file://' + FILE + '.tmp');
  writeFileSync(tmp, JSON.stringify(users));
  renameSync(tmp, FILE);
}
// simpan(u) = hanya akun itu yang berubah. simpan() tanpa argumen = periksa semua akun.
function simpan(u) {
  if (u && typeof u === 'object') { const id = idCache.get(u); if (id) kotor.add(id); }
  else if (typeof u === 'string') kotor.add(u);
  if (pakaiDb) {
    const berubah = kotor.size ? new Set(kotor) : null;
    kotor.clear();
    return simpanDb('users', users, berubah);
  }
  kotor.clear();
  // Tulis ke file digabung supaya users.json tidak ditulis ulang tiap permintaan.
  if (!simpanTertunda) simpanTertunda = setTimeout(() => { simpanTertunda = null; tulisUsersFile(); }, 400);
  simpanTertunda.unref?.();
}
const simpanSekarang = () => {
  if (!simpanTertunda) return;
  clearTimeout(simpanTertunda); simpanTertunda = null;
  try { tulisUsersFile(); } catch (e) { console.error('simpan users:', e.message); }
};
for (const sinyal of ['SIGTERM', 'SIGINT']) process.once(sinyal, simpanSekarang);
process.on('exit', simpanSekarang);
const hash = (t) => createHash('sha256').update(t).digest('hex');
const token = (req) => /(?:^|;\s*)sesi=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];
const cari = (req) => { const t = token(req); return t && Object.values(users).find((u) => u.sesi.includes(hash(t))); };
// Foto upload (base64, besar) tidak ikut dikirim di chat/leaderboard; cukup alamatnya.
const fotoRingkas = (u) => u.fotoSendiri?.startsWith('data:')
  ? `/foto/${idDari(u)}?v=${createHash('md5').update(u.fotoSendiri).digest('hex').slice(0, 8)}`
  : u.fotoSendiri || u.foto;
const asli = (u) => ({ nama: u.namaSendiri || u.nama, foto: fotoRingkas(u), xp: u.xp, border: u.border, kartu: u.kartu || 'kn-polos', user: u.username });
const bolehUnduh = (u) => owner(u) || !!u?.unduh;
// Privasi: profil terlihat secara bawaan, riwayat dan favorit tersembunyi sampai pemiliknya menyalakan.
const privasi = (u) => ({ profil: true, riwayat: false, favorit: false, dilihat: true, ...u.privasi });
// Id publik tiap akun disimpan sekali di WeakMap — tidak perlu scan semua user tiap kali.
const idCache = new WeakMap();
for (const k of Object.keys(users)) idCache.set(users[k], hash(k).slice(0, 12));
const idDari = (u) => (u && idCache.get(u)) || '';
const publik = (u) => privasi(u).profil ? { ...asli(u), pid: idDari(u) } : { nama: 'Pengguna privat', foto: '', xp: u.xp, border: 'polos' };
const saatHapus = [];
export const pantauHapus = (f) => saatHapus.push(f);
// Hapus akun beserta jejaknya: data teman di akun lain, chat publik, dan chat pribadi.
function buang(id) {
  const pid = idDari(users[id]);
  delete users[id];
  for (const u of Object.values(users)) {
    for (const k of ['teman', 'minta']) if (u[k]) u[k] = u[k].filter((x) => x !== pid);
    delete u.dibacaDm?.[pid];
    delete u.diterimaDm?.[pid];
  }
  saatHapus.forEach((f) => f(pid));
}
let saatPrivasi = () => {};
export const pantauPrivasi = (f) => { saatPrivasi = f; };
// Hanya id, judul, dan nomor chapter yang disimpan, maksimal 20.
const daftarPamer = (l) => (Array.isArray(l) ? l : []).slice(0, 20)
  .filter((x) => x && /^[\w%-]{1,180}$/.test(x.id))
  .map((x) => ({ id: x.id, judul: String(x.judul || '').slice(0, 150), ...(Number.isFinite(Number(x.n)) && x.n !== undefined ? { n: String(x.n).slice(0, 10) } : {}), ...(Number.isFinite(x.t) ? { t: x.t } : {}) }));
const pribadi = (u) => u && { ...asli(u), pid: idDari(u), privasi: privasi(u), koin: u.koin, punya: owner(u) ? [...new Set([...u.punya, ...EKSKLUSIF])] : u.punya, admin: owner(u), unduh: bolehUnduh(u) };
const tanggal = () => new Date(Date.now()+7*3600000).toISOString().slice(0,10);
const TAHAP_BACA = [1,5,10,15,20,25,30,35,40,45,50,55,60];
function hadiahKoin(u, n, jenis) { u.koin = (u.koin || 0) + n; u.riwayatHadiah ||= []; u.riwayatHadiah.push({jenis,n,t:tanggal()}); simpan(u); }
function statusHadiah(u) { const h=u.hadiahHarian||{}; return { login: h.login===tanggal(), favorit:Object.keys(u.favoritHadiah||{}).length, bacaDetik:h.bacaTanggal===tanggal()?(h.bacaDetik||0):0, tahapBaca:h.bacaTanggal===tanggal()?(h.tahapBaca||[]):[], chat:!!u.hadiahChat }; }
const MISI = [['baca',5,10,'Baca 5 chapter'],['baca',15,20,'Baca 15 chapter'],['baca',30,30,'Baca 30 chapter'],['chat',1,5,'Kirim 1 chat'],['chat',3,10,'Kirim 3 chat'],['simpan',1,5,'Simpan 1 komik'],['simpan',3,10,'Simpan 3 komik'],['buka',1,5,'Buka aplikasi hari ini']];
// Progres harian (WIB); koin diklaim otomatis, sekali per misi per hari.
function misi(u, jenis) {
  if (u.misi?.t !== tanggal()) u.misi = { t: tanggal(), klaim: [] };
  const m = u.misi;
  if (jenis) m[jenis] = (m[jenis] || 0) + 1;
  MISI.forEach(([j, target, n], i) => { if ((m[j] || 0) >= target && !m.klaim.includes(i)) { m.klaim.push(i); hadiahKoin(u, n, 'misi-' + j); } });
  simpan(u);
}
const daftarMisi = (u) => MISI.map(([j, target, koin, judul], i) => ({ judul, koin, target, nilai: Math.min(u.misi[j] || 0, target), selesai: u.misi.klaim.includes(i) }));
export function hadiahChat(u) { if (u) misi(u, 'chat'); if(!u || u.hadiahChat)return false; u.hadiahChat=true; hadiahKoin(u,20,'chat-global-pertama'); return true; }

function kirim(res, status, body, cookie) {
  const head = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  if (cookie) head['Set-Cookie'] = cookie;
  res.writeHead(status, head);
  res.end(JSON.stringify(body));
}
const kue = (req, nilai, umur) => `sesi=${nilai}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${umur}` +
  (req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '');

async function badan(req, batas = 5000) {
  if (!String(req.headers['content-type']).startsWith('application/json')) throw new Error('tipe');
  let s = '';
  for await (const c of req) { s += c; if (s.length > batas) throw new Error('kebesaran'); }
  return JSON.parse(s);
}

// Token Google diperiksa langsung ke Google.
async function cekGoogle(credential) {
  const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credential));
  if (!r.ok) return null;
  const p = await r.json();
  const sah = p.aud === CLIENT_ID && /^(https:\/\/)?accounts\.google\.com$/.test(p.iss) && p.exp * 1000 > Date.now();
  return sah ? p : null;
}

// Dipanggil saat halaman chapter dikirim: tiap chapter hanya dihitung sekali.
export function hadiah(req, kunci) {
  const u = cari(req);
  if (!u) return;
  if (u.bacaTerakhir !== hari()) { u.bacaTerakhir = hari(); simpan(u); }
  if (u.dibaca.includes(kunci) || Date.now() - u.terakhir < JEDA) return;
  arsipMusim(u);
  u.dibaca.push(kunci);
  u.xpMusim = skor(u) + XP;
  u.musim = musim();
  u.xp += XP;
  catatHarian(u, XP);
  u.koin += KOIN;
  u.terakhir = Date.now();
  misi(u, 'baca');
}

// true kalau permintaan sudah ditangani di sini.
export async function akun(req, res, path) {
  if (path === '/api/config') kirim(res, 200, { clientId: CLIENT_ID });
  else if (/^\/foto\/[a-f0-9]{12}$/.test(path)) {
    // Foto profil untuk notifikasi. Profil privat tidak punya foto.
    const u = userDariPid(path.slice(6)), foto = u && privasi(u).profil ? u.fotoSendiri || u.foto : '';
    const data = /^data:image\/jpeg;base64,(.+)$/.exec(foto);
    if (data) { res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=300' }); res.end(Buffer.from(data[1], 'base64')); }
    else if (/^https:\/\//.test(foto)) { res.writeHead(302, { Location: foto }); res.end(); }
    else kirim(res, 404, { error: 'Tidak ada foto' });
  }
  else if (path === '/api/me') kirim(res, 200, { user: pribadi(cari(req)) || null });
  else if (path === '/api/rewards' && req.method === 'GET') {
    const u=cari(req); if(!u) kirim(res,200,{login:false,misi:MISI.map(([,target,koin,judul])=>({judul,koin,target,nilai:0}))});
    else { if(u.misi?.t!==tanggal()||!u.misi.buka)misi(u,'buka'); kirim(res,200,{login:true,koin:u.koin,misi:daftarMisi(u)}); }
  } else if (path === '/api/rewards' && req.method === 'POST') {
    const u=cari(req); if(!u){kirim(res,401,{error:'Login dulu'});return true;}
    let d; try{d=await badan(req);}catch{kirim(res,400,{error:'Permintaan tidak valid'});return true;}
    u.hadiahHarian ||= {}; const h=u.hadiahHarian, today=tanggal();
    if(d.jenis==='favorit'){const id=String(d.id||'').slice(0,180);if(!id){kirim(res,400,{error:'Komik tidak valid'});return true;}u.favoritHadiah||={};if(!u.favoritHadiah[id]){u.favoritHadiah[id]=true;misi(u,'simpan');hadiahKoin(u,20,'favorit:'+id);}}
    else if(d.jenis==='baca'){if(h.bacaTanggal!==today){h.bacaTanggal=today;h.bacaDetik=0;h.tahapBaca=[];}const now=Date.now();if(now-(h.bacaPing||0)<55000){kirim(res,429,{error:'Tunggu sebentar'});return true;}h.bacaPing=now;h.bacaDetik=Math.min(3600,(h.bacaDetik||0)+60);for(const menit of TAHAP_BACA){if(h.bacaDetik>=menit*60&&!h.tahapBaca.includes(menit)){h.tahapBaca.push(menit);u.koin=(u.koin||0)+10;}}simpan(u);}
    else {kirim(res,400,{error:'Hadiah tidak dikenal'});return true;}
    kirim(res,200,{user:pribadi(u),...statusHadiah(u)});
  } else if (path === '/api/hapus-akun' && req.method === 'POST') {
    const u = cari(req); if (!u) { kirim(res, 401, { error: 'Login dulu' }); return true; }
    let d; try { d = await badan(req); } catch { kirim(res, 400, { error: 'Permintaan tidak valid' }); return true; }
    if (d.yakin !== true) { kirim(res, 400, { error: 'Konfirmasi dulu' }); return true; }
    buang(Object.keys(users).find((k) => users[k] === u));
    simpan();
    kirim(res, 200, {}, kue(req, '', 0));
  } else if (path === '/api/privasi' && req.method === 'POST') {
    const u = cari(req); if (!u) { kirim(res, 401, { error: 'Login dulu' }); return true; }
    let d; try { d = await badan(req, 20000); } catch { kirim(res, 400, { error: 'Permintaan tidak valid' }); return true; }
    const p = privasi(u);
    for (const k of ['profil', 'riwayat', 'favorit', 'dilihat']) if (typeof d[k] === 'boolean') p[k] = d[k];
    u.privasi = p;
    u.pamer ||= {};
    for (const k of ['riwayat', 'favorit']) {
      if (!p[k]) delete u.pamer[k];
      else if (d.data?.[k]) u.pamer[k] = daftarPamer(d.data[k]);
      const jml = d.data?.jumlah?.[k];
      if (p[k] && Number.isInteger(jml) && jml >= 0) (u.pamer.jumlah ||= {})[k] = Math.min(jml, 100000);
      else if (!p[k]) delete u.pamer.jumlah?.[k];
    }
    simpan(u);
    saatPrivasi(idDari(u), publik(u));
    kirim(res, 200, { user: pribadi(u) });
  } else if (/^\/api\/u\/[a-f0-9]{12}$/.test(path)) {
    const u = Object.values(users).find((x) => idDari(x) === path.slice(7));
    if (!u || !privasi(u).profil) kirim(res, 200, { tertutup: true });
    else {
      const p = privasi(u);
      const hitung = (k) => p[k] ? u.pamer?.jumlah?.[k] ?? u.pamer?.[k]?.length ?? 0 : null;
      kirim(res, 200, { ...publik(u), chapter: u.dibaca.length, komik: hitung('riwayat'), jumlahFavorit: hitung('favorit'), riwayat: p.riwayat ? u.pamer?.riwayat || [] : null, favorit: p.favorit ? u.pamer?.favorit || [] : null });
    }
  } else if (path === '/api/leaderboard') {
    const q = new URL(req.url, 'http://x').searchParams, periode = q.get('periode'), jenis = q.get('jenis');
    // level = total EXP; exp = EXP musim ini.
    if (jenis) { const nilai = jenis === 'exp' ? skor : (u) => u.xp; kirim(res, 200, { daftar: Object.values(users).map((u) => ({ ...publik(u), skor: nilai(u) })).filter((u) => u.skor > 0).sort((a, b) => b.skor - a.skor).slice(0, 100) }); return true; }
    kirim(res, 200, periode ? { daftar: ringkasPapan(periode) } : papan(cari(req))); // tamu boleh lihat
  } else if (['/api/login', '/api/logout', '/api/shop', '/api/profil'].includes(path) && req.method === 'POST') {
    let data;
    try { data = await badan(req, path === '/api/profil' ? 120000 : 5000); } catch { kirim(res, 400, { error: 'Permintaan tidak valid' }); return true; }
    if (path === '/api/login') {
      const p = CLIENT_ID && await cekGoogle(String(data.credential || ''));
      if (!p) { kirim(res, 401, { error: 'Login Google gagal' }); return true; }
      const u = users[p.sub] ||= { xp: 0, koin: 0, punya: ['polos'], border: 'polos', dibaca: [], sesi: [], terakhir: 0 };
      u.hadiahHarian ||= {}; if(u.hadiahHarian.login!==tanggal()){u.hadiahHarian.login=tanggal();u.koin=(u.koin||0)+100;}
      u.nama = String(p.name || 'Pembaca').slice(0, 30);
      u.foto = p.picture || '';
      u.email = String(p.email_verified) === 'true' ? String(p.email).toLowerCase() : '';
      buatUsername(u);
      const t = randomBytes(32).toString('hex');
      u.sesi = [...u.sesi, hash(t)].slice(-5);
      idCache.set(u, hash(p.sub).slice(0, 12));
      simpan(u);
      kirim(res, 200, { user: pribadi(u) }, kue(req, t, 30 * 86400));
    } else {
      const u = cari(req);
      if (!u) { kirim(res, 401, { error: 'Login dulu' }); return true; }
      if (path === '/api/logout') {
        u.sesi = u.sesi.filter((h) => h !== hash(token(req)));
        simpan(u);
        kirim(res, 200, {}, kue(req, '', 0));
      } else if (path === '/api/profil') {
        if (typeof data.username === 'string') {
          const nama = data.username.trim().replace(/^@+/, '').toLowerCase();
          if (!POLA_USER.test(nama)) { kirim(res, 400, { error: 'Username 3-20 karakter: huruf, angka, atau _' }); return true; }
          if (userDipakai(nama, u)) { kirim(res, 400, { error: 'Username sudah dipakai' }); return true; }
          u.username = nama;
        }
        // Foto dan nama pilihan sendiri, supaya ikut berubah di leaderboard & chat.
        if (typeof data.foto === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(data.foto)) u.fotoSendiri = data.foto;
        if (typeof data.nama === 'string' && data.nama.trim()) u.namaSendiri = data.nama.trim().slice(0, 30);
        simpan(u);
        saatPrivasi(idDari(u), publik(u)); // sync ke chat publik
        kirim(res, 200, { user: pribadi(u) });
      } else {
        const b = [...BORDER, ...KARTU].find((x) => x.id === data.id);
        if (!b) kirim(res, 404, { error: 'Border tidak ada' });
        else if (EKSKLUSIF.includes(b.id) && !owner(u) && !u.punya.includes(b.id)) kirim(res, 403, { error: 'Border eksklusif, hanya bisa diberikan admin' });
        else if (!u.punya.includes(b.id) && u.koin < b.harga) kirim(res, 400, { error: 'Koin kamu belum cukup' });
        else {
          if (!u.punya.includes(b.id)) { u.koin -= b.harga; u.punya.push(b.id); }
          if (b.id.startsWith('kn-')) u.kartu = b.id; else u.border = b.id;
          simpan(u);
          saatPrivasi(idDari(u), publik(u)); // sync border ke chat
          kirim(res, 200, { user: pribadi(u) });
        }
      }
    }
  } else if (path === '/api/redeem' && req.method === 'POST') {
    const u = cari(req); if (!u) { kirim(res, 401, { error: 'Login dulu' }); return true; }
    let d; try { d = await badan(req); } catch { kirim(res, 400, { error: 'Permintaan tidak valid' }); return true; }
    const code = String(d.kode || '').trim().toUpperCase();
    const hadiah = redeemCodes[code];
    if (!/^[A-Z0-9-]{3,32}$/.test(code) || !hadiah) { kirim(res, 404, { error: 'Kode redeem tidak ditemukan' }); return true; }
    if (hadiah.klaim.includes(idDari(u))) { kirim(res, 400, { error: 'Kode ini sudah pernah kamu gunakan' }); return true; }
    if (hadiah.maks > 0 && hadiah.klaim.length >= hadiah.maks) { kirim(res, 400, { error: 'Kuota kode redeem sudah habis' }); return true; }
    if (hadiah.jenis === 'coin') u.koin = (u.koin || 0) + hadiah.jumlah;
    else if (hadiah.jenis === 'border') {
      const item = BORDER.find(x => x.id === hadiah.border);
      if (!item) { kirim(res, 400, { error: 'Hadiah border tidak tersedia' }); return true; }
      u.punya ||= ['polos']; if (!u.punya.includes(item.id)) u.punya.push(item.id);
    } else if (hadiah.jenis === 'kartu') {
      const item = KARTU.find(x => x.id === hadiah.kartu);
      if (!item) { kirim(res, 400, { error: 'Hadiah kartu nama tidak tersedia' }); return true; }
      u.punya ||= ['polos']; if (!u.punya.includes(item.id)) u.punya.push(item.id);
    } else { kirim(res, 400, { error: 'Jenis hadiah tidak valid' }); return true; }
    hadiah.klaim.push(idDari(u)); simpanRedeem(); simpan(u);
    const namaHadiah = hadiah.jenis === 'border' ? BORDER.find(x=>x.id===hadiah.border)?.nama : hadiah.jenis === 'kartu' ? KARTU.find(x=>x.id===hadiah.kartu)?.nama : '';
    kirim(res, 200, { user: pribadi(u), pesan: hadiah.jenis === 'coin' ? `Berhasil! ${hadiah.jumlah} koin masuk ke saldo.` : `Berhasil! ${hadiah.jenis === 'kartu' ? 'Kartu nama' : 'Border'} ${namaHadiah} sudah masuk koleksimu.` });
  } else if (path === '/api/admin/redeem') {
    const saya = cari(req); if (!owner(saya)) { kirim(res, 403, { error: 'Khusus owner' }); return true; }
    if (req.method === 'POST') {
      let d; try { d = await badan(req); } catch { kirim(res, 400, { error: 'Permintaan tidak valid' }); return true; }
      if (d.aksi === 'hapus') { const code = String(d.kode || '').trim().toUpperCase(); if (!redeemCodes[code]) { kirim(res, 404, { error: 'Kode tidak ditemukan' }); return true; } delete redeemCodes[code]; }
      else if (d.aksi === 'buat') {
        const code = String(d.kode || '').trim().toUpperCase(), jenis = d.jenis;
        if (!/^[A-Z0-9-]{3,32}$/.test(code)) { kirim(res, 400, { error: 'Kode 3–32 karakter: huruf, angka, atau -' }); return true; }
        if (redeemCodes[code]) { kirim(res, 400, { error: 'Kode sudah dipakai, pilih kode lain' }); return true; }
        const maks = Number(d.maks || 0); if (!Number.isInteger(maks) || maks < 0 || maks > 100000) { kirim(res, 400, { error: 'Kuota tidak valid' }); return true; }
        if (jenis === 'coin') { const jumlah = Number(d.jumlah); if (!Number.isInteger(jumlah) || jumlah < 1 || jumlah > 1000000) { kirim(res, 400, { error: 'Jumlah koin harus 1–1.000.000' }); return true; } redeemCodes[code] = { jenis, jumlah, maks, klaim: [], dibuat: Date.now() }; }
        else if (jenis === 'border' && BORDER.some(x => x.id === d.border && x.id !== 'polos')) redeemCodes[code] = { jenis, border: d.border, maks, klaim: [], dibuat: Date.now() };
        else if (jenis === 'kartu' && KARTU.some(x => x.id === d.kartu && x.id !== 'kn-polos')) redeemCodes[code] = { jenis, kartu: d.kartu, maks, klaim: [], dibuat: Date.now() };
        else { kirim(res, 400, { error: 'Jenis hadiah tidak valid' }); return true; }
      } else { kirim(res, 400, { error: 'Aksi tidak valid' }); return true; }
      simpanRedeem();
    }
    kirim(res, 200, Object.entries(redeemCodes).map(([kode, x]) => ({ kode, ...x, terpakai: x.klaim.length, hadiah: x.jenis === 'coin' ? `${x.jumlah} koin` : x.jenis === 'kartu' ? `Kartu nama: ${KARTU.find(b=>b.id===x.kartu)?.nama || 'Tidak ada'}` : (BORDER.find(b=>b.id===x.border)?.nama || 'Border') })));
  } else if (path === '/api/admin') {
    // Hak akses diperiksa di server pada setiap permintaan.
    const saya = cari(req);
    if (!owner(saya)) { kirim(res, 403, { error: 'Khusus owner' }); return true; }
    if (req.method === 'POST') {
      let data;
      try { data = await badan(req); } catch { kirim(res, 400, { error: 'Permintaan tidak valid' }); return true; }
      const u = Object.hasOwn(users, data.id) ? users[data.id] : null, n = data.jumlah;
      if (!u) { kirim(res, 404, { error: 'User tidak ada' }); return true; }
      if (data.aksi === 'hapus' && u !== saya) buang(data.id);
      else if (data.aksi === 'unduh' && typeof data.izin === 'boolean') {
        u.unduh = data.izin;
        dorong(u, { kunci: 'unduh', judul: 'Akses unduh', isi: data.izin ? 'Kamu sekarang bisa mengunduh chapter.' : 'Akses unduh chapter kamu dicabut.', tujuan: 'beranda' });
      }
      else if (data.aksi === 'border' && typeof data.izin === 'boolean' && EKSKLUSIF.includes(data.border)) {
        u.punya ||= ['polos'];
        u.punya = u.punya.filter((x) => x !== data.border);
        if (data.izin) u.punya.push(data.border);
        else if (u.border === data.border) { u.border = 'polos'; saatPrivasi(idDari(u), publik(u)); }
        const nama = BORDER.find((x) => x.id === data.border).nama;
        dorong(u, { kunci: 'border', judul: 'Border eksklusif', isi: data.izin ? `Kamu mendapat border ${nama}.` : `Border ${nama} dicabut.`, tujuan: 'beranda' });
      }
      else if (['koin', 'xp'].includes(data.aksi) && Number.isInteger(n) && Math.abs(n) <= 100000) {
        if (data.aksi === 'koin') u.koin = Math.max(0, u.koin + n);
        else {
          arsipMusim(u);
          u.xpMusim = Math.max(0, skor(u) + n);
          u.musim = musim();
          u.xp = Math.max(0, u.xp + n);
        }
      } else { kirim(res, 400, { error: 'Aksi tidak valid' }); return true; }
      simpan();
    }
    kirim(res, 200, Object.entries(users).map(([id, u]) =>
      ({ id, nama: u.nama, email: u.email || '', xp: u.xp, koin: u.koin, chapter: u.dibaca.length, saya: u === saya, username: u.username || '', unduh: bolehUnduh(u), border: (u.punya || []).filter((x) => EKSKLUSIF.includes(x)) })));
  } else if (path === '/api/border') {
    // Border eksklusif hanya terlihat oleh pemiliknya dan owner.
    const u = cari(req);
    kirim(res, 200, BORDER.filter((b) => b.kat !== 'Eksklusif' || owner(u) || u?.punya?.includes(b.id)));
  }
  else if (path === '/api/kartu') kirim(res, 200, KARTU);
  else return false;
  return true;
}

export const siapa = (req) => cari(req);
export const sidikSesi = (req) => hash(token(req));
export const belumBaca = (u) => u.bacaTerakhir !== hari();
export function itemSeason() {
  const m = musim(), mulai = AWAL + m * MUSIM, akhir = mulai + MUSIM, l = [];
  const item = (id, t, judul, isi) => { if (t <= Date.now()) l.push({ id, jenis: 'season', judul, isi, tujuan: 'peringkat', t }); };
  item('smulai' + m, mulai, 'Season baru dimulai', 'Baca komik dan rebut peringkat teratas.');
  item('sakhir' + m, akhir - 3 * 86400000, 'Season segera berakhir', 'Tinggal 3 hari lagi untuk naik peringkat.');
  // Skor season lalu: disimpan di u.lalu kalau pemain sudah membaca lagi di season baru.
  const nilai = (u) => u.lalu?.musim === m - 1 ? u.lalu.xp : u.musim === m - 1 ? u.xpMusim : 0;
  const juara = m > 0 && Object.values(users).sort((a, b) => nilai(b) - nilai(a))[0];
  if (juara && nilai(juara) > 0) item('shasil' + m, mulai, 'Hasil juara season', `Juara 1: ${publik(juara).nama} dengan ${nilai(juara)} EXP.`);
  return l;
}
// Panggil sebelum xpMusim ditimpa.
function arsipMusim(u) { if (u.musim !== undefined && u.musim !== musim()) u.lalu = { musim: u.musim, xp: u.xpMusim }; }
export const semuaUser = () => Object.values(users);
export const userDariUsername = (n) => Object.values(users).find((u) => u.username === n);
export const bisaUnduh = (req) => bolehUnduh(cari(req));
export const adalahOwner = (req) => owner(cari(req));
export const idPublik = idDari;
export const userDariPid = (pid) => Object.values(users).find((u) => idDari(u) === pid);
// Operasi saldo khusus fitur hadiah chat publik.
export function potongKoin(u, n) { if (!u || !Number.isSafeInteger(n) || n < 1 || (u.koin || 0) < n) return false; u.koin -= n; simpan(u); return true; }
export function tambahKoinPid(pid, n) { const u = userDariPid(pid); if (!u || !Number.isSafeInteger(n) || n < 1) return false; u.koin = (u.koin || 0) + n; simpan(u); return true; }
export { simpan };
export const profilPublik = publik;
export const statusChat = (u) => {
  const s = skor(u);
  return { verif: owner(u), top: s > 0 && Object.values(users).every((x) => skor(x) <= s) };
};