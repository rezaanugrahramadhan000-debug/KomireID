/**
• Name : Komiku Home, Search, Detail & Chapter
• Creator : rzzdv (diadaptasi untuk KomireID)
• Base : https://komiku.to
• Sumber : https://whatsapp.com/channel/0029VbEsWuG4CrfkIQoC4S1p
**/

import * as cheerio from 'cheerio';
import { pathToFileURL } from 'node:url';
import { request } from './voratoon.js';

const BASE = (process.env.KOMIKU_BASE || 'https://komiku.to').replace(/\/+$/, '');
export const referer = BASE + '/';
const HEAD = {
  'user-agent': 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36',
  'accept-language': 'id-ID,id;q=0.9,en-US;q=0.8',
  referer
};

async function get(label, path, params, headers = HEAD) {
  const r = await request(BASE + path, params, { headers });
  if (r.status !== 200) throw new Error(`${label}: HTTP ${r.status}`);
  return r.data;
}

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const abs = (u) => (u && !u.startsWith('data:') ? new URL(u, referer).href : '');
const imgSrc = ($img) => abs($img.attr('data-src') || $img.attr('data-lazy-src') || $img.attr('data-original') || $img.attr('src')
  || ($img.attr('srcset') || '').split(',')[0].trim().split(/\s+/)[0]);
const slugOf = (input) => {
  const s = clean(input);
  return s.match(/\/manga\/([^/?#]+)/)?.[1] || s;
};
const list = (label, items) => {
  if (!items.length) throw new Error(label + ': tidak ada hasil');
  return { items };
};
const run = (fn) => async (input) => {
  try { return { ok: true, data: await fn(input) }; } catch (e) { return { ok: false, data: { message: e.message } }; }
};

async function page(label, input) {
  const slug = slugOf(input);
  const $ = cheerio.load(await get(label, '/manga/' + slug));
  return { slug, $ };
}

function kartu($, label) {
  const found = new Map();
  $('a[href^="/manga/"]').each((_, a) => {
    const slug = $(a).attr('href').split('/manga/')[1].split(/[/?#]/)[0];
    const img = $(a).find('img').first();
    const title = clean(img.attr('alt')).replace(/^Komik\s+/i, '').replace(/\s+Bahasa Indonesia.*$/i, '');
    if (!slug || !title || found.has(slug)) return;
    found.set(slug, {
      mangaId: slug, title, cover: imgSrc(img),
      type: clean($(a).text()).match(/\b(Manga|Manhwa|Manhua)\b/)?.[1] || '',
      latestChapterNumber: null
    });
  });
  return list(label, [...found.values()]);
}

const SAMPLE = 'the-male-lead-i-raised-is-obsessed-with-me';
export const actions = {
  home: { sampleInput: '', run: run(async () => kartu(cheerio.load(await get('home', '/')), 'home')) },
  genre: { sampleInput: 'romance', run: run(async (g) => kartu(cheerio.load(await get('genre', '/genre/' + g)), 'genre')) },
  browse: { sampleInput: '1', run: run(async (page) => {
    try {
      const data = await get('browse', '/api/search', { q: '', page }, { ...HEAD, accept: 'application/json' });
      return list('browse', (data?.items || []).map((m) => ({
        mangaId: m.slug, title: clean(m.title), cover: abs(m.thumbnail?.variants?.w640), type: m.type?.name || '',
        latestChapterNumber: m.latest_chapter ? String(m.latest_chapter.number) : null
      })));
    } catch (e) {
      if (page !== '1') throw e;
      return kartu(cheerio.load(await get('browse', '/')), 'browse');
    }
  }) },
  search: { sampleInput: 'male lead', run: run(async (q) => {
    const data = await get('search', '/api/search', { q, page: 1 }, { ...HEAD, accept: 'application/json' });
    return list('search', (data?.items || []).map((m) => ({
      mangaId: m.slug,
      title: clean(m.title),
      cover: abs(m.thumbnail?.variants?.w640),
      type: m.type?.name || '',
      latestChapterNumber: m.latest_chapter ? String(m.latest_chapter.number) : null
    })));
  }) },
  detail: { sampleInput: SAMPLE, run: run(async (input) => {
    const { slug, $ } = await page('detail', input);
    $('script, style').remove();
    const title = clean($('h1').first().text()).replace(/^Komik\s+/i, '');
    if (!title) throw new Error('detail: judul tidak ditemukan');
    const text = clean($('main').text() || $('body').text());
    return {
      mangaId: slug,
      title,
      cover: abs($('meta[property="og:image"]').attr('content')),
      synopsis: $('p').toArray().map((x) => clean($(x).text()))
        .filter((t) => t.length > 80 && !/Baca online komik|komentar pertama/i.test(t))
        .sort((a, b) => b.length - a.length)[0] || '',
      genres: [...new Set($('main a[href^="/genre/"]').toArray().map((x) => clean($(x).text())).filter(Boolean))],
      type: text.match(/Tipe\s*(Manga|Manhwa|Manhua)/i)?.[1] || '',
      status: text.match(/Status\s*(Ongoing|Completed|Hiatus)/i)?.[1] || ''
    };
  }) },
  chapters: { sampleInput: SAMPLE, run: run(async (input) => {
    const { $ } = await page('chapters', input);
    const found = new Map();
    $('a[href*="-chapter-"]').each((_, a) => {
      if (!/^Chapter\s*\d/.test(clean($(a).text()))) return;
      const number = $(a).attr('href').match(/-chapter-(\d+(?:\.\d+)?)\/?$/)?.[1];
      if (number) found.set(number, { id: abs($(a).attr('href')), number });
    });
    return list('chapters', [...found.values()]);
  }) },
  chapter: { sampleInput: `${BASE}/${SAMPLE}-chapter-1`, run: run(async (input) => {
    const path = clean(input).match(/([^/?#]+-chapter-[\d.]+)\/?$/)?.[1];
    if (!path) throw new Error('chapter: kirim link chapter');
    const $ = cheerio.load(await get('chapter', '/' + path));
    const pages = $('img').toArray().map((x) => $(x))
      .filter((x) => /gambar\s*\d+/i.test(x.attr('alt') || ''))
      .map(imgSrc).filter(Boolean);
    if (!pages.length) throw new Error('chapter: gambar kosong');
    return { images: [...new Set(pages)].map((url) => ({ url })) };
  }) }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [name, a] of Object.entries(actions)) {
    const r = await a.run(a.sampleInput);
    const d = r.data;
    console.log(name, r.ok ? `OK (${d.items?.length ?? d.images?.length ?? d.title})` : 'GAGAL: ' + d.message);
  }
}
