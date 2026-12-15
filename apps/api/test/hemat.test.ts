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
    // 0.6 kg + packing allowance 0.1 kg = 0.7 kg; Hemat rounds per 0.1 kg (Langsung per whole kg); box size ignored
    expect(q.hematOption.cargo).toMatchObject({ mode: 'hemat', quotedWeightKg: 0.7, chargeableKg: 0.7, amountIdr: 206_500, repackFeeIdr: 10_000, etaText: '4–6 minggu' });
    expect(q.hematOption.totals.totalIdr).toBe(langsungTotal - 885_000 + 206_500 + 10_000);
    expect(JSON.stringify(q).toLowerCase()).not.toContain('internal');
    expect((await getOrder(orderId)).dueNowIdr).toBe(langsungTotal);
  });

  it('accepting Hemat swaps in the Hemat figures for payment and internal records', async () => {
    await request(app).post(`/api/v1/orders/${orderId}/quotations/${quotationId}/accept`).set(bearer(customer)).send({ shippingMode: 'hemat' }).expect(200);
    const q = (await db().collection('quotations').doc(quotationId).get()).data()!;
    expect(q).toMatchObject({ status: 'accepted', shippingMode: 'hemat' });
    expect(q.cargo.amountIdr).toBe(206_500);
    const o = await getOrder(orderId);
    expect(o).toMatchObject({ status: 'awaiting_payment', shippingMode: 'hemat', dueNowIdr: langsungTotal - 668_500, totalIdr: langsungTotal - 668_500 });
    const internal = (await db().collection('quotationInternals').doc(quotationId).get()).data()!;
    expect(internal.shippingMode).toBe('hemat');
    expect(internal.internal.cargoInternalCostIdr).toBe(161_000);
  });

  it('weighing a Hemat parcel uses scale weight only, even with box dimensions', async () => {
    const ref = db().collection('orders').doc(orderId);
    await ref.update({ status: 'arrived_jp_warehouse' });
    const items = await ref.collection('items').get();
    await Promise.all(items.docs.map((d) => d.ref.update({ productStatus: 'ready_for_consolidation' })));
    const r = await request(app)
      .post(`/api/v1/admin/orders/${orderId}/weigh`)
      .set(bearer(cargoAdmin))
      .send({ weightKg: 0.65, dimensions: { lengthCm: 35, widthCm: 25, heightCm: 15 } })
      .expect(200);
    expect(r.body).toMatchObject({ chargeableKg: 0.7, amountIdr: 206_500, quotedIdr: 206_500, outcome: 'within_tolerance' });
  });

  it('accepting without a choice stays Langsung', async () => {
    const id = await newPricedOrder();
    const q = await request(app).post(`/api/v1/admin/orders/${id}/quotations`).set(bearer(orderAdmin)).send(quoteBody).expect(201);
    await request(app).post(`/api/v1/orders/${id}/quotations/${q.body.id}/accept`).set(bearer(customer)).expect(200);
    expect(await getOrder(id)).toMatchObject({ shippingMode: 'langsung' });
    expect((await db().collection('quotations').doc(q.body.id).get()).data()!.cargo.amountIdr).toBe(885_000);
  });
});

describe('Hemat vs Langsung in the shop', () => {
  const variant = (o: Record<string, unknown>) => ({ label: 'Standar', options: [], imagePaths: [], stock: null, ...o });
  const product = (o: Record<string, unknown>) => ({
    description: '',
    shopCategory: 'fashion',
    category: '',
    storeName: 'Test',
    sourceUrl: null,
    sourceType: 'online',
    domesticShippingJpy: 0,
    imagePaths: [],
    optionNames: [],
    adminNotes: '',
    featured: false,
    status: 'published',
    fieldSources: {},
    ai: null,
    importId: null,
    importNotes: [],
    lastCheckedAt: null,
    publishedAt: null,
    createdAt: new Date(),
    ...o,
  });

  beforeAll(async () => {
    await db().collection('products').doc('hematbag01').set(
      product({ name: 'Tas', slug: 'tas-bag', allowHemat: true, variants: [variant({ id: 'std', priceJpy: 6000, weightKg: 0.6, lengthCm: 35, widthCm: 25, heightCm: 15 })] }),
    );
    await db().collection('products').doc('hematfig01').set(
      product({ name: 'Figure', slug: 'figure-fig', allowHemat: false, variants: [variant({ id: 'std', priceJpy: 8000, weightKg: 1.2, lengthCm: 30, widthCm: 20, heightCm: 20 })] }),
    );
  });

  it('product pages show the Hemat price only for products that can be repacked', async () => {
    const bag = (await request(app).get('/api/v1/store/products/tas-bag').expect(200)).body;
    expect(bag.variants[0].hematPriceIdr).toBeLessThan(bag.variants[0].priceIdr);
    expect(bag.hemat).toMatchObject({ etaText: '4–6 minggu' });
    const fig = (await request(app).get('/api/v1/store/products/figure-fig').expect(200)).body;
    expect(fig.variants[0].hematPriceIdr).toBeNull();
    expect(fig.hemat).toBeNull();
  });

  it('the cart prices both modes; a product that cannot be repacked blocks Hemat', async () => {
    const items = [{ productId: 'hematbag01', variantId: 'std', quantity: 1 }];
    const h = (await request(app).post('/api/v1/store/quote').send({ items, shippingMode: 'hemat' }).expect(200)).body;
    expect(h.shippingMode).toBe('hemat');
    expect(h.options.hemat.totalIdr).toBe(h.totalIdr);
    expect(h.options.langsung.totalIdr).toBeGreaterThan(h.totalIdr);
    expect(h.repackFeeIdr).toBe(10_000);
    expect(h.totalIdr).toBe(h.listedTotalIdr + h.cargoAdjustmentIdr + h.repackFeeIdr);

    const mixed = (await request(app).post('/api/v1/store/quote').send({ items: [...items, { productId: 'hematfig01', variantId: 'std', quantity: 1 }], shippingMode: 'hemat' }).expect(200)).body;
    expect(mixed.shippingMode).toBe('langsung');
    expect(mixed.options.hemat).toBeNull();
    expect(mixed.hematBlockedBy).toEqual(['Figure']);
  });

  it('checkout with Hemat creates a Hemat order; Hemat with a blocked product is refused', async () => {
    const items = [{ productId: 'hematbag01', variantId: 'std', quantity: 1 }];
    const q = (await request(app).post('/api/v1/store/quote').send({ items, shippingMode: 'hemat' }).expect(200)).body;
    const r = await request(app).post('/api/v1/store/checkout').set(bearer(customer)).send({ items, shippingMode: 'hemat', expectedTotalIdr: q.totalIdr }).expect(201);
    const o = await getOrder(r.body.id);
    expect(o).toMatchObject({ shippingMode: 'hemat', dueNowIdr: q.totalIdr });
    const quote = (await db().collection('quotations').doc(o.currentQuotationId).get()).data()!;
    expect(quote.cargo).toMatchObject({ mode: 'hemat', repackFeeIdr: 10_000 });

    await request(app)
      .post('/api/v1/store/checkout')
      .set(bearer(customer))
      .send({ items: [...items, { productId: 'hematfig01', variantId: 'std', quantity: 1 }], shippingMode: 'hemat' })
      .expect(409);
  });
});
