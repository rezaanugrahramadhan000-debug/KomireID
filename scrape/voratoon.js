/**
• Name : Voratoon Home, Search, Detail & Chapter
• Creator : rzzdv (diadaptasi untuk KomireID)
• Base : https://14.voratoon.com
• Sumber : https://whatsapp.com/channel/0029VbEsWuG4CrfkIQoC4S1p
**/

import axios from 'axios';
import * as cheerio from 'cheerio';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { HttpsProxyAgent } from 'https-proxy-agent';

export const creator = 'rzzdv';
export const source = 'https://whatsapp.com/channel/0029VbEsWuG4CrfkIQoC4S1p';
// Nomor domain sering berganti: cukup set VORATOON_BASE.
const BASE = (process.env.VORATOON_BASE || 'https://14.voratoon.com').replace(/\/+$/, '');

const HEAD = {
  'user-agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36',
  'accept-language': 'id-ID,id;q=0.9',
  referer: BASE + '/'
};

// Format proxy: host:port:user:pass. Tanpa PROXIES atau proxies.txt, koneksi langsung.
function loadProxies() {
  // Di hosting: isi variabel PROXIES (boleh dipisah koma). Di lokal: proxies.txt.
  let text = (process.env.PROXIES || '').replaceAll(',', '\n');
  if (!text) try {
    text = readFileSync(new URL('../proxies.txt', import.meta.url), 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    throw e;
  }
  return text.split(/\r?\n/).map((l) => l.trim().split(':')).filter((p) => p.length === 4)
    .map(([host, port, user, pass]) => new HttpsProxyAgent(`http://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${host}:${port}`));
}
const proxies = loadProxies();
let turn = Math.floor(Math.random() * (proxies.length || 1));
const viaProxy = () => proxies.length ? { httpsAgent: proxies[turn++ % proxies.length], proxy: false } : {};

export async function request(url, params, extra = {}) {
  const tries = proxies.length ? 4 : 3;
  // langsung: percobaan pertama tanpa proxy (hemat kuota), proxy baru dipakai kalau ditolak.
  const { langsung, ...opsi } = extra;
  for (let i = 1; ; i++) {
    let res;
    try {
      res = await axios({ url, params, timeout: i === 1 ? 7000 : 15000, headers: HEAD, validateStatus: () => true, ...(langsung && i === 1 ? {} : viaProxy()), ...opsi });
    } catch (e) {
      if (i >= tries) throw e;
      await new Promise((r) => setTimeout(r, i * 250));
      continue;
    }
    if (![403, 407, 429, 500, 502, 503, 504].includes(res.status) || i >= tries) return res;
    await new Promise((r) => setTimeout(r, i * 250));
  }
}

// Permintaan halaman yang sama dan bersamaan cukup diambil sekali (detail + chapters).
const jalan = new Map();
async function getHtml(label, url, params) {
  const k = url + JSON.stringify(params || '');
  if (!jalan.has(k)) jalan.set(k, request(url, params).finally(() => jalan.delete(k)));
  const r = await jalan.get(k);
  if (r.status !== 200) throw new Error(`${label}: HTTP ${r.status}`);
  if (typeof r.data !== 'string') throw new Error(`${label}: response bukan HTML`);
  return r.data;
}

const abs = (href) => {
  if (!href) return '';
  try {
    const u = new URL(href, BASE);
    // Gambar Next.js: ambil URL aslinya.
    return u.pathname === '/_next/image' ? abs(u.searchParams.get('url')) : u.href;
  } catch {
    return '';
  }
};
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const segments = (href) => {
  const u = abs(href);
  return u ? new URL(u).pathname.split('/').filter(Boolean) : [];
};
const slugOf = (input) => {
  const s = String(input || '').trim();
  const m = s.match(/\/series\/([^/?#]+)/);
  return m ? m[1] : s.replace(/^\/+|\/+$/g, '');
};
// Slug hanya untuk link halaman seri (bukan link chapter).
const seriesSlug = (href) => {
  const p = segments(href);
  return p.length === 2 && p[0] === 'series' ? p[1] : '';
};
const imgSrc = ($img) => abs($img.attr('data-src') || $img.attr('data-lazy-src') || $img.attr('data-original') || $img.attr('src') || ($img.attr('srcset') || '').split(',')[0].trim().split(/\s+/)[0]);
const typeFrom = (text) => {
  const m = String(text).match(/\b(manhwa|manhua|mangatoon|manga)\b/i);
  return m ? m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() : '';
};
const chapterNo = (text) => String(text).match(/(?:chapter|ch\.?)[\s_-]*(\d+(?:\.\d+)?)/i)?.[1] || null;

// Nomor chapter diambil dari href, karena teks link menempel dengan jumlah view.
const chapterHref = (href) => String(href || '').match(/\/series\/([^/?#]+)\/chapter\/([^/?#]+)/);
const titleCase = (s) => (s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : '');

function parseList(html) {
  const $ = cheerio.load(html);
  const latest = {};
  $('a[href*="/chapter/"]').each((_, a) => {
    const m = chapterHref($(a).attr('href'));
    if (m && !(Number(latest[m[1]]) >= Number(m[2]))) latest[m[1]] = m[2];
  });
  const found = new Map();
  $('a[href^="/series/"]').each((_, a) => {
    const slug = seriesSlug($(a).attr('href'));
    const img = $(a).find('img').first();
    const title = clean(img.attr('alt')).replace(/^cover\s+/i, '');
    if (!slug || !title || found.has(slug)) return;
    const flags = $(a).find('img').toArray().map((x) => $(x).attr('alt') || '').join(' ');
    found.set(slug, {
      mangaId: slug,
      title,
      cover: imgSrc(img),
      type: typeFrom(flags),
      status: $(a).parent().text().match(/(Ongoing|Completed|Hiatus)/i)?.[1] || '',
      latestChapterNumber: latest[slug] || chapterNo($(a).parent().text()),
      url: `${BASE}/series/${slug}`
    });
  });
  return [...found.values()];
}

const result = (label, items) => {
  if (!items.length) throw new Error(label + ': tidak ada hasil');
  return { total: items.length, items };
};

async function search(input) {
  const q = String(input || '').trim();
  if (!q) throw new Error('query kosong');
  return result('search', parseList(await getHtml('search', `${BASE}/browse`, { q })));
}

async function seriesPage(label, input) {
  const slug = slugOf(input);
  if (!slug) throw new Error('slug atau url kosong');
  const $ = cheerio.load(await getHtml(label, `${BASE}/series/${slug}`));
  $('script, style').remove();
  return { slug, $ };
}

async function detail(input) {
  const { slug, $ } = await seriesPage('detail', input);
  const title = clean($('h1').first().text());
  if (!title) throw new Error('detail: judul tidak ditemukan');
  const text = clean($('main').text());
  const synopsis = $('p').toArray().map((x) => clean($(x).text()))
    .filter((t) => t.length > 60 && !/VoraToon|hak cipta|tanpa perlu daftar|Komentar/.test(t))
    .sort((a, b) => b.length - a.length)[0] || '';
  const genres = $('a[href*="/browse?genre="]').toArray().map((x) => clean($(x).text())).filter(Boolean);
  return {
    mangaId: slug,
    title,
    cover: imgSrc($('img[alt^="Cover"]').first()),
    synopsis,
    genres: [...new Set(genres)],
    type: titleCase(text.match(/Format\s*(MANHWA|MANHUA|MANGATOON|MANGA)/i)?.[1]),
    status: titleCase(text.match(/Status\s*(ONGOING|COMPLETED|HIATUS)/i)?.[1]),
    url: `${BASE}/series/${slug}`
  };
}

async function chapters(input) {
  const { slug, $ } = await seriesPage('chapters', input);
  const found = new Map();
  $('a[href*="/chapter/"]').each((_, a) => {
    const m = chapterHref($(a).attr('href'));
    if (!m || m[1] !== slug || !/^\d+(\.\d+)?$/.test(m[2])) return;
    found.set(m[2], { id: `${BASE}/series/${slug}/chapter/${m[2]}`, number: m[2] });
  });
  if (!found.size) throw new Error('chapters: daftar kosong');
  return { items: [...found.values()].sort((a, b) => b.number - a.number) };
}

// Gambar halaman komik ditandai alt "... page N".
async function chapter(input) {
  const m = chapterHref(String(input || '').trim());
  if (!m) throw new Error('chapter: kirim link chapter');
  const $ = cheerio.load(await getHtml('chapter', `${BASE}/series/${m[1]}/chapter/${m[2]}`));
  const pages = $('img').toArray().map((x) => $(x))
    .filter((x) => /page\s*\d+/i.test(x.attr('alt') || ''))
    .map(imgSrc).filter((u) => /^https?:/.test(u));
  const images = [...new Set(pages)].map((url) => ({ url }));
  if (!images.length) throw new Error('chapter: tidak ada gambar ditemukan');
  return { totalImages: images.length, images };
}

// Saring berdasarkan status asli, jadi aman walau parameter filter diabaikan situs.
const byStatus = async (status) => result(status, parseList(await getHtml(status, `${BASE}/browse`, { status }))
  .filter((c) => c.status.toLowerCase() === status));

async function byGenre(genre) {
  const [filtered, all] = await Promise.all([{ genre }, undefined].map(async (p) => parseList(await getHtml('genre', `${BASE}/browse`, p))));
  // Kalau hasilnya sama persis dengan tanpa filter, berarti filternya diabaikan.
  const ids = (l) => l.map((c) => c.mangaId).join();
  if (ids(filtered) === ids(all)) throw new Error('genre: filter tidak berlaku');
  return result('genre', filtered);
}

// Bagian "New Series" di beranda: cari judulnya, naik sampai ketemu pembungkus yang berisi link seri.
async function newSeries() {
  const $ = cheerio.load(await getHtml('newseries', `${BASE}/`));
  let box = $('h1, h2, h3, h4').filter((_, h) => /new\s*series|series\s*(ter)?baru|komik\s*baru|baru\s*ditambahkan/i.test(clean($(h).text()))).first();
  if (!box.length) throw new Error('newseries: bagian tidak ditemukan');
  while (box.length && !box.find('a[href^="/series/"]').length) box = box.parent();
  if (!box.length || box.find('h2').length > 1) throw new Error('newseries: daftar tidak ditemukan');
  return result('newseries', parseList($.html(box)));
}

const ok = (data) => ({ ok: true, status: 200, creator, source, data });
const err = (m) => ({ ok: false, status: 500, creator, source, data: { message: String(m) } });
const run = (fn) => async (input) => {
  try { return ok(await fn(input)); } catch (e) { return err(e.message); }
};

const SAMPLE = 'after-helping-ice-princess-from-another-school-i-decided-to-start-as-a-friend';
export const actions = {
  home: { sampleInput: '', run: run(async () => result('home', parseList(await getHtml('home', `${BASE}/`)))) },
  newseries: { sampleInput: '', run: run(newSeries) },
  ongoing: { sampleInput: '', run: run(() => byStatus('ongoing')) },
  completed: { sampleInput: '', run: run(() => byStatus('completed')) },
  genre: { sampleInput: 'romance', run: run(byGenre) },
  browse: { sampleInput: '1', run: run(async (page) => result('browse', parseList(await getHtml('browse', `${BASE}/browse`, { page })))) },
  search: { sampleInput: 'ice princess', run: run(search) },
  detail: { sampleInput: SAMPLE, run: run(detail) },
  chapters: { sampleInput: SAMPLE, run: run(chapters) },
  chapter: { sampleInput: '', run: run(chapter) }
};

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const print = (out) => { console.log(JSON.stringify(out, null, 2)); if (!out.ok) process.exitCode = 1; };
  if (cmd === 'test') {
    const data = {};
    let passed = 0;
    let first = '';
    for (const [name, a] of Object.entries(actions)) {
      const r = await a.run(name === 'chapter' ? first : a.sampleInput);
      if (name === 'chapters' && r.ok) first = r.data.items.at(-1).id;
      data[name] = r.data;
      if (r.ok) passed += 1;
    }
    const total = Object.keys(actions).length;
    print({ ok: passed === total, status: passed === total ? 200 : (passed ? 206 : 500), creator, source, data });
  } else if (Object.hasOwn(actions, cmd || '')) {
    print(await actions[cmd].run(rest.join(' ').trim() || actions[cmd].sampleInput));
  } else {
    console.log('Usage: node scrape/voratoon.js home | search <q> | detail <url|slug> | chapters <url|slug> | chapter <url> | test');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
