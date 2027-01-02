// Penyimpanan MongoDB (opsional). Aktif kalau MONGODB_URI diisi; kalau kosong tetap pakai file JSON.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const URI = process.env.MONGODB_URI;
export const pakaiDb = !!URI;
let db;
// Hanya sidik (hash) dokumen yang disimpan di memori, bukan salinannya — hemat RAM.
const terakhir = new Map();
let antre = Promise.resolve();
const sidik = (s) => createHash('sha1').update(s).digest('base64');

if (pakaiDb) {
  const { MongoClient } = await import('mongodb');
  const klien = new MongoClient(URI, { serverSelectionTimeoutMS: 10000 });
  await klien.connect(); // gagal = server berhenti, supaya data tidak diam-diam masuk ke file
  db = klien.db(process.env.MONGODB_DB || 'komireid');
  console.log('MongoDB tersambung');
  for (const sinyal of ['SIGINT', 'SIGTERM']) {
    process.once(sinyal, () => antre.finally(() => klien.close()).finally(() => process.exit(0)));
  }
}

const bacaFile = (file) => {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
};

// Ambil isi koleksi jadi objek { id: data }. Kalau masih kosong, pindahkan isi file JSON lama.
export async function muat(nama, file, dariFile = (x) => x) {
  const isi = await db.collection(nama).find().toArray();
  if (isi.length) {
    let huruf = 0;
    for (const d of isi) {
      const s = JSON.stringify(d.data);
      huruf += s.length;
      terakhir.set(nama + '/' + d._id, sidik(s));
    }
    console.log(`data ${nama}: ${isi.length} dokumen, ${(huruf / 1048576).toFixed(1)} MB`);
    return Object.fromEntries(isi.map((d) => [d._id, d.data]));
  }
  const lama = bacaFile(file);
  if (!lama) return {};
  const data = dariFile(lama);
  await tulis(nama, data);
  console.log(`Data ${nama} dipindahkan ke MongoDB`);
  return data;
}

// kotor = Set id yang berubah. Kalau diisi, hanya dokumen itu yang ditulis (jauh lebih ringan).
async function tulis(nama, data, kotor) {
  const ops = [], baru = [], hapus = [];
  const periksa = (id) => {
    const k = nama + '/' + id;
    if (!Object.hasOwn(data, id)) {
      if (terakhir.has(k)) { ops.push({ deleteOne: { filter: { _id: id } } }); hapus.push(k); }
      return;
    }
    const isi = data[id], s = JSON.stringify(isi), t = sidik(s);
    if (terakhir.get(k) === t) return;
    ops.push({ replaceOne: { filter: { _id: id }, replacement: { data: isi }, upsert: true } });
    baru.push([k, t]);
  };
  if (kotor) for (const id of kotor) periksa(id);
  else {
    for (const id of Object.keys(data)) periksa(id);
    for (const k of terakhir.keys()) {
      if (!k.startsWith(nama + '/')) continue;
      const id = k.slice(nama.length + 1);
      if (!Object.hasOwn(data, id)) { ops.push({ deleteOne: { filter: { _id: id } } }); hapus.push(k); }
    }
  }
  if (!ops.length) return;
  await db.collection(nama).bulkWrite(ops);
  for (const [k, t] of baru) terakhir.set(k, t);
  for (const k of hapus) terakhir.delete(k);
}

// Ditulis berurutan. Kalau gagal, perubahan ikut terkirim pada penyimpanan berikutnya.
// Selama masih menunggu giliran, simpanan berikutnya digabung supaya antrean tidak menumpuk di memori.
const menunggu = new Map();
const kotorMenunggu = new Map();
export function simpanDb(nama, data, kotor) {
  const sudahAntre = menunggu.has(nama);
  menunggu.set(nama, data);
  if (!kotor) kotorMenunggu.set(nama, null); // tanpa daftar id: periksa semua (lebih aman)
  else if (kotorMenunggu.get(nama) !== null) {
    const kumpul = kotorMenunggu.get(nama) || new Set();
    for (const id of kotor) kumpul.add(id);
    kotorMenunggu.set(nama, kumpul);
  }
  if (sudahAntre) return antre;
  antre = antre.then(() => {
    const terbaru = menunggu.get(nama);
    const kt = kotorMenunggu.get(nama);
    menunggu.delete(nama);
    kotorMenunggu.delete(nama);
    return tulis(nama, terbaru, kt);
  }).catch((e) => console.error('MongoDB:', e.message));
  return antre;
}
