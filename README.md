# Sora Jastip

Platform jasa titip belanja Jepang ke Indonesia: website pelanggan, dashboard admin, dan API.

| Bagian | Folder | Teknologi | Deploy |
| --- | --- | --- | --- |
| Website pelanggan + landing page | `apps/web` | React, Vite, TypeScript, Tailwind | Vercel |
| Dashboard admin | `apps/admin` | React, Vite, TypeScript, Tailwind | Vercel (subdomain `admin.`) |
| API | `apps/api` | Node.js, Express 5, Firebase Admin SDK | VPS (Docker + Caddy) |
| Logika bersama (harga, status, validasi) | `packages/shared` | TypeScript, Zod | dipakai semua app |
| Kode browser bersama (Firebase, API client, komponen UI) | `packages/client` | React, Firebase JS SDK | dipakai web & admin |
| Database, login, file | `firestore.rules`, `storage.rules` | Firebase Firestore, Auth, Storage | Firebase |

Dokumen lain: [keputusan bisnis](docs/DECISIONS.md), [struktur database](docs/DATABASE.md), [log pengembangan](docs/DEVLOG.md), [laporan Fase 1](docs/PHASE-1-REPORT.md), [backup](deploy/backup.md).

## Prasyarat

- Node.js 22 (`.nvmrc`)
- Java 21 (untuk Firebase Emulator saat development dan tes)

## Menjalankan di komputer sendiri (dengan Firebase Emulator)

```bash
npm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
cp apps/admin/.env.example apps/admin/.env

# Terminal 1: emulator Auth, Firestore, Storage (UI di http://localhost:4000)
npm run emulators

# Terminal 2: isi setting awal (harga, kargo, umum), sekali saja
npm run seed

# Terminal 3, 4, 5
npm run dev:api     # http://localhost:3000
npm run dev:web     # http://localhost:5173
npm run dev:admin   # http://localhost:5174
```

Membuat Super Admin pertama: daftar akun di website pelanggan (`/daftar`), lalu

```bash
npm run set-role -- email-anda@example.com super_admin
```

Setelah itu peran staf lain diatur dari dashboard admin, menu **Pengguna & Peran**.

## Tes

```bash
npm run typecheck      # semua paket
npm run test:unit      # mesin harga, validasi, status (tanpa emulator)
npm run test:emulator  # API + Security Rules terhadap emulator
npm run build          # build semua app
```

## Deploy produksi

1. **Firebase**: buat proyek (paket Blaze untuk backup terjadwal), aktifkan Authentication (Email/Password),
   Firestore (region `asia-southeast2` Jakarta), dan Storage. Lalu:
   ```bash
   npx firebase login
   npx firebase use --add <project-id>
   npx firebase deploy --project prod --only firestore:rules,firestore:indexes,storage
   ```
2. **API di VPS** (panduan Hostinger: [deploy/HOSTINGER.md](deploy/HOSTINGER.md)): buat service account (Firebase console > Project settings > Service accounts), simpan di
   `deploy/secrets/service-account.json`, salin `deploy/api.env.example` ke `deploy/api.env`, lalu
   `docker compose -f deploy/docker-compose.yml up -d --build`. Jalankan seed sekali:
   `docker compose -f deploy/docker-compose.yml run --rm api node dist/scripts/seed.js`.
3. **Web dan admin di Vercel**: buat dua proyek Vercel dari repo ini dengan *Root Directory* `apps/web` dan `apps/admin`.
   Isi environment variables dari `.env.example` masing-masing (`VITE_USE_EMULATORS=false`,
   `VITE_API_URL=https://api.<domain>/api/v1`). Vercel mengenali npm workspaces dan memasang dependensi dari root repo.
4. **Backup**: ikuti [deploy/backup.md](deploy/backup.md) dan uji restore sebelum launch.
5. **Checklist lengkap** sampai order pertama: [docs/LAUNCH-CHECKLIST.md](docs/LAUNCH-CHECKLIST.md).

## Aturan penting

- Semua angka harga dan kargo disimpan di Firestore (`settings/pricing`, `settings/cargo`) dan diubah Super Admin
  dari dashboard. Kode tidak berisi angka bisnis; nilai awal hanya ada di skrip seed.
- Setiap perubahan setting membuat versi baru (`settingsVersions`); penawaran (Fase 2) akan menyimpan snapshot.
- Browser hanya **membaca** Firestore. Semua **penulisan** lewat API, yang memeriksa peran, memvalidasi input,
  dan menulis audit log dalam transaksi yang sama.
- Biaya kargo internal tidak pernah dikirim ke pelanggan atau ke peran yang tidak berhak.
- Server tidak pernah mengambil (fetch) URL produk dari pelanggan.
