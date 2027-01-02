// Penyimpanan MongoDB (opsional). Aktif kalau MONGODB_URI diisi; kalau kosong tetap pakai file JSON.
import { readFileSync } from 'node:fs';

const URI = process.env.MONGODB_URI;
export const pakaiDb = !!URI;
let db;
const terakhir = new Map(); // isi terakhir yang sudah tersimpan, supaya cuma yang berubah ditulis
let antre = Promise.resolve();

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
    for (const d of isi) terakhir.set(nama + '/' + d._id, JSON.stringify(d.data));
    const huruf = isi.reduce((a, d) => a + terakhir.get(nama + '/' + d._id).length, 0);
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

async function tulis(nama, data) {
  const ops = [], baru = [], hapus = [];
  for (const [id, isi] of Object.entries(data)) {
    const k = nama + '/' + id, s = JSON.stringify(isi);
    if (terakhir.get(k) === s) continue;
    ops.push({ replaceOne: { filter: { _id: id }, replacement: { data: JSON.parse(s) }, upsert: true } });
    baru.push([k, s]);
  }
  for (const k of terakhir.keys()) {
    if (!k.startsWith(nama + '/')) continue;
    const id = k.slice(nama.length + 1);
    if (!Object.hasOwn(data, id)) { ops.push({ deleteOne: { filter: { _id: id } } }); hapus.push(k); }
  }
  if (!ops.length) return;
  await db.collection(nama).bulkWrite(ops);
  for (const [k, s] of baru) terakhir.set(k, s);
  for (const k of hapus) terakhir.delete(k);
}

// Ditulis berurutan. Kalau gagal, perubahan ikut terkirim pada penyimpanan berikutnya.
// Selama masih menunggu giliran, simpanan berikutnya digabung supaya antrean tidak menumpuk di memori.
const menunggu = new Map();
export function simpanDb(nama, data) {
  const sudahAntre = menunggu.has(nama);
  menunggu.set(nama, data);
  if (sudahAntre) return antre;
  antre = antre.then(() => {
    const terbaru = menunggu.get(nama);
    menunggu.delete(nama);
    return tulis(nama, terbaru);
  }).catch((e) => console.error('MongoDB:', e.message));
  return antre;
}
