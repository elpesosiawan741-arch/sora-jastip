# Keputusan bisnis

| No | Keputusan | Jawaban | Tanggal |
| --- | --- | --- | --- |
| 1 | Kebijakan bayar saat launch | Lunas di depan (produk + estimasi kargo). Selisih kargo yang lebih murah jadi margin. Dua tahap tetap disiapkan di struktur data. | 2026-12-09 |
| 2 | Dasar tier dan markup minimum | Per unit | 2026-12-09 |
| 3 | Ongkir domestik Jepang dan pajak konsumsi Jepang | Baris terpisah di penawaran | 2026-12-09 |
| 4 | Bea masuk, PPN, PPh impor | Termasuk dalam tarif kargo per kg (all-in), karena tarif mitra juga all-in | 2026-12-09 |
| 5 | Berat dan ukuran estimasi di penawaran | Diprediksi dengan AI dari data produk, lalu dicek admin sebelum penawaran dikirim. Toleransi 5% diukur dari ongkos kargo pelanggan (usulan, belum dikonfirmasi). | 2026-12-09 |

Keputusan 6 sampai 18 masih terbuka; lihat dokumen rencana MVP.

| 6 | Berat minimum dan cara timbang | Tiap order dikemas dan ditimbang sendiri; berat tertagih minimum 1 kg per order | 2026-12-09 |
| 13 | Barang bermasalah saat inspeksi | Admin kirim foto lewat WhatsApp, pelanggan pilih kirim apa adanya / retur ke toko / refund, admin mencatat di order | 2026-12-09 |
| 7 | Ongkir kurir lokal Indonesia | Dibayar langsung oleh pelanggan atau COD; tidak ditagih lewat sistem, hanya kurir dan resi yang dicatat | 2026-12-09 |
| F | Foto gudang | Ditampilkan ke pelanggan, kecuali ditandai internal oleh admin | 2026-12-09 |
| T | Berat aktual lebih berat di luar toleransi 5% (dasar: ongkir kargo pelanggan) | Pelanggan menyetujui lalu membayar seluruh selisih sebelum paket dikirim. Lebih ringan: tetap sesuai penawaran (keputusan 1) | 2026-12-09 |

## Masih terbuka

| No | Keputusan | Usulan yang sedang dipakai |
| --- | --- | --- |
| 12 | Stok habis / refund | Produk itu dibatalkan dan harganya dicatat sebagai saldo pengembalian. Refund ditransfer manual oleh Finance dalam Rupiah sebesar dana yang tercatat, tanpa potongan, dengan bukti transfer; refund sebagian boleh (usulan Fase 4, belum dikonfirmasi) |
| 14 | Pengakuan pendapatan | Saat order *Diterima Pelanggan*. Sebelum itu dana pelanggan dicatat sebagai titipan (usulan Fase 4, belum dikonfirmasi) |
| 15 | Kategori pengeluaran operasional | Iklan, gaji & komisi, sewa gudang Jepang, software, packing, biaya bank, lainnya; Super Admin bisa menambah (usulan Fase 4, belum dikonfirmasi) |
| 16 | Asuransi | Ditunda sampai ada info dari mitra kargo |

Keputusan lain (8–11, 14, 15, 17, 18): lihat dokumen rencana MVP.
