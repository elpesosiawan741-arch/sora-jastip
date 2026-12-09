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

Baca: pemilik dan semua staf.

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

- `pricing.value`: `referenceRate, rateBuffer, quotationValidityHours, tiers[{minIdr, markupPercent}], minMarkupIdr,
  tierBasis ('line'|'unit'), categoryRules[{id, category, label, markupPercent, minMarkupIdr}], roundingIdr`
- `cargo.value`: `customerTariffPerKg, internalCostPerKg, volumetricDivisor, weightRounding ('ceil'|'none'),
  roundingStepKg, minChargeableKg, varianceTolerancePercent`
- `general.value`: `businessName, whatsappNumber, supportEmail, paymentPolicy ('full_upfront'|'two_stage'),
  paymentMethods[{id, type, label, accountName, accountNumber, instructions, active}]`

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

## Rencana Fase 2–4 (belum dibuat)

`quotations` + `quotationInternals`, `payments`, `purchases`, `warehouseReceipts`, `shipments` + `shipmentCosts`,
`refunds`, `expenses`, `ledger` (append-only). Lihat dokumen rencana MVP.
