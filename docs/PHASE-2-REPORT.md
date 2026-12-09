# Laporan Fase 2 — Mulai jualan

Tanggal: 9 Desember 2026. Cakupan: penawaran harga, setuju/tolak oleh pelanggan, pengiriman bukti bayar,
verifikasi pembayaran oleh Finance, pelacakan di sisi pelanggan, komunikasi WhatsApp, dan estimasi berat dengan AI.

## Fitur selesai

**Admin**
- Pembuat penawaran di detail order (Order Admin dan Super Admin):
  - biaya tambahan dalam JPY tanpa markup (bawaan: ongkir domestik Jepang, pajak Jepang; keputusan #3);
  - tombol **Estimasi dengan AI** yang mengisi berat dan dimensi paket beserta alasan per produk, dan semua angka
    tetap bisa diedit admin (keputusan #5);
  - biaya layanan opsional;
  - penyesuaian harga dengan alasan, khusus Super Admin dan tercatat di audit log;
  - pesan untuk pelanggan;
  - **pratinjau** yang memisahkan "yang dilihat pelanggan" dan rincian internal (kurs, markup per baris, margin
    kargo), lalu **Kirim ke pelanggan**.
- Revisi penawaran membuat versi baru, dan versi lama otomatis berstatus "Diganti penawaran baru". Ada riwayat
  versi beserta tombol *Lihat rincian internal*, yang memuat snapshot setting, versi setting, sumber estimasi
  berat, dan alasan penyesuaian.
- Tombol **Kabari pelanggan** membuka WhatsApp dengan pesan berisi total, batas berlaku, dan link langsung ke
  pesanan. Link itu memakai field baru *URL website pelanggan* di Setting Umum.
- Pembayaran:
  - bagian Pembayaran di tiap order, berisi terbayar dari tagihan, lebih bayar, dan bukti (gambar atau PDF);
  - menu **Pembayaran** sebagai antrean bukti bayar yang menunggu verifikasi;
  - Finance (dan Super Admin) memverifikasi dengan mengisi jumlah yang benar-benar masuk, atau menolak dengan
    alasan yang dilihat pelanggan;
  - Order Admin bisa melihat pembayaran tetapi tidak bisa memverifikasi.
- Form status manual tidak lagi menawarkan status penawaran atau pembayaran.

**Pelanggan**
- Kartu penawaran berisi:
  - harga per produk yang sudah termasuk biaya jasa;
  - ongkir domestik Jepang dan pajak;
  - ongkir kargo all-in dengan estimasi berat dan berat tertagih;
  - potongan harga dan total;
  - batas berlaku;
  - tombol **Setujui & lanjut bayar** dan **Tolak penawaran** (dengan alasan opsional).
- Pembayaran:
  - instruksi metode bayar (nomor rekening dan atas nama);
  - form jumlah, waktu transfer, nama pengirim, dan unggah bukti berupa gambar atau PDF maksimal 5 MB;
  - status "sedang dicek";
  - riwayat pembayaran, dengan alasan bila ditolak.
- Setelah bayar sebagian diverifikasi, sisa tagihan otomatis terisi di form.
- Riwayat pesanan menampilkan setiap langkah: penawaran dikirim, disetujui, bukti dikirim, terverifikasi.

## Aturan bisnis yang ditegakkan server
- Penawaran hanya bisa dibuat dari status Sedang Ditinjau atau Penawaran Dikirim, dan semua produk wajib punya
  harga JPY.
- Semua angka dihitung ulang di server dari setting terbaru, lalu dibekukan (snapshot). Perubahan setting
  sesudahnya tidak mengubah penawaran yang sudah dikirim (ada tesnya).
- Kedaluwarsa dicek saat pelanggan menyetujui. Penawaran yang lewat waktu ditandai kedaluwarsa dan order kembali
  ke Sedang Ditinjau.
- Pembayaran hanya bisa dikirim untuk penawaran aktif yang sudah disetujui, dengan metode yang ada di snapshot
  penawaran dan bukti di folder milik pelanggan sendiri. Hanya boleh ada satu bukti menunggu verifikasi dalam
  satu waktu.
- **Pembayaran tidak pernah terverifikasi otomatis.**
  - Verifikasi menulis entri ledger append-only (`customer_payment`).
  - Order baru berstatus Pembayaran Dikonfirmasi bila jumlah terverifikasi ≥ tagihan.
  - Bila kurang, order kembali ke Menunggu Pembayaran dengan info sisa tagihan.
- Status penawaran dan pembayaran tidak bisa diubah manual.
  - Mengembalikan order ke tinjauan atau membatalkannya juga membatalkan penawaran yang terbuka.
  - Order yang sudah menerima uang tidak bisa langsung dibatalkan; harus lewat refund di Fase 3.

## Keamanan
- Dokumen penawaran yang dibaca pelanggan tidak berisi kurs, markup, biaya internal, ataupun alasan penyesuaian.
  Semua itu ada di `quotationInternals`, yang hanya bisa dibaca lewat API dan disaring per peran (ada tesnya).
- Security Rules baru:
  - `quotations` dibaca pemilik dan staf;
  - `payments` dibaca pemilik, Super Admin, Order Admin, dan Finance (Japan Ops tidak);
  - `ledger` dibaca Super Admin dan Finance;
  - `quotationInternals` dan `aiEstimates` tertutup untuk semua browser;
  - tidak ada tulis dari browser.
- AI:
  - Server hanya mengirim teks produk (nama, link sebagai teks, ukuran, catatan) ke Claude API. Link tidak pernah
    diambil (aturan SSRF tetap berlaku).
  - Hasil AI dibatasi ke angka yang masuk akal, disimpan di `aiEstimates`, dan wajib dicek admin.
  - Rate limit 60 per jam per admin.
  - Tanpa `ANTHROPIC_API_KEY`, tombol AI menampilkan pesan dan admin mengisi manual.
- Rate limit pengiriman bukti bayar: 20 per jam per pelanggan. Peringatan IPv6 pada rate limiter sudah diperbaiki.

## Tes
- `npm run test:unit`: 38 lulus. Mencakup rumus penawaran dengan biaya tambahan, kargo, penyesuaian, dan
  kebijakan bayar.
- `npm run test:emulator`: 75 lulus.
  - 34 tes API Fase 1 (diperbarui: status alur tidak bisa manual).
  - 22 tes alur Fase 2: penawaran, snapshot, revisi, tolak, kedaluwarsa, bayar sebagian dan lunas, ledger,
    izin per peran, AI dengan estimator palsu, AI tanpa key (503), dan AI gagal (502).
  - 19 tes Security Rules.
- Uji browser (Playwright, emulator), dengan contoh total Rp2.510.200:
  1. pelanggan daftar dan kirim request;
  2. Super Admin mengisi rekening BCA dan URL situs;
  3. Super Admin meninjau, mengisi harga, mencoba AI (pesan "belum aktif" muncul), mengisi berat dan dimensi,
     memberi diskon, melihat pratinjau, lalu mengirim;
  4. link WhatsApp berisi URL pesanan, dan halaman pelanggan tidak memuat kata markup, kurs, internal, atau alasan
     diskon;
  5. pelanggan menyetujui dan mengirim bukti Rp500.000;
  6. Finance memverifikasi dari antrean, lalu muncul info sisa tagihan;
  7. pelanggan membayar sisa Rp2.010.200;
  8. Finance memverifikasi sampai order lunas, dan pelanggan melihat status Pembayaran Dikonfirmasi.

  Tidak ada error console selain 503 AI yang memang diharapkan.
- **Belum diuji:** panggilan ke Claude API sungguhan, karena belum ada API key di lingkungan ini. Kode mengikuti
  SDK resmi `@anthropic-ai/sdk` 1.18 (structured output dengan Zod). Setelah key diisi di VPS, coba sekali tombol
  AI pada satu order.

## Perubahan database
Koleksi baru: `quotations`, `quotationInternals`, `payments`, `ledger`, dan `aiEstimates`. Order mendapat field
`currentQuotationId`, `quotationCount`, `totalIdr`, `dueNowIdr`, `paidIdr`, `overpaidIdr`, dan
`quotationExpiresAt`. Setting umum mendapat `customerSiteUrl`. Ada 6 indeks baru di `firestore.indexes.json`.
Detail ada di `docs/DATABASE.md`.

## Cara menjalankan dan deploy
Caranya sama dengan Fase 1 (lihat README), dengan tambahan berikut:
1. Deploy ulang rules dan indeks: `firebase deploy --only firestore:rules,firestore:indexes,storage`.
2. Di VPS, tambahkan `ANTHROPIC_API_KEY` (opsional) dan `ANTHROPIC_MODEL` (bawaan `claude-opus-5-5`) di file env
   API, lalu restart container.
3. Di dashboard, buka Setting Umum dan isi metode pembayaran serta URL website pelanggan. Penawaran tidak bisa
   dikirim sebelum ada metode bayar aktif.

## Yang belum dikerjakan dan keputusan terbuka
- Refund, koreksi ledger, dan selisih berat kargo setelah ditimbang (tagihan tambahan atau pengembalian) masuk
  Fase 3. Dasar toleransi 5% saya asumsikan dari tagihan kargo pelanggan dan belum dikonfirmasi.
- Lebih bayar saat ini hanya dicatat (`overpaidIdr`). Cara mengembalikannya menunggu kebijakan refund.
- Notifikasi WhatsApp masih lewat klik admin (wa.me), belum otomatis lewat API WhatsApp Business.
- Keputusan #6–#18 masih terbuka, termasuk berat minimum tertagih dan pembulatan harga. Nilai sekarang 0 kg dan
  pembulatan Rp1.
- Ukuran bundle web sekitar 1 MB; pemisahan kode bisa dilakukan sebelum launch.
