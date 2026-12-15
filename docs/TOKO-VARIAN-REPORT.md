# Toko: varian dengan foto, harga dan stok sendiri

Diminta Awan (15 Des 2026): varian produk seperti Amazon, foto berganti otomatis saat warna/ukuran dipilih,
dan sebisa mungkin diambil otomatis dari link marketplace.

## Yang berubah

**Data produk** (`products`, hanya lewat API)
- `optionNames`: nama pilihan, maks. 3 (mis. `["Warna", "Ukuran"]`). Kosong = varian daftar biasa seperti sebelumnya.
- Per varian: `options` (satu nilai per pilihan, mis. `["Hitam", "M"]`) dan `imagePaths` (foto varian, maks. 8,
  di folder `products/{id}/`). `label` otomatis = nilai pilihan digabung ("Hitam / M").
- Produk lama tanpa field ini tetap jalan (dibaca sebagai kosong). Tidak perlu migrasi dan tidak ada perubahan rules.
- Validasi: tiap varian wajib punya nilai untuk semua pilihan, kombinasi tidak boleh dobel, foto varian harus di
  folder produk itu (atau sudah ada di produk, sama seperti aturan PR 9).

**Import otomatis**
- Bookmark "Kirim ke Sora" di Amazon membaca daftar varian dari data halaman Amazon sendiri
  (`dimensionValuesDisplayData` / `dimensionToAsinMap`), lalu membuka halaman tiap varian (ASIN) dari browser
  admin, 3 sekaligus, maks. 30, untuk mengambil foto, harga dan status stok. Ada tulisan progres di pojok halaman.
  Tab import dibuka langsung (supaya tidak diblokir pop-up) lalu diisi setelah selesai.
- Toko lain yang memakai schema.org `ProductGroup` + `hasVariant` ikut terbaca (juga lewat import server).
- Server: foto yang sama disimpan sekali (dibagi antar varian), maks. 5 foto per varian dan 60 per produk.
  Varian yang habis di toko → stok 0. Harga varian yang tidak terbaca → harga utama + catatan untuk dicek.
- AI menerjemahkan nama pilihan (カラー → Warna, ブラック → Hitam) dan menebak berat + ukuran paket **per varian**
  (warna sama beratnya, ukuran/volume lebih besar lebih berat). "Jalankan AI" di Edit Produk juga per varian.
- ID varian = ASIN Amazon, jadi tim Jepang bisa membuka varian yang tepat ("Varian ini di Amazon ↗").

**Admin – Edit Produk**
- Tombol "Pakai pilihan (Warna, Ukuran…)", nama pilihan bisa diubah/ditambah/dihapus.
- Per varian: isian per pilihan, foto varian (upload, jadikan utama, hapus), link varian Amazon.
- Daftar produk menampilkan jumlah varian; thumbnail memakai foto varian bila produk tidak punya foto umum.
- Perbaikan: halaman import tidak lagi bisa membuat draft dobel bila halaman dimuat ulang saat cek login.

**Toko pelanggan**
- Pilihan per kelompok: warna sebagai foto kecil (swatch), ukuran sebagai tombol. Arahkan kursor ke swatch untuk
  melihat fotonya. Kombinasi yang tidak ada diredupkan, yang habis dicoret / bertanda "habis".
- Foto galeri, harga dan stok langsung ikut varian. Kartu produk: "mulai Rp…" dan "N pilihan".
- Keranjang dan pesanan memakai foto dan nama varian ("Kaos … (Navy / XL)"); harga dan kargo memakai berat varian itu.

## Belum
- Rakuten: format varian (SKU) Rakuten belum dibaca; perlu dicoba pada halaman asli.
- Diuji dengan halaman Amazon tiruan (struktur data Amazon yang dikenal), belum di halaman Amazon asli:
  Amazon bisa mengubah format halamannya. Bila varian tidak terbaca, import tetap jalan seperti sebelumnya (satu varian).
- Setelah update, bookmark "Kirim ke Sora" harus di-drag ulang ke bookmark bar.

## Tes
- 140 tes emulator + 64 unit lulus. Tes baru: ProductGroup, import varian dengan foto per varian, validasi
  pilihan/foto, tampilan toko dan nama varian di keranjang.
- Uji browser (Playwright) dengan halaman Amazon tiruan 11 varian: screenshot 60–66 di folder `ux-screens`.
