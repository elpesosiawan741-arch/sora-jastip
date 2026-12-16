# Keputusan bisnis

| No | Keputusan | Jawaban | Tanggal |
| --- | --- | --- | --- |
| 1 | Kebijakan bayar saat launch | Lunas di depan (produk + estimasi kargo). Selisih kargo yang lebih murah jadi margin. Dua tahap tetap disiapkan di struktur data. | 2026-12-09 |
| 2 | Dasar tier dan markup minimum | Per unit | 2026-12-09 |
| 3 | Ongkir domestik Jepang dan pajak konsumsi Jepang | Baris terpisah di penawaran | 2026-12-09 |
| 4 | Bea masuk, PPN, PPh impor | Termasuk dalam tarif kargo per kg (all-in), karena tarif mitra juga all-in | 2026-12-09 |
| 5 | Berat dan ukuran estimasi di penawaran | Diprediksi dengan AI dari data produk, lalu dicek admin sebelum penawaran dikirim. Toleransi 5% diukur dari ongkos kargo pelanggan (dikonfirmasi, lihat baris T). | 2026-12-09 |
| 6 | Berat minimum dan cara timbang | Tiap order dikemas dan ditimbang sendiri. Langsung (tanpa repack): dibulatkan ke atas per 1 kg, minimum 1 kg per order. Hemat (repack): per 0,1 kg, minimum 0,5 kg (2026-12-15) | 2026-12-15 |
| 13 | Barang bermasalah saat inspeksi | Admin kirim foto lewat WhatsApp, pelanggan pilih kirim apa adanya / retur ke toko / refund, admin mencatat di order | 2026-12-09 |
| 7 | Ongkir kurir lokal Indonesia | Dibayar langsung oleh pelanggan atau COD; tidak ditagih lewat sistem, hanya kurir dan resi yang dicatat | 2026-12-09 |
| F | Foto gudang | Ditampilkan ke pelanggan, kecuali ditandai internal oleh admin | 2026-12-09 |
| T | Berat aktual lebih berat di luar toleransi 5% (dasar: ongkir kargo pelanggan) | Pelanggan menyetujui lalu membayar seluruh selisih sebelum paket dikirim. Lebih ringan: tetap sesuai penawaran (keputusan 1) | 2026-12-09 |
| 12 | Stok habis / refund | Produk itu dibatalkan dan harganya dicatat sebagai saldo pengembalian. Refund ditransfer manual oleh Finance dalam Rupiah sebesar dana yang tercatat, tanpa potongan, dengan bukti transfer; refund sebagian boleh | 2026-12-09 |
| 14 | Pengakuan pendapatan | Saat order *Diterima Pelanggan*. Sebelum itu dana pelanggan dicatat sebagai titipan | 2026-12-09 |
| K | Kategori pengeluaran operasional | Iklan, gaji & komisi, sewa gudang Jepang, software, packing, biaya bank, lainnya; Super Admin bisa menambah | 2026-12-09 |
| S1 | Toko: harga etalase dan minimum 1 kg | Harga per barang memakai berat barang itu sendiri; di keranjang muncul baris *Penyesuaian berat kargo* bila total berat perlu dibulatkan atau di bawah berat minimum | 2026-12-11 |
| S2 | Toko: klik Beli | Langsung bayar tanpa cek admin; bila di Jepang ternyata habis, berlaku keputusan 12 | 2026-12-11 |
| S3 | Toko: selisih timbang 5% | Tetap berlaku seperti order request | 2026-12-11 |
| S4 | Toko: gabung dengan request custom | Belum; dua order terpisah | 2026-12-11 |
| S5 | Toko: marketplace impor otomatis | Rakuten, Yahoo Shopping, Amazon JP, Mercari, plus toko lain di daftar izin (`IMPORT_ALLOWED_DOMAINS`) | 2026-12-11 |

## Masih terbuka

| No | Keputusan | Usulan yang sedang dipakai |
| --- | --- | --- |
| 16 | Asuransi | Ditunda sampai ada info dari mitra kargo |

Keputusan lain (8–11, 15 barang terlarang, 17, 18): lihat dokumen rencana MVP.

## Kurs JPY→IDR otomatis (Awan, 2026-12-16)

- Kurs acuan diambil otomatis sekali sehari oleh API: sumber utama Frankfurter (api.frankfurter.dev, data European Central Bank, gratis tanpa API key), cadangan open.er-api.com. Kurs tengah referensi, bukan kurs jual bank; buffer kurs (`rateBuffer`) menutup selisihnya.
- Jadwal: dicek tiap jam di dalam proses API, update pertama per hari setelah 07.00 WIB. Gagal = kurs terakhir tetap dipakai, dicoba lagi jam berikutnya, error tampil di Setting Harga.
- Lonjakan lebih dari 15% dari kurs sekarang tidak dipakai otomatis; admin cek lalu isi manual.
- Admin bisa pindah ke mode Manual kapan saja. Penawaran yang sudah terkirim menyimpan kurs dan totalnya sendiri, jadi tidak berubah. Harga etalase toko memang mengikuti kurs terbaru.
