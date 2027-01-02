import http from 'node:http';
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as voratoon from './scrape/voratoon.js';
import * as komiku from './scrape/komiku.js';
import * as ikiru from './scrape/ikiru.js';
import * as kiryuu from './scrape/kiryuu.js';
import * as shinigami from './scrape/shinigami.js';
import { createMerger } from './merge.js';
import { akun, hadiah, adalahOwner, bisaUnduh } from './akun.js';
import { notif, cekKomikBaru, cekTerjadwal, kirimUmum } from './notif.js';
import { chat } from './chat.js';
import { teman } from './teman.js';
import os from 'node:os';
import v8 from 'node:v8';
import { createHash } from 'node:crypto';

// Hemat RAM (paket Railway kecil) dan jangan sampai satu error mematikan server.
process.on('unhandledRejection', (e) => console.error('unhandledRejection:', e?.stack || e));
process.on('uncaughtException', (e) => console.error('uncaughtException:', e?.stack || e));

// Jejak memori: baris terakhir sebelum crash menunjukkan pekerjaan yang memakan RAM.
const jejak = (apa) => {
  const heap = process.memoryUsage().heapUsed / 1048576;
  if (process.uptime() < 90 || heap > 200) console.log(`[jejak ${process.uptime().toFixed(1)}s ${heap.toFixed(0)}MB] ${apa}`);
};
jejak('data selesai dimuat');
const batasHeap = v8.getHeapStatistics().heap_size_limit;

const { request } = voratoon;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.jpg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const sharp = await import('sharp').then((m) => m.default, () => null);
sharp?.cache(false);
sharp?.concurrency(1);

// Antrean: batasi pekerjaan berat yang berjalan bersamaan supaya puncak memori tetap kecil.
// Tanpa ini, satu kali buka beranda menembak puluhan halaman sekaligus (cheerio memakan RAM besar).
function antrean(maks) {
  let jalan = 0; const tunggu = [];
  const lanjut = () => {
    while (jalan < maks && tunggu.length) {
      const { fn, ok, no } = tunggu.shift();
      jalan++;
      Promise.resolve().then(fn).then(ok, no).finally(() => { jalan--; lanjut(); });
    }
  };
  return (fn) => new Promise((ok, no) => { tunggu.push({ fn, ok, no }); lanjut(); });
}
const antreScrape = antrean(Number(process.env.SCRAPE_CONCURRENCY) || 6);
const antreGambar = antrean(4);

// Sumber data: scraper, hasilnya disimpan sementara di memori agar situs sumber tidak dibanjiri.
const sources = [
  { name: 'voratoon', prefix: '', referer: (process.env.VORATOON_BASE || 'https://14.voratoon.com') + '/', actions: voratoon.actions },
  { name: 'komiku', prefix: 'm', referer: komiku.referer, actions: komiku.actions },
  { name: 'ikiru', prefix: 'i', referer: ikiru.referer, actions: ikiru.actions },
  { name: 'kiryuu', prefix: 'k', referer: kiryuu.referer, actions: kiryuu.actions },
  { name: 'shinigami', prefix: 's', referer: shinigami.referer, actions: shinigami.actions }
];
const cache = new Map();
// Data lama (maksimal 1 jam) langsung dipakai sambil diperbarui di belakang layar.
const pending = new Map();
// Cache hasil scrape dibatasi jumlah entri DAN total ukurannya (bukan cuma jumlah entri).
let cacheUkuran = 0;
function simpanKeCache(key, data, menit) {
  const lama = cache.get(key);
  if (lama) { cacheUkuran -= lama.ukuran || 0; cache.delete(key); }
  let ukuran = 0;
  try { ukuran = Buffer.byteLength(JSON.stringify(data)); } catch {}
  cache.set(key, { data, expires: Date.now() + menit * 60 * 1000, ukuran });
  cacheUkuran += ukuran;
  while (cache.size > 150 || (cacheUkuran > 12e6 && cache.size > 1)) {
    const [k, v] = cache.entries().next().value;
    cache.delete(k);
    cacheUkuran -= v.ukuran || 0;
  }
}
async function scrape(source, action, input) {
  const key = source.name + ':' + action + ':' + (input || '');
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.data;
  if (!pending.has(key)) {
    const job = (async () => {
      jejak('ambil ' + key);
      const r = await antreScrape(() => source.actions[action].run(input));
      if (!r.ok) throw new Error(source.name + ' ' + r.data.message);
      const minutes = action === 'chapter' ? 60 : action === 'detail' || action === 'chapters' ? 15 : 3;
      jejak('selesai ' + key);
      simpanKeCache(key, r.data, minutes);
      return r.data;
    })().finally(() => pending.delete(key));
    pending.set(key, job);
  }
  if (hit && Date.now() - hit.expires < 24 * 60 * 60 * 1000) {
    pending.get(key).catch((e) => console.error(e.message));
    return hit.data;
  }
  return pending.get(key);
}
const merger = createMerger(sources, scrape);

// Cek langsung tiap sumber (tanpa cache) dan spesifikasi mesin yang menjalankan server.
async function cekSistem() {
  const sumber = await Promise.all(sources.map(async (s) => {
    const mulai = Date.now();
    let timer;
    try {
      const r = await Promise.race([s.actions.home.run(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('timeout 15 detik')), 15000); })]);
      const jumlah = r.ok ? r.data.items?.length || 0 : 0;
      return { nama: s.name, on: jumlah > 0, jumlah, ms: Date.now() - mulai, pesan: r.ok ? '' : String(r.data.message) };
    } catch (e) {
      return { nama: s.name, on: false, jumlah: 0, ms: Date.now() - mulai, pesan: e.message };
    } finally { clearTimeout(timer); }
  }));
  const gb = (n) => (n / 1024 ** 3).toFixed(1) + ' GB';
  let disk = '-';
  try { const d = fs.statfsSync(__dirname); disk = `${gb(d.bavail * d.bsize)} kosong dari ${gb(d.blocks * d.bsize)}`; } catch {}
  return { sumber, host: {
    Sistem: `${os.type()} ${os.release()} (${os.arch()})`,
    CPU: `${os.cpus()[0]?.model || 'tidak terbaca'} • ${os.availableParallelism()} core`,
    RAM: `${gb(os.freemem())} kosong dari ${gb(os.totalmem())}`,
    'RAM server': (process.memoryUsage().rss / 1048576).toFixed(0) + ' MB',
    Heap: `${(process.memoryUsage().heapUsed / 1048576).toFixed(0)} / ${(batasHeap / 1048576).toFixed(0)} MB`,
    Disk: disk,
    'Node.js': process.version,
    'Nyala selama': Math.floor(process.uptime() / 60) + ' menit' } };
}

// Gambar ikut diambil lewat server (dan proxy). Hanya host yang muncul dari hasil scrape yang diizinkan.
const imageHosts = new Map();
function img(u, source) {
  if (!u) return u;
  const host = new URL(u).host;
  if (!imageHosts.has(host) && imageHosts.size >= 400) imageHosts.delete(imageHosts.keys().next().value);
  imageHosts.set(host, source.referer);
  return '/img?u=' + encodeURIComponent(u);
}
const kecil = (u) => u && u + '&w=360';
// Cover diperkecil jadi WebP; kalau sharp gagal, kirim gambar asli.
const coverCache = new Map();
let coverUkuran = 0;
async function perkecil(key, g) {
  if (!sharp) return g;
  const ada = coverCache.get(key);
  if (ada) return ada;
  try {
    const data = await sharp(g.data, { limitInputPixels: 50e6, sequentialRead: true })
      .resize({ width: 300, withoutEnlargement: true }).webp({ quality: 68 }).toBuffer();
    const isi = { type: 'image/webp', data };
    coverCache.set(key, isi);
    coverUkuran += data.length;
    while (coverCache.size > 200 || (coverUkuran > 8e6 && coverCache.size > 1)) {
      const [k, v] = coverCache.entries().next().value;
      coverCache.delete(k);
      coverUkuran -= v.data.length;
    }
    return isi;
  } catch { return g; }
}
// Halaman chapter dikirim sebagai WebP selebar maksimal 900px. Kalau tidak jadi lebih kecil, pakai aslinya.
const halamanCache = new Map(), halamanJalan = new Map();
let halamanUkuran = 0;
async function ringankan(key, g) {
  if (!sharp || g.data.length < 100e3 || g.type.startsWith('image/gif')) return g;
  if (halamanCache.has(key)) return halamanCache.get(key);
  if (!halamanJalan.has(key)) halamanJalan.set(key, (async () => {
    let hasil = g;
    try {
      const opsi = { limitInputPixels: 50e6, sequentialRead: true };
      const m = await sharp(g.data, opsi).metadata();
      // WebP tidak bisa lebih tinggi dari 16383px.
      if (m.height * Math.min(1, 900 / m.width) <= 16383) {
        const data = await sharp(g.data, opsi).resize({ width: 900, withoutEnlargement: true }).webp({ quality: 68, effort: 2 }).toBuffer();
        if (data.length < g.data.length) hasil = { type: 'image/webp', data };
      }
    } catch {}
    halamanCache.set(key, hasil);
    halamanUkuran += hasil.data.length;
    for (const [k, v] of halamanCache) {
      if (halamanUkuran <= 12e6) break;
      halamanCache.delete(k);
      halamanUkuran -= v.data.length;
    }
    return hasil;
  })().finally(() => halamanJalan.delete(key)));
  return halamanJalan.get(key);
}
// Unduh sekali walau diminta bersamaan.
async function muatGambar(target) {
  if (gambarCache.has(target.href)) return;
  if (!gambarJalan.has(target.href)) gambarJalan.set(target.href, ambilGambar(target).finally(() => gambarJalan.delete(target.href)));
  await gambarJalan.get(target.href);
}
// Halaman awal disiapkan di server sebelum HP memintanya.
function siapkanHalaman(urls) {
  for (const u of urls) {
    const target = new URL(u);
    muatGambar(target).then(() => gambarCache.has(target.href) && ringankan(target.href, gambarCache.get(target.href))).catch(() => {});
  }
}
async function image(res, u, w) {
  let target;
  try { target = new URL(u); } catch { return send(res, 400, { error: 'URL tidak valid' }); }
  if (!/^https?:$/.test(target.protocol) || !imageHosts.has(target.host)) return send(res, 403, { error: 'Ditolak' });
  await muatGambar(target);
  let g = gambarCache.get(target.href);
  if (g && w) g = await perkecil(target.href, g);
  else if (g) g = await ringankan(target.href, g);
  if (!g) return send(res, 502, { error: 'Gambar gagal diambil' });
  res.writeHead(200, { 'Content-Type': g.type, 'Content-Length': g.data.length, 'Cache-Control': 'public, max-age=2592000, immutable' });
  res.end(g.data);
}
// Cache gambar di memori (maks. 16 MB, yang terlama dibuang).
const gambarCache = new Map(), gambarJalan = new Map();
let gambarUkuran = 0;
async function ambilGambar(target) {
  const headers = { 'user-agent': 'Mozilla/5.0 (Linux; Android 10; K)', referer: imageHosts.get(target.host) };
  const r = await antreGambar(() => request(target.href, undefined, { headers, responseType: 'arraybuffer', maxRedirects: 3, maxContentLength: 15e6 }));
  const type = String(r.headers['content-type'] || '');
  if (r.status !== 200 || !/^image\/(jpeg|png|webp|gif|avif)/.test(type)) return;
  gambarCache.set(target.href, { type, data: r.data });
  gambarUkuran += r.data.length;
  for (const [k, v] of gambarCache) {
    if (gambarUkuran <= 16e6) break;
    gambarCache.delete(k);
    gambarUkuran -= v.data.length;
  }
}

const summary = (x) => ({ id: x.id, judul: x.title, cover: kecil(img(x.cover, sources[x.rank])), ch: x.latestChapterNumber });

// Bagian beranda. Kalau satu bagian gagal, yang lain tetap tampil.
async function sections(res) {
  const names = ['popular', 'ongoing', 'completed'];
  const results = await Promise.allSettled(names.map((n) => merger.list(n)));
  const data = Object.fromEntries(names.map((n, i) =>
    [n, results[i].status === 'fulfilled' ? results[i].value.slice(0, 20).map(summary) : []]));
  // Series baru hanya dari Voratoon.
  const cepat = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('newseries lambat')), 4000).unref())]);
  data.newseries = await cepat(scrape(sources[0], 'newseries')).then(
    (r) => r.items.slice(0, 20).map((c) => summary({ ...c, id: c.mangaId, rank: 0 })),
    (e) => { console.error(e.message); return []; });
  // Rekomendasi khusus Kiryuu: populer dulu, ditambah beranda.
  const k = sources.findIndex((s) => s.name === 'kiryuu');
  const dariKiryuu = await Promise.allSettled(['popular', 'home'].map((a) => cepat(scrape(sources[k], a))));
  const isiKiryuu = dariKiryuu.flatMap((r) => (r.status === 'fulfilled' ? r.value.items : []));
  data.rekomendasi = [...new Map(isiKiryuu.map((c) => [c.mangaId, c])).values()].slice(0, 11)
    .map((c) => summary({ ...c, id: sources[k].prefix + '_' + c.mangaId, rank: k }));
  // Per format: gabungan daftar yang sudah ada, tanpa judul ganda.
  const extra = await Promise.allSettled([merger.list('home'), merger.list('browse', '1')]);
  const pool = [...results, ...extra].flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  const unik = [...new Map(pool.map((x) => [x.title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), x])).values()];
  for (const t of ['manhwa', 'manhua', 'manga']) data[t] = unik.filter((x) => String(x.type || '').toLowerCase() === t).slice(0, 20).map(summary);
  send(res, 200, data);
}

// Cover untuk komik tersimpan: link diambil ulang dari sumbernya, jadi tidak kedaluwarsa.
async function savedCover(res, id) {
  if (!id || !/^[\w%-]+$/.test(id)) return send(res, 404, { error: 'Komik tidak ditemukan' });
  const source = sources.find((s) => s.prefix && id.startsWith(s.prefix + '_')) || sources[0];
  const { cover } = await scrape(source, 'detail', source.prefix ? id.slice(source.prefix.length + 1) : id);
  if (!cover) return send(res, 404, { error: 'Cover tidak ada' });
  img(cover, source);
  return image(res, cover, true);
}

// Beberapa genre: daftarnya digabung, yang cocok dengan genre terbanyak ditaruh paling atas.
async function banyakGenre(genres) {
  const results = await Promise.allSettled(genres.map((g) => merger.list('genre', g)));
  if (results.every((r) => r.status === 'rejected')) throw results[0].reason;
  const found = new Map();
  for (const r of results) {
    for (const x of r.status === 'fulfilled' ? r.value : []) {
      const k = x.title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      if (!found.has(k)) found.set(k, { x, n: 0 });
      found.get(k).n++;
    }
  }
  return [...found.values()].sort((a, b) => b.n - a.n).map((v) => v.x);
}

// Genre saja untuk spotlight: cukup satu sumber, tanpa mencari sumber lain dan daftar chapter.
const sumberId = (id) => {
  const source = sources.find((s) => s.prefix && id.startsWith(s.prefix + '_')) || sources[0];
  return [source, source.prefix ? id.slice(source.prefix.length + 1) : id];
};
const detailSaja = (id) => scrape(sumberId(id)[0], 'detail', sumberId(id)[1]);

async function api(res, url, id, c, n, req) {
  if (!id) {
    const q = (url.searchParams.get('q') || '').trim().toLowerCase();
    const page = url.searchParams.get('page') || '';
    const g = url.searchParams.get('genre') || '';
    const genres = g.split(',').filter((x) => /^[a-z-]+$/.test(x)).slice(0, 8);
    const genre = genres.length;
    const type = (url.searchParams.get('type') || '').toLowerCase();
    const st = (url.searchParams.get('status') || '').toLowerCase();
    const status = ['ongoing', 'completed'].includes(st) ? st : '';
    let items = /^\d{1,4}$/.test(page) ? await merger.list('browse', page)
      : genre ? await banyakGenre(genres)
      : q ? await merger.list('search', q)
      : await merger.list(status || 'home');
    // Saring status: daftar genre/pencarian tidak selalu memuat status, jadi dicocokkan juga dengan daftar status.
    if (status && (genre || q)) {
      const norm = (x) => x.title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
      const same = new Set((await merger.list(status).catch(() => [])).map(norm));
      items = items.filter((x) => String(x.status || '').toLowerCase() === status || same.has(norm(x)));
    }
    if (type) items = items.filter((x) => String(x.type || '').toLowerCase() === type);
    return send(res, 200, items.map(summary));
  }
  if (!/^[\w%-]+$/.test(id)) return send(res, 404, { error: 'Komik tidak ditemukan' });
  const { main: d, found } = await merger.open(id);
  const chapters = await merger.chapters(found);
  if (!c) {
    const source = sources.find((s) => s.prefix && id.startsWith(s.prefix + '_')) || sources[0];
    return send(res, 200, {
      id, judul: d.title, cover: kecil(img(d.cover, source)), sinopsis: d.synopsis,
      genre: d.genres, tipe: d.type, status: d.status,
      chapters: [...chapters.keys()].sort((a, b) => b - a)
    });
  }
  const copies = c === 'chapters' && chapters.get(n);
  if (!copies) return send(res, 404, { error: 'Chapter tidak ditemukan' });
  const unduh = url.searchParams.has('unduh');
  if (unduh && !bisaUnduh(req)) return send(res, 403, { error: 'Belum diberi akses unduh oleh owner' });
  const { source, images } = await merger.pages(copies);
  if (!unduh && !url.searchParams.has('pre')) hadiah(req, id + '#' + n);
  const pages = images.map((x) => img(x.url, source));
  siapkanHalaman(images.slice(0, 4).map((x) => x.url));
  return send(res, 200, { pages });
}

// Hasil gzip file teks (index.html 330 KB) disimpan, jadi tidak dikompres ulang tiap permintaan.
const gzFile = new Map();
function sendFile(res, file, data) {
  const ext = path.extname(file);
  // HTML dan JS selalu dicek ulang; aset lain disimpan 1 hari.
  res.setHeader('Cache-Control', ext === '.html' || ext === '.js' ? 'no-cache' : 'public, max-age=86400');
  const type = TYPES[ext] || 'application/octet-stream';
  const teks = /json|text/.test(type);
  if (teks && res.gzip) {
    let t = 0; try { t = fs.statSync(file).mtimeMs; } catch {}
    let hit = gzFile.get(file);
    if (!hit || hit.t !== t) {
      hit = { t, buf: zlib.gzipSync(data) };
      if (gzFile.size >= 8) gzFile.delete(gzFile.keys().next().value);
      gzFile.set(file, hit);
    }
    res.writeHead(200, { 'Content-Type': type, 'Content-Encoding': 'gzip' });
    return res.end(hit.buf);
  }
  // Teks dikirim apa adanya (string) supaya file .json tidak di-stringify ulang.
  send(res, 200, teks ? data.toString() : data, type);
}

// Versi aplikasi dihitung dari isi index.html; di-cache selama file belum berubah.
let versiCache = { t: -1, v: '1.0.0' };
function versiIndex() {
  const f = path.join(PUBLIC, 'index.html');
  try {
    const t = fs.statSync(f).mtimeMs;
    if (t !== versiCache.t) versiCache = { t, v: '1.0.0-' + createHash('md5').update(fs.readFileSync(f)).digest('hex').slice(0, 8) };
  } catch {}
  return versiCache.v;
}

function send(res, status, body, type = 'application/json') {
  let data = type === 'application/json' && typeof body !== 'string' ? JSON.stringify(body) : body;
  const head = { 'Content-Type': type };
  // Kompres teks supaya loading lebih ringan.
  if (res.gzip && /json|text/.test(type)) { data = zlib.gzipSync(data); head['Content-Encoding'] = 'gzip'; }
  res.writeHead(status, head);
  res.end(data);
}

// Kalau heap mendekati batas, cache dibuang lebih dulu supaya server tidak kehabisan memori.
function legaMemori() {
  cache.clear(); cacheUkuran = 0;
  gambarCache.clear(); gambarUkuran = 0;
  halamanCache.clear(); halamanUkuran = 0;
  coverCache.clear(); coverUkuran = 0;
  gzFile.clear();
}
setInterval(() => {
  const h = process.memoryUsage().heapUsed;
  if (h > batasHeap * 0.7) {
    console.log(`[memori] heap ${(h / 1048576).toFixed(0)}MB dari ${(batasHeap / 1048576).toFixed(0)}MB, cache dikosongkan`);
    legaMemori();
    if (global.gc) global.gc();
  }
}, 15000).unref();

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (!/^\/(img|cover)/.test(url.pathname)) jejak('minta ' + url.pathname);
    res.gzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    const [a, b, id, c, n] = url.pathname.split('/').filter(Boolean);

    if (url.pathname === '/api/pengumuman') {
      const file = path.join(__dirname, 'pengumuman.json');
      const baca = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return []; } };
      if (req.method === 'POST') {
        if (!adalahOwner(req)) return send(res, 403, { error: 'Khusus owner' });
        let raw = ''; for await (const part of req) { raw += part; if (raw.length > 5000) return send(res, 413, { error: 'Terlalu panjang' }); }
        let d; try { d = JSON.parse(raw); } catch { return send(res, 400, { error: 'Data tidak valid' }); }
        const judul = String(d.judul || '').trim().slice(0, 80), isi = String(d.isi || '').trim().slice(0, 500);
        if (!judul || !isi) return send(res, 400, { error: 'Judul dan isi wajib diisi' });
        const data = [{ id: Date.now(), judul, isi, t: Date.now() }, ...baca()].slice(0, 30);
        fs.writeFileSync(file, JSON.stringify(data));
        kirimUmum({ id: 'p' + data[0].id, jenis: 'umum', judul, isi: isi.slice(0, 120), tujuan: 'beranda', t: data[0].t });
        return send(res, 200, data);
      }
      if (req.method === 'DELETE') {
        if (!adalahOwner(req)) return send(res, 403, { error: 'Khusus owner' });
        const data = baca().filter((x) => String(x.id) !== url.searchParams.get('id'));
        fs.writeFileSync(file, JSON.stringify(data));
        return send(res, 200, data);
      }
      return send(res, 200, baca());
    }
    if (url.pathname === '/api/versi') return send(res, 200, { versi: versiIndex() });
    if (url.pathname === '/api/admin/sumber') return adalahOwner(req) ? send(res, 200, await cekSistem()) : send(res, 403, { error: 'Khusus owner' });
    if (await chat(req, res, url.pathname)) return;
    if (await teman(req, res, url.pathname)) return;
    if (await akun(req, res, url.pathname)) return;
    if (await notif(req, res, url.pathname, versiIndex)) return;
    if (a === 'cover') return await savedCover(res, b);
    if (a === 'img') return await image(res, url.searchParams.get('u'), url.searchParams.has('w'));
    // Genre yang benar-benar muncul di komik yang pernah dibuka.
    if (a === 'api' && b === 'genre-komik') {
      if (!id || !/^[\w%-]+$/.test(id)) return send(res, 404, { error: 'Komik tidak ditemukan' });
      return send(res, 200, { genre: (await detailSaja(id)).genres || [] });
    }
    if (a === 'api' && b === 'genres') return send(res, 200, [...new Set([...cache].filter(([k]) => k.includes(':detail:')).flatMap(([, v]) => v.data.genres || []))]);
    if (a === 'api' && b === 'sections') return await sections(res);
    if (a === 'api' && b === 'comics') return await api(res, url, id, c, n, req);

    const file = path.join(PUBLIC, path.normalize(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, { error: 'Ditolak' });
    fs.readFile(file, (err, data) => err
      ? send(res, 404, { error: 'Tidak ada' })
      : sendFile(res, file, data));
  } catch (e) {
    console.error(e.message);
    if (res.headersSent) return res.end();
    send(res, 502, { error: 'Gagal mengambil data dari sumber' });
  }
}).listen(PORT, process.env.HOST, () => {
  console.log(`KomireID: http://localhost:${PORT}`);
  // Cek chapter baru untuk komik favorit/koleksi.
  const terbaru = async (id) => Math.max(...(await merger.chapters((await merger.open(id)).found)).keys());
  const cek = () => cekKomikBaru(terbaru).catch((e) => console.error(e.message));
  setTimeout(cek, 60000);
  setInterval(() => cekTerjadwal().catch((e) => console.error(e.message)), 5 * 60 * 1000);
  setInterval(cek, 30 * 60 * 1000);
});
