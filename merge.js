// Gabungkan beberapa sumber: komik yang sama jadi satu, chapter diambil dari semua sumber.
// Urutan sumber = prioritas. ID komik: slug (sumber pertama) atau "<prefix>_slug".

const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
// Dianggap sama kalau judul atau slug cocok (beda spasi/tanda baca diabaikan).
const keys = (c) => [c.title, c.mangaId].map(norm).filter(Boolean);
const same = (a, b) => keys(a).some((k) => keys(b).includes(k));
const higher = (a, b) => (b != null && !(Number(a) >= Number(b)) ? b : a);

// Jangan tunggu sumber lambat. Scrape tetap jalan di belakang dan masuk cache.
const batas = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('lambat')), ms).unref())]);

export function createMerger(sources, scrape) {
  const idFor = (s, slug) => (s.prefix ? `${s.prefix}_${slug}` : slug);
  const parseId = (id) => {
    const s = sources.find((x) => x.prefix && id.startsWith(x.prefix + '_')) || sources[0];
    return { source: s, slug: s.prefix ? id.slice(s.prefix.length + 1) : id };
  };

  // Daftar home/search dari semua sumber, diselang-seling agar update terbaru tiap sumber ada di atas.
  async function list(action, input) {
    // Tidak semua sumber punya semua daftar (popular, genre, dll.): lewati yang tidak punya.
    const punya = sources.filter((s) => s.actions[action]);
    if (!punya.length) return [];
    const jobs = punya.map((s) => scrape(s, action, input));
    const limit = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('lambat')), action === 'browse' ? 12000 : 7000).unref())]);
    let results = await Promise.allSettled(jobs.map(limit));
    // Belum ada satu pun yang selesai: tunggu penuh.
    if (results.every((r) => r.status === 'rejected')) results = await Promise.allSettled(jobs);
    if (results.every((r) => r.status === 'rejected')) {
      if (action !== 'popular') throw results[0].reason;
      // Jika daftar populer gagal dari semua sumber, gunakan beranda sebagai cadangan.
      console.error(results[0].reason.message + ' (populer diisi dari beranda)');
      return list('home');
    }
    const lists = results.map((r) => (r.status === 'fulfilled' ? r.value.items : []));
    const out = [];
    for (let i = 0; i < Math.max(...lists.map((l) => l.length)); i++) {
      lists.forEach((l, k) => {
        const c = l[i], n = sources.indexOf(punya[k]);
        if (!c) return;
        const hit = out.find((o) => same(o, c));
        if (!hit) return out.push({ ...c, id: idFor(sources[n], c.mangaId), rank: n });
        hit.type ||= c.type;
        hit.status ||= c.status;
        hit.latestChapterNumber = higher(hit.latestChapterNumber, c.latestChapterNumber);
        // Sumber prioritas menentukan ID dan cover.
        if (n < hit.rank) Object.assign(hit, { id: idFor(sources[n], c.mangaId), mangaId: c.mangaId, cover: c.cover || hit.cover, rank: n });
      });
    }
    return out;
  }

  // Cari komik yang sama di sumber lain.
  async function open(id) {
    const { source, slug } = parseId(id);
    const main = await scrape(source, 'detail', slug);
    const found = await Promise.all(sources.map(async (s) => {
      if (s === source) return { source: s, slug };
      try {
        const { items } = await batas(scrape(s, 'search', main.title), 3000);
        const hit = items.find((c) => same(c, { title: main.title, mangaId: slug }));
        return hit && { source: s, slug: hit.mangaId };
      } catch { return null; }
    }));
    return { main, found: found.filter(Boolean) };
  }

  // Gabungan nomor chapter; tiap nomor menyimpan semua sumber yang punya.
  async function chapters(found) {
    const jobs = found.map((f) => scrape(f.source, 'chapters', f.slug));
    let results = await Promise.allSettled(jobs.map((p) => batas(p, 4000)));
    if (results.every((r) => r.status === 'rejected')) results = await Promise.allSettled(jobs);
    if (results.every((r) => r.status === 'rejected')) throw results[0].reason;
    const map = new Map();
    results.forEach((r, i) => {
      if (r.status !== 'fulfilled') return;
      for (const c of r.value.items) {
        const n = String(Number(c.number));
        if (!map.has(n)) map.set(n, []);
        map.get(n).push({ source: found[i].source, id: c.id });
      }
    });
    return map;
  }

  // Kalau sumber pertama gagal memuat gambar, coba sumber berikutnya.
  async function pages(copies) {
    let failure;
    for (const c of copies) {
      try {
        const { images } = await scrape(c.source, 'chapter', c.id);
        return { source: c.source, images };
      } catch (e) { failure = e; }
    }
    throw failure;
  }

  return { list, open, chapters, pages };
}
