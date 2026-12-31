/**
• Name : Kiryuu
• Creator : rzzdv (diadaptasi untuk KomireID)
• Base : https://v8.kiryuu.to/
• Sumber : https://whatsapp.com/channel/0029VbEsWuG4CrfkIQoC4S1p
**/

import * as cheerio from 'cheerio';
import { pathToFileURL } from 'node:url';
import { request } from './voratoon.js';

const ROOT = 'https://v8.kiryuu.to';
const BASE = ROOT + '/';
export const referer = BASE;
const HEAD = {
  'user-agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36',
  'accept-language': 'id-ID,id;q=0.9',
  referer
};

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const uniq = (a, f) => [...new Map(a.map((x) => [f(x), x])).values()];
const slugOf = (s) => clean(s).replace(/\/+$/, '').split('/').pop();
const imgUrl = (el) => {
  const raw = el.attr('data-src') || el.attr('src') || (el.attr('srcset') || '').split(',')[0].trim().split(/\s+/)[0];
  try { return raw && !raw.startsWith('data:') ? new URL(raw, ROOT).href : ''; } catch { return ''; }
};
const ambil = async (label, url, extra = {}) => {
  const r = await request(url, undefined, { headers: { ...HEAD, ...extra.headers }, method: extra.method, data: extra.data });
  if (r.status !== 200) throw new Error(`${label}: HTTP ${r.status}`);
  return String(r.data);
};

const cards = (html) => {
  const $ = cheerio.load(html), out = [];
  $('a[href*="/manga/"]').each((_, a) => {
    const url = $(a).attr('href'), slug = (url.match(/\/manga\/([^/]+)\/?$/) || [])[1];
    if (!slug) return;
    const img = $(a).find('img').first();
    const title = clean(img.attr('alt')) || clean($(a).find('h3,h2').first().text()) ||
      slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    out.push({ mangaId: slug, title, cover: imgUrl(img), type: '', status: '', latestChapterNumber: null });
  });
  return uniq(out.filter((x) => x.cover), (x) => x.mangaId);
};
const daftar = (label, items) => {
  if (!items.length) throw new Error(label + ': tidak ada hasil');
  return { items };
};
const halaman = async (label, page) =>
  daftar(label, cards(await ambil(label, `${BASE}?page=${Number(page) || 1}&pagedfor=latest`)));

const detail = async (label, input) => {
  const slug = slugOf(input);
  const $ = cheerio.load(await ambil(label, `${BASE}manga/${slug}/`));
  const chapters = uniq($('a[href*="/chapter-"]').toArray().map((a) => {
    const url = $(a).attr('href'), m = url.match(/chapter-([\d.]+)\.(\d+)\/?$/);
    return m && { id: new URL(url, ROOT).href, number: String(Number(m[1])) };
  }).filter(Boolean), (x) => x.id);
  const cover = $('img').toArray().map((x) => imgUrl($(x))).find((u) => /wp-content\/uploads/.test(u) && !/logo|gif/i.test(u));
  return { $, slug, chapters, cover: cover || '' };
};

const run = (fn) => async (input) => {
  try { return { ok: true, data: await fn(input) }; } catch (e) { return { ok: false, data: { message: e.message } }; }
};

export const actions = {
  home: { sampleInput: '1', run: run((page) => halaman('home', page)) },
  browse: { sampleInput: '2', run: run((page) => halaman('browse', page)) },
  popular: { sampleInput: '', run: run(async () => {
    const $ = cheerio.load(await ambil('popular', BASE));
    return daftar('popular', cards($('.trending-content').html() || ''));
  }) },
  search: { sampleInput: 'solo leveling', run: run(async (q) => {
    const page = await ambil('search', BASE + 'advanced-search/');
    const nonce = (page.match(/nonce=([a-z0-9]+)(?:&#038;|&|")action=search|action=search[^"]*nonce=([a-z0-9]+)/) || []).slice(1).find(Boolean);
    const post = (query, data) => ambil('search', BASE + 'wp-admin/admin-ajax.php?' + query, {
      method: 'post', data,
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-requested-with': 'XMLHttpRequest' }
    });
    let items = cards(await post('action=advanced_search', 'query=' + encodeURIComponent(q) + '&page=1'));
    if (!items.length && nonce) items = cards(await post(`nonce=${nonce}&action=search`, 'query=' + encodeURIComponent(q)));
    return daftar('search', items);
  }) },
  detail: { sampleInput: 'one-piece', run: run(async (input) => {
    const { $, slug, cover } = await detail('detail', input);
    const title = clean($('h1').first().text());
    if (!title) throw new Error('detail: komik tidak ditemukan');
    const genres = $('a[href*="/genre/"]').toArray().map((x) => clean($(x).text())).filter(Boolean);
    return { mangaId: slug, title, cover, type: '', status: '', synopsis: clean($('meta[name="description"]').attr('content')), genres: [...new Set(genres)] };
  }) },
  chapters: { sampleInput: 'one-piece', run: run(async (input) => {
    const { chapters } = await detail('chapters', input);
    if (!chapters.length) throw new Error('chapters: daftar kosong');
    return { items: chapters };
  }) },
  chapter: { sampleInput: '', run: run(async (input) => {
    const url = new URL(clean(input), BASE).href;
    const $ = cheerio.load(await ambil('chapter', url));
    const semua = [...new Set($('img').toArray().map((x) => imgUrl($(x)))
      .filter((u) => /cdn\.kiryuu\.io|wp-content\/uploads/.test(u) && /\.(jpe?g|png|webp)/i.test(u) && !/logo/i.test(u)))];
    const cdn = semua.filter((u) => /cdn\.kiryuu\.io/.test(u));
    const images = (cdn.length ? cdn : semua).map((u) => ({ url: u }));
    if (!images.length) throw new Error('chapter: gambar kosong');
    return { images };
  }) }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cek = async (name, input) => {
    const r = await actions[name].run(input);
    console.log(name, r.ok ? `OK (${r.data.items?.length ?? r.data.images?.length ?? r.data.title})` : 'GAGAL: ' + r.data.message);
    return r;
  };
  await cek('home', '1');
  await cek('popular');
  await cek('search', 'solo leveling');
  await cek('detail', 'one-piece');
  const c = await cek('chapters', 'one-piece');
  if (c.ok) await cek('chapter', c.data.items[0].id);
}
