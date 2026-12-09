# Laporan Fase 5 — Kesiapan launch

Tanggal: 9 Desember 2026. Rencana MVP hanya berisi Fase 1–4. Fase 5 mengerjakan bagian "Kesiapan launch" di
dokumen rencana, yaitu hal-hal yang dibutuhkan sebelum order nyata pertama dari pelanggan umum.

## Fitur selesai

**Halaman kebijakan untuk pelanggan**
- Ada empat halaman: Syarat layanan, Kebijakan privasi, Refund & pembatalan, dan Barang terlarang. Alamatnya
  `/kebijakan/...`.
- Halaman bisa dibuka dari footer, dari kotak persetujuan di form daftar, dan dari FAQ.
- Draf awal ditulis dari keputusan yang sudah Anda setujui:
  - lunas di depan;
  - toleransi 5%, dengan selisih kargo dibayar penuh bila lebih berat;
  - minimum 1 kg;
  - kurir lokal dibayar langsung atau COD;
  - barang bermasalah ditangani lewat WhatsApp;
  - refund dalam Rupiah tanpa potongan;
  - dan seterusnya.
- Nama usaha, WhatsApp, email, dan website diisi otomatis dari Setting Umum.
- Bagian yang masih harus Anda isi ditulis di antara `[[ ]]` dan tampil berwarna kuning, contohnya lama penyimpanan
  data, target waktu refund, dan daftar resmi barang terlarang dari mitra kargo.

**Admin: menu Halaman Kebijakan** (khusus Super Admin)
- Ada editor dan pratinjau berdampingan.
- Setiap simpan membuat versi baru, dengan alasan perubahan yang tercatat di audit log.
- Ada peringatan selama masih ada bagian kuning.

**Pengerasan untuk produksi**
- **Form "Edit produk"** tidak bisa lagi memindahkan status produk ke tahap yang punya tombol aksi sendiri (dibeli,
  diterima, inspeksi, dan seterusnya). Tujuannya supaya biaya, foto, dan saldo pengembalian selalu tercatat. Yang
  masih boleh diubah lewat form ini:
  - Menunggu Dibeli ↔ Sedang Dibeli;
  - Sudah Dibeli ↔ Menuju Gudang;
  - membatalkan produk sebelum ada penawaran.
- **Cek konfigurasi saat start**: API produksi menolak berjalan dan menyebut apa yang kurang bila konfigurasinya
  belum aman. Contohnya: masih memakai proyek demo atau emulator, CORS belum https, atau service account kosong.

**Backup dan pemulihan** ([deploy/backup.md](../deploy/backup.md), sekarang berbahasa Indonesia)
- Backup harian Firestore memakai jadwal bawaan Google, disimpan 14 minggu.
- File di Storage dilindungi dengan versi objek.
- Langkah uji pemulihan ke database terpisah, serta alat `backup-check` yang membandingkan jumlah dokumen per
  koleksi antara database asli dan hasil pemulihan. Alat ini bisa dijalankan langsung dari VPS.
- Langkah darurat bila benar-benar perlu memulihkan.

**Checklist launch** ([docs/LAUNCH-CHECKLIST.md](LAUNCH-CHECKLIST.md))
- Apa yang perlu Anda siapkan di luar sistem.
- Akun dan infrastruktur.
- Data awal, termasuk cara membuat Super Admin pertama.
- Keamanan dan backup.
- Uji coba 12 langkah dengan satu order nyata.
- Rutin bulanan.

## Tes
- `npm run test:unit`: 50 lulus. Yang baru: format teks kebijakan, placeholder, dan slug.
- `npm run test:emulator`: 113 lulus. Yang baru:
  - halaman kebijakan publik;
  - hanya Super Admin yang bisa mengedit, dengan validasi dan versi;
  - cek konfigurasi produksi;
  - Edit produk menolak status yang punya tombol aksi.
- Uji browser:
  - pelanggan di HP membuka halaman kebijakan dari footer dan berpindah antarhalaman;
  - placeholder terisi dan bagian kuning tampil;
  - tautan di form daftar berfungsi;
  - slug yang salah menampilkan "tidak ditemukan";
  - Super Admin mengubah daftar barang terlarang, pratinjau langsung berubah, versi naik ke 2, dan API publik
    menyajikan teks baru.

  Tidak ada error console. Satu-satunya 404 berasal dari uji slug yang salah, dan itu memang disengaja.
- Uji pemulihan di emulator: data diekspor lalu diimpor ke emulator kosong. `backup-check` menunjukkan 17 koleksi
  dengan jumlah dokumen yang sama persis.

## Perubahan database
- Setting baru `settings/legal`. Seed membuatnya bila belum ada; jalankan `npm run seed` sekali lagi di database
  yang sudah berjalan.
- Tidak ada koleksi atau indeks baru.

## Cara menjalankan dan deploy
- Sama seperti sebelumnya.
- Untuk database yang sudah ada, jalankan seed sekali untuk membuat halaman kebijakan.
- Urutan lengkap dari nol sampai order pertama ada di `docs/LAUNCH-CHECKLIST.md`.

## Belum dikerjakan dan keputusan terbuka
- **Menunggu jawaban Anda:**
  - keputusan 8 (biaya layanan), 9 (penawaran kedaluwarsa), 10 (pembulatan), 11 (rekening), dan 15 (barang
    terlarang);
  - aturan pembatalan setelah bayar;
  - data usaha.

  Sistemnya sudah memakai usulan yang saya ajukan, dan semua nilainya bisa diubah dari dashboard.
- **Teks kebijakan** adalah draf, bukan nasihat hukum. Sebaiknya dibaca orang yang paham hukum sebelum launch.
- **Belum bisa diuji di sini:**
  - pemulihan dari backup Google sungguhan (perlu proyek produksi);
  - build Docker di VPS;
  - panggilan Claude API sungguhan (belum ada API key).
- **Setelah launch**, sesuai rencana:
  - category markup;
  - override harga dengan persetujuan berjenjang;
  - pembayaran dua tahap (strukturnya sudah ada);
  - notifikasi otomatis;
  - ekstraksi data produk dari link dengan daftar domain yang diizinkan.
