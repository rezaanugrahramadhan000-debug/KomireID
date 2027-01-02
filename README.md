# KomireID
1. Pasang Node.js 20+, jalankan `npm install`, lalu `npm start`
2. Buka http://localhost:3000
3. Data komik gabungan Voratoon + Komiku + Ikiru + Kiryuu + Shinigami (cache 3 menit). Domain bisa diganti lewat VORATOON_BASE. Cek: node scrape/voratoon.js test, node scrape/komiku.js, node scrape/ikiru.js, node scrape/kiryuu.js
4. Opsional: buat proxies.txt (host:port:user:pass per baris). Jangan di-commit.

API: /api/comics?q= , /api/comics/:id , /api/comics/:id/chapters/:n

## Login Google (leaderboard)
1. Di Google Cloud Console buat OAuth Client ID tipe "Web application".
2. Authorized JavaScript origins: http://localhost dan http://localhost:3000 (nanti tambah domain https kamu).
3. Client ID sudah terpasang di akun.js. Jalankan: npm start
Data akun tersimpan di users.json (jangan di-commit, sering-sering backup).

## MongoDB (opsional)

Isi `MONGODB_URI` (dan `MONGODB_DB`, default `komireid`) lalu jalankan:

    npm install
    MONGODB_URI="mongodb+srv://USER:PASSWORD@cluster/..." npm start

Akun dan chat disimpan di koleksi `users` dan `chat`. Saat koleksi masih kosong, isi `users.json` / `chat.json` dipindahkan otomatis. Tanpa `MONGODB_URI`, tetap pakai file JSON.

## Bagi-bagi Coins di Chat Global
- Pengguna yang login dapat menekan ikon 🎁 di area tulis pesan.
- Isi total koin, jumlah pemenang, dan pesan opsional. Saldo pemilik hadiah dipotong saat hadiah dikirim.
- Setiap akun hanya bisa mengambil satu kali. Koin dibagikan ke pemenang yang lebih dulu menekan tombol.
- Hadiah berlaku 24 jam; saldo yang belum diklaim dikembalikan ke pembuat hadiah.
- Penerima harus login agar koin masuk ke saldo akunnya.

## Kode Redeem Shop
- Owner membuka Profil → Admin panel → Kode redeem.
- Owner bisa membuat kode berhadiah Coins (jumlah bebas) atau Border (pilih dari koleksi border yang tersedia).
- Kuota klaim `0` berarti tanpa batas. Setiap akun hanya dapat memakai satu kode yang sama satu kali.
- Pengguna memasukkan kode pada kotak “Punya kode redeem?” di Shop. Hadiah Coins langsung ditambahkan ke saldo; Border masuk ke koleksi pengguna.
- Kode dan riwayat klaim disimpan pada `redeem.json`, atau koleksi MongoDB `redeem_codes` jika MongoDB aktif. Sertakan file ini dalam backup.
