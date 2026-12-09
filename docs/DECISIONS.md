# Keputusan bisnis

| No | Keputusan | Jawaban | Tanggal |
| --- | --- | --- | --- |
| 1 | Kebijakan bayar saat launch | Lunas di depan (produk + estimasi kargo). Selisih kargo yang lebih murah jadi margin. Dua tahap tetap disiapkan di struktur data. | 2026-12-09 |
| 2 | Dasar tier dan markup minimum | Per unit | 2026-12-09 |
| 3 | Ongkir domestik Jepang dan pajak konsumsi Jepang | Baris terpisah di penawaran | 2026-12-09 |
| 4 | Bea masuk, PPN, PPh impor | Termasuk dalam tarif kargo per kg (all-in), karena tarif mitra juga all-in | 2026-12-09 |
| 5 | Berat dan ukuran estimasi di penawaran | Diprediksi dengan AI dari data produk, lalu dicek admin sebelum penawaran dikirim. Toleransi 5% diukur dari ongkos kargo pelanggan (usulan, belum dikonfirmasi). | 2026-12-09 |

Keputusan 6 sampai 18 masih terbuka; lihat dokumen rencana MVP.

## Diajukan untuk Fase 3 (2026-12-09), menunggu jawaban — sistem memakai usulan ini dan semuanya bisa diubah

| No | Keputusan | Usulan yang sedang dipakai |
| --- | --- | --- |
| 6 | Berat minimum dan cara timbang | Tiap order dikemas dan ditimbang sendiri; minimum 1 kg per order (nilai di Setting Kargo masih 0 sampai disetujui) |
| T | Selisih berat di luar toleransi 5% | Lebih berat: pelanggan setujui lalu bayar seluruh selisih sebelum dikirim. Lebih ringan: tetap sesuai penawaran (sesuai keputusan 1) |
| 13 | Barang bermasalah | Admin kirim foto lewat WhatsApp, pelanggan pilih kirim apa adanya / retur ke toko / refund, admin mencatat |
| 7 | Ongkir kurir lokal | Tidak ditagih lewat sistem; hanya nama kurir dan resi yang dicatat |
| F | Foto gudang | Tampil ke pelanggan, kecuali ditandai internal |
| 12 | Stok habis | Produk itu dibatalkan dan harganya dicatat sebagai saldo pengembalian (pembayaran refund di Fase 4) |
