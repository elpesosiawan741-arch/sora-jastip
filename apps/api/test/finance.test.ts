import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../src/firebase';
import { app, bearer, createUser, resetEmulators, seed, setPaymentMethods, type TestUser } from './helpers';

let customer: TestUser;
let superAdmin: TestUser;
let orderAdmin: TestUser;
let finance: TestUser;
let orderId = '';
let paid = 0;

const getOrder = async (id = orderId) => (await db().collection('orders').doc(id).get()).data()!;
const from = new Date(Date.now() - 86_400_000).toISOString();
const to = new Date(Date.now() + 86_400_000).toISOString();
const q = `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
const refund = (amountIdr: number, who = finance) =>
  request(app)
    .post(`/api/v1/admin/orders/${orderId}/refunds`)
    .set(bearer(who))
    .send({ amountIdr, reason: 'Stok habis', paidAt: new Date().toISOString(), bankName: 'BCA', accountName: 'Rina', accountNumber: '123' });

beforeAll(async () => {
  await resetEmulators();
  await seed();
  await setPaymentMethods();
  [customer, superAdmin, orderAdmin, finance] = await Promise.all([
    createUser('fin-cust@example.com'),
    createUser('fin-owner@example.com', 'super_admin'),
    createUser('fin-orders@example.com', 'order_admin'),
    createUser('fin-finance@example.com', 'finance'),
  ]);
  await request(app).put('/api/v1/me/profile').set(bearer(customer)).send({ name: 'Rina', whatsapp: '081234567890' }).expect(200);
  const r = await request(app).post('/api/v1/orders').set(bearer(customer)).send({ items: [{ url: 'https://jp.mercari.com/item/m1', name: 'Jaket', quantity: 1 }] }).expect(201);
  orderId = r.body.id;
  await request(app).post(`/api/v1/admin/orders/${orderId}/status`).set(bearer(orderAdmin)).send({ to: 'under_review' }).expect(200);
  const items = await db().collection('orders').doc(orderId).collection('items').get();
  await request(app).patch(`/api/v1/admin/orders/${orderId}/items/${items.docs[0]!.id}`).set(bearer(orderAdmin)).send({ priceJpy: 5000 }).expect(200);
  const quote = await request(app).post(`/api/v1/admin/orders/${orderId}/quotations`).set(bearer(orderAdmin)).send({}).expect(201);
  await request(app).post(`/api/v1/orders/${orderId}/quotations/${quote.body.id}/accept`).set(bearer(customer)).expect(200);
  paid = (await getOrder()).dueNowIdr;
  const pay = await request(app)
    .post(`/api/v1/orders/${orderId}/payments`)
    .set(bearer(customer))
    .send({ quotationId: quote.body.id, methodId: 'bca', amountIdr: paid, paidAt: new Date().toISOString(), proofPath: `payments/${customer.uid}/p.jpg` })
    .expect(201);
  await request(app).post(`/api/v1/admin/payments/${pay.body.id}/verify`).set(bearer(finance)).send({ receivedAmountIdr: paid }).expect(200);
});

describe('refunds', () => {
  it('only finance and super admin pay refunds, never more than received', async () => {
    await refund(1000, orderAdmin).expect(403);
    const r = await refund(paid + 1).expect(409);
    expect(r.body.error.message).toMatch(/Maksimal/);
  });

  it('a partial refund is booked, shown to the customer, and blocks cancelling until fully refunded', async () => {
    const r = await refund(100_000).expect(201);
    expect(r.body.remainingRefundableIdr).toBe(paid - 100_000);
    const o = await getOrder();
    expect(o.refundedIdr).toBe(100_000);
    const led = await db().collection('ledger').where('refundId', '==', r.body.id).get();
    expect(led.docs[0]!.data()).toMatchObject({ type: 'refund', direction: 'out', amountIdr: 100_000 });
    const ev = await db().collection('orders').doc(orderId).collection('events').where('type', '==', 'refund_paid').get();
    expect(ev.docs[0]!.data().visibleToCustomer).toBe(true);
    await request(app).post(`/api/v1/admin/orders/${orderId}/status`).set(bearer(orderAdmin)).send({ to: 'refund_processing', note: 'Batal' }).expect(200);
    await request(app).post(`/api/v1/admin/orders/${orderId}/status`).set(bearer(orderAdmin)).send({ to: 'cancelled', note: 'Batal' }).expect(409);
    await refund(paid - 100_000, superAdmin).expect(201);
    await request(app).post(`/api/v1/admin/orders/${orderId}/status`).set(bearer(orderAdmin)).send({ to: 'cancelled', note: 'Batal' }).expect(200);
    await refund(1).expect(409);
  });

  it('order finance shows the net result', async () => {
    const r = await request(app).get(`/api/v1/admin/orders/${orderId}/finance`).set(bearer(finance)).expect(200);
    expect(r.body.summary).toMatchObject({ customerPaymentsIdr: paid, refundsIdr: paid, netRevenueIdr: 0 });
    expect(r.body.refunds).toHaveLength(2);
    await request(app).get(`/api/v1/admin/orders/${orderId}/finance`).set(bearer(orderAdmin)).expect(403);
  });
});

describe('operating expenses', () => {
  let expenseId = '';
  const body = { date: new Date().toISOString(), categoryId: 'ads', amountIdr: 750_000, description: 'Iklan Instagram' };

  it('validates the category and permission', async () => {
    await request(app).post('/api/v1/admin/expenses').set(bearer(finance)).send({ ...body, categoryId: 'nope' }).expect(400);
    await request(app).post('/api/v1/admin/expenses').set(bearer(orderAdmin)).send(body).expect(403);
  });

  it('records an expense in the ledger; voiding adds a reversal, never deletes', async () => {
    const r = await request(app).post('/api/v1/admin/expenses').set(bearer(finance)).send(body).expect(201);
    expenseId = r.body.id;
    await request(app).post('/api/v1/admin/expenses').set(bearer(finance)).send({ ...body, categoryId: 'software', amountIdr: 200_000, description: 'Langganan' }).expect(201);
    await request(app).post(`/api/v1/admin/expenses/${expenseId}/void`).set(bearer(finance)).send({ reason: 'Salah input jumlah' }).expect(200);
    await request(app).post(`/api/v1/admin/expenses/${expenseId}/void`).set(bearer(finance)).send({ reason: 'Salah input jumlah' }).expect(409);
    const led = await db().collection('ledger').where('expenseId', '==', expenseId).get();
    expect(led.docs.map((d) => d.data().type).sort()).toEqual(['expense', 'expense_reversal']);
    const list = await request(app).get(`/api/v1/admin/expenses?${q}`).set(bearer(finance)).expect(200);
    expect(list.body.expenses).toHaveLength(2);
  });
});

describe('reports', () => {
  beforeAll(async () => {
    // A delivered order with its money and costs (written directly: the full flow is covered in operations.test).
    const ref = db().collection('orders').doc('deliveredOrder');
    await ref.set({ orderNo: 'SJ-TEST-0001', customerId: customer.uid, customerName: 'Rina', status: 'delivered', deliveredAt: new Date() });
    const add = (type: string, direction: string, amountIdr: number) =>
      db().collection('ledger').add({ type, direction, amountIdr, orderId: 'deliveredOrder', orderNo: 'SJ-TEST-0001', createdAt: new Date() });
    await Promise.all([add('customer_payment', 'in', 2_000_000), add('purchase_cost', 'out', 1_200_000), add('cargo_cost', 'out', 400_000)]);
  });

  it('profit counts delivered orders; expenses net of reversals; reversals reduce cash out', async () => {
    const r = await request(app).get(`/api/v1/admin/reports/summary?${q}`).set(bearer(finance)).expect(200);
    expect(r.body.profit).toMatchObject({ ordersDelivered: 1, revenueIdr: 2_000_000, directCostIdr: 1_600_000, contributionIdr: 400_000, operatingExpensesIdr: 200_000, operatingProfitIdr: 200_000 });
    expect(r.body.expensesByCategory).toEqual(expect.arrayContaining([{ id: 'software', label: 'Software & langganan', amountIdr: 200_000 }]));
    // The voided 750k expense nets out of cash out; it is not cash in.
    expect(r.body.cash.inIdr).toBe(paid + 2_000_000);
    expect(r.body.balances.customerAdvancesIdr).toBe(0);
    await request(app).get(`/api/v1/admin/reports/summary?${q}`).set(bearer(orderAdmin)).expect(403);
    await request(app).get(`/api/v1/admin/reports/summary?from=x&to=y`).set(bearer(finance)).expect(400);
  });

  it('exports CSV files', async () => {
    const r = await request(app).get(`/api/v1/admin/ledger.csv?${q}`).set(bearer(finance)).expect(200);
    expect(r.headers['content-type']).toMatch(/text\/csv/);
    expect(r.text).toContain('Waktu,Jenis,Arah');
    expect(r.text).toContain('purchase_cost');
    const o = await request(app).get(`/api/v1/admin/reports/orders.csv?${q}`).set(bearer(finance)).expect(200);
    expect(o.text).toContain('SJ-TEST-0001');
    const rec = await request(app).get(`/api/v1/admin/reports/reconciliation?${q}`).set(bearer(finance)).expect(200);
    expect(rec.body.rows).toHaveLength(1);
    expect(rec.body.rows[0]).toMatchObject({ reportedIdr: paid, receivedIdr: paid, differenceIdr: 0 });
  });
});
