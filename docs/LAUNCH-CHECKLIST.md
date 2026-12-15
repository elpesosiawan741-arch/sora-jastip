# Checklist launch Sora Jastip

Urutan kerja dari nol sampai order pertama dari pelanggan umum. Centang satu per satu. Langkah teknis rinci ada di
[README](../README.md#deploy-produksi), [deploy/HOSTINGER.md](../deploy/HOSTINGER.md), dan
[deploy/backup.md](../deploy/backup.md).

## A. Disiapkan pemilik usaha (di luar sistem)

- [ ] Nama usaha untuk dokumen dan nomor WhatsApp bisnis.
- [ ] Email dukungan pelanggan.
- [ ] Domain, misalnya `sorajastip.com` (web), `admin.sorajastip.com` (admin), `api.sorajastip.com` (API).
- [ ] Rekening bank atas nama usaha (1–2 rekening) untuk pembayaran pelanggan.
- [ ] Alamat gudang penerimaan di Jepang dan siapa yang mengoperasikannya.
- [ ] Kesepakatan tarif dengan mitra kargo (tertulis), termasuk konfirmasi bahwa tarif sudah all-in bea dan pajak.
- [ ] Daftar barang terlarang dari mitra kargo.
- [ ] Kurir lokal Indonesia yang akan dipakai (pelanggan bayar langsung atau COD).

## B. Akun dan infrastruktur

- [ ] Proyek Firebase, paket Blaze, region Firestore `asia-southeast2` (Jakarta).
- [ ] Authentication Email/Password aktif. Di *Authorized domains*, tambahkan domain web dan admin.
- [ ] Deploy rules dan indeks: `npx firebase deploy --project prod --only firestore:rules,firestore:indexes,storage`.
- [ ] VPS Hostinger berjalan dengan Docker; DNS `api.` mengarah ke VPS; HTTPS otomatis dari Caddy.
- [ ] `deploy/api.env` diisi dengan nilai asli. API **menolak start** bila konfigurasi produksi belum aman
      (proyek demo, emulator masih terisi, CORS bukan https, dan sebagainya) dan menyebut apa yang kurang:
      lihat `docker compose logs api`.
- [ ] Dua proyek Vercel (web dan admin) dengan domain masing-masing.
- [ ] `https://api.<domain>/api/v1/health` menjawab `{"ok":true}`.

## C. Data awal

- [ ] Jalankan seed sekali (membuat setting harga, kargo, umum, keuangan, dan halaman kebijakan):
      `docker compose -f deploy/docker-compose.yml run --rm api node dist/scripts/seed.js`.
- [ ] Buat Super Admin pertama:
  1. Daftar akun biasa di website pelanggan dengan email pemilik.
  2. Di VPS: `docker compose -f deploy/docker-compose.yml run --rm api node dist/scripts/set-role.js <email> super_admin`.
  3. Logout lalu login lagi di dashboard admin.
- [ ] Super Admin menambah staf lain dari menu **Pengguna & Peran** (Finance, Order Admin, Japan Ops, Cargo Admin).
- [ ] **Setting Umum**: nama usaha, WhatsApp, email, URL website, rekening pembayaran.
- [ ] **Setting Harga**: kurs, tier markup, markup minimum, pembulatan, masa berlaku penawaran.
- [ ] **Setting Kargo**: tarif pelanggan per kg, biaya internal per kg, Langsung: langkah pembulatan 1 kg, minimum 1 kg; Hemat: langkah 0,1 kg, minimum 0,5 kg; toleransi 5%.
- [ ] **Halaman Kebijakan**: baca keempat halaman, isi semua bagian kuning `[[...]]`, sesuaikan barang terlarang
      dengan daftar mitra kargo. Disarankan dibaca juga oleh orang yang paham hukum.
- [ ] Coba **Kalkulator Harga** dengan 3–5 produk nyata dan cocokkan dengan hitungan manual Anda.

## D. Keamanan dan backup

- [ ] Backup harian aktif dan **uji pemulihan sudah dilakukan** ([deploy/backup.md](../deploy/backup.md) langkah 1–4).
- [ ] Versi objek Storage aktif.
- [ ] Semua akun staf memakai password kuat dan tidak dipakai bersama.
- [ ] Hanya pemilik yang memegang peran Super Admin.
- [ ] File service account hanya ada di VPS (`deploy/secrets/`), tidak di repo atau chat.
- [ ] (Opsional) `ANTHROPIC_API_KEY` diisi bila ingin memakai estimasi berat dengan AI; tanpa itu tombol AI
      menampilkan pesan belum aktif dan admin mengisi berat manual.

## E. Uji coba dengan order nyata (sebelum dibuka untuk umum)

Pakai satu order kecil dari kenalan, misalnya satu barang murah dari Amazon Japan atau Uniqlo. Jalankan semua
langkah di sistem produksi, bukan di emulator.

1. Pelanggan daftar, isi profil dan alamat, kirim request dengan link dan foto.
2. Order Admin mengubah status ke *Sedang Ditinjau*, melengkapi harga, berat estimasi, dan kategori.
3. Order Admin mengirim penawaran dan memberi tahu pelanggan lewat tombol WhatsApp. Pelanggan membuka penawaran, lalu
   menyetujui.
4. Pelanggan transfer dan mengunggah bukti. Finance mencocokkan dengan mutasi rekening lalu memverifikasi.
5. Japan Ops membeli barang, mencatat pembelian dan struk, menerima di gudang dengan foto, lalu inspeksi.
6. Cargo Admin menimbang paket. Cek hasilnya sesuai aturan toleransi 5%.
7. Batch kirim: buat batch, masukkan order, tandai berangkat, tiba, dan selesai bea cukai.
8. Catat biaya kargo aktual batch.
9. Order Admin mencatat kurir lokal dan resi; pelanggan melihat resinya.
10. Setelah barang diterima, ubah status ke *Diterima Pelanggan*.
11. Finance membuka **Laporan Keuangan**: order muncul dengan pendapatan, biaya, dan kontribusi yang masuk akal.
    Ekspor CSV dan cocokkan dengan mutasi rekening.
12. Uji refund kecil (misalnya Rp1.000) bila ingin mencoba alur refund.

Catat semua yang membingungkan atau salah selama uji coba, lalu perbaiki sebelum launch.

## F. Hari launch

- [ ] Halaman kebijakan tidak ada lagi bagian kuning.
- [ ] Nomor WhatsApp di website benar dan ada yang memantau.
- [ ] Ada yang bertugas memverifikasi pembayaran setiap hari.
- [ ] Rutin bulanan: cek backup (`firebase firestore:backups:list`), ekspor CSV buku besar, dan rekonsiliasi.
