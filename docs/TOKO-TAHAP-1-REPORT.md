# Laporan Toko (storefront) Tahap 1

Tanggal: 11 Desember 2026. Rencana: dokumen "Rencana storefront Sora Jastip" (disetujui Awan, usulan S1–S5).

## Yang sudah jadi

**Admin: menu Produk Toko** (Super Admin dan Order Admin mengelola; Japan Ops bisa melihat)
- **Ambil dari link**: tempel link produk. Server mengambil nama, foto, harga JPY dan deskripsi dari halaman toko,
  menyalin foto ke Storage kita, lalu AI mengisi nama dan deskripsi bahasa Indonesia, kategori, berat kirim, dan
  peringatan barang terlarang. Hasilnya draft.
- **Tambah manual dengan foto** untuk toko offline (Daiso, Mode Off, dll.): upload foto, klik *Jalankan AI*, AI
  membaca foto (termasuk label harga bila terlihat).
- Setiap isian diberi tanda asal: *dari toko*, *AI, mohon cek*, atau *manual*. Isian yang diketik admin tidak
  ditimpa AI.
- Varian (ukuran, warna, rasa) dengan harga JPY, berat, dan stok. Stok kosong = tidak dibatasi; isi 1 untuk barang
  bekas atau satu-satunya. Harga total Rupiah tampil langsung saat mengetik.
- Tombol Tayangkan / Tandai habis / Turunkan ke draft / Arsipkan. Produk baru bisa tayang bila sudah ada nama, foto,
  harga JPY, dan berat.
- Tanda *Perlu dicek* untuk produk tayang yang belum dicek lebih dari 7 hari, dan *Cek larangan* dari AI.
- Daftar order punya filter *Dari Toko*; item order toko menautkan ke halaman produk (link sumber untuk Japan Ops).

**Web pelanggan**
- `/toko`: etalase dengan pencarian dan kategori. Halaman depan menampilkan *Produk pilihan* dan tombol *Belanja di
  Toko*. Menu *Toko* dan ikon keranjang di header.
- `/toko/:slug`: galeri foto, varian, jumlah, harga total, penjelasan ongkir per kg dan minimum 1 kg.
- `/keranjang`: tanpa login, ringkasan dari server, baris *Penyesuaian berat kargo* (keputusan S1), checkout.
  Pelanggan diminta masuk/daftar saat checkout.
- Checkout membuat order *Menunggu Pembayaran* dengan tagihan otomatis, lalu alur lama berjalan seperti biasa.
  Pesanan toko yang belum dibayar bisa dibatalkan sendiri oleh pelanggan; stok kembali otomatis.

## Cara harga dihitung

Harga di etalase = harga JPY × (kurs acuan + buffer) + markup tier per unit (minimum markup berlaku) + ongkir domestik
Jepang + berat × tarif kargo, dibulatkan sesuai setting. Saat checkout, tagihan dibuat dengan mesin penawaran yang
sama: barang, ongkir domestik, dan kargo dari total berat (dibulatkan per kg, minimum 1 kg). Selisihnya dengan jumlah
harga etalase ditampilkan sebagai *Penyesuaian berat kargo*. Harga selalu dihitung ulang di server; bila kurs atau
tarif berubah sejak keranjang dibuka, checkout ditolak dan pelanggan melihat total baru.

"Berat" di sini adalah berat tagih per unit: yang lebih besar antara berat asli dan berat volume
(P×L×T kemasan ÷ pembagi volume di Setting Kargo), sama seperti pesanan biasa. Ukuran kemasan per varian diisi AI
saat impor (ditandai "AI, mohon cek") dan bisa dikoreksi admin; bila salah satu sisi kosong, hanya berat asli dipakai.
Berat aktual saat ditimbang di gudang tetap mengikuti aturan toleransi 5% (S3).

## Keamanan

- Server hanya mengambil halaman dari domain di `IMPORT_ALLOWED_DOMAINS` (`packages/shared/src/store.ts`); setiap
  pengalihan dan setiap foto dicek harus mengarah ke alamat publik, dibatasi waktu dan ukuran.
- Dokumen `products` tertutup untuk browser (berisi harga JPY, link sumber, catatan). Etalase hanya lewat API.
- Item order toko tidak menyimpan link sumber, dan halaman pelanggan tidak menampilkan harga yen untuk pesanan toko.

## Perlu disiapkan sebelum dipakai

1. **Deploy Firestore dan Storage rules** (ada aturan baru `products/`), lalu API, web, dan admin.
2. **Opsional, disarankan:** daftar Rakuten Web Service (gratis), isi `RAKUTEN_APP_ID` dan `RAKUTEN_ACCESS_KEY`
   di `api.env`. Tanpa itu, impor Rakuten membaca halaman produk langsung.
3. Pastikan **Setting Umum** punya metode pembayaran aktif dan *Customer site URL* (untuk tombol "Lihat di toko").

## Batasan yang perlu diketahui

- Pengambilan data dari toko **belum diuji ke situs asli** dari lingkungan pengembangan (jaringannya tertutup); yang
  diuji adalah parser JSON-LD/Open Graph dan alur lengkap dengan data tiruan. Amazon sering memblokir pengambilan
  otomatis, jadi di sana AI dan koreksi admin akan lebih sering dipakai. Bila impor gagal, draft tetap dibuat dengan
  catatan, dan admin bisa melengkapi manual.
- Order toko yang tidak dibayar tidak batal otomatis; admin membatalkannya seperti order biasa (stok kembali).
- Keranjang disimpan di browser pelanggan (belum tersinkron antar perangkat).
- Pratinjau link di WhatsApp/Instagram belum menampilkan foto produk (Tahap 2).

## Tes

- Unit: 62 lulus (10 baru untuk harga toko, kuota kargo, daftar izin URL, skema).
- Integrasi + rules dengan emulator: 131 lulus (18 baru: impor, AI, koreksi manual, tayang, kebocoran data internal,
  keranjang, checkout, stok, pembatalan, rules produk).
- Dicek di browser dengan emulator: screenshot 30–37 di folder `ux-screens`.

## Tombol "Kirim ke Sora" (impor dari browser admin)

Tes pertama dengan link asli (11 Des 2026): Rakuten membalas server VPS dengan halaman 43 byte, Amazon juga memblokir
IP data center. Karena itu impor kini bisa dijalankan dari browser admin sendiri:

- Di **Produk Toko** ada tombol "Kirim ke Sora" untuk diseret ke bookmark bar (atau kode untuk disalin sebagai URL bookmark).
- Di halaman produk marketplace, bookmark membaca judul, meta tag, JSON-LD, foto besar, harga (Amazon: `#productTitle`,
  harga `.a-offscreen`, foto `#landingImage`/`#altImages`), dan teks halaman (untuk AI: ukuran, berat, harga), lalu
  membuka `admin/products/import#…`.
- Admin mengirim data ke `POST /admin/products/import-page` (izin `products.write`, URL tetap harus di daftar impor).
  Server tidak membuka halaman toko; foto diunduh dari CDN toko seperti biasa. Bila perlu login dulu, data disimpan di
  sessionStorage dan dilanjutkan setelah login.
- Impor lewat link biasa tetap ada; bila halaman kosong, catatan impor menyarankan tombol ini atau API Rakuten.
  Error API Rakuten (kunci salah, dll.) kini tampil di catatan impor.
