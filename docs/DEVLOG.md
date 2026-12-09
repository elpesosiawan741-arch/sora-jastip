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

## 2026-12-09 — Fase 2: Mulai jualan

- Keputusan 1–5 dari Awan diterapkan: lunas di depan, markup per unit, ongkir/pajak Jepang sebagai baris terpisah,
  tarif kargo all-in, estimasi berat dengan AI (admin tetap mengecek).
- `packages/shared`: `buildQuotation` (murni, semua angka dari setting), skema input penawaran/pembayaran,
  izin baru (`quotations.create`, `quotations.adjust` khusus Super Admin, `payments.read`, `payments.verify`,
  `ledger.read`), `WORKFLOW_STATUSES`.
- API: buat/pratinjau penawaran dengan snapshot setting (dokumen pelanggan dan dokumen internal terpisah), revisi
  menggantikan versi lama, setuju/tolak oleh pelanggan dengan cek kedaluwarsa, kirim bukti bayar, verifikasi/tolak
  oleh Finance dengan entri ledger dan dukungan bayar sebagian, antrean pembayaran, estimasi berat AI
  (Claude, model bisa diatur lewat `ANTHROPIC_MODEL`, hanya teks yang dikirim, link tidak pernah diambil).
- Status alur penawaran/pembayaran tidak bisa diubah manual; mengembalikan order ke tinjauan membatalkan penawaran
  terbuka; order yang sudah menerima uang tidak bisa langsung dibatalkan.
- Web: kartu penawaran (setujui/tolak), instruksi bayar dan unggah bukti, riwayat pembayaran.
- Admin: pembuat penawaran (biaya tambahan, tombol AI, berat/dimensi, biaya layanan, penyesuaian Super Admin,
  pratinjau internal vs pelanggan), riwayat versi + rincian internal, pembayaran per order, halaman antrean
  Pembayaran, tombol "Kabari pelanggan" (WhatsApp dengan link pesanan), field URL website pelanggan.
- Tes: 38 unit, 75 tes emulator (34 API Fase 1, 22 alur Fase 2, 19 Security Rules), uji browser alur penuh.
- Bug dari uji browser, sudah diperbaiki: jumlah transfer tidak diperbarui ke sisa tagihan setelah bayar sebagian.
  Peringatan IPv6 dari rate limiter diperbaiki (`ipKeyGenerator`).
