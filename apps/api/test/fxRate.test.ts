import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/firebase';
import { fxTick, getFxStatus, refreshExchangeRate } from '../src/services/fxRate';
import { app, bearer, createUser, resetEmulators, seed, setPaymentMethods, type TestUser } from './helpers';

let customer: TestUser;
let superAdmin: TestUser;
let orderAdmin: TestUser;

type Reply = { status?: number; json?: unknown } | Error;

/** Fake fetch: answers per host, records which URLs were asked. */
function fakeFetch(replies: { frankfurter?: Reply; erapi?: Reply }) {
  const calls: string[] = [];
  const fn = (async (url: string | URL) => {
    const u = String(url);
    calls.push(u);
    const r = u.includes('frankfurter') ? replies.frankfurter : replies.erapi;
    if (!r) throw new Error('no reply configured');
    if (r instanceof Error) throw r;
    return new Response(JSON.stringify(r.json ?? {}), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  return { fn, calls };
}

const frankfurter = (rate: number) => ({ json: { amount: 1, base: 'JPY', date: '2026-12-15', rates: { IDR: rate } } });
const erapi = (rate: number) => ({ json: { result: 'success', time_last_update_unix: 1_765_843_201, rates: { IDR: rate, USD: 0.0064 } } });

const pricingDoc = async () => (await db().collection('settings').doc('pricing').get()).data()!;

async function setPricing(patch: Record<string, unknown>) {
  const ref = db().collection('settings').doc('pricing');
  const cur = (await ref.get()).data()!;
  await ref.update({ value: { ...cur.value, ...patch } });
}

beforeAll(async () => {
  await resetEmulators();
  await seed();
  await setPaymentMethods();
  [customer, superAdmin, orderAdmin] = await Promise.all([
    createUser('fx-cust@example.com'),
    createUser('fx-owner@example.com', 'super_admin'),
    createUser('fx-orders@example.com', 'order_admin'),
  ]);
  await request(app).put('/api/v1/me/profile').set(bearer(customer)).send({ name: 'Pelanggan', whatsapp: '081234567890' }).expect(200);
});

beforeEach(async () => {
  await setPricing({ referenceRate: 110, rateBuffer: 2, rateMode: 'auto' });
  await db().collection('system').doc('fxRate').delete();
});

describe('kurs JPY otomatis', () => {
  it('seed starts in automatic mode', async () => {
    const r = await request(app).get('/api/v1/admin/settings/pricing').set(bearer(superAdmin)).expect(200);
    expect(r.body.value.rateMode).toBe('auto');
  });

  it('takes the Frankfurter rate, rounds to 2 decimals and saves a new settings version', async () => {
    const before = await pricingDoc();
    const f = fakeFetch({ frankfurter: frankfurter(105.12789) });
    const res = await refreshExchangeRate({ fetchImpl: f.fn, now: new Date('2026-12-16T01:00:00Z') });
    expect(res.status).toBe('updated');
    expect(f.calls).toHaveLength(1);

    const after = await pricingDoc();
    expect(after.value.referenceRate).toBe(105.13);
    expect(after.value.rateBuffer).toBe(2); // buffer untouched, engine adds it
    expect(after.version).toBe(before.version + 1);
    expect(after.updatedBy).toBe('system:kurs-otomatis');
    const ver = (await db().collection('settingsVersions').doc(`pricing_v${after.version}`).get()).data()!;
    expect(ver.reason).toContain('frankfurter');

    const status = await getFxStatus();
    expect(status).toMatchObject({ source: 'frankfurter', marketRate: 105.12789, rateDate: '2026-12-15', lastSuccessDay: '2026-12-16', lastError: null });
    expect(status.lastSuccessAt).toBeTruthy();
  });

  it('falls back to open.er-api.com when Frankfurter fails', async () => {
    const f = fakeFetch({ frankfurter: { status: 503 }, erapi: erapi(104.5) });
    const res = await refreshExchangeRate({ fetchImpl: f.fn });
    expect(res.status).toBe('updated');
    expect(f.calls).toHaveLength(2);
    expect((await pricingDoc()).value.referenceRate).toBe(104.5);
    expect((await getFxStatus()).source).toBe('open.er-api');
  });

  it('keeps the last rate and records the error when every source fails', async () => {
    const before = await pricingDoc();
    const f = fakeFetch({ frankfurter: new Error('timeout'), erapi: { json: { result: 'error' } } });
    const res = await refreshExchangeRate({ fetchImpl: f.fn });
    expect(res.status).toBe('failed');
    const after = await pricingDoc();
    expect(after.value.referenceRate).toBe(110);
    expect(after.version).toBe(before.version);
    const status = await getFxStatus();
    expect(status.lastError).toContain('frankfurter: timeout');
    expect(status.lastSuccessAt).toBeNull();
  });

  it('rejects nonsense values from a source', async () => {
    const f = fakeFetch({ frankfurter: frankfurter(0.0094), erapi: erapi(Number.NaN) });
    expect((await refreshExchangeRate({ fetchImpl: f.fn })).status).toBe('failed');
    expect((await pricingDoc()).value.referenceRate).toBe(110);
  });

  it('does not apply a jump above 15% automatically', async () => {
    const f = fakeFetch({ frankfurter: frankfurter(140) });
    const res = await refreshExchangeRate({ fetchImpl: f.fn });
    expect(res.status).toBe('rejected');
    expect((await pricingDoc()).value.referenceRate).toBe(110);
    expect((await getFxStatus()).lastError).toContain('isi manual');
  });

  it('same rate as now: no new version', async () => {
    const before = await pricingDoc();
    const res = await refreshExchangeRate({ fetchImpl: fakeFetch({ frankfurter: frankfurter(110.001) }).fn });
    expect(res.status).toBe('unchanged');
    expect((await pricingDoc()).version).toBe(before.version);
  });

  it('manual mode: nothing is fetched', async () => {
    await setPricing({ rateMode: 'manual' });
    const f = fakeFetch({ frankfurter: frankfurter(100) });
    expect((await refreshExchangeRate({ fetchImpl: f.fn })).status).toBe('manual');
    expect(f.calls).toHaveLength(0);
    expect((await pricingDoc()).value.referenceRate).toBe(110);
  });

  it('daily tick: waits for 07:00 WIB and runs once per Jakarta day', async () => {
    const f = fakeFetch({ frankfurter: frankfurter(105) });
    expect(await fxTick({ fetchImpl: f.fn, now: new Date('2026-12-15T23:30:00Z') })).toBeNull(); // 06:30 WIB
    expect(f.calls).toHaveLength(0);
    expect((await fxTick({ fetchImpl: f.fn, now: new Date('2026-12-16T00:10:00Z') }))?.status).toBe('updated'); // 07:10 WIB
    expect(await fxTick({ fetchImpl: f.fn, now: new Date('2026-12-16T10:00:00Z') })).toBeNull(); // later same day
    expect((await fxTick({ fetchImpl: f.fn, now: new Date('2026-12-17T00:10:00Z') }))?.status).toBe('unchanged'); // next day
    expect(f.calls).toHaveLength(2);
  });

  it('a failed day is retried on the next tick', async () => {
    const now = new Date('2026-12-16T02:00:00Z');
    expect((await fxTick({ fetchImpl: fakeFetch({ frankfurter: { status: 500 }, erapi: { status: 500 } }).fn, now }))?.status).toBe('failed');
    expect((await fxTick({ fetchImpl: fakeFetch({ frankfurter: frankfurter(106) }).fn, now }))?.status).toBe('updated');
  });

  it('admin save in automatic mode keeps the system rate; manual mode takes the typed rate', async () => {
    await refreshExchangeRate({ fetchImpl: fakeFetch({ frankfurter: frankfurter(105) }).fn });
    const cur = (await request(app).get('/api/v1/admin/settings/pricing').set(bearer(superAdmin)).expect(200)).body.value;
    // Form opened before the update still says 110
    await request(app).put('/api/v1/admin/settings/pricing').set(bearer(superAdmin)).send({ value: { ...cur, referenceRate: 110, rateBuffer: 3 }, reason: 'buffer' }).expect(200);
    let v = (await pricingDoc()).value;
    expect(v).toMatchObject({ referenceRate: 105, rateBuffer: 3, rateMode: 'auto' });

    await request(app).put('/api/v1/admin/settings/pricing').set(bearer(superAdmin)).send({ value: { ...v, rateMode: 'manual', referenceRate: 108 }, reason: 'manual' }).expect(200);
    v = (await pricingDoc()).value;
    expect(v).toMatchObject({ referenceRate: 108, rateMode: 'manual' });
  });

  it('quotations already sent keep their rate and totals after the daily update', async () => {
    const order = await request(app)
      .post('/api/v1/orders')
      .set(bearer(customer))
      .send({ items: [{ url: 'https://jp.mercari.com/item/m1', name: 'Tas', quantity: 1 }], customerNotes: '' })
      .expect(201);
    const id = order.body.id as string;
    await request(app).post(`/api/v1/admin/orders/${id}/status`).set(bearer(orderAdmin)).send({ to: 'under_review' }).expect(200);
    const items = await db().collection('orders').doc(id).collection('items').get();
    await request(app).patch(`/api/v1/admin/orders/${id}/items/${items.docs[0]!.id}`).set(bearer(orderAdmin)).send({ priceJpy: 10_000 }).expect(200);
    const q = await request(app)
      .post(`/api/v1/admin/orders/${id}/quotations`)
      .set(bearer(orderAdmin))
      .send({ extras: [], cargo: { estimatedWeightKg: 0.6, dimensions: null, source: 'manual', aiEstimateId: null }, customerMessage: '' })
      .expect(201);
    const quoteBefore = (await db().collection('quotations').doc(q.body.id).get()).data()!;
    const internalBefore = (await db().collection('quotationInternals').doc(q.body.id).get()).data()!;
    expect(internalBefore.rate).toBe(112);

    await refreshExchangeRate({ fetchImpl: fakeFetch({ frankfurter: frankfurter(100) }).fn });
    expect((await pricingDoc()).value.referenceRate).toBe(100);

    const quoteAfter = (await db().collection('quotations').doc(q.body.id).get()).data()!;
    const internalAfter = (await db().collection('quotationInternals').doc(q.body.id).get()).data()!;
    expect(quoteAfter.totals).toEqual(quoteBefore.totals);
    expect(internalAfter.rate).toBe(112);
  });

  it('status endpoint for pricing readers; refresh only for Super Admin', async () => {
    await refreshExchangeRate({ fetchImpl: fakeFetch({ frankfurter: frankfurter(105) }).fn });
    const s = await request(app).get('/api/v1/admin/settings/pricing/fx').set(bearer(orderAdmin)).expect(200);
    expect(s.body).toMatchObject({ source: 'frankfurter', marketRate: 105 });
    await request(app).post('/api/v1/admin/settings/pricing/fx/refresh').set(bearer(orderAdmin)).expect(403);
    await request(app).get('/api/v1/admin/settings/pricing/fx').set(bearer(customer)).expect(403);
  });

  it('refresh endpoint refuses manual mode', async () => {
    await setPricing({ rateMode: 'manual' });
    await request(app).post('/api/v1/admin/settings/pricing/fx/refresh').set(bearer(superAdmin)).expect(400);
  });
});
