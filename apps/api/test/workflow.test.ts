import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '../src/firebase';
import { setWeightEstimator } from '../src/services/ai';
import { app, bearer, createUser, resetEmulators, seed, setPaymentMethods, type TestUser } from './helpers';

let customer: TestUser;
let other: TestUser;
let superAdmin: TestUser;
let orderAdmin: TestUser;
let finance: TestUser;
let japanOps: TestUser;

const order = {
  items: [{ url: 'https://jp.mercari.com/item/m999', name: 'Sepatu Onitsuka', quantity: 1, size: '27' }],
  customerNotes: '',
};

const quoteBody = {
  extras: [{ label: 'Ongkir domestik Jepang', amountJpy: 800 }],
  cargo: { estimatedWeightKg: 1.2, dimensions: null, source: 'manual', aiEstimateId: null },
  customerMessage: 'Harga sudah termasuk ongkir ke Indonesia',
};

async function newPricedOrder(priceJpy = 10_000): Promise<string> {
  const r = await request(app).post('/api/v1/orders').set(bearer(customer)).send(order).expect(201);
  const id = r.body.id as string;
  await request(app).post(`/api/v1/admin/orders/${id}/status`).set(bearer(orderAdmin)).send({ to: 'under_review' }).expect(200);
  const items = await db().collection('orders').doc(id).collection('items').get();
  await request(app).patch(`/api/v1/admin/orders/${id}/items/${items.docs[0]!.id}`).set(bearer(orderAdmin)).send({ priceJpy }).expect(200);
  return id;
}

const getOrder = async (id: string) => (await db().collection('orders').doc(id).get()).data()!;

beforeAll(async () => {
  await resetEmulators();
  await seed();
  await setPaymentMethods();
  [customer, other, superAdmin, orderAdmin, finance, japanOps] = await Promise.all([
    createUser('cust@example.com'),
    createUser('other@example.com'),
    createUser('owner2@example.com', 'super_admin'),
    createUser('orders2@example.com', 'order_admin'),
    createUser('finance2@example.com', 'finance'),
    createUser('japan2@example.com', 'japan_ops'),
  ]);
  for (const u of [customer, other]) {
    await request(app).put('/api/v1/me/profile').set(bearer(u)).send({ name: 'Pelanggan', whatsapp: '081234567890' }).expect(200);
  }
});

afterAll(() => setWeightEstimator(null));

describe('quotations', () => {
  let orderId = '';
  let quotationId = '';

  beforeAll(async () => {
    orderId = await newPricedOrder();
  });

  it('requires every product to have a JPY price', async () => {
    const r = await request(app).post('/api/v1/orders').set(bearer(customer)).send(order).expect(201);
    await request(app).post(`/api/v1/admin/orders/${r.body.id}/status`).set(bearer(orderAdmin)).send({ to: 'under_review' }).expect(200);
    const res = await request(app).post(`/api/v1/admin/orders/${r.body.id}/quotations`).set(bearer(orderAdmin)).send(quoteBody).expect(409);
    expect(res.body.error.message).toMatch(/harga JPY/);
  });

  it('preview shows internal margin only to roles allowed to see it', async () => {
    const r = await request(app).post(`/api/v1/admin/orders/${orderId}/quotations/preview`).set(bearer(orderAdmin)).send(quoteBody).expect(200);
    expect(r.body.customer.totals.totalIdr).toBe(1_967_600);
    expect(r.body.internal.cargoInternalCostIdr).toBeUndefined();
    const s = await request(app).post(`/api/v1/admin/orders/${orderId}/quotations/preview`).set(bearer(superAdmin)).send(quoteBody).expect(200);
    expect(s.body.internal.cargoInternalCostIdr).toBe(460_000);
  });

  it('japan ops and finance cannot create quotations; only super admin may adjust', async () => {
    await request(app).post(`/api/v1/admin/orders/${orderId}/quotations`).set(bearer(japanOps)).send(quoteBody).expect(403);
    await request(app).post(`/api/v1/admin/orders/${orderId}/quotations`).set(bearer(finance)).send(quoteBody).expect(403);
    await request(app)
      .post(`/api/v1/admin/orders/${orderId}/quotations`)
      .set(bearer(orderAdmin))
      .send({ ...quoteBody, adjustment: { amountIdr: -100_000, reason: 'Diskon pelanggan lama' } })
      .expect(403);
  });

  it('creates a quotation with a customer-safe doc and an internal snapshot', async () => {
    const r = await request(app).post(`/api/v1/admin/orders/${orderId}/quotations`).set(bearer(orderAdmin)).send(quoteBody).expect(201);
    quotationId = r.body.id;
    expect(r.body.totalIdr).toBe(1_967_600);

    const q = (await db().collection('quotations').doc(quotationId).get()).data()!;
    expect(q.status).toBe('sent');
    expect(q.customerId).toBe(customer.uid);
    expect(q.totals.totalIdr).toBe(1_967_600);
    expect(q.paymentMethods.map((m: { id: string }) => m.id)).toEqual(['bca']);
    const json = JSON.stringify(q);
    for (const secret of ['markup', 'internal', 'rate', 'margin', 'adjustment"']) expect(json.toLowerCase()).not.toContain(secret);

    const internal = (await db().collection('quotationInternals').doc(quotationId).get()).data()!;
    expect(internal.pricingVersion).toBe(1);
    expect(internal.pricingSnapshot.referenceRate).toBe(110);
    expect(internal.internal.cargoInternalCostIdr).toBe(460_000);

    const o = await getOrder(orderId);
    expect(o.status).toBe('quotation_sent');
    expect(o.currentQuotationId).toBe(quotationId);
    expect(o.dueNowIdr).toBe(1_967_600);
  });

  it('later settings changes do not alter a sent quotation', async () => {
    const cur = (await request(app).get('/api/v1/admin/settings/pricing').set(bearer(superAdmin)).expect(200)).body;
    await request(app)
      .put('/api/v1/admin/settings/pricing')
      .set(bearer(superAdmin))
      .send({ value: { ...cur.value, rateMode: 'manual', referenceRate: 120 }, reason: 'Kurs naik' })
      .expect(200);
    const q = (await db().collection('quotations').doc(quotationId).get()).data()!;
    expect(q.totals.totalIdr).toBe(1_967_600);
    const internal = await request(app).get(`/api/v1/admin/orders/${orderId}/quotations/${quotationId}/internal`).set(bearer(orderAdmin)).expect(200);
    expect(internal.body.pricingSnapshot.referenceRate).toBe(110);
    expect(internal.body.cargoSnapshot.internalCostPerKg).toBeUndefined();
    expect(internal.body.internal.cargoInternalCostIdr).toBeUndefined();
    await request(app)
      .put('/api/v1/admin/settings/pricing')
      .set(bearer(superAdmin))
      // Back to 110 by hand: in automatic mode the API keeps its own rate (covered in fxRate.test.ts)
      .send({ value: { ...cur.value, rateMode: 'manual' }, reason: 'Kembali' })
      .expect(200);
  });

  it('a revised quotation supersedes the previous one', async () => {
    const r = await request(app)
      .post(`/api/v1/admin/orders/${orderId}/quotations`)
      .set(bearer(superAdmin))
      .send({ ...quoteBody, adjustment: { amountIdr: -67_600, reason: 'Pembulatan untuk pelanggan' } })
      .expect(201);
    expect(r.body.version).toBe(2);
    expect(r.body.totalIdr).toBe(1_900_000);
    expect((await db().collection('quotations').doc(quotationId).get()).data()!.status).toBe('superseded');
    const q2 = (await db().collection('quotations').doc(r.body.id).get()).data()!;
    expect(q2.adjustmentIdr).toBe(-67_600);
    expect(JSON.stringify(q2)).not.toContain('Pembulatan');
    quotationId = r.body.id;
  });

  it('old or foreign quotations cannot be accepted', async () => {
    const all = await db().collection('quotations').where('orderId', '==', orderId).get();
    const old = all.docs.find((d) => d.data().status === 'superseded')!;
    await request(app).post(`/api/v1/orders/${orderId}/quotations/${old.id}/accept`).set(bearer(customer)).expect(409);
    await request(app).post(`/api/v1/orders/${orderId}/quotations/${quotationId}/accept`).set(bearer(other)).expect(404);
  });

  it('customer rejects; order goes back to review', async () => {
    await request(app).post(`/api/v1/orders/${orderId}/quotations/${quotationId}/reject`).set(bearer(customer)).send({ reason: 'Kemahalan' }).expect(200);
    expect((await getOrder(orderId)).status).toBe('under_review');
    const q = (await db().collection('quotations').doc(quotationId).get()).data()!;
    expect(q.status).toBe('rejected');
    expect(q.rejectReason).toBe('Kemahalan');
  });

  it('expired quotations cannot be accepted', async () => {
    const r = await request(app).post(`/api/v1/admin/orders/${orderId}/quotations`).set(bearer(orderAdmin)).send(quoteBody).expect(201);
    await db().collection('quotations').doc(r.body.id).update({ expiresAt: new Date(Date.now() - 1000) });
    const res = await request(app).post(`/api/v1/orders/${orderId}/quotations/${r.body.id}/accept`).set(bearer(customer)).expect(409);
    expect(res.body.error.message).toMatch(/kedaluwarsa/);
    expect((await db().collection('quotations').doc(r.body.id).get()).data()!.status).toBe('expired');
    expect((await getOrder(orderId)).status).toBe('under_review');
  });

  it('manually sending the order back to review cancels the open quotation', async () => {
    const r = await request(app).post(`/api/v1/admin/orders/${orderId}/quotations`).set(bearer(orderAdmin)).send(quoteBody).expect(201);
    await request(app).post(`/api/v1/admin/orders/${orderId}/status`).set(bearer(orderAdmin)).send({ to: 'under_review', note: 'Harga berubah' }).expect(200);
    expect((await db().collection('quotations').doc(r.body.id).get()).data()!.status).toBe('cancelled');
    await request(app).post(`/api/v1/orders/${orderId}/quotations/${r.body.id}/accept`).set(bearer(customer)).expect(409);
  });
});

describe('payments', () => {
  let orderId = '';
  let quotationId = '';
  let paymentId = '';
  const proof = () => `payments/${customer.uid}/bukti-1.jpg`;

  beforeAll(async () => {
    orderId = await newPricedOrder(2_000);
    const r = await request(app).post(`/api/v1/admin/orders/${orderId}/quotations`).set(bearer(orderAdmin)).send({}).expect(201);
    quotationId = r.body.id;
  });

  const submit = (body: Record<string, unknown>, who = customer) =>
    request(app)
      .post(`/api/v1/orders/${orderId}/payments`)
      .set(bearer(who))
      .send({ quotationId, methodId: 'bca', amountIdr: 100_000, paidAt: new Date().toISOString(), proofPath: proof(), ...body });

  it('cannot pay before accepting the quotation', async () => {
    await submit({}).expect(409);
  });

  it('accepting moves the order to awaiting payment', async () => {
    await request(app).post(`/api/v1/orders/${orderId}/quotations/${quotationId}/accept`).set(bearer(customer)).expect(200);
    expect((await getOrder(orderId)).status).toBe('awaiting_payment');
  });

  it('validates method, proof path and owner', async () => {
    await submit({ methodId: 'old' }).expect(400);
    await submit({ proofPath: `payments/${other.uid}/x.jpg` }).expect(400);
    await submit({ proofPath: 'https://evil.example/x.jpg' }).expect(400);
    await submit({ proofPath: `payments/${other.uid}/x.jpg` }, other).expect(404);
  });

  it('customer submits proof; payment waits for finance', async () => {
    const r = await submit({ amountIdr: 100_000 }).expect(201);
    paymentId = r.body.id;
    const p = (await db().collection('payments').doc(paymentId).get()).data()!;
    expect(p.status).toBe('submitted');
    expect((await getOrder(orderId)).status).toBe('payment_verification');
    await submit({}).expect(409); // one pending at a time
  });

  it('order admin can see but not verify payments; staff cannot bypass the workflow', async () => {
    const list = await request(app).get('/api/v1/admin/payments?status=submitted').set(bearer(orderAdmin)).expect(200);
    expect(list.body.payments.some((p: { id: string }) => p.id === paymentId)).toBe(true);
    await request(app).get('/api/v1/admin/payments').set(bearer(japanOps)).expect(403);
    await request(app).post(`/api/v1/admin/payments/${paymentId}/verify`).set(bearer(orderAdmin)).send({ receivedAmountIdr: 1 }).expect(403);
    await request(app).post(`/api/v1/admin/orders/${orderId}/status`).set(bearer(orderAdmin)).send({ to: 'cancelled' }).expect(409);
  });

  it('finance rejects a bad proof; customer can resubmit', async () => {
    await request(app).post(`/api/v1/admin/payments/${paymentId}/reject`).set(bearer(finance)).send({ reason: 'Bukti buram' }).expect(200);
    expect((await getOrder(orderId)).status).toBe('awaiting_payment');
    await request(app).post(`/api/v1/admin/payments/${paymentId}/verify`).set(bearer(finance)).send({ receivedAmountIdr: 100_000 }).expect(409);
    const r = await submit({ amountIdr: 100_000, proofPath: `payments/${customer.uid}/bukti-2.jpg` }).expect(201);
    paymentId = r.body.id;
  });

  it('a partial payment is recorded and the order waits for the rest', async () => {
    const r = await request(app).post(`/api/v1/admin/payments/${paymentId}/verify`).set(bearer(finance)).send({ receivedAmountIdr: 100_000 }).expect(200);
    expect(r.body.orderStatus).toBe('awaiting_payment');
    const o = await getOrder(orderId);
    expect(o.paidIdr).toBe(100_000);
    const ledger = await db().collection('ledger').where('orderId', '==', orderId).get();
    expect(ledger.size).toBe(1);
    expect(ledger.docs[0]!.data()).toMatchObject({ type: 'customer_payment', amountIdr: 100_000, paymentId });
  });

  it('cannot cancel an order that has received money', async () => {
    const r = await request(app).post(`/api/v1/admin/orders/${orderId}/status`).set(bearer(orderAdmin)).send({ to: 'cancelled' }).expect(409);
    expect(r.body.error.message).toMatch(/refund/);
  });

  it('paying the remainder confirms the order', async () => {
    const o = await getOrder(orderId);
    const rest = o.dueNowIdr - o.paidIdr;
    const s = await submit({ amountIdr: rest, proofPath: `payments/${customer.uid}/bukti-3.jpg` }).expect(201);
    const r = await request(app).post(`/api/v1/admin/payments/${s.body.id}/verify`).set(bearer(finance)).send({ receivedAmountIdr: rest, note: 'Masuk BCA' }).expect(200);
    expect(r.body.orderStatus).toBe('payment_confirmed');
    const after = await getOrder(orderId);
    expect(after.paidIdr).toBe(after.dueNowIdr);
    const audits = await db().collection('auditLogs').where('action', '==', 'payment.verify').get();
    expect(audits.size).toBe(2);
    await request(app).post(`/api/v1/admin/payments/${s.body.id}/verify`).set(bearer(finance)).send({ receivedAmountIdr: rest }).expect(409);
  });
});

describe('AI weight estimate', () => {
  it('returns 503 when no API key is configured', async () => {
    const id = await newPricedOrder();
    const prev = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    const r = await request(app).post('/api/v1/admin/ai/estimate-weight').set(bearer(orderAdmin)).send({ orderId: id }).expect(503);
    expect(r.body.error.code).toBe('ai_unavailable');
    if (prev) process.env.ANTHROPIC_API_KEY = prev;
  });

  it('stores the estimate and clamps silly numbers; only text is sent', async () => {
    const id = await newPricedOrder();
    let seen: unknown = null;
    setWeightEstimator(async (items) => {
      seen = items;
      return {
        model: 'fake-model',
        usage: null,
        estimate: {
          items: [{ position: 0, unitWeightKg: 1.05, confidence: 'medium', reasoning: 'Sepatu dengan dus' }],
          package: { totalWeightKg: 1.2, lengthCm: 35.4, widthCm: 0, heightCm: 9999 },
          notes: 'Perkiraan',
        },
      };
    });
    const r = await request(app).post('/api/v1/admin/ai/estimate-weight').set(bearer(orderAdmin)).send({ orderId: id }).expect(200);
    expect(r.body.package).toEqual({ totalWeightKg: 1.2, lengthCm: 35, widthCm: 1, heightCm: 500 });
    expect((seen as { url: string }[])[0]!.url).toBe('https://jp.mercari.com/item/m999');
    const stored = (await db().collection('aiEstimates').doc(r.body.id).get()).data()!;
    expect(stored.orderId).toBe(id);
    expect(stored.createdBy).toBe(orderAdmin.uid);
    await request(app).post('/api/v1/admin/ai/estimate-weight').set(bearer(japanOps)).send({ orderId: id }).expect(403);
    await request(app).post('/api/v1/admin/ai/estimate-weight').set(bearer(customer)).send({ orderId: id }).expect(403);
  });

  it('AI failures become a friendly 502', async () => {
    const id = await newPricedOrder();
    setWeightEstimator(async () => {
      throw new Error('network down');
    });
    const r = await request(app).post('/api/v1/admin/ai/estimate-weight').set(bearer(orderAdmin)).send({ orderId: id }).expect(502);
    expect(r.body.error.code).toBe('ai_failed');
  });
});
