/** Staff roles stored as the `role` custom claim on a Firebase Auth user. Customers have no claim. */
export const STAFF_ROLES = [
  'super_admin',
  'order_admin',
  'japan_ops',
  'cargo_admin',
  'finance',
] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];
export type Role = StaffRole | 'customer';

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: 'Super Admin',
  order_admin: 'Order Admin',
  japan_ops: 'Japan Operations',
  cargo_admin: 'Cargo Admin',
  finance: 'Finance',
  customer: 'Pelanggan',
};

export function isStaffRole(value: unknown): value is StaffRole {
  return typeof value === 'string' && (STAFF_ROLES as readonly string[]).includes(value);
}

/**
 * Permission matrix. Each permission lists the roles that hold it.
 * Super Admin holds every permission.
 */
export const PERMISSIONS = {
  'orders.read': ['order_admin', 'japan_ops', 'cargo_admin', 'finance'],
  'orders.edit': ['order_admin'],
  'orders.status': ['order_admin', 'japan_ops', 'cargo_admin'],
  'customers.read': ['order_admin', 'finance'],
  'customers.edit': ['order_admin'],
  'pricing.read': ['order_admin', 'finance'],
  'pricing.edit': [],
  'cargo.readInternal': ['cargo_admin', 'finance'],
  'quotations.create': ['order_admin'],
  /** Manual price adjustment on a quotation: Super Admin only. */
  'quotations.adjust': [],
  'payments.read': ['order_admin', 'finance'],
  'payments.verify': ['finance'],
  'ledger.read': ['finance'],
  /** Buy in Japan; purchase cost is internal. */
  'purchases.write': ['japan_ops'],
  'purchases.read': ['japan_ops', 'finance'],
  'warehouse.write': ['japan_ops', 'cargo_admin'],
  /** Record the customer's choice for an item with an issue. */
  'issues.resolve': ['order_admin'],
  'shipments.write': ['cargo_admin'],
  'shipments.costs': ['cargo_admin', 'finance'],
  /** Phase 4: pay out refunds, record operating expenses, read finance reports. */
  'refunds.write': ['finance'],
  'expenses.write': ['finance'],
  'reports.read': ['finance'],
  /** Waive a cargo extra charge. */
  'charges.waive': [],
  /** Storefront catalog (Toko): import, edit, publish products. */
  'products.read': ['order_admin', 'japan_ops'],
  'products.write': ['order_admin'],
  'settings.edit': [],
  'users.manage': [],
  'audit.read': [],
} as const satisfies Record<string, readonly StaffRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export function hasPermission(role: Role | undefined | null, permission: Permission): boolean {
  if (!role || role === 'customer') return false;
  if (role === 'super_admin') return true;
  return (PERMISSIONS[permission] as readonly StaffRole[]).includes(role);
}
