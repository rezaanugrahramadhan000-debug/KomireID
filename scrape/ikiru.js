/**
• Name : Ikiru Home, Search, Detail & Chapter
• Creator : rzzdv (diadaptasi untuk KomireID)
• Base : https://v1.ikiru.ws
• Sumber : https://whatsapp.com/channel/0029VbEsWuG4CrfkIQoC4S1p
**/

import * as cheerio from 'cheerio';
import { pathToFileURL } from 'node:url';
import { request } from './voratoon.js';

const BASE = (process.env.IKIRU_BASE || 'https://v1.ikiru.ws').replace(/\/+$/, '');
export const referer = BASE + '/';
const HEAD = {
  'user-agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36',
  'accept-language': 'id-ID,id;q=0.9,en-US;q=0.8',
  referer
};

async function load(label, path, params) {
  const r = await request(BASE + path, params, { headers: HEAD });
  if (r.status !== 200) throw new Error(`${label}: HTTP ${r.status}`);
  return cheerio.load(String(r.data || ''));
}

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const abs = (u) => (u && !u.startsWith('data:') ? new URL(u, referer).href : '');
const imgSrc = ($img) => abs($img.attr('data-src') || $img.attr('data-lazy-src') || $img.attr('data-original') || $img.attr('src')
  || ($img.attr('srcset') || '').split(',')[0].trim().split(/\s+/)[0]);
const slugOf = (input) => {
  const s = clean(input);
  return s.match(/\/series\/([^/?#]+)/)?.[1] || s;
};
const run = (fn) => async (input) => {
  try { return { ok: true, data: await fn(input) }; } catch (e) { return { ok: false, data: { message: e.message } }; }
};
const list = (label, items) => {
  if (!items.length) throw new Error(label + ': tidak ada hasil');
  return { items };
};

// Parser kartu dari script Ikiru terbaru: judul dan cover dicocokkan lewat slug.
function cards($) {
  const covers = {}, files = [];
  $('img').each((_, e) => {
    const src = imgSrc($(e)), alt = clean($(e).attr('alt')).replace(/^Cover\s+|\s+Cover$/gi, '');
    if (!src) return;
    if (alt && src.includes('cdn.ikiru.app')) covers[alt.toLowerCase()] = src;
    const sm = src.match(/\/series\/([^/]+)\/cover\//);
    if (sm) covers['slug:' + decodeURIComponent(sm[1])] = src;
    if (alt) files.push({ src, alt });
  });
  const payload = $.html().replace(/\\u002F/g, '/');
  for (const m of payload.matchAll(/"([a-z0-9][a-z0-9-]{2,})","([^"]{2,120})","(https:\/\/cdn\.ikiru\.app\/[^"]+)"/g))
    covers['slug:' + m[1]] ||= m[3];
  const found = new Map();
  $('a[href^="/series/"]').each((_, e) => {
    const m = $(e).attr('href').match(/^\/series\/([^/?#]+)\/?$/);
    if (!m) return;
    const slug = decodeURIComponent(m[1]);
    const text = clean($(e).find('h2, h3').first().text() || $(e).text()).replace(/^(Mulai baca|Detail)$/i, '');
    if (!found.has(slug) || (text && !found.get(slug))) found.set(slug, text);
  });
  return [...found].map(([slug, text]) => {
    const file = files.find((f) => f.src.toLowerCase().includes(slug.toLowerCase()));
    const title = file?.alt || text || slug.replace(/-/g, ' ');
    const chapter = $(`a[href^="/series/${slug}/chapter/"]`).first().attr('href')?.match(/\/chapter\/([\d.]+)/)?.[1];
    return { mangaId: slug, title, cover: covers['slug:' + slug] || covers[title.toLowerCase()] || file?.src || '', latestChapterNumber: chapter || null };
  });
}

// Novel tidak ikut: slug dari halaman /novel disaring dari semua daftar.
let novel = { slugs: new Set(), sampai: 0 };
async function slugNovel() {
  if (Date.now() > novel.sampai) {
    try { novel = { slugs: new Set(cards(await load('novel', '/novel')).map((c) => c.mangaId)), sampai: Date.now() + 36e5 }; }
    catch { novel.sampai = Date.now() + 3e5; }
  }
  return novel.slugs;
}
const bukanNovel = async (items) => {
  const n = await slugNovel();
  return items.filter((c) => !n.has(c.mangaId) && !/\bnovel\b/i.test(c.title + ' ' + c.mangaId));
};
// Cover yang tidak ada di daftar diambil dari halaman series (maksimal 8 sekaligus).
async function lengkapi(items) {
  await Promise.all(items.filter((c) => !c.cover).slice(0, 8).map(async (c) => {
    try { c.cover = abs((await load('cover', '/series/' + c.mangaId))('meta[property="og:image"]').attr('content')); } catch {}
  }));
  return items;
}
const daftar = async (label, path, params) =>
  list(label, await lengkapi(await bukanNovel(cards(await load(label, path, params)))));

async function seriesPage(label, input) {
  const slug = slugOf(input);
  const $ = await load(label, '/series/' + slug);
  $('script, style').remove();
  return { slug, $ };
}

const SAMPLE = 'jiyu-nih';
export const actions = {
  home: { sampleInput: '', run: run(async () => daftar('home', '/')) },
  genre: { sampleInput: 'romance', run: run(async (genre) => {
    const filtered = await daftar('genre', '/advanced-search', { genre });
    const all = await daftar('genre', '/advanced-search');
    // Kalau hasilnya sama persis dengan tanpa filter, berarti filternya diabaikan.
    const ids = (l) => l.items.map((c) => c.mangaId).join();
    if (ids(filtered) === ids(all)) throw new Error('genre: filter tidak berlaku');
    return filtered;
  }) },
  browse: { sampleInput: '1', run: run(async (page) => daftar('browse', '/advanced-search', { page })) },
  search: { sampleInput: 'jiyu', run: run(async (input) => {
    const q = clean(input).toLowerCase();
    const pool = [...cards(await load('search', '/advanced-search', { q })), ...cards(await load('search', '/'))];
    let items = [...new Map(pool.map((c) => [c.mangaId, c])).values()].filter((c) => (c.title + ' ' + c.mangaId).toLowerCase().includes(q));
    if (!items.length) {
      // Tebak slug dari judul.
      const slug = q.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const r = await actions.detail.run(slug);
      if (r.ok) items = [r.data];
    }
    return list('search', await lengkapi(await bukanNovel(items)));
  }) },
  detail: { sampleInput: SAMPLE, run: run(async (input) => {
    const { slug, $ } = await seriesPage('detail', input);
    const title = clean($('h1').first().text());
    if (!title || /tidak ditemukan/i.test(title)) throw new Error('detail: series tidak ditemukan');
    const text = clean($('body').text());
    if (/Tipe\s*Novel/i.test(text) || (await slugNovel()).has(slug)) throw new Error('detail: novel tidak didukung');
    return {
      mangaId: slug,
      title,
      cover: abs($('meta[property="og:image"]').attr('content')),
      synopsis: $('p').toArray().map((x) => clean($(x).text())).filter((t) => t.length > 80).sort((a, b) => b.length - a.length)[0] || '',
      genres: [...new Set($('a[href*="advanced-search?genre="]').toArray().map((x) => clean($(x).text())).filter(Boolean))],
      type: text.match(/Tipe\s*(Manhwa|Manga|Manhua)/i)?.[1] || '',
      status: text.match(/Status\s*(Ongoing|Completed|Hiatus)/i)?.[1] || ''
    };
  }) },
  chapters: { sampleInput: SAMPLE, run: run(async (input) => {
    const { slug, $ } = await seriesPage('chapters', input);
    const found = new Map();
    $('a[href*="/chapter/"]').each((_, a) => {
      // Nomor dari URL, karena teks link bisa menempel dengan tanggal atau jumlah view.
      const m = $(a).attr('href').match(/\/series\/([^/?#]+)\/chapter\/(\d+(?:\.\d+)?)\/?$/);
      if (m && m[1] === slug) found.set(m[2], { id: `${BASE}/series/${slug}/chapter/${m[2]}`, number: m[2] });
    });
    return list('chapters', [...found.values()]);
  }) },
  chapter: { sampleInput: `${BASE}/series/${SAMPLE}/chapter/1`, run: run(async (input) => {
    const m = clean(input).match(/\/series\/([^/?#]+)\/chapter\/([\d.]+)/);
    if (!m) throw new Error('chapter: kirim link chapter');
    const $ = await load('chapter', `/series/${m[1]}/chapter/${m[2]}`);
    const pages = $('img').toArray().map((x) => imgSrc($(x))).filter((u) => u.includes('cdn.ikiru.app') && !u.includes('announcements'));
    if (!pages.length) throw new Error('chapter: gambar kosong');
    return { images: [...new Set(pages)].map((url) => ({ url })) };
  }) }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [name, a] of Object.entries(actions)) {
    // Jeda supaya tidak kena batas request.
    await new Promise((r) => setTimeout(r, 3000));
    const r = await a.run(a.sampleInput);
    const d = r.data;
    console.log(name, r.ok ? `OK (${d.items?.length ?? d.images?.length ?? d.title})` : 'GAGAL: ' + d.message);
  }
}
