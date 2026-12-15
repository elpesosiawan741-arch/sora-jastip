import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../src/firebase';
import { app, bearer, createUser, resetEmulators, seed, setPaymentMethods, type TestUser } from './helpers';

let customer: TestUser;
let superAdmin: TestUser;
let orderAdmin: TestUser;
let japanOps: TestUser;
let cargoAdmin: TestUser;
let finance: TestUser;
let orderId = '';
let items: string[] = [];
let shipmentId = '';

const getOrder = async () => (await db().collection('orders').doc(orderId).get()).data()!;
const getItem = async (i: number) => (await db().collection('orders').doc(orderId).collection('items').doc(items[i]!).get()).data()!;
const ledger = async (type: string) => (await db().collection('ledger').where('orderId', '==', orderId).get()).docs.map((d) => d.data()).filter((d) => d.type === type);
const status = (to: string, who = orderAdmin) => request(app).post(`/api/v1/admin/orders/${orderId}/status`).set(bearer(who)).send({ to });
const purchase = { purchasedAt: new Date().toISOString(), unitPriceJpy: 10_000, quantity: 1, domesticShippingJpy: 600, taxJpy: 0, rate: 108.5, store: 'Mercari' };

beforeAll(async () => {
  await resetEmulators();
  await seed();
  await setPaymentMethods();
  [customer, superAdmin, orderAdmin, japanOps, cargoAdmin, finance] = await Promise.all([
    createUser('ops-cust@example.com'),
    createUser('ops-owner@example.com', 'super_admin'),
    createUser('ops-orders@example.com', 'order_admin'),
    createUser('ops-japan@example.com', 'japan_ops'),
    createUser('ops-cargo@example.com', 'cargo_admin'),
    createUser('ops-finance@example.com', 'finance'),
  ]);
  await request(app).put('/api/v1/me/profile').set(bearer(customer)).send({ name: 'Rina', whatsapp: '081234567890' }).expect(200);
  const r = await request(app)
    .post('/api/v1/orders')
    .set(bearer(customer))
    .send({ items: [{ url: 'https://jp.mercari.com/item/m1', name: 'Jaket', quantity: 1 }, { url: 'https://jp.mercari.com/item/m2', name: 'Topi', quantity: 1 }] })
    .expect(201);
  orderId = r.body.id;
  await status('under_review').expect(200);
  const snap = await db().collection('orders').doc(orderId).collection('items').orderBy('position').get();
  items = snap.docs.map((d) => d.id);
  for (const [i, price] of [[0, 10_000], [1, 3_000]] as const) {
    await request(app).patch(`/api/v1/admin/orders/${orderId}/items/${items[i]}`).set(bearer(orderAdmin)).send({ priceJpy: price }).expect(200);
  }
  const q = await request(app)
    .post(`/api/v1/admin/orders/${orderId}/quotations`)
    .set(bearer(orderAdmin))
    .send({ cargo: { estimatedWeightKg: 1.2, dimensions: null, source: 'manual', aiEstimateId: null } })
    .expect(201);
  await request(app).post(`/api/v1/orders/${orderId}/quotations/${q.body.id}/accept`).set(bearer(customer)).expect(200);
  const o = await getOrder();
  const pay = await request(app)
    .post(`/api/v1/orders/${orderId}/payments`)
    .set(bearer(customer))
    .send({ quotationId: q.body.id, methodId: 'bca', amountIdr: o.dueNowIdr, paidAt: new Date().toISOString(), proofPath: `payments/${customer.uid}/p.jpg` })
    .expect(201);
  await request(app).post(`/api/v1/admin/payments/${pay.body.id}/verify`).set(bearer(finance)).send({ receivedAmountIdr: o.dueNowIdr }).expect(200);
  expect((await getOrder()).status).toBe('payment_confirmed');
});

describe('purchasing', () => {
  it('only japan ops (and super admin) record purchases', async () => {
    await request(app).post(`/api/v1/admin/orders/${orderId}/items/${items[0]}/purchase`).set(bearer(orderAdmin)).send(purchase).expect(403);
    await request(app).get(`/api/v1/admin/orders/${orderId}/purchases`).set(bearer(orderAdmin)).expect(403);
  });

  it('records a purchase, books the cost in the ledger and moves the order to purchasing', async () => {
    const r = await request(app).post(`/api/v1/admin/orders/${orderId}/items/${items[0]}/purchase`).set(bearer(japanOps)).send(purchase).expect(201);
    expect(r.body.costIdr).toBe(Math.ceil(10_600 * 108.5));
    expect(r.body.orderStatus).toBe('purchasing');
    expect((await getItem(0)).productStatus).toBe('purchased');
    const costs = await ledger('purchase_cost');
    expect(costs).toHaveLength(1);
    expect(costs[0]).toMatchObject({ direction: 'out', amountJpy: 10_600, rate: 108.5 });
    const item = await getItem(0);
    expect(JSON.stringify(item)).not.toContain('108.5');
    await request(app).post(`/api/v1/admin/orders/${orderId}/items/${items[0]}/purchase`).set(bearer(japanOps)).send(purchase).expect(409);
  });

  it('manual "purchased" is blocked while an item is still unbought', async () => {
    const r = await status('purchased').expect(409);
    expect(r.body.error.message).toMatch(/belum dicatat/);
  });

  it('out of stock cancels the item, credits its price and completes purchasing', async () => {
    await request(app).post(`/api/v1/admin/orders/${orderId}/items/${items[1]}/out-of-stock`).set(bearer(japanOps)).send({ note: 'Sold out' }).expect(200);
    const q = (await db().collection('quotations').doc((await getOrder()).currentQuotationId).get()).data()!;
    const o = await getOrder();
    expect(o.creditIdr).toBe(q.lines[1].lineTotalIdr);
    expect(o.status).toBe('purchased');
    expect((await getItem(1)).productStatus).toBe('cancelled');
  });
});

describe('warehouse and inspection', () => {
  it('blocks the manual move to the warehouse before items arrive', async () => {
    await status('arrived_jp_warehouse').expect(409);
  });

  it('receives an item with visible and internal photos', async () => {
    await request(app)
      .post(`/api/v1/admin/orders/${orderId}/items/${items[0]}/receive`)
      .set(bearer(japanOps))
      .send({ photoPaths: ['warehouse/abcdef/x.jpg'] })
      .expect(400);
    await request(app)
      .post(`/api/v1/admin/orders/${orderId}/items/${items[0]}/receive`)
      .set(bearer(japanOps))
      .send({ photoPaths: [`warehouse/${orderId}/a.jpg`, `warehouse-internal/${orderId}/b.jpg`] })
      .expect(200);
    const item = await getItem(0);
    expect(item.productStatus).toBe('received');
    expect(item.photoPaths).toEqual([`warehouse/${orderId}/a.jpg`]);
    expect((await getOrder()).status).toBe('arrived_jp_warehouse');
  });

  it('cannot weigh before inspection', async () => {
    await request(app).post(`/api/v1/admin/orders/${orderId}/weigh`).set(bearer(cargoAdmin)).send({ weightKg: 2 }).expect(409);
  });

  it('an issue is visible to the customer and resolved with their choice', async () => {
    await request(app).post(`/api/v1/admin/orders/${orderId}/items/${items[0]}/inspect`).set(bearer(japanOps)).send({ result: 'issue', note: '' }).expect(400);
    await request(app).post(`/api/v1/admin/orders/${orderId}/items/${items[0]}/inspect`).set(bearer(japanOps)).send({ result: 'issue', note: 'Ada noda kecil di lengan' }).expect(200);
    expect((await getItem(0)).productStatus).toBe('issue_found');
    expect((await getOrder()).status).toBe('inspection');
    const ev = await db().collection('orders').doc(orderId).collection('events').where('type', '==', 'item_issue').get();
    expect(ev.docs[0]!.data().visibleToCustomer).toBe(true);
    await request(app).post(`/api/v1/admin/orders/${orderId}/items/${items[0]}/resolve-issue`).set(bearer(japanOps)).send({ decision: 'ship_as_is' }).expect(403);
    await request(app).post(`/api/v1/admin/orders/${orderId}/items/${items[0]}/resolve-issue`).set(bearer(orderAdmin)).send({ decision: 'ship_as_is', note: 'Pelanggan OK via WA' }).expect(200);
    expect((await getItem(0)).productStatus).toBe('ready_for_consolidation');
  });

  it('ready for shipping needs the order weighed', async () => {
    const r = await status('ready_for_shipping').expect(409);
    expect(r.body.error.message).toMatch(/ditimbang/);
  });
});

describe('weighing and the cargo difference', () => {
  it('heavier than quoted beyond 5%: the customer must approve and pay the full difference', async () => {
    const r = await request(app).post(`/api/v1/admin/orders/${orderId}/weigh`).set(bearer(cargoAdmin)).send({ weightKg: 3.4 }).expect(200);
    expect(r.body).toMatchObject({ chargeableKg: 4, amountIdr: 1_180_000, quotedIdr: 590_000, outcome: 'extra_charge' });
    const o = await getOrder();
    expect(o.extraCharge).toMatchObject({ amountIdr: 590_000, status: 'pending_approval' });
    await status('ready_for_shipping').expect(409);
  });

  it('weight accuracy report compares the quoted weight with the weighed one', async () => {
    await request(app).get('/api/v1/admin/reports/weight-accuracy').set(bearer(cargoAdmin)).expect(403);
    const r = await request(app).get('/api/v1/admin/reports/weight-accuracy').set(bearer(finance)).expect(200);
    const row = r.body.rows.find((x: { orderId: string }) => x.orderId === orderId);
    expect(row).toMatchObject({ quotedChargeableKg: 2, actualChargeableKg: 4, differenceKg: 2, differencePercent: 100, flag: 'over_break_even', extraChargeIdr: 590_000 });
    expect(r.body.summary).toMatchObject({ orders: 1, overBreakEven: 1 });
    const from = encodeURIComponent(new Date(Date.now() + 3_600_000).toISOString());
    const to = encodeURIComponent(new Date(Date.now() + 7_200_000).toISOString());
    const later = await request(app).get(`/api/v1/admin/reports/weight-accuracy?from=${from}&to=${to}`).set(bearer(finance)).expect(200);
    expect(later.body.rows).toHaveLength(0);
    const csv = await request(app).get('/api/v1/admin/reports/weight-accuracy.csv').set(bearer(superAdmin)).expect(200);
    expect(csv.text).toContain('Prediksi AI asli (kg)');
    expect(csv.text).toContain('Lebih berat > titik impas');
  });

  it('re-weighing within tolerance clears the pending charge', async () => {
    const r = await request(app).post(`/api/v1/admin/orders/${orderId}/weigh`).set(bearer(cargoAdmin)).send({ weightKg: 1.9 }).expect(200);
    expect(r.body.outcome).toBe('within_tolerance');
    expect((await getOrder()).extraCharge).toBeNull();
    await request(app).post(`/api/v1/admin/orders/${orderId}/weigh`).set(bearer(cargoAdmin)).send({ weightKg: 3.4 }).expect(200);
  });

  it('customer accepts and pays; finance verifies; order can ship', async () => {
    await request(app).post(`/api/v1/orders/${orderId}/extra-charge/accept`).set(bearer(customer)).expect(200);
    const o = await getOrder();
    expect(o.extraCharge.status).toBe('awaiting_payment');
    const pay = await request(app)
      .post(`/api/v1/orders/${orderId}/payments`)
      .set(bearer(customer))
      .send({ purpose: 'extra_charge', quotationId: o.currentQuotationId, methodId: 'bca', amountIdr: 590_000, paidAt: new Date().toISOString(), proofPath: `payments/${customer.uid}/x.jpg` })
      .expect(201);
    expect((await getOrder()).status).toBe('inspection');
    await request(app).post(`/api/v1/admin/orders/${orderId}/weigh`).set(bearer(cargoAdmin)).send({ weightKg: 1 }).expect(409);
    await request(app).post(`/api/v1/admin/payments/${pay.body.id}/verify`).set(bearer(finance)).send({ receivedAmountIdr: 590_000 }).expect(200);
    const after = await getOrder();
    expect(after.extraCharge).toMatchObject({ status: 'paid', paidIdr: 590_000 });
    const pays = (await ledger('customer_payment')).filter((l) => l.purpose === 'extra_charge');
    expect(pays).toHaveLength(1);
    await status('ready_for_shipping').expect(200);
  });
});

describe('shipment batches', () => {
  it('cargo admin creates a batch; japan ops cannot', async () => {
    await request(app).post('/api/v1/admin/shipments').set(bearer(japanOps)).send({}).expect(403);
    const r = await request(app).post('/api/v1/admin/shipments').set(bearer(cargoAdmin)).send({ partnerRef: 'AWB-1' }).expect(201);
    expect(r.body.code).toMatch(/^SB-\d{4}-01$/);
    shipmentId = r.body.id;
  });

  it('adds ready orders only, once', async () => {
    await request(app).post(`/api/v1/admin/shipments/${shipmentId}/orders`).set(bearer(cargoAdmin)).send({ orderId }).expect(200);
    await request(app).post(`/api/v1/admin/shipments/${shipmentId}/orders`).set(bearer(cargoAdmin)).send({ orderId }).expect(409);
    expect((await getOrder()).shipmentCode).toMatch(/^SB-/);
  });

  it('departure and arrival move every order; manual moves are blocked', async () => {
    await status('in_transit_id', cargoAdmin).expect(409);
    await request(app).post(`/api/v1/admin/shipments/${shipmentId}/status`).set(bearer(cargoAdmin)).send({ to: 'arrived_id' }).expect(409);
    await request(app).post(`/api/v1/admin/shipments/${shipmentId}/status`).set(bearer(cargoAdmin)).send({ to: 'departed' }).expect(200);
    expect((await getOrder()).status).toBe('in_transit_id');
    await request(app).delete(`/api/v1/admin/shipments/${shipmentId}/orders/${orderId}`).set(bearer(cargoAdmin)).expect(409);
    await request(app).post(`/api/v1/admin/shipments/${shipmentId}/status`).set(bearer(cargoAdmin)).send({ to: 'arrived_id' }).expect(200);
    await request(app).post(`/api/v1/admin/shipments/${shipmentId}/status`).set(bearer(cargoAdmin)).send({ to: 'customs_cleared' }).expect(200);
    expect((await getOrder()).status).toBe('arrived_id');
  });

  it('actual cargo cost is allocated to orders and booked; order admin cannot see or add costs', async () => {
    await request(app).post(`/api/v1/admin/shipments/${shipmentId}/costs`).set(bearer(orderAdmin)).send({ amountIdr: 1 }).expect(403);
    await request(app).get(`/api/v1/admin/shipments/${shipmentId}/costs`).set(bearer(orderAdmin)).expect(403);
    const r = await request(app).post(`/api/v1/admin/shipments/${shipmentId}/costs`).set(bearer(cargoAdmin)).send({ amountIdr: 920_000, invoiceRef: 'INV-7' }).expect(201);
    expect(r.body.allocations).toEqual([expect.objectContaining({ orderId, amountIdr: 920_000 })]);
    expect(await ledger('cargo_cost')).toHaveLength(1);
  });

  it('local courier sets ready for delivery with a visible tracking number', async () => {
    await request(app).post(`/api/v1/admin/orders/${orderId}/courier`).set(bearer(orderAdmin)).send({ courier: 'JNE', trackingNo: 'JN123' }).expect(200);
    const o = await getOrder();
    expect(o.status).toBe('ready_for_delivery');
    expect(o.courier).toMatchObject({ courier: 'JNE', trackingNo: 'JN123' });
    await status('delivered').expect(200);
  });
});
