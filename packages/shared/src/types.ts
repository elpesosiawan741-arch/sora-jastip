import type { OrderStatus, ProductStatus, CustomerStatus } from './status';
import type { Role } from './roles';
import type { Address, PaymentPolicy } from './schemas';
import type { PricingSettings, CargoSettings, Dimensions } from './pricing';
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
    | 'payment_rejected';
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
  cargo: { estimatedWeightKg: number; dimensions: Dimensions | null; chargeableKg: number; tariffPerKg: number; amountIdr: number } | null;
  serviceCharge: { label: string; amountIdr: number } | null;
  adjustmentIdr: number;
  totals: {
    itemsIdr: number;
    extrasIdr: number;
    cargoIdr: number;
    serviceIdr: number;
    adjustmentIdr: number;
    totalIdr: number;
    dueNowIdr: number;
    dueLaterIdr: number;
  };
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
