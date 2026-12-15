import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../src/firebase';
import { app, bearer, createUser, resetEmulators, seed, setPaymentMethods, type TestUser } from './helpers';

let customer: TestUser;
let superAdmin: TestUser;
let orderAdmin: TestUser;
let cargoAdmin: TestUser;

// Tas 0.6 kg in a 35 × 25 × 15 cm store box (2.625 kg volumetric). Test settings: whole-kg steps, 1 kg minimum.
const quoteBody = {
  extras: [],
  cargo: { estimatedWeightKg: 0.6, dimensions: { lengthCm: 35, widthCm: 25, heightCm: 15 }, source: 'manual', aiEstimateId: null },
  customerMessage: '',
};

async function newPricedOrder(): Promise<string> {
  const r = await request(app)
    .post('/api/v1/orders')
    .set(bearer(customer))
    .send({ items: [{ url: 'https://jp.mercari.com/item/m1', name: 'Tas', quantity: 1 }], customerNotes: '' })
    .expect(201);
  const id = r.body.id as string;
  await request(app).post(`/api/v1/admin/orders/${id}/status`).set(bearer(orderAdmin)).send({ to: 'under_review' }).expect(200);
  const items = await db().collection('orders').doc(id).collection('items').get();
  await request(app).patch(`/api/v1/admin/orders/${id}/items/${items.docs[0]!.id}`).set(bearer(orderAdmin)).send({ priceJpy: 10_000 }).expect(200);
  return id;
}

async function setCargo(patch: Record<string, unknown>) {
  const cur = (await request(app).get('/api/v1/admin/settings/cargo').set(bearer(superAdmin)).expect(200)).body;
  await request(app).put('/api/v1/admin/settings/cargo').set(bearer(superAdmin)).send({ value: { ...cur.value, ...patch }, reason: 'tes Hemat' }).expect(200);
}

const getOrder = async (id: string) => (await db().collection('orders').doc(id).get()).data()!;

beforeAll(async () => {
  await resetEmulators();
  await seed();
  await setPaymentMethods();
  [customer, superAdmin, orderAdmin, cargoAdmin] = await Promise.all([
    createUser('hemat-cust@example.com'),
    createUser('hemat-owner@example.com', 'super_admin'),
    createUser('hemat-orders@example.com', 'order_admin'),
    createUser('hemat-cargo@example.com', 'cargo_admin'),
  ]);
  await request(app).put('/api/v1/me/profile').set(bearer(customer)).send({ name: 'Pelanggan', whatsapp: '081234567890' }).expect(200);
});

describe('Hemat vs Langsung on custom quotations', () => {
  it('Hemat off: only Langsung is offered, and accepting Hemat is refused', async () => {
    const id = await newPricedOrder();
    const q = await request(app).post(`/api/v1/admin/orders/${id}/quotations`).set(bearer(orderAdmin)).send(quoteBody).expect(201);
    const doc = (await db().collection('quotations').doc(q.body.id).get()).data()!;
    expect(doc.hematOption).toBeNull();
    expect(doc.cargo).toMatchObject({ mode: 'langsung', chargeableKg: 3, amountIdr: 885_000 });
    await request(app).post(`/api/v1/orders/${id}/quotations/${q.body.id}/accept`).set(bearer(customer)).send({ shippingMode: 'hemat' }).expect(409);
  });

  let orderId = '';
  let quotationId = '';
  let langsungTotal = 0;

  it('Hemat on: the quotation carries both prices; the admin can switch Hemat off per order', async () => {
    await setCargo({ hematEnabled: true, repackFeeIdr: 10_000 });
    orderId = await newPricedOrder();
    const off = await request(app)
      .post(`/api/v1/admin/orders/${orderId}/quotations/preview`)
      .set(bearer(orderAdmin))
      .send({ ...quoteBody, cargo: { ...quoteBody.cargo, allowHemat: false } })
      .expect(200);
    expect(off.body.customer.hematOption).toBeNull();

    const r = await request(app).post(`/api/v1/admin/orders/${orderId}/quotations`).set(bearer(orderAdmin)).send(quoteBody).expect(201);
    quotationId = r.body.id;
    const q = (await db().collection('quotations').doc(quotationId).get()).data()!;
    langsungTotal = q.totals.totalIdr;
    expect(q.cargo).toMatchObject({ mode: 'langsung', chargeableKg: 3, amountIdr: 885_000, etaText: 'sekitar 2 minggu' });
    // 0.6 kg + packing allowance 0.1 kg = 0.7 kg → 1 kg with whole-kg steps; box size ignored
    expect(q.hematOption.cargo).toMatchObject({ mode: 'hemat', quotedWeightKg: 0.7, chargeableKg: 1, amountIdr: 295_000, repackFeeIdr: 10_000, etaText: '4–6 minggu' });
    expect(q.hematOption.totals.totalIdr).toBe(langsungTotal - 885_000 + 295_000 + 10_000);
    expect(JSON.stringify(q).toLowerCase()).not.toContain('internal');
    expect((await getOrder(orderId)).dueNowIdr).toBe(langsungTotal);
  });

  it('accepting Hemat swaps in the Hemat figures for payment and internal records', async () => {
    await request(app).post(`/api/v1/orders/${orderId}/quotations/${quotationId}/accept`).set(bearer(customer)).send({ shippingMode: 'hemat' }).expect(200);
    const q = (await db().collection('quotations').doc(quotationId).get()).data()!;
    expect(q).toMatchObject({ status: 'accepted', shippingMode: 'hemat' });
    expect(q.cargo.amountIdr).toBe(295_000);
    const o = await getOrder(orderId);
    expect(o).toMatchObject({ status: 'awaiting_payment', shippingMode: 'hemat', dueNowIdr: langsungTotal - 580_000, totalIdr: langsungTotal - 580_000 });
    const internal = (await db().collection('quotationInternals').doc(quotationId).get()).data()!;
    expect(internal.shippingMode).toBe('hemat');
    expect(internal.internal.cargoInternalCostIdr).toBe(230_000);
  });

  it('weighing a Hemat parcel uses scale weight only, even with box dimensions', async () => {
    const ref = db().collection('orders').doc(orderId);
    await ref.update({ status: 'arrived_jp_warehouse' });
    const items = await ref.collection('items').get();
    await Promise.all(items.docs.map((d) => d.ref.update({ productStatus: 'ready_for_consolidation' })));
    const r = await request(app)
      .post(`/api/v1/admin/orders/${orderId}/weigh`)
      .set(bearer(cargoAdmin))
      .send({ weightKg: 0.8, dimensions: { lengthCm: 35, widthCm: 25, heightCm: 15 } })
      .expect(200);
    expect(r.body).toMatchObject({ chargeableKg: 1, amountIdr: 295_000, quotedIdr: 295_000, outcome: 'within_tolerance' });
  });

  it('accepting without a choice stays Langsung', async () => {
    const id = await newPricedOrder();
    const q = await request(app).post(`/api/v1/admin/orders/${id}/quotations`).set(bearer(orderAdmin)).send(quoteBody).expect(201);
    await request(app).post(`/api/v1/orders/${id}/quotations/${q.body.id}/accept`).set(bearer(customer)).expect(200);
    expect(await getOrder(id)).toMatchObject({ shippingMode: 'langsung' });
    expect((await db().collection('quotations').doc(q.body.id).get()).data()!.cargo.amountIdr).toBe(885_000);
  });
});
