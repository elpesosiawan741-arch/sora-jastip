import type { OrderStatus, ProductStatus, CustomerStatus } from './status';
import type { Role } from './roles';
import type { Address, PaymentPolicy } from './schemas';
import type { PricingSettings, CargoSettings } from './pricing';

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
  type: 'created' | 'status_changed' | 'item_updated' | 'note';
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
