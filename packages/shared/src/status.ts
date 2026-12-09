/** Order lifecycle. Codes are stored in Firestore; labels are shown in the UI (Indonesian). */
export const ORDER_STATUSES = [
  'new_request',
  'under_review',
  'quotation_sent',
  'awaiting_payment',
  'payment_verification',
  'payment_confirmed',
  'purchasing',
  'purchased',
  'arrived_jp_warehouse',
  'inspection',
  'ready_for_shipping',
  'in_transit_id',
  'arrived_id',
  'ready_for_delivery',
  'delivered',
  'completed',
  'cancelled',
  'refund_processing',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  new_request: 'Request Baru',
  under_review: 'Sedang Ditinjau',
  quotation_sent: 'Penawaran Dikirim',
  awaiting_payment: 'Menunggu Pembayaran',
  payment_verification: 'Verifikasi Pembayaran',
  payment_confirmed: 'Pembayaran Dikonfirmasi',
  purchasing: 'Sedang Dibeli',
  purchased: 'Sudah Dibeli',
  arrived_jp_warehouse: 'Tiba di Gudang Jepang',
  inspection: 'Inspeksi',
  ready_for_shipping: 'Siap Dikirim',
  in_transit_id: 'Dalam Perjalanan ke Indonesia',
  arrived_id: 'Tiba di Indonesia',
  ready_for_delivery: 'Siap Diantar',
  delivered: 'Diterima Pelanggan',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
  refund_processing: 'Proses Refund',
};

/** Statuses after which money has been received; cancelling from these goes through refund. */
const PAID_STATUSES: OrderStatus[] = [
  'payment_confirmed',
  'purchasing',
  'purchased',
  'arrived_jp_warehouse',
  'inspection',
  'ready_for_shipping',
];

/**
 * Allowed manual transitions. The happy path moves one step forward.
 * Some steps (quotation_sent, payment_confirmed) will be driven by their own
 * modules in Phase 2; until then admins move them manually.
 */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  new_request: ['under_review', 'cancelled'],
  under_review: ['quotation_sent', 'new_request', 'cancelled'],
  quotation_sent: ['awaiting_payment', 'under_review', 'cancelled'],
  awaiting_payment: ['payment_verification', 'under_review', 'cancelled'],
  payment_verification: ['payment_confirmed', 'awaiting_payment', 'cancelled'],
  payment_confirmed: ['purchasing', 'refund_processing'],
  purchasing: ['purchased', 'refund_processing'],
  purchased: ['arrived_jp_warehouse', 'refund_processing'],
  arrived_jp_warehouse: ['inspection', 'refund_processing'],
  inspection: ['ready_for_shipping', 'refund_processing'],
  ready_for_shipping: ['in_transit_id', 'refund_processing'],
  in_transit_id: ['arrived_id'],
  arrived_id: ['ready_for_delivery'],
  ready_for_delivery: ['delivered'],
  delivered: ['completed'],
  completed: [],
  cancelled: [],
  refund_processing: ['cancelled'],
};

/**
 * Statuses entered only through their own workflow (quotation, payment), never through the
 * manual status form. Keeps order status consistent with quotation and payment records.
 */
export const WORKFLOW_STATUSES: OrderStatus[] = [
  'quotation_sent',
  'awaiting_payment',
  'payment_verification',
  'payment_confirmed',
  // driven by shipment batches (Phase 3)
  'in_transit_id',
  'arrived_id',
];

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

export function isPaidStatus(status: OrderStatus): boolean {
  return PAID_STATUSES.includes(status);
}

/** Customer may cancel their own request only before a quotation exists. */
export const CUSTOMER_CANCELLABLE: OrderStatus[] = ['new_request', 'under_review'];

export const PRODUCT_STATUSES = [
  'waiting_for_purchase',
  'purchasing',
  'purchased',
  'in_transit_to_warehouse',
  'received',
  'inspection',
  'issue_found',
  'ready_for_consolidation',
  'cancelled',
] as const;

export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const PRODUCT_STATUS_LABELS: Record<ProductStatus, string> = {
  waiting_for_purchase: 'Menunggu Dibeli',
  purchasing: 'Sedang Dibeli',
  purchased: 'Sudah Dibeli',
  in_transit_to_warehouse: 'Menuju Gudang',
  received: 'Diterima Gudang',
  inspection: 'Inspeksi',
  issue_found: 'Ada Masalah',
  ready_for_consolidation: 'Siap Konsolidasi',
  cancelled: 'Dibatalkan',
};

export const CUSTOMER_STATUSES = ['active', 'suspended'] as const;
export type CustomerStatus = (typeof CUSTOMER_STATUSES)[number];

/**
 * Manual product-status moves allowed from the "Edit produk" form. Everything else has a dedicated action
 * (catat pembelian, stok habis, terima, inspeksi, keputusan) that also writes costs, photos or credits.
 * Cancelling by hand is only allowed before any quotation (no money involved yet).
 */
export const MANUAL_PRODUCT_MOVES: Partial<Record<ProductStatus, ProductStatus[]>> = {
  waiting_for_purchase: ['purchasing'],
  purchasing: ['waiting_for_purchase'],
  purchased: ['in_transit_to_warehouse'],
  in_transit_to_warehouse: ['purchased'],
};
