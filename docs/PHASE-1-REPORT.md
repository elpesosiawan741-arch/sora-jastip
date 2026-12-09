# Laporan Fase 1 — Fondasi

Tanggal: 9 Desember 2026. Cakupan sesuai rencana MVP: setup proyek, autentikasi, registrasi pelanggan,
dashboard admin, pengiriman request produk, manajemen order, dan setting harga yang bisa diedit.

## Fitur selesai

**Pelanggan (`apps/web`)**
- Landing page mobile-first: hero dengan CTA *Kirim Request Produk*, cara kerja, layanan, info pengiriman
  (rumus berat tertagih), FAQ, tombol WhatsApp melayang, footer kontak. Tanpa klaim jaminan waktu, keaslian,
  atau bebas bea.
- Daftar (nama, WhatsApp, email, password, persetujuan data), masuk, lupa password, lengkapi profil.
- Form request multi-produk (maks. 20): link, nama, jumlah, ukuran, warna, variasi, catatan, sampai 3 foto.
  Link divalidasi di browser dan di server.
- Daftar pesanan dan detail pesanan realtime: progres 7 tahap, produk, riwayat yang boleh dilihat pelanggan,
  batal sendiri selama belum ada penawaran, WhatsApp dengan nomor order terisi.
- Profil dan alamat pengiriman.

**Admin (`apps/admin`)**
- Login khusus staf (akun pelanggan ditolak), menu sesuai peran.
- Beranda: jumlah order per antrean dan request baru terbaru.
- Order: filter status, pencarian, detail order, ubah status (hanya transisi yang diizinkan, catatan wajib untuk
  batal/refund, pilihan tampil ke pelanggan), edit produk (harga JPY, kategori, marketplace, dll.), hitung harga
  per produk, log aktivitas dan catatan internal, tombol WhatsApp ke pelanggan.
- Pelanggan: daftar, pencarian, nonaktifkan/aktifkan dengan alasan.
- Setting harga: kurs acuan, buffer, masa berlaku, tier (tambah/hapus/ubah batas), markup minimum, dasar tier
  (per baris/per unit), pembulatan, markup per kategori. Setiap simpan = versi baru dengan alasan.
- Setting kargo: tarif pelanggan, biaya internal (hanya Super Admin, Cargo Admin, Finance), pembagi volumetrik,
  pembulatan, berat minimum, toleransi selisih.
- Setting umum: nama bisnis, WhatsApp, email, kebijakan pembayaran, metode pembayaran.
- Kalkulator harga memakai setting aktif.
- Pengguna & peran (Super Admin), audit log (Super Admin).

**API (`apps/api`)** — lihat tabel endpoint di README dan `src/app.ts`.

## Fitur yang sudah diuji

| Tes | Jumlah | Hasil |
| --- | --- | --- |
| Unit: mesin harga, validasi, transisi status, izin (`npm run test:unit`) | 32 | lulus |
| API terhadap emulator (`npm run test:emulator`) | 33 | lulus |
| Security Rules Firestore + Storage (`npm run test:emulator`) | 15 | lulus |
| Typecheck semua paket, build web/admin/api | — | lulus |
| Uji browser (Playwright, emulator): daftar → request 2 produk + foto → admin ubah status, isi harga, hitung harga, ubah setting harga (versi 2), kalkulator, semua menu admin → pelanggan melihat status dan catatan, catatan internal tidak terlihat | 1 alur | lulus, tanpa error console |

## Bug yang diketahui / keterbatasan

- Bundle JavaScript web sekitar 960 KB (290 KB gzip) karena Firebase SDK; belum dipecah per halaman.
- Daftar order dan beranda admin membaca 500 order terbaru di browser. Cukup untuk 50–100 order/bulan;
  perlu paginasi setelah beberapa ribu order.
- Email verifikasi dikirim tapi belum diwajibkan untuk membuat request.
- Docker image API belum diuji build di lingkungan ini (tidak ada Docker daemon); bundle produksi `dist/` sudah
  diuji berjalan dengan Node.
- Teks syarat layanan dan kebijakan privasi belum ada (dirujuk di form daftar). Perlu isi dari Anda.
- Nomor WhatsApp bisnis masih placeholder `6281200000000` sampai diubah di Setting Umum.

## Catatan keamanan

- Browser tidak bisa menulis ke Firestore sama sekali; semua penulisan lewat API dengan cek peran + validasi Zod.
- Token diverifikasi termasuk pencabutan; mengubah peran mencabut sesi lama.
- Biaya kargo internal tidak pernah dikirim ke pelanggan atau peran tanpa izin (diuji).
- URL produk tidak pernah di-fetch server; skema non-http, IP, localhost, dan kredensial ditolak (diuji).
- Upload: hanya gambar (dan PDF untuk bukti bayar), batas ukuran, hanya ke folder milik sendiri, tidak bisa ditimpa.
- Helmet, CORS whitelist, batas body 100 KB, rate limit 20 request/jam per pengguna untuk pembuatan order.
- Audit log append-only untuk perubahan status, produk, setting, peran, dan status pelanggan.

## Perubahan database

Koleksi baru: `users`, `orders` (+ `items`, `events`), `settings`, `settingsVersions`, `auditLogs`, `counters`.
Detail di [DATABASE.md](DATABASE.md). Index di `firestore.indexes.json`.

## Sisa tugas sebelum Fase 2

- Jawaban keputusan bisnis no. 1–5 (rumus harga dan kebijakan bayar), no. 7–11.
- Nomor WhatsApp bisnis, rekening pembayaran, teks syarat layanan dan kebijakan privasi.
- Proyek Firebase, Vercel, VPS, dan domain untuk deploy.

## Cara menjalankan dan deploy

Lihat [README](../README.md).
