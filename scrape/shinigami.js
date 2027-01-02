// Shinigami (API JSON). Disesuaikan dari adapter TypeScript ke format sumber KomireID.
// Jalan lewat request() voratoon, jadi ikut coba ulang dan PROXIES. Cek: node scrape/shinigami.js home
import { pathToFileURL } from 'node:url';
import { request } from './voratoon.js';

// Domain sering berganti: cukup set SHINIGAMI_BASE / SHINIGAMI_API.
const BASE = (process.env.SHINIGAMI_BASE || 'https://s1.shinigami.mx').replace(/\/+$/, '');
const API = (process.env.SHINIGAMI_API || 'https://api.shinigami.io').replace(/\/+$/, '');
export const referer = BASE + '/';
const HEADERS = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36',
  origin: BASE, referer, accept: 'application/json'
};

async function api(path) {
  const r = await request(API + path, undefined, { headers: HEADERS });
  if (r.status !== 200) throw new Error('HTTP ' + r.status);
  const j = r.data;
  if (!j || typeof j !== 'object') throw new Error('response bukan JSON');
  if (j.retcode !== undefined && j.retcode !== 0) throw new Error(j.message || 'API error');
  return j;
}

const names = (list) => (Array.isArray(list) ? list.map((x) => x?.name).filter(Boolean) : []);
const statusOf = (s) => ({ 1: 'Ongoing', 2: 'Hiatus' })[s] || 'Completed';
const titleCase = (s) => (s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : '');

function summary(m) {
  if (!m?.manga_id || !m.title || String(m.title).trim().toLowerCase() === 'shinigami news') return null;
  return {
    mangaId: String(m.manga_id),
    title: m.title,
    cover: m.cover_portrait_url || m.cover_image_url || '',
    type: titleCase(names(m.taxonomy?.Type)[0]),
    status: statusOf(m.status),
    genres: names(m.taxonomy?.Genre),
    latestChapterNumber: m.latest_chapter_number != null ? String(m.latest_chapter_number) : null,
    url: `${BASE}/series/${m.manga_id}/`
  };
}

async function list(label, params) {
  const qs = new URLSearchParams({ page: '1', page_size: '30', sort: 'latest', sort_order: 'desc', ...params });
  const items = ((await api(`/v1/manga/list?${qs}`)).data ?? []).map(summary).filter(Boolean);
  if (!items.length) throw new Error(label + ': tidak ada hasil');
  return { total: items.length, items };
}

async function detail(id) {
  const d = (await api(`/v1/manga/detail/${encodeURIComponent(id)}`)).data;
  const base = d && summary({ ...d, manga_id: d.manga_id ?? id });
  if (!base) throw new Error('detail: komik tidak ditemukan');
  return { ...base, synopsis: d.description || '' };
}

async function chapters(id) {
  const found = new Map();
  let cursor = '';
  for (let i = 0; i < 100; i++) {
    const qs = new URLSearchParams({ sort_by: 'chapter_number', sort_order: 'desc', limit: '100', ...(cursor && { cursor }) });
    let res;
    try { res = await api(`/v1/chapter/${encodeURIComponent(id)}/list?${qs}`); }
    catch (e) { if (i === 0) throw e; break; }
    for (const c of res.data ?? []) {
      if (c?.chapter_id && c.chapter_number != null) found.set(String(c.chapter_id), { id: String(c.chapter_id), number: String(c.chapter_number) });
    }
    const next = res.meta?.next_cursor ? String(res.meta.next_cursor) : '';
    if (!next || next === cursor || res.meta?.has_next === false) break;
    cursor = next;
  }
  if (!found.size) throw new Error('chapters: daftar kosong');
  return { items: [...found.values()].sort((a, b) => b.number - a.number) };
}

async function chapter(id) {
  const d = (await api(`/v1/chapter/detail/${encodeURIComponent(id)}`)).data;
  const ch = d?.chapter || {};
  const root = d?.base_url || ch.base_url || '';
  const join = (...p) => p.map((s) => String(s || '').replace(/^\/+|\/+$/g, '')).filter(Boolean).join('/');
  const images = (ch.data ?? []).map((f) => (/^https?:\/\//.test(f) ? f : join(root, ch.path, f)))
    .filter((u) => /^https?:\/\//.test(u)).map((url) => ({ url }));
  if (!images.length) throw new Error('chapter: tidak ada gambar ditemukan');
  return { totalImages: images.length, images };
}

const ok = (data) => ({ ok: true, status: 200, data });
const err = (m) => ({ ok: false, status: 500, data: { message: String(m) } });
const run = (fn) => async (input) => {
  try { return ok(await fn(input)); } catch (e) { return err(e.message); }
};

export const actions = {
  home: { run: run(() => list('home', { is_update: 'true' })) },
  browse: { run: run((page) => list('browse', { page: String(page || 1) })) },
  search: { run: run((q) => list('search', { q: String(q || '').trim() })) },
  detail: { run: run(detail) },
  chapters: { run: run(chapters) },
  chapter: { run: run(chapter) }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (Object.hasOwn(actions, cmd || '')) console.log(JSON.stringify(await actions[cmd].run(rest.join(' ')), null, 2));
  else console.log('Usage: node scrape/shinigami.js home | browse <page> | search <q> | detail <id> | chapters <id> | chapter <id>');
}
