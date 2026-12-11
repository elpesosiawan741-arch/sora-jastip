import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, setDoc, where, updateDoc } from 'firebase/firestore';
import { ref, uploadBytes, getBytes } from 'firebase/storage';
import { afterAll, beforeAll, describe, it } from 'vitest';

let env: RulesTestEnvironment;
const root = resolve(__dirname, '../../..');

const [fsHost, fsPort] = (process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080').split(':');
const [stHost, stPort] = (process.env.FIREBASE_STORAGE_EMULATOR_HOST ?? '127.0.0.1:9199').split(':');

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-sora-jastip',
    firestore: { rules: readFileSync(resolve(root, 'firestore.rules'), 'utf8'), host: fsHost!, port: Number(fsPort) },
    storage: { rules: readFileSync(resolve(root, 'storage.rules'), 'utf8'), host: stHost!, port: Number(stPort) },
  });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users/alice'), { name: 'Alice', role: 'customer' });
    await setDoc(doc(db, 'users/bob'), { name: 'Bob', role: 'customer' });
    await setDoc(doc(db, 'orders/o1'), { customerId: 'alice', status: 'new_request' });
    await setDoc(doc(db, 'orders/o1/items/i1'), { customerId: 'alice', url: 'https://a.jp' });
    await setDoc(doc(db, 'orders/o1/events/e1'), { customerId: 'alice', visibleToCustomer: true, note: 'dibuat' });
    await setDoc(doc(db, 'orders/o1/events/e2'), { customerId: 'alice', visibleToCustomer: false, note: 'internal' });
    await setDoc(doc(db, 'settings/general'), { value: { businessName: 'Sora Jastip' } });
    await setDoc(doc(db, 'settings/pricing'), { value: { referenceRate: 110 } });
    await setDoc(doc(db, 'settings/cargo'), { value: { internalCostPerKg: 230000 } });
    await setDoc(doc(db, 'auditLogs/a1'), { action: 'x' });
    await setDoc(doc(db, 'counters/orders_2612'), { value: 1 });
    await setDoc(doc(db, 'quotations/q1'), { customerId: 'alice', orderId: 'o1', version: 1, totals: { totalIdr: 1 } });
    await setDoc(doc(db, 'quotationInternals/q1'), { orderId: 'o1', internal: { cargoMarginIdr: 1 } });
    await setDoc(doc(db, 'payments/p1'), { customerId: 'alice', orderId: 'o1', status: 'submitted', createdAt: 1 });
    await setDoc(doc(db, 'ledger/l1'), { orderId: 'o1', amountIdr: 1 });
    await setDoc(doc(db, 'aiEstimates/a1'), { orderId: 'o1' });
    await setDoc(doc(db, 'purchases/pu1'), { orderId: 'o1', costIdr: 1 });
    await setDoc(doc(db, 'warehouseReceipts/w1'), { orderId: 'o1' });
    await setDoc(doc(db, 'shipments/s1'), { code: 'SB-2612-01' });
    await setDoc(doc(db, 'shipmentCosts/c1'), { shipmentId: 's1', amountIdr: 1 });
    await setDoc(doc(db, 'refunds/r1'), { orderId: 'o1', customerId: 'alice', amountIdr: 1 });
    await setDoc(doc(db, 'expenses/e1'), { amountIdr: 1 });
    await setDoc(doc(db, 'products/pr1'), { name: 'Snack', status: 'published', variants: [{ priceJpy: 100 }], sourceUrl: 'https://a.jp' });
    await setDoc(doc(db, 'productImports/im1'), { productId: 'pr1' });
  });
});

afterAll(async () => {
  await env?.cleanup();
});

const alice = () => env.authenticatedContext('alice').firestore();
const bob = () => env.authenticatedContext('bob').firestore();
const staff = (role: string) => env.authenticatedContext(`staff-${role}`, { role }).firestore();
const anon = () => env.unauthenticatedContext().firestore();

describe('firestore: orders', () => {
  it('owner reads own order and items; others cannot', async () => {
    await assertSucceeds(getDoc(doc(alice(), 'orders/o1')));
    await assertSucceeds(getDoc(doc(alice(), 'orders/o1/items/i1')));
    await assertFails(getDoc(doc(bob(), 'orders/o1')));
    await assertFails(getDoc(doc(bob(), 'orders/o1/items/i1')));
    await assertFails(getDoc(doc(anon(), 'orders/o1')));
  });

  it('customer lists only own orders', async () => {
    await assertSucceeds(getDocs(query(collection(alice(), 'orders'), where('customerId', '==', 'alice'))));
    await assertFails(getDocs(collection(alice(), 'orders')));
  });

  it('nobody writes orders from the client, not even super admin', async () => {
    await assertFails(setDoc(doc(alice(), 'orders/new'), { customerId: 'alice', status: 'new_request' }));
    await assertFails(updateDoc(doc(alice(), 'orders/o1'), { status: 'completed' }));
    await assertFails(updateDoc(doc(staff('super_admin'), 'orders/o1'), { status: 'completed' }));
  });

  it('customer sees only customer-visible events', async () => {
    await assertSucceeds(getDoc(doc(alice(), 'orders/o1/events/e1')));
    await assertFails(getDoc(doc(alice(), 'orders/o1/events/e2')));
    await assertSucceeds(
      getDocs(
        query(collection(alice(), 'orders/o1/events'), where('customerId', '==', 'alice'), where('visibleToCustomer', '==', true)),
      ),
    );
    await assertFails(getDocs(collection(alice(), 'orders/o1/events')));
  });

  it('every staff role reads orders and internal events', async () => {
    for (const role of ['super_admin', 'order_admin', 'japan_ops', 'cargo_admin', 'finance']) {
      await assertSucceeds(getDoc(doc(staff(role), 'orders/o1')));
      await assertSucceeds(getDoc(doc(staff(role), 'orders/o1/events/e2')));
    }
  });

  it('an unknown role claim is treated as a customer', async () => {
    await assertFails(getDoc(doc(staff('hacker'), 'orders/o1')));
  });
});

describe('firestore: users', () => {
  it('own profile readable, others not; no client writes', async () => {
    await assertSucceeds(getDoc(doc(alice(), 'users/alice')));
    await assertFails(getDoc(doc(alice(), 'users/bob')));
    await assertFails(setDoc(doc(alice(), 'users/alice'), { role: 'super_admin' }));
  });

  it('customer data readable by order admin and finance, not japan ops', async () => {
    await assertSucceeds(getDoc(doc(staff('order_admin'), 'users/bob')));
    await assertSucceeds(getDoc(doc(staff('finance'), 'users/bob')));
    await assertFails(getDoc(doc(staff('japan_ops'), 'users/bob')));
  });
});

describe('firestore: settings, audit, counters', () => {
  it('general settings are public; pricing and cargo are API-only', async () => {
    await assertSucceeds(getDoc(doc(anon(), 'settings/general')));
    await assertFails(getDoc(doc(alice(), 'settings/pricing')));
    await assertFails(getDoc(doc(alice(), 'settings/cargo')));
    await assertFails(getDoc(doc(staff('order_admin'), 'settings/cargo')));
    await assertFails(setDoc(doc(staff('super_admin'), 'settings/pricing'), { value: {} }));
  });

  it('audit log readable by super admin only, never writable', async () => {
    await assertSucceeds(getDoc(doc(staff('super_admin'), 'auditLogs/a1')));
    await assertFails(getDoc(doc(staff('finance'), 'auditLogs/a1')));
    await assertFails(setDoc(doc(staff('super_admin'), 'auditLogs/a2'), { action: 'fake' }));
  });

  it('counters are closed', async () => {
    await assertFails(getDoc(doc(staff('super_admin'), 'counters/orders_2612')));
  });
});

describe('storage', () => {
  const img = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
  const storage = (uid: string | null, role?: string) =>
    uid ? env.authenticatedContext(uid, role ? { role } : {}).storage() : env.unauthenticatedContext().storage();

  it('customer uploads images to their own request folder only', async () => {
    await assertSucceeds(uploadBytes(ref(storage('alice'), 'requests/alice/p1.jpg'), img, { contentType: 'image/jpeg' }));
    await assertFails(uploadBytes(ref(storage('alice'), 'requests/bob/p1.jpg'), img, { contentType: 'image/jpeg' }));
    await assertFails(uploadBytes(ref(storage(null), 'requests/alice/p2.jpg'), img, { contentType: 'image/jpeg' }));
  });

  it('rejects non-images, oversized files and overwrites', async () => {
    await assertFails(uploadBytes(ref(storage('alice'), 'requests/alice/x.html'), img, { contentType: 'text/html' }));
    const big = new Uint8Array(5 * 1024 * 1024 + 1);
    await assertFails(uploadBytes(ref(storage('alice'), 'requests/alice/big.jpg'), big, { contentType: 'image/jpeg' }));
    await assertFails(uploadBytes(ref(storage('alice'), 'requests/alice/p1.jpg'), img, { contentType: 'image/jpeg' }));
  });

  it('owner and staff read request photos; other customers cannot', async () => {
    await assertSucceeds(getBytes(ref(storage('alice'), 'requests/alice/p1.jpg')));
    await assertSucceeds(getBytes(ref(storage('staff', 'order_admin'), 'requests/alice/p1.jpg')));
    await assertFails(getBytes(ref(storage('bob'), 'requests/alice/p1.jpg')));
  });

  it('payment proofs accept PDF and are hidden from japan ops', async () => {
    await assertSucceeds(uploadBytes(ref(storage('alice'), 'payments/alice/proof.pdf'), img, { contentType: 'application/pdf' }));
    await assertSucceeds(getBytes(ref(storage('staff', 'finance'), 'payments/alice/proof.pdf')));
    await assertFails(getBytes(ref(storage('staff', 'japan_ops'), 'payments/alice/proof.pdf')));
  });
});

describe('firestore: quotations, payments, ledger', () => {
  it('quotations: owner and staff read; others and writes fail', async () => {
    await assertSucceeds(getDoc(doc(alice(), 'quotations/q1')));
    await assertSucceeds(getDocs(query(collection(alice(), 'quotations'), where('customerId', '==', 'alice'), where('orderId', '==', 'o1'))));
    await assertSucceeds(getDoc(doc(staff('japan_ops'), 'quotations/q1')));
    await assertFails(getDoc(doc(bob(), 'quotations/q1')));
    await assertFails(getDocs(query(collection(bob(), 'quotations'), where('orderId', '==', 'o1'))));
    await assertFails(updateDoc(doc(alice(), 'quotations/q1'), { status: 'accepted' }));
    await assertFails(setDoc(doc(alice(), 'quotations/q2'), { customerId: 'alice' }));
  });

  it('quotation internals and AI estimates are API-only, even for super admin', async () => {
    for (const ctx of [alice(), staff('super_admin'), staff('finance'), staff('order_admin')]) {
      await assertFails(getDoc(doc(ctx, 'quotationInternals/q1')));
      await assertFails(getDoc(doc(ctx, 'aiEstimates/a1')));
    }
  });

  it('payments: owner and payment roles read; japan ops, other customers and writes fail', async () => {
    await assertSucceeds(getDoc(doc(alice(), 'payments/p1')));
    await assertSucceeds(getDoc(doc(staff('finance'), 'payments/p1')));
    await assertSucceeds(getDoc(doc(staff('order_admin'), 'payments/p1')));
    await assertFails(getDoc(doc(staff('japan_ops'), 'payments/p1')));
    await assertFails(getDoc(doc(bob(), 'payments/p1')));
    await assertFails(updateDoc(doc(alice(), 'payments/p1'), { status: 'verified' }));
    await assertFails(updateDoc(doc(staff('finance'), 'payments/p1'), { status: 'verified' }));
  });

  it('ledger: finance and super admin read only; nobody writes', async () => {
    await assertSucceeds(getDoc(doc(staff('finance'), 'ledger/l1')));
    await assertSucceeds(getDoc(doc(staff('super_admin'), 'ledger/l1')));
    await assertFails(getDoc(doc(staff('order_admin'), 'ledger/l1')));
    await assertFails(getDoc(doc(alice(), 'ledger/l1')));
    await assertFails(setDoc(doc(staff('finance'), 'ledger/l2'), { amountIdr: 1 }));
    await assertFails(updateDoc(doc(staff('super_admin'), 'ledger/l1'), { amountIdr: 2 }));
  });
});

describe('firestore: phase 3 operations', () => {
  it('purchases: super admin, japan ops, finance only', async () => {
    for (const r of ['super_admin', 'japan_ops', 'finance']) await assertSucceeds(getDoc(doc(staff(r), 'purchases/pu1')));
    for (const ctx of [staff('order_admin'), staff('cargo_admin'), alice()]) await assertFails(getDoc(doc(ctx, 'purchases/pu1')));
  });
  it('shipment costs: super admin, cargo admin, finance only', async () => {
    for (const r of ['super_admin', 'cargo_admin', 'finance']) await assertSucceeds(getDoc(doc(staff(r), 'shipmentCosts/c1')));
    for (const ctx of [staff('order_admin'), staff('japan_ops'), alice()]) await assertFails(getDoc(doc(ctx, 'shipmentCosts/c1')));
  });
  it('shipments and warehouse receipts: staff only; nobody writes', async () => {
    await assertSucceeds(getDoc(doc(staff('japan_ops'), 'shipments/s1')));
    await assertSucceeds(getDoc(doc(staff('order_admin'), 'warehouseReceipts/w1')));
    await assertFails(getDoc(doc(alice(), 'shipments/s1')));
    await assertFails(getDoc(doc(alice(), 'warehouseReceipts/w1')));
    await assertFails(setDoc(doc(staff('cargo_admin'), 'shipments/s2'), { code: 'x' }));
  });
});

describe('storage: warehouse photos', () => {
  const img = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
  const st = (uid: string, role?: string) => env.authenticatedContext(uid, role ? { role } : {}).storage();
  it('warehouse staff upload; customers and finance cannot', async () => {
    await assertSucceeds(uploadBytes(ref(st('s', 'japan_ops'), 'warehouse/o1/a.jpg'), img, { contentType: 'image/jpeg' }));
    await assertSucceeds(uploadBytes(ref(st('s', 'cargo_admin'), 'warehouse-internal/o1/b.jpg'), img, { contentType: 'image/jpeg' }));
    await assertFails(uploadBytes(ref(st('alice'), 'warehouse/o1/c.jpg'), img, { contentType: 'image/jpeg' }));
    await assertFails(uploadBytes(ref(st('s', 'finance'), 'warehouse/o1/d.jpg'), img, { contentType: 'image/jpeg' }));
  });
  it('the order owner sees visible photos but not internal ones; other customers see nothing', async () => {
    await assertSucceeds(getBytes(ref(st('alice'), 'warehouse/o1/a.jpg')));
    await assertFails(getBytes(ref(st('bob'), 'warehouse/o1/a.jpg')));
    await assertFails(getBytes(ref(st('alice'), 'warehouse-internal/o1/b.jpg')));
    await assertSucceeds(getBytes(ref(st('s', 'order_admin'), 'warehouse-internal/o1/b.jpg')));
  });
  it('purchase receipts: japan ops uploads, order admin cannot read', async () => {
    await assertSucceeds(uploadBytes(ref(st('s', 'japan_ops'), 'receipts/o1/r.pdf'), img, { contentType: 'application/pdf' }));
    await assertSucceeds(getBytes(ref(st('s', 'finance'), 'receipts/o1/r.pdf')));
    await assertFails(getBytes(ref(st('s', 'order_admin'), 'receipts/o1/r.pdf')));
  });
});

describe('phase 4 finance', () => {
  const img = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
  const st = (uid: string, role?: string) => env.authenticatedContext(uid, role ? { role } : {}).storage();
  it('refunds: owner and finance read; other customers and writes fail', async () => {
    await assertSucceeds(getDoc(doc(alice(), 'refunds/r1')));
    await assertSucceeds(getDoc(doc(staff('finance'), 'refunds/r1')));
    await assertFails(getDoc(doc(bob(), 'refunds/r1')));
    await assertFails(getDoc(doc(staff('japan_ops'), 'refunds/r1')));
    await assertFails(setDoc(doc(staff('finance'), 'refunds/r2'), { amountIdr: 1 }));
  });
  it('expenses: finance and super admin only', async () => {
    await assertSucceeds(getDoc(doc(staff('finance'), 'expenses/e1')));
    await assertFails(getDoc(doc(staff('order_admin'), 'expenses/e1')));
    await assertFails(getDoc(doc(alice(), 'expenses/e1')));
  });
  it('refund proofs: finance uploads, owner reads, others cannot', async () => {
    await assertSucceeds(uploadBytes(ref(st('f', 'finance'), 'refunds/o1/t.pdf'), img, { contentType: 'application/pdf' }));
    await assertFails(uploadBytes(ref(st('s', 'order_admin'), 'refunds/o1/u.pdf'), img, { contentType: 'application/pdf' }));
    await assertSucceeds(getBytes(ref(st('alice'), 'refunds/o1/t.pdf')));
    await assertFails(getBytes(ref(st('bob'), 'refunds/o1/t.pdf')));
  });
  it('expense receipts: finance only', async () => {
    await assertSucceeds(uploadBytes(ref(st('f', 'finance'), 'expenses/2026/n.jpg'), img, { contentType: 'image/jpeg' }));
    await assertFails(getBytes(ref(st('s', 'order_admin'), 'expenses/2026/n.jpg')));
  });
});

describe('storefront', () => {
  const img = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
  const storage = (uid: string | null, role?: string) =>
    uid ? env.authenticatedContext(uid, role ? { role } : {}).storage() : env.unauthenticatedContext().storage();

  it('product documents (with JPY price and source link) are API-only, even for staff', async () => {
    await assertFails(getDoc(doc(anon(), 'products/pr1')));
    await assertFails(getDoc(doc(alice(), 'products/pr1')));
    await assertFails(getDoc(doc(staff('super_admin'), 'products/pr1')));
    await assertFails(getDoc(doc(staff('order_admin'), 'productImports/im1')));
    await assertFails(setDoc(doc(staff('super_admin'), 'products/pr2'), { name: 'x' }));
  });

  it('product photos: catalog staff upload, anyone reads, customers cannot upload', async () => {
    await assertSucceeds(uploadBytes(ref(storage('staff', 'order_admin'), 'products/pr1/a.jpg'), img, { contentType: 'image/jpeg' }));
    await assertFails(uploadBytes(ref(storage('alice'), 'products/pr1/b.jpg'), img, { contentType: 'image/jpeg' }));
    await assertFails(uploadBytes(ref(storage('staff', 'finance'), 'products/pr1/c.jpg'), img, { contentType: 'image/jpeg' }));
    await assertFails(uploadBytes(ref(storage('staff', 'order_admin'), 'products/pr1/a.jpg'), img, { contentType: 'image/jpeg' }));
    await assertSucceeds(getBytes(ref(storage(null), 'products/pr1/a.jpg')));
  });
});
