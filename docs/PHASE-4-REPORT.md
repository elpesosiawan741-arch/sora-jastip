# Laporan Fase 4 — Kontrol keuangan

Tanggal: 9 Desember 2026. Cakupan Fase 4:
- refund penuh dan sebagian;
- pengeluaran operasional;
- biaya aktual per order dibanding estimasi penawaran;
- pengakuan pendapatan;
- laporan kontribusi dan laba operasional;
- rekonsiliasi pembayaran;
- ekspor CSV.

## Fitur selesai

**Finance** (dan Super Admin)
- **Panel Keuangan di detail order**:
  - Isinya: dana diterima, refund, pendapatan bersih, biaya beli, biaya kargo + bea, biaya lain, kontribusi
    aktual, margin, dan estimasi laba dari penawaran.
  - Semua entri buku besar order itu bisa dibuka di panel yang sama.
- **Catat refund**, sebagian atau penuh:
  - Isian: jumlah, tanggal transfer, alasan (terlihat pelanggan), bank dan rekening, bukti transfer (gambar atau
    PDF).
  - Maksimal sebesar dana bersih order (semua pembayaran dikurangi refund sebelumnya). Batas ini dicek di form
    dan di server.
  - Saldo pengembalian order otomatis berkurang.
  - Refund tidak bisa diubah atau dihapus.
- **Pengeluaran** (menu baru):
  - Isian: tanggal, kategori, jumlah, keterangan, vendor, struk.
  - Salah input tidak dihapus. Pengeluaran dibatalkan dengan alasan, lalu buku besar mendapat entri koreksi.
  - Super Admin bisa menambah, mengganti nama, atau menonaktifkan kategori.
- **Laporan Keuangan** (menu baru), per bulan:
  - **Laba**: pendapatan diakui saat order *Diterima Pelanggan*. Isinya pendapatan bersih, biaya langsung,
    kontribusi, margin, pengeluaran operasional, dan laba operasional.
  - **Kas**: kas masuk, kas keluar, dan kas bersih di bulan itu.
  - **Titipan pelanggan**: dana order yang belum diterima pelanggan.
  - **Saldo pengembalian**: yang masih harus direfund.
  - **Laba per order** dan **pengeluaran per kategori**.
  - **Rekonsiliasi pembayaran**: per pembayaran yang diverifikasi, jumlah yang dilaporkan pelanggan dibanding
    yang diterima, plus total per metode.
- **Buku Besar** (menu baru): semua entri per bulan.
- **Ekspor CSV**: buku besar, laba per order, dan rekonsiliasi. File langsung terbuka di Excel, dan isian yang
  berbahaya bila dibaca sebagai rumus spreadsheet dinetralkan.

**Pelanggan**
- Kartu **Pengembalian dana** berisi jumlah, tanggal, bank tujuan, alasan, dan bukti transfer.
- Riwayat order menampilkan "Dana dikembalikan".

## Aturan yang dijaga server
- Order yang masih memegang dana pelanggan tidak bisa dibatalkan. Refund dulu sampai dana bersih nol.
- `deliveredAt` diisi saat status menjadi *Diterima Pelanggan*. Tanggal ini dasar pengakuan pendapatan.
- Buku besar tetap append-only. Refund, pengeluaran, dan pembatalannya selalu dicatat sebagai entri baru.
- Laporan, buku besar, dan pengeluaran hanya untuk Super Admin dan Finance. Order Admin bisa melihat daftar refund,
  tetapi tidak bisa melihat biaya atau laba.
- Struk pengeluaran hanya bisa dibaca Finance dan Super Admin. Bukti refund hanya bisa dibaca pemilik order dan
  staf terkait.

## Tes
- `npm run test:unit`: 47 lulus, termasuk ringkasan per order, arus kas, dan CSV.
- `npm run test:emulator`: 109 lulus. Yang baru:
  - 7 tes API keuangan:
    - batas refund dan refund sebagian;
    - izin per peran;
    - pembatalan order ditolak selama masih ada dana;
    - pengeluaran dan pembatalannya;
    - laporan laba dan kas;
    - CSV.
  - 4 tes Security Rules: refund, pengeluaran, bukti refund, dan struk.
- Uji browser dengan akun Finance dan pelanggan:
  1. Laporan menunjukkan pendapatan Rp3.000.000, biaya Rp2.560.000, dan kontribusi Rp440.000.
  2. Pengeluaran Rp200.000 dicatat, lalu satu pengeluaran salah input dibatalkan. Hasilnya laba operasional
     Rp240.000, dan kas tetap benar.
  3. CSV laba per order berhasil diunduh.
  4. Refund Rp1.000.000 dengan bukti transfer, lalu sisa Rp500.000. Form menolak jumlah di atas sisa, dan tombol
     refund hilang setelah lunas.
  5. Pelanggan melihat kedua refund beserta buktinya, dan kalimat "dana akan dikembalikan" sudah hilang.
  6. Akun pelanggan mendapat 403 di semua endpoint keuangan, dan tanpa login 401.

  Tidak ada error console.
- Bug yang ketemu dan sudah diperbaiki:
  - Pembatalan pengeluaran terhitung sebagai kas masuk. Sekarang pembatalan mengurangi kas keluar.
  - Angka nol tampil sebagai "-Rp 0".

## Perubahan database
- Koleksi baru: `refunds` dan `expenses`.
- Setting baru: `settings/finance` (kategori pengeluaran).
- Field order baru: `refundedIdr` dan `deliveredAt`.
- Jenis ledger baru: `refund`, `expense`, `expense_reversal`.
- Folder Storage baru: `refunds/{orderId}/` dan `expenses/{tahun}/`.
- Tidak ada indeks baru.

Rinciannya ada di `docs/DATABASE.md`.

## Cara menjalankan dan deploy
Sama seperti sebelumnya, ditambah tiga hal:
- Jalankan `npm run seed` sekali untuk membuat `settings/finance`. Seed tidak menimpa setting yang sudah ada.
- Deploy ulang rules: `npx firebase deploy --only firestore:rules,storage`.
- Deploy ulang API dan admin seperti biasa (lihat `deploy/HOSTINGER.md`).

## Belum dikerjakan dan keputusan terbuka
- Tiga usulan Fase 4 sudah disetujui Awan pada 9 Desember 2026 (lihat `docs/DECISIONS.md`, no. 12, 14, 15):
  - refund dalam Rupiah tanpa potongan, boleh sebagian;
  - pendapatan diakui saat order Diterima Pelanggan;
  - daftar kategori pengeluaran.
- Order lama yang sudah *Diterima Pelanggan* sebelum Fase 4 tidak punya `deliveredAt`, jadi belum masuk laporan
  laba. Untuk database baru, ini tidak masalah.
- Refund mencatat transfer yang sudah dilakukan. Belum ada alur permintaan refund atau persetujuan dua orang.
- Form "Edit produk" masih bisa mengubah status produk secara manual (catatan dari Fase 3).
- Laporan dihitung saat dibuka. Ini cukup untuk ratusan order per bulan; kalau volume jauh lebih besar, perlu
  ringkasan bulanan yang disimpan.
- Belum diuji: panggilan Claude API sungguhan (belum ada API key) dan build Docker di VPS.
