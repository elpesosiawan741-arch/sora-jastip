# Laporan Fase 3 — Operasional

Tanggal: 9 Desember 2026. Cakupan Fase 3:
- pembelian di Jepang;
- penerimaan gudang dengan foto;
- inspeksi dan barang bermasalah (Issue Found);
- kedatangan sebagian;
- timbang dan berat tertagih;
- toleransi 5% dan persetujuan biaya tambahan;
- batch kirim dan biaya kargo aktual;
- bea cukai dan kurir lokal.

## Fitur selesai

**Japan Ops** (dan Super Admin)
- **Catat pembelian** per produk:
  - Isian: tanggal, toko, harga aktual, jumlah, ongkir domestik, pajak, kurs aktual, resi Jepang, dan struk (foto
    atau PDF).
  - Biaya otomatis tercatat di buku besar (`purchase_cost`).
  - Status order berubah sendiri: *Sedang Dibeli*, lalu *Sudah Dibeli* setelah semua produk dibeli.
  - Ada peringatan bila harga aktual lebih tinggi dari harga di penawaran.
- **Stok habis**: produk dibatalkan dan harganya dicatat sebagai saldo pengembalian pelanggan.
- **Terima di gudang**:
  - Foto bisa ditampilkan ke pelanggan atau ditandai internal.
  - Kedatangan sebagian terlihat per produk.
  - Order otomatis *Tiba di Gudang Jepang* setelah semua produk tiba.
- **Inspeksi**: hasil lolos atau ada masalah, dengan foto. Masalah langsung terlihat oleh pelanggan, dengan
  keterangan bahwa admin akan menghubungi lewat WhatsApp.

**Order Admin**
- **Catat keputusan pelanggan** untuk produk bermasalah: kirim apa adanya, retur ke toko, atau refund. Retur dan
  refund membatalkan produk dan menambah saldo pengembalian.
- **Kurir lokal dan resi**: order berubah ke *Siap Diantar* dan pelanggan melihat nomor resinya.

**Cargo Admin**
- **Timbang paket per order**:
  - Isian: berat, dimensi, dan foto.
  - Tarif dan aturan berat diambil dari penawaran yang disetujui pelanggan.
  - Hasilnya otomatis:
    - dalam toleransi ±5%: tidak ada perubahan;
    - lebih berat: muncul tagihan tambahan sebesar seluruh selisih;
    - lebih ringan: tetap sesuai penawaran (keputusan no. 1). Bisa diubah di Setting Kargo menjadi saldo
      pengembalian.
- **Batch Kirim** (menu baru):
  - Buat batch `SB-2612-01`, lalu masukkan order yang *Siap Dikirim*.
  - Tandai berangkat, lalu tiba di Indonesia, lalu selesai bea cukai. Semua order di batch ikut berubah status, dan
    pelanggan melihat update-nya.
- **Biaya aktual batch** (internal, bisa dicatat Cargo Admin atau Finance): kargo, bea cukai, atau lainnya, dengan
  nomor invoice. Biaya dibagi ke tiap order sesuai kg tertagih dan dicatat di buku besar.

**Pelanggan**
- Mengikuti progres per produk: dibeli, tiba di gudang, lolos inspeksi, atau ada masalah (beserta keputusannya),
  plus foto dari gudang Jepang.
- **Tagihan tambahan kargo**: penjelasan berat aktual, setujui atau tolak, lalu bayar dengan unggah bukti
  (diverifikasi Finance seperti biasa).
- Kartu **Pengiriman**: berat paket, kurir dan resi, serta saldo pengembalian bila ada.

**Super Admin**
- Bisa menghapuskan tagihan tambahan, dengan alasan yang tercatat di audit log.
- Setting Kargo punya pilihan baru untuk kasus berat aktual lebih ringan.

## Aturan yang dijaga server
- Pembelian hanya bisa dicatat setelah pembayaran dikonfirmasi. Satu produk hanya bisa dibeli sekali.
- Timbang hanya bisa dilakukan setelah semua produk lolos inspeksi atau sudah diputuskan. Tagihan yang sudah
  dibayar tidak bisa diubah dengan timbang ulang.
- Status manual dijaga:
  - *Sudah Dibeli*, *Tiba di Gudang*, dan *Inspeksi* hanya bisa dipilih kalau data produknya sudah lengkap.
  - *Siap Dikirim* hanya bisa dipilih kalau order sudah ditimbang dan tagihan tambahannya lunas atau dihapuskan.
  - *Dalam Perjalanan* dan *Tiba di Indonesia* hanya bisa lewat batch.
- Biaya pembelian dan biaya kargo aktual tidak pernah ada di dokumen yang bisa dibaca pelanggan. Ini sudah dites di
  rules dan di uji browser.

## Tes
- `npm run test:unit`: 42 lulus, termasuk aturan selisih kargo.
- `npm run test:emulator`: 98 lulus. Yang baru:
  - 20 tes alur operasional: pembelian dan ledger, izin per peran, stok habis, penerimaan dengan foto
    publik/internal, inspeksi, keputusan masalah, penjaga status, timbang lebih berat lalu ditimbang ulang, bayar
    tagihan tambahan, batch, alokasi biaya, dan kurir;
  - 6 tes Security Rules (Firestore dan Storage), termasuk foto gudang yang hanya bisa dilihat pemilik order.
- Uji browser dengan lima akun (pelanggan, Super Admin, Japan Ops, Cargo Admin, Finance), alur penuh dari request
  sampai *Siap Diantar*:
  1. beli dengan kurs ¥12.750 × 109,2 = Rp1.392.300;
  2. foto gudang;
  3. masalah "goresan kecil", lalu keputusan kirim apa adanya;
  4. timbang 3,4 kg, sehingga ada tambahan Rp295.000 yang disetujui dan dibayar pelanggan, lalu diverifikasi
     Finance;
  5. batch berangkat dan tiba;
  6. biaya aktual Rp950.000;
  7. kurir JNE dengan resi.

  Pelanggan tidak melihat kurs pembelian maupun resi Jepang. Tidak ada error console.

## Perubahan database
- Koleksi baru: `purchases`, `warehouseReceipts`, `shipments`, `shipmentCosts`.
- Field baru di order dan item.
- Jenis ledger baru.
- Folder Storage `warehouse-internal/`; struk sekarang disimpan per order (`receipts/{orderId}/`).
- 1 indeks baru.

Rinciannya ada di `docs/DATABASE.md`.

## Cara menjalankan dan deploy
Sama seperti sebelumnya, ditambah dua hal:
- Deploy ulang rules dan indeks: `npx firebase deploy --only firestore:rules,firestore:indexes,storage`. Aturan
  Storage sekarang membaca Firestore. Saat deploy pertama, Firebase akan meminta izin untuk ini; setujui.
- Panduan VPS Hostinger ada di [deploy/HOSTINGER.md](../deploy/HOSTINGER.md).

## Belum dikerjakan dan keputusan terbuka
- Pengembalian dana (refund), saldo pelanggan, pengeluaran operasional, dan laporan laba masuk Fase 4. Untuk
  sekarang, saldo pengembalian hanya dicatat di order (`creditIdr`).
- Keputusan 6, 7, 13 dan foto gudang sudah disetujui (lihat `docs/DECISIONS.md`). Seed sekarang memakai berat
  minimum 1 kg; untuk database yang sudah berjalan, ubah di Setting Kargo. Aturan lebih berat di luar toleransi
  (tagih penuh selisih) masih menunggu konfirmasi.
- Edit status produk manual dari form "Edit produk" (fitur Fase 1) masih ada. Form itu bisa melewati pencatatan
  pembelian. Saran saya: dihapus di Fase 4 setelah tim terbiasa dengan tombol aksi.
- Asuransi (#16) ditunda sampai ada info dari mitra kargo.
