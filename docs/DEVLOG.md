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

## 2026-12-09 — Fase 3: Operasional

- Keputusan Fase 3 (#6, toleransi 5%, #13, #7, foto gudang) diajukan ke Awan; dibangun dengan usulan default yang
  bisa diubah (toleransi dan kebijakan kargo lebih ringan ada di Setting Kargo).
- Shared: `cargoSettlement` (±toleransi: tidak berubah; lebih berat: tagih penuh selisih; lebih ringan: saldo
  pengembalian atau tetap), skema pembelian/gudang/timbang/batch, izin baru per peran.
- API: catat pembelian (biaya ke ledger, status order otomatis Sedang Dibeli/Sudah Dibeli), stok habis (saldo
  pengembalian), terima gudang dengan foto (publik/internal), inspeksi dan keputusan Issue Found, timbang per order
  dengan aturan kargo dari snapshot penawaran, tagihan tambahan (setuju/tolak/bayar/verifikasi/hapuskan), batch
  kirim (status batch menggerakkan semua order), biaya aktual batch dialokasikan per kg ke ledger, kurir lokal + resi.
- Penjaga status manual: Sudah Dibeli / Tiba di Gudang / Siap Dikirim hanya bila datanya lengkap; Dalam Perjalanan
  dan Tiba di Indonesia hanya lewat batch.
- Admin: aksi per produk (beli, stok habis, terima, inspeksi, keputusan), panel pembelian internal, panel timbang &
  pengiriman, halaman Batch Kirim dengan biaya aktual. Web: foto gudang, hasil inspeksi, tagihan tambahan + bayar,
  info pengiriman dan resi, label riwayat baru.
- Tes: 42 unit, 98 tes emulator (termasuk 20 tes alur operasional dan aturan Storage lintas-layanan), uji browser
  alur penuh dari request sampai Siap Diantar dengan lima peran.
- Bug dari uji browser, sudah diperbaiki: tanggal beli tersimpan jam 07.00 (tanggal tanpa jam dibaca UTC); form
  timbang terbuka sebelum produk siap.
- Deploy: panduan VPS Hostinger (`deploy/HOSTINGER.md`).

## 2026-12-09 — Fase 4: Kontrol keuangan

- Usulan keputusan Fase 4 (refund, pengakuan pendapatan saat Diterima Pelanggan, kategori pengeluaran) diajukan
  ke Awan; dibangun dengan usulan itu.
- Shared: `summarizeOrderLedger`, `cashFlow`, `toCsv` (dengan pengaman formula spreadsheet), skema refund,
  pengeluaran, setting keuangan, periode.
- API: refund penuh/sebagian (maks. dana bersih, ledger `refund`, saldo pengembalian berkurang, riwayat terlihat
  pelanggan), pengeluaran + pembatalan lewat entri `expense_reversal`, keuangan per order (aktual vs estimasi
  penawaran), laporan laba per periode, kas, titipan pelanggan, rekonsiliasi pembayaran, ekspor CSV (ledger, laba
  per order, rekonsiliasi). Pembatalan order ditolak selama masih ada dana bersih; `deliveredAt` diisi saat
  Diterima Pelanggan.
- Admin: menu Laporan Keuangan, Pengeluaran (dengan editor kategori), Buku Besar; panel Keuangan order dengan form
  refund dan bukti transfer. Web: kartu Pengembalian dana dan label riwayat "Dana dikembalikan".
- Bug dari uji browser, sudah diperbaiki: pembatalan pengeluaran terhitung sebagai kas masuk (sekarang mengurangi
  kas keluar); tampilan "-Rp 0".
- Tes: 47 unit, 109 tes emulator, uji browser alur keuangan (Finance + pelanggan) tanpa error console.

## 2026-12-09 — Fase 5: Kesiapan launch

- Rencana MVP hanya punya Fase 1–4; Fase 5 diambil dari bagian Kesiapan Launch di dokumen rencana.
- Screenshot UX aplikasi diambil untuk Awan (folder `ux-screens` di Library proyek).
- Halaman kebijakan (syarat, privasi, refund & pembatalan, barang terlarang): teks di `settings/legal`, draf awal dari
  keputusan yang disetujui, editor dengan pratinjau di admin, halaman `/kebijakan/:slug` di web, tautan di footer,
  form daftar, dan FAQ. Teks dirender sebagai elemen React (tanpa HTML).
- "Edit produk" tidak bisa lagi memindahkan status produk ke tahap yang punya tombol aksi (dibeli, diterima,
  inspeksi, dsb.). Yang masih boleh: Menunggu Dibeli ↔ Sedang Dibeli, Sudah Dibeli ↔ Menuju Gudang, dan batal
  sebelum ada penawaran.
- API menolak start di produksi bila konfigurasi belum aman (proyek demo, emulator, CORS tanpa https, dsb.).
- Backup: panduan dalam bahasa Indonesia memakai perintah Firebase CLI terbaru, alat `backup-check` untuk
  membandingkan jumlah dokumen setelah pemulihan; alur export → import dicoba di emulator (17 koleksi identik).
- Checklist launch dan panduan uji order nyata pertama (`docs/LAUNCH-CHECKLIST.md`).
- Perbaikan: nomor keputusan kategori pengeluaran diganti ke K (nomor 15 di rencana adalah barang terlarang).
- Tes: 50 unit, 113 emulator, uji browser halaman kebijakan (pelanggan HP + editor admin).


## 2026-12-15 — Varian produk Toko (foto, harga, stok per varian)
- Pilihan bertingkat (Warna × Ukuran), foto per varian, import varian Amazon lewat bookmark, ProductGroup,
  AI berat per varian. Detail: `docs/TOKO-VARIAN-REPORT.md`.

## 2026-12-24 — Tracking kunjungan website
- Google Analytics 4 dan Meta Pixel aktif lewat `VITE_GA_MEASUREMENT_ID` dan `VITE_META_PIXEL_ID` di
  `apps/web/.env.production`. Admin tidak dilacak.
- Skrip baru dimuat setelah pengunjung menekan "Setuju". Bagian cookie di kebijakan privasi muncul otomatis.
- Halaman detail pesanan dilaporkan sebagai `/akun/pesanan/detail`; parameter URL selain kampanye tidak dikirim.
- Peristiwa GA: `sign_up`, `request_submitted`, `add_to_cart`, `order_placed` (belum dibayar), `whatsapp_click`.
- Di GA, matikan Enhanced measurement pada web stream: website sudah mengirim page view sendiri, dan fitur itu
  bisa menghitung dobel serta mengirim alamat asli (termasuk ID pesanan).

## 2026-12-25 — Beranda baru: perjalanan paket (tahap 1 dari 3 tema baru)
- Hero dan "Cara kerja" menjadi satu cerita yang bergerak saat digulir (`apps/web/src/components/journey/`).
  Tanpa library animasi. Bila perangkat meminta gerakan dikurangi, adegannya tampil bersusun tanpa animasi.
- Hitung harga di beranda memakai kurs dan tarif dari setting lewat `POST /api/v1/public/estimate` (tanpa login,
  dibatasi 60 kali per menit). Persentase markup dan biaya kargo internal tidak dikirim. Selama API di VPS belum
  diperbarui, beranda menampilkan kalkulator berat yang lama.
- Kode tiap halaman dimuat saat dibuka (selain beranda dan daftar toko).
- Tahap berikutnya: toko, produk, dan keranjang; lalu masuk, daftar, dan akun.

## 2026-12-25 — Tema baru di toko, produk, dan keranjang (tahap 2 dari 3)
- Header toko dengan ilustrasi, kartu produk, halaman produk, dan keranjang memakai warna dan bentuk yang sama
  dengan beranda. Bentuk tombol diatur lewat `--radius-button`: bulat di website, tetap seperti semula di admin.
- Di HP, harga dan tombol "Beli" menempel di bawah layar selama tombol utama tidak terlihat.
- Perbaikan: halaman produk dan keranjang tidak lagi melebar melewati layar HP; halaman yang baru dibuka selalu
  mulai dari atas (sebelumnya keranjang bisa terbuka di posisi footer).
- Tahap berikutnya: masuk, daftar, dan akun.
- Perbaikan kalkulator beranda: angka di luar batas (300 cm per sisi, 100 kg, ¥10.000.000) ditandai di kolomnya dan
  tidak dikirim ke API. Kolom isian tetap tampil saat ada error, jadi pengunjung bisa membetulkan angkanya.

## 2026-12-25 — Tema baru di masuk, daftar, akun, dan kebijakan (tahap 3 dari 3)
- Masuk, daftar, lupa password, dan lengkapi profil memakai layar terbagi dengan ilustrasi toko di desktop; di HP
  langsung ke formulir. Halaman akun, detail pesanan, kebijakan, dan 404 mengikuti warna dan bentuk beranda.
- Progres pesanan digambar sebagai tali merah dengan tujuh titik, seperti rel di beranda.
- Kartu dan kolom isian di `packages/client` memakai token (`--radius-card`, `--shadow-card`, `--color-card-edge`,
  `--color-field`). Nilai bawaannya adalah tampilan admin; website menimpanya di `apps/web/src/index.css`.
