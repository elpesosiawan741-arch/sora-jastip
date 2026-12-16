# Struktur database (Firestore)

Status: Fase 1. Waktu disimpan sebagai Firestore Timestamp. Semua penulisan dilakukan API dengan Admin SDK;
Security Rules (`firestore.rules`) hanya mengizinkan baca sesuai peran.

Peran staf disimpan sebagai custom claim `role` di Firebase Auth: `super_admin`, `order_admin`, `japan_ops`,
`cargo_admin`, `finance`. Pengguna tanpa claim adalah pelanggan.

## `users/{uid}`

| Field | Tipe | Keterangan |
| --- | --- | --- |
| name | string | |
| email | string | |
| whatsapp | string | dinormalisasi `628…` |
| address | map | `recipientName, line1, district, city, province, postalCode` |
| role | string | salinan claim untuk tampilan; sumber kebenaran tetap custom claim |
| status | `active` \| `suspended` | pelanggan nonaktif tidak bisa membuat request |
| statusReason | string | |
| orderCount | number | |
| lastOrderAt, createdAt, updatedAt | timestamp | |

Baca: pemilik, Super Admin, Order Admin, Finance.

## `orders/{orderId}`

| Field | Tipe | Keterangan |
| --- | --- | --- |
| orderNo | string | `SJ-YYMM-0001`, nomor urut per bulan (WIB), dari `counters/orders_YYMM` |
| customerId | string | uid pelanggan |
| customerName, customerEmail, customerWhatsapp | string | salinan saat order dibuat |
| status | string | lihat `ORDER_STATUSES` di `packages/shared/src/status.ts` |
| itemCount | number | |
| customerNotes | string | |
| createdAt, updatedAt, statusUpdatedAt | timestamp | |
| currentQuotationId, quotationCount | string, number | penawaran aktif dan jumlah versi (Fase 2) |
| totalIdr, dueNowIdr | number | total penawaran aktif dan yang harus dibayar sekarang |
| paidIdr, overpaidIdr | number | jumlah terverifikasi (dari ledger) dan kelebihan bayar |
| quotationExpiresAt | timestamp | batas berlaku penawaran aktif |

Baca: pemilik dan semua staf. Status `quotation_sent`, `awaiting_payment`, `payment_verification`,
`payment_confirmed` hanya diubah oleh alur penawaran/pembayaran, tidak lewat form status manual.

### `orders/{orderId}/items/{itemId}`

| Field | Tipe | Keterangan |
| --- | --- | --- |
| position | number | urutan di form |
| customerId | string | disalin untuk Security Rules |
| url | string | hanya http/https, bukan IP/localhost; tidak pernah di-fetch server |
| name, size, color, variation, notes | string | |
| quantity | number | 1–99 |
| imagePaths | string[] | path Storage `requests/{uid}/…`, maks. 3 |
| priceJpy | number \| null | diisi admin |
| category | string | kode kategori harga (opsional) |
| marketplace | string | ditebak dari domain, bisa diubah admin |
| productStatus | string | lihat `PRODUCT_STATUSES` |
| createdAt, updatedAt | timestamp | |

Item bisa dibaca pelanggan: **jangan simpan biaya internal di sini** (Fase 3 memakai koleksi `purchases`).
Field harga dan detail terkunci setelah order melewati *Sedang Ditinjau*.

### `orders/{orderId}/events/{eventId}`

Log aktivitas order: `type` (`created`, `status_changed`, `item_updated`, `note`), `from`, `to`, `note`,
`visibleToCustomer`, `customerId`, `actorId`, `actorRole`, `actorName`, `createdAt`.
Pelanggan hanya bisa membaca event dengan `visibleToCustomer == true`.

## `settings/{kind}` dan `settingsVersions/{kind_vN}`

`settings/pricing`, `settings/cargo`, `settings/general`: `{ value, version, updatedAt, updatedBy }`.
Setiap simpan menambah `version` dan menulis salinan ke `settingsVersions/{kind}_v{N}` beserta `reason`.

- `pricing.value`: `referenceRate, rateBuffer, rateMode ('auto'|'manual', kosong = auto), quotationValidityHours, tiers[{minIdr, markupPercent}], minMarkupIdr,
  tierBasis ('line'|'unit'), categoryRules[{id, category, label, markupPercent, minMarkupIdr}], roundingIdr`
- `cargo.value`: `customerTariffPerKg, internalCostPerKg, volumetricDivisor, weightRounding ('ceil'|'none'),
  roundingStepKg, minChargeableKg, varianceTolerancePercent`
- `general.value`: `businessName, whatsappNumber, supportEmail, paymentPolicy ('full_upfront'|'two_stage'),
  paymentMethods[{id, type, label, accountName, accountNumber, instructions, active}]`

Kurs otomatis (`rateMode` auto): API mengambil kurs JPY→IDR sekali sehari (mulai 07.00 WIB, dicek tiap jam,
sumber Frankfurter/ECB lalu open.er-api.com) dan menyimpannya sebagai versi baru `settings/pricing` oleh
`system:kurs-otomatis`. Status terakhir ada di `system/fxRate`: `{ lastAttemptAt, lastSuccessAt, lastSuccessDay,
source, marketRate, rateDate, lastError }` (hanya API; aturan Firestore menolak akses browser).

Baca langsung dari browser: hanya `settings/general` (publik). Pricing dan cargo hanya lewat API, yang
menyembunyikan `internalCostPerKg` dari peran tanpa izin `cargo.readInternal`.

## `auditLogs/{id}`

`action, targetType, targetId, before, after, meta, actorId, actorEmail, actorRole, ip, createdAt`.
Append-only. Baca: Super Admin.

## `counters/{name}`

Penomoran order. Tertutup untuk browser.

## Storage

| Path | Tulis | Baca |
| --- | --- | --- |
| `requests/{uid}/{file}` | pemilik, gambar ≤ 5 MB, tidak bisa ditimpa | pemilik, staf |
| `payments/{uid}/{file}` | pemilik, gambar/PDF ≤ 5 MB (Fase 2) | pemilik, Super Admin, Finance, Order Admin |
| `warehouse/{orderId}/{file}` | staf, gambar ≤ 10 MB (Fase 3) | staf |
| `receipts/{purchaseId}/{file}` | Super Admin, Japan Ops (Fase 3) | Super Admin, Japan Ops, Finance |

## `quotations/{id}` (Fase 2)

Versi penawaran yang **boleh dilihat pelanggan**: per baris produk hanya harga akhir (`lineTotalIdr`), biaya
tambahan JPY (ongkir domestik/pajak Jepang, tanpa markup), kargo (estimasi kg, kg tertagih, tarif, jumlah), biaya
layanan, `adjustmentIdr`, `totals`, `paymentPolicy`, salinan `paymentMethods` aktif, `customerMessage`, `expiresAt`,
`version`, `status` (`sent`, `accepted`, `rejected`, `expired`, `superseded`, `cancelled`), `rejectReason`.
Tidak berisi kurs, markup, biaya internal, atau alasan penyesuaian. Baca: pemilik dan semua staf.

## `quotationInternals/{quotationId}`

Snapshot lengkap: kurs, markup per baris, `internal` (biaya & margin kargo, total markup), alasan penyesuaian,
sumber estimasi berat (`ai`/`ai_edited`/`manual`) + `aiEstimateId`, `pricingSnapshot`/`cargoSnapshot` beserta
nomor versinya. Hanya lewat API; biaya kargo internal disaring untuk peran tanpa `cargo.readInternal`.

## `payments/{id}`

Bukti bayar pelanggan: `orderId`, `quotationId`, `methodId`/`methodLabel`, `amountIdr` (dilaporkan pelanggan),
`expectedIdr`, `paidAt`, `proofPath` (`payments/{uid}/…`), `senderName`, `note`, `status`
(`submitted` → `verified`/`rejected`), `receivedAmountIdr` (diisi Finance), `reviewNote`, `reviewedBy/At`.
Baca: pemilik, Super Admin, Order Admin, Finance. Tidak pernah dihapus.

## `ledger/{id}` (append-only)

Satu entri per dana masuk terverifikasi: `type: customer_payment`, `account: customer_advance`, `direction: in`,
`amountIdr`, `orderId`, `paymentId`, `quotationId`, `createdBy`. Tidak pernah diubah atau dihapus; koreksi
dibuat sebagai entri baru (Fase 3+). Baca: Super Admin, Finance.

## `aiEstimates/{id}`

Input (teks produk) dan output estimasi berat/ukuran dari AI, model, pemakaian token, pembuat. Hanya lewat API.

## Fase 3: operasional

**Field baru di order:** `cargoActual` (hasil timbang: berat, dimensi, kg tertagih, ongkir aktual, estimasi,
selisih, `outcome`, foto), `extraCharge` (tagihan selisih kargo: `amountIdr`, `paidIdr`, `status`
pending_approval → awaiting_payment → payment_verification → paid / rejected / waived), `creditIdr` (saldo yang
harus dikembalikan ke pelanggan: stok habis, retur/refund barang bermasalah, kargo lebih ringan), `shipmentId`,
`shipmentCode`, `courier` {courier, trackingNo, at}.

**Field baru di item (dibaca pelanggan, tanpa biaya):** `purchaseId`, `purchasedAt`, `receivedAt`, `photoPaths`
(foto gudang yang boleh dilihat), `inspection` {result, note, at}, `issueResolution` {decision, note, at},
`cancelReason`.

### `purchases/{id}`
Pembelian aktual per item: harga satuan JPY, jumlah, ongkir domestik, pajak, kurs aktual, `totalJpy`, `costIdr`,
toko, resi Jepang, path struk (`receipts/{orderId}/…`), harga di penawaran. Baca: Super Admin, Japan Ops, Finance.

### `warehouseReceipts/{id}`
Catatan gudang (`kind`: receive / inspection / weigh) lengkap dengan semua foto, termasuk foto internal.
Baca: staf.

### `shipments/{id}`
Batch kirim: `code` (SB-YYMM-NN dari `counters/shipments_YYMM`), `status` (preparing → departed → arrived_id →
customs_cleared), `orderIds`, `orders` (ringkasan + kg tertagih), `totalChargeableKg`, `partnerRef`, waktu
berangkat/tiba/bea cukai. Baca: staf.

### `shipmentCosts/{id}`
Biaya aktual batch (kargo/bea cukai/lainnya), nomor invoice, dan `allocations` per order menurut kg tertagih.
Baca: Super Admin, Cargo Admin, Finance.

### Ledger (tambahan)
`purchase_cost` (out, per item, dengan `amountJpy` dan `rate`), `cargo_cost` / `customs_cost` / `other_cost`
(out, per order dari alokasi batch), `customer_payment` dengan `purpose: extra_charge`.

### Storage
`warehouse/{orderId}/…` foto gudang yang bisa dilihat pemilik order (aturan Storage membaca `orders/{orderId}`),
`warehouse-internal/{orderId}/…` khusus staf, `receipts/{orderId}/…` struk pembelian (Super Admin, Japan Ops,
Finance).

## Fase 4: kontrol keuangan

**Field baru di order:** `refundedIdr` (total refund yang sudah ditransfer), `deliveredAt` (diisi saat status jadi
*Diterima Pelanggan*; dasar pengakuan pendapatan). Order tidak bisa dibatalkan selama masih ada dana bersih
(`paidIdr + extraCharge.paidIdr − refundedIdr > 0`); refund dulu.

### `refunds/{id}`
Refund yang sudah ditransfer Finance: `orderId`, `orderNo`, `customerId`, `amountIdr`, `reason` (terlihat
pelanggan), `paidAt`, `bankName`, `accountName`, `accountNumber`, `proofPath` (`refunds/{orderId}/…`), `note`,
`status: paid`, `createdBy`. Tidak pernah diubah atau dihapus. Jumlah maksimal = dana bersih order. Mengurangi
`creditIdr` order. Baca: pemilik order, Super Admin, Finance, Order Admin.

### `expenses/{id}`
Pengeluaran operasional: `date`, `categoryId`, `categoryLabel`, `amountIdr`, `description`, `vendor`,
`receiptPath` (`expenses/{yyyy}/…`), `ledgerId`, `voided`, `voidReason`, `voidedBy/At`. Salah input tidak dihapus:
dibatalkan dengan alasan, dan ledger mendapat entri `expense_reversal`. Baca: Super Admin, Finance.

### `settings/finance`
`expenseCategories` [{id, label, active}] (bisa ditambah Super Admin; kategori lama dinonaktifkan, bukan dihapus),
`revenueRecognition: 'delivered'`. Berversi seperti setting lain.

### Ledger (tambahan)
- `refund` (out, per order, `refundId`).
- `expense` (out, `expenseId`, `categoryId`, `effectiveAt` = tanggal pengeluaran).
- `expense_reversal` (in, `effectiveAt` sama dengan pengeluaran aslinya). Di laporan kas, reversal mengurangi kas
  keluar, bukan dihitung sebagai kas masuk.

### Laporan (dihitung saat diminta, tidak disimpan)
- **Laba**: order yang *Diterima Pelanggan* di periode itu. Pendapatan = pembayaran − refund; biaya langsung =
  pembelian + kargo + bea + biaya lain; kontribusi = pendapatan − biaya langsung; laba operasional = kontribusi −
  pengeluaran operasional (menurut tanggal pengeluaran, dikurangi pembatalan).
- **Kas**: semua entri ledger yang dibuat di periode itu.
- **Titipan pelanggan**: dana bersih order yang belum diterima pelanggan (kewajiban, saat ini).
- **Rekonsiliasi**: pembayaran yang diverifikasi di periode itu, jumlah dilaporkan vs diterima, total per metode.

### Storage
`refunds/{orderId}/…` bukti transfer refund (ditulis Finance, dibaca pemilik order lewat aturan lintas-layanan),
`expenses/{yyyy}/…` struk pengeluaran (Super Admin dan Finance saja).

## Fase 5: kesiapan launch

### `settings/legal`
`pages` {terms, privacy, refund, prohibited}, masing-masing {`title`, `body`}. Diedit Super Admin di menu Halaman
Kebijakan, berversi seperti setting lain. `body` memakai format sederhana (`## ` subjudul, `- ` poin, baris kosong
paragraf baru), `{{businessName}}`, `{{whatsapp}}`, `{{email}}`, `{{website}}` diisi dari `settings/general`, dan
`[[...]]` menandai bagian yang belum diisi pemilik. Dibaca publik hanya lewat API `GET /public/legal/:slug`
(Firestore tetap tertutup untuk dokumen ini).


## Toko (storefront) Tahap 1

### `products/{id}`
Produk etalase: `name`, `originalName` (nama asli dari toko), `slug`, `description`, `shopCategory` (lihat
`SHOP_CATEGORIES`), `category` (kategori harga/markup, opsional), `storeName`, `sourceUrl`, `sourceType`
(`online`/`offline`), `domesticShippingJpy`, `imagePaths` (`products/{id}/…`), `variants[{id, label, priceJpy,
weightKg, stock}]` (`stock` null = tidak dibatasi), `adminNotes`, `featured`, `status` (`draft`, `published`,
`sold_out`, `archived`), `fieldSources` (asal tiap isian: `marketplace`/`ai`/`manual`), `ai` (risiko barang
terlarang dan catatan AI), `importId`, `importNotes`, `lastCheckedAt`, `publishedAt`.
**Tertutup untuk browser** (berisi harga JPY dan link sumber). Etalase dibaca lewat API `GET /store/products`
yang menghitung harga Rupiah dari setting terbaru.

### `productImports/{id}`
Jejak impor: URL, data mentah dari toko, jawaban AI, model dan pemakaian token. API saja.

### Field baru di order dan item
`orders.source` (`store` untuk pesanan toko; kosong = request), `storeLines`, `stockReserved`, `stockReleased`.
Item order toko: `productId`, `variantId`, `url` kosong (link sumber hanya di dashboard). Penawaran order toko dibuat
otomatis berstatus `accepted` dengan `source: 'store'`; `quotationInternals` mencatat `cargoEstimateSource:
'store_catalog'`, `storeListedTotalIdr`, `storeCargoAdjustmentIdr`.

### Storage
`products/{productId}/…` foto produk: dibaca publik, diunggah Super Admin / Order Admin, foto impor ditulis API.
