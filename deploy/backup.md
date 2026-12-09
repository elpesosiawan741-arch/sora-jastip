# Backup dan pemulihan

Data utama (Firestore) di-backup otomatis setiap hari oleh Google. File (foto, bukti bayar, struk) ada di Firebase
Storage dan dilindungi dengan versi objek. Server VPS tidak menyimpan data penting.

Syarat: proyek Firebase memakai paket **Blaze**. Biaya backup dihitung dari ukuran data (untuk jastip skala awal,
biasanya beberapa ribu rupiah per bulan).

Sumber perintah: [Firestore: Back up and restore data](https://firebase.google.com/docs/firestore/backups).

## 1. Sekali saja: aktifkan backup harian

Dari komputer yang sudah login `firebase login` sebagai pemilik proyek:

```bash
firebase use <project-id>
firebase firestore:backups:schedules:create --database '(default)' --recurrence 'DAILY' --retention 14w
firebase firestore:backups:schedules:list --database '(default)'
```

- Backup disimpan 14 minggu (maksimum yang diizinkan).
- Akun yang menjalankan perlu peran Owner atau `roles/datastore.backupSchedulesAdmin`.

## 2. Sekali saja: lindungi file di Storage

```bash
gcloud storage buckets update gs://<storage-bucket> --versioning
```

File yang terhapus atau tertimpa masih bisa dikembalikan dari versi sebelumnya. Aplikasi sendiri tidak pernah
menghapus bukti bayar atau struk.

## 3. Cek backup berjalan

Sehari setelah langkah 1:

```bash
firebase firestore:backups:list
```

Harus ada minimal satu backup dengan status `READY`. Ulangi pengecekan ini sebulan sekali (masuk checklist rutin).

## 4. Uji pemulihan (wajib sekali sebelum launch)

Pemulihan selalu dilakukan ke **database baru**, bukan menimpa database yang sedang dipakai.

```bash
# ambil nama lengkap backup terbaru dari daftar
firebase firestore:backups:list
# pulihkan ke database baru bernama restore-test
firebase firestore:databases:restore --backup '<nama lengkap backup>' --database 'restore-test'
```

Tunggu sampai selesai (beberapa menit). Lalu bandingkan jumlah dokumen di database asli dan hasil pemulihan.
Paling mudah dari VPS (memakai service account API):

```bash
docker compose -f deploy/docker-compose.yml run --rm api node dist/scripts/backup-check.js "(default)" restore-test
```

Atau dari komputer developer, di folder `apps/api` dengan `.env` produksi: `npm run backup-check -- "(default)" restore-test`.

Hasilnya tabel per koleksi. Angka akan sedikit beda kalau ada transaksi baru sejak backup dibuat; yang penting
tidak ada koleksi yang kosong atau hilang. Setelah selesai, hapus database uji dari Firebase Console
(Firestore → database `restore-test` → Delete) supaya tidak menambah biaya.

## 5. Kalau benar-benar perlu memulihkan

1. Hentikan sementara API (`docker compose stop api` di VPS) supaya tidak ada data baru yang tercampur.
2. Pulihkan backup terakhir yang baik ke database baru (langkah 4) dan cek dengan `backup-check`.
3. Pilih salah satu:
   - **Paling sederhana:** export database hasil pemulihan lalu import ke `(default)`:
     `gcloud firestore export gs://<bucket-backup>/pulih --database=restore-test` lalu
     `gcloud firestore import gs://<bucket-backup>/pulih --database='(default)'`.
     Import menimpa dokumen dengan ID yang sama.
   - Atau minta bantuan developer untuk mengarahkan aplikasi ke database baru.
4. Jalankan lagi API dan cek beberapa order terbaru di dashboard.
5. Pemulihan tidak mengembalikan TTL dan izin IAM; cek ulang keduanya.

## Backup tambahan sebelum perubahan besar

Sebelum mengubah struktur data atau impor massal, buat export manual:

```bash
gcloud firestore export gs://<bucket-backup>/manual-$(date +%Y%m%d-%H%M)
```

## Yang sudah diuji di lingkungan pengembangan

Alat `backup-check` dan alur export → impor ke database kosong sudah dicoba di emulator Firebase: jumlah dokumen
di 17 koleksi (termasuk item dan riwayat order) sama persis sebelum dan sesudah pemulihan. Pemulihan dari backup
Google sungguhan baru bisa diuji setelah proyek produksi dibuat (langkah 4).
