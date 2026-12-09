# Deploy API ke VPS Hostinger

API (`apps/api`) berjalan di VPS sebagai container Docker di belakang Caddy (HTTPS otomatis). Web pelanggan dan
admin tetap di Vercel; Firestore/Auth/Storage tetap di Firebase.

## 1. Siapkan VPS
- Paket VPS KVM terkecil sudah cukup untuk awal (API ringan; data ada di Firebase).
- Saat memilih OS, pakai template **Ubuntu + Docker** dari Hostinger (Docker dan Docker Compose sudah terpasang).
  Kalau sudah terlanjur Ubuntu biasa, pasang Docker manual sesuai panduan Hostinger
  (https://www.hostinger.com/tutorials/how-to-install-docker-on-ubuntu).
- Pilih lokasi server terdekat ke pelanggan (Asia, mis. Singapura/Malaysia) bila tersedia.
- Firewall VPS (di panel Hostinger atau `ufw`): buka hanya port 22 (SSH), 80 dan 443.
- Login SSH dengan kunci, bukan password, dan nonaktifkan login password root bila memungkinkan.

## 2. Domain
Buat record DNS `A` untuk `api.<domain-anda>` ke IP VPS. Caddy akan mengambil sertifikat HTTPS otomatis setelah
DNS aktif.

## 3. Pasang aplikasi
```bash
git clone https://github.com/elpesosiawan741-arch/sora-jastip.git && cd sora-jastip
mkdir -p deploy/secrets
# salin service account Firebase ke deploy/secrets/service-account.json (jangan di-commit)
cp deploy/api.env.example deploy/api.env   # isi CORS_ORIGINS, FIREBASE_PROJECT_ID, dst.
# ubah domain di deploy/Caddyfile
docker compose -f deploy/docker-compose.yml up -d --build
docker compose -f deploy/docker-compose.yml run --rm api node dist/scripts/seed.js   # sekali saja
curl https://api.<domain-anda>/api/v1/health
```

## 4. Update versi baru
```bash
git pull && docker compose -f deploy/docker-compose.yml up -d --build
```
Jika ada perubahan rules/indeks, jalankan juga `npx firebase deploy --project prod --only firestore:rules,firestore:indexes,storage`
dari komputer Anda.

## 5. Opsional
- `ANTHROPIC_API_KEY` di `deploy/api.env` untuk tombol estimasi berat AI.
- Snapshot VPS mingguan dari panel Hostinger (data utama tetap di Firebase; lihat `backup.md`).
