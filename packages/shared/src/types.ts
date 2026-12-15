import type { OrderStatus, ProductStatus, CustomerStatus } from './status';
import type { Role } from './roles';
import type { Address, PaymentPolicy } from './schemas';
import type { PricingSettings, CargoSettings, Dimensions, ShippingMode } from './pricing';
import type { QuotationStatus, PaymentStatus } from './quotation';

/** Timestamps cross the API as ISO strings; in Firestore they are Timestamp objects. */
export type IsoDate = string;

export interface UserProfile {
  uid: string;
  email: string;
  name: string;
  whatsapp: string;
  address?: Address;
  role: Role;
  status: CustomerStatus;
  orderCount: number;
  createdAt: IsoDate;
  updatedAt: IsoDate;
}

export interface OrderDoc {
  id: string;
  orderNo: string;
  customerId: string;
  customerName: string;
  customerWhatsapp: string;
  customerEmail: string;
  status: OrderStatus;
  itemCount: number;
  customerNotes: string;
  createdAt: IsoDate;
  updatedAt: IsoDate;
  statusUpdatedAt: IsoDate;
  /** Set once a quotation is sent (Phase 2). */
  currentQuotationId?: string;
  quotationCount?: number;
  totalIdr?: number;
  dueNowIdr?: number;
  paidIdr?: number;
  overpaidIdr?: number;
  quotationExpiresAt?: IsoDate;
  /** Phase 3 */
  cargoActual?: CargoActual;
  extraCharge?: ExtraCharge | null;
  /** Owed back to the customer (out of stock, issue refund, lower cargo). Paid out in Phase 4. */
  creditIdr?: number;
  shipmentId?: string | null;
  shipmentCode?: string | null;
  courier?: { courier: string; trackingNo: string; at: IsoDate } | null;
  /** Storefront: 'store' orders come from the shop with an auto-accepted quotation; absent = custom request. */
  source?: 'request' | 'store';
  /** Set when the quotation is accepted (missing = langsung). */
  shippingMode?: ShippingMode;
  storeLines?: { productId: string; variantId: string; quantity: number }[];
  /** Phase 4 */
  refundedIdr?: number;
  deliveredAt?: IsoDate | null;
}

export interface CargoActual {
  weightKg: number;
  dimensions: Dimensions | null;
  volumetricKg: number;
  chargeableKg: number;
  amountIdr: number;
  quotedIdr: number;
  differenceIdr: number;
  differencePercent: number;
  outcome: 'within_tolerance' | 'extra_charge' | 'credit';
  photoPaths: string[];
  weighedAt: IsoDate;
}

export type ExtraChargeStatus = 'pending_approval' | 'awaiting_payment' | 'payment_verification' | 'paid' | 'rejected' | 'waived';

export interface ExtraCharge {
  id: string;
  kind: 'cargo_difference';
  amountIdr: number;
  paidIdr: number;
  status: ExtraChargeStatus;
  reason: string;
  createdAt: IsoDate;
  decidedAt: IsoDate | null;
  note: string;
}

export interface OrderItemDoc {
  id: string;
  position: number;
  url: string;
  name: string;
  quantity: number;
  size: string;
  color: string;
  variation: string;
  notes: string;
  imagePaths: string[];
  priceJpy: number | null;
  category: string;
  marketplace: string;
  productStatus: ProductStatus;
  /** Phase 3 (customer-readable; purchase cost lives in purchases/) */
  purchaseId?: string | null;
  purchasedAt?: IsoDate | null;
  receivedAt?: IsoDate | null;
  /** Photos visible to the customer (warehouse/…); internal ones are kept on warehouseReceipts. */
  photoPaths?: string[];
  inspection?: { result: 'ok' | 'issue'; note: string; at: IsoDate } | null;
  issueResolution?: { decision: 'ship_as_is' | 'return_to_store' | 'refund'; note: string; at: IsoDate } | null;
  cancelReason?: string;
  /** Storefront order lines */
  productId?: string;
  variantId?: string;
  /** Denormalised for security rules. Items are customer-readable: never store internal costs here. */
  customerId: string;
  createdAt: IsoDate;
  updatedAt: IsoDate;
}

export interface OrderEventDoc {
  id: string;
  customerId: string;
  type:
    | 'created'
    | 'status_changed'
    | 'item_updated'
    | 'note'
    | 'quotation_sent'
    | 'quotation_accepted'
    | 'quotation_returned'
    | 'payment_submitted'
    | 'payment_verified'
    | 'payment_rejected'
    | 'item_purchased'
    | 'item_cancelled'
    | 'item_received'
    | 'item_inspected'
    | 'item_issue'
    | 'item_issue_resolved'
    | 'order_weighed'
    | 'extra_charge_accepted'
    | 'extra_charge_rejected'
    | 'extra_charge_waived'
    | 'shipment_update'
    | 'courier_updated'
    | 'refund_paid';
  from: OrderStatus | null;
  to: OrderStatus | null;
  note: string;
  visibleToCustomer: boolean;
  actorId: string;
  actorRole: Role;
  actorName: string;
  createdAt: IsoDate;
}

export interface VersionedSettings<T> {
  value: T;
  version: number;
  updatedAt: IsoDate;
  updatedBy: string;
}

export type { PricingSettings, CargoSettings, PaymentPolicy };

export interface PaymentMethodSnapshot {
  id: string;
  type: 'bank_transfer' | 'qris' | 'ewallet' | 'other';
  label: string;
  accountName: string;
  accountNumber: string;
  instructions: string;
}

export interface QuotationCargoView {
  estimatedWeightKg: number;
  dimensions: Dimensions | null;
  volumetricKg?: number;
  chargeableKg: number;
  tariffPerKg: number;
  amountIdr: number;
  mode?: ShippingMode;
  quotedWeightKg?: number;
  repackFeeIdr?: number;
  etaText?: string;
}

export interface QuotationTotalsView {
  itemsIdr: number;
  extrasIdr: number;
  cargoIdr: number;
  serviceIdr: number;
  adjustmentIdr: number;
  totalIdr: number;
  dueNowIdr: number;
  dueLaterIdr: number;
}

/** Customer-readable quotation. Markup, rate, internal cost and adjustment reason live in quotationInternals. */
export interface QuotationDoc {
  id: string;
  orderId: string;
  orderNo: string;
  customerId: string;
  version: number;
  status: QuotationStatus;
  lines: { itemId: string; position: number; name: string; quantity: number; priceJpy: number; lineTotalIdr: number }[];
  extras: { label: string; amountJpy: number; amountIdr: number }[];
  cargo: QuotationCargoView | null;
  serviceCharge: { label: string; amountIdr: number } | null;
  adjustmentIdr: number;
  totals: QuotationTotalsView;
  /**
   * Set when the quotation also offers Hemat: the cargo and totals the customer gets by choosing it.
   * The main cargo/totals are Langsung until the customer accepts Hemat; then they are swapped in.
   */
  hematOption?: { cargo: QuotationCargoView; totals: QuotationTotalsView } | null;
  /** Chosen on acceptance (missing = langsung). */
  shippingMode?: ShippingMode;
  paymentPolicy: PaymentPolicy;
  paymentMethods: PaymentMethodSnapshot[];
  customerMessage: string;
  expiresAt: IsoDate;
  createdAt: IsoDate;
  createdBy: string;
  decidedAt: IsoDate | null;
  rejectReason: string;
}

export interface PaymentDoc {
  id: string;
  purpose?: 'order' | 'extra_charge';
  extraChargeId?: string | null;
  orderId: string;
  orderNo: string;
  customerId: string;
  customerName: string;
  quotationId: string;
  methodId: string;
  methodLabel: string;
  amountIdr: number;
  expectedIdr: number;
  paidAt: IsoDate;
  proofPath: string;
  senderName: string;
  note: string;
  status: PaymentStatus;
  receivedAmountIdr: number | null;
  reviewNote: string;
  reviewedBy: string | null;
  reviewedAt: IsoDate | null;
  createdAt: IsoDate;
}
