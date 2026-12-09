# Log pengembangan

## 2026-12-09 — Fase 1: Fondasi

- Repo awal kosong; monorepo dibuat dari nol (npm workspaces).
- `packages/shared`: daftar status order dan produk beserta transisi yang diizinkan, matriks izin per peran,
  skema validasi Zod (URL produk aman, nomor WhatsApp Indonesia, pembersihan teks), mesin harga murni
  (kurs + buffer, tier markup, markup minimum, aturan kategori, pembulatan, berat volumetrik, berat tertagih,
  tarif kargo, toleransi selisih kargo).
- `apps/api`: Express 5 + Firebase Admin. Verifikasi token (termasuk pencabutan), peran dari custom claim,
  endpoint profil, request order (nomor urut dalam transaksi), batal oleh pelanggan, ubah status dengan transisi
  yang divalidasi, edit produk (terkunci setelah tinjauan), catatan internal, status pelanggan, setting berversi,
  kalkulator harga, manajemen peran, audit log. Helmet, CORS whitelist, batas ukuran body, rate limit request.
- Security Rules Firestore dan Storage: browser hanya baca; file hanya bisa dibuat (tidak ditimpa), dibatasi
  jenis dan ukuran.
- `apps/web`: landing page, daftar/masuk/lupa password, lengkapi profil, form request multi-produk dengan foto,
  daftar pesanan, detail pesanan dengan progres dan riwayat, profil dan alamat, tombol WhatsApp.
- `apps/admin`: login staf, beranda antrean, daftar dan detail order, ubah status, edit produk, hitung harga,
  log aktivitas, pelanggan, kalkulator, setting harga/kargo/umum, pengguna dan peran, audit log.
- Tes: 32 unit test (shared), 48 tes emulator (33 API + 15 Security Rules), uji alur lengkap di browser
  (Playwright) untuk pelanggan dan admin.
- Bug yang ditemukan saat uji browser dan sudah diperbaiki: variabel env kosong di `.env` menimpa nilai default
  Firebase (pakai `||`, bukan `??`); format yen memakai simbol lebar penuh; baris tier melompat saat diketik.
