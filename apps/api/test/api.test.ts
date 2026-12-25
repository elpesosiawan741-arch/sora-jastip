import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { db } from '../src/firebase';
import { jakartaYYMM } from '../src/services/orders';
import { app, bearer, createUser, resetEmulators, sampleOrder, seed, setPaymentMethods, signIn, type TestUser } from './helpers';

let customer: TestUser;
let other: TestUser;
let superAdmin: TestUser;
let orderAdmin: TestUser;
let finance: TestUser;
let japanOps: TestUser;

beforeAll(async () => {
  await resetEmulators();
  await seed();
  [customer, other, superAdmin, orderAdmin, finance, japanOps] = await Promise.all([
    createUser('budi@example.com'),
    createUser('sari@example.com'),
    createUser('owner@example.com', 'super_admin'),
    createUser('orders@example.com', 'order_admin'),
    createUser('finance@example.com', 'finance'),
    createUser('japan@example.com', 'japan_ops'),
  ]);
});

describe('basics', () => {
  it('health is public', async () => {
    await request(app).get('/api/v1/health').expect(200, { ok: true });
  });

  it('public settings need no login and expose no pricing', async () => {
    const r = await request(app).get('/api/v1/public/settings').expect(200);
    expect(r.body.businessName).toBe('Sora Jastip');
    expect(JSON.stringify(r.body)).not.toMatch(/internalCost|markup/i);
  });

  it('public estimate needs no login, follows the settings, and hides markup and internal cost', async () => {
    const r = await request(app).post('/api/v1/public/estimate').send({ priceJpy: 4200, weightKg: 0.4 }).expect(200);
    expect(r.body.langsung).toMatchObject({ chargeableKg: 1, cargoIdr: 295_000 });
    expect(r.body.langsung.totalIdr).toBe(r.body.productIdr + r.body.serviceIdr + r.body.langsung.cargoIdr);
    expect(r.body.hemat).toBeNull(); // off in the seed
    expect(JSON.stringify(r.body)).not.toMatch(/internal|markup|percent/i);
    await request(app).post('/api/v1/public/estimate').send({ priceJpy: 0 }).expect(400);
  });

  it('rejects missing or forged tokens', async () => {
    await request(app).get('/api/v1/me').expect(401);
    await request(app).get('/api/v1/me').set('Authorization', 'Bearer nope').expect(401);
  });

  it('unknown endpoints return 404 json', async () => {
    const r = await request(app).get('/api/v1/nope').expect(404);
    expect(r.body.error.code).toBe('not_found');
  });
});

describe('customer profile and orders', () => {
  it('cannot create an order without a profile', async () => {
    const r = await request(app).post('/api/v1/orders').set(bearer(customer)).send(sampleOrder).expect(400);
    expect(r.body.error.message).toMatch(/profil/i);
  });

  it('validates the profile', async () => {
    await request(app).put('/api/v1/me/profile').set(bearer(customer)).send({ name: 'Budi', whatsapp: '12345' }).expect(400);
  });

  it('creates a profile; role cannot be injected', async () => {
    const r = await request(app)
      .put('/api/v1/me/profile')
      .set(bearer(customer))
      .send({ name: 'Budi Santoso', whatsapp: '0812-3456-7890', role: 'super_admin', status: 'active' })
      .expect(200);
    expect(r.body.whatsapp).toBe('6281234567890');
    expect(r.body.role).toBe('customer');
    await request(app).put('/api/v1/me/profile').set(bearer(other)).send({ name: 'Sari', whatsapp: '081298765432' }).expect(200);
  });

  let orderId = '';

  it('creates an order with items and a visible event', async () => {
    const r = await request(app).post('/api/v1/orders').set(bearer(customer)).send(sampleOrder).expect(201);
    expect(r.body.orderNo).toBe(`SJ-${jakartaYYMM()}-0001`);
    orderId = r.body.id;
    const order = (await db().collection('orders').doc(orderId).get()).data()!;
    expect(order.status).toBe('new_request');
    expect(order.customerId).toBe(customer.uid);
    expect(order.itemCount).toBe(2);
    const items = await db().collection('orders').doc(orderId).collection('items').orderBy('position').get();
    expect(items.docs.map((d) => d.data().marketplace)).toEqual(['Mercari', 'Amazon JP']);
    expect(items.docs[0]!.data().customerId).toBe(customer.uid);
    const events = await db().collection('orders').doc(orderId).collection('events').get();
    expect(events.size).toBe(1);
    const user = (await db().collection('users').doc(customer.uid).get()).data()!;
    expect(user.orderCount).toBe(1);
  });

  it('numbers orders sequentially', async () => {
    const r = await request(app).post('/api/v1/orders').set(bearer(other)).send(sampleOrder).expect(201);
    expect(r.body.orderNo).toBe(`SJ-${jakartaYYMM()}-0002`);
  });

  it('rejects unsafe URLs and foreign image paths', async () => {
    for (const url of ['http://169.254.169.254/latest', 'file:///etc/passwd', 'javascript:alert(1)', 'http://localhost/x']) {
      await request(app)
        .post('/api/v1/orders')
        .set(bearer(customer))
        .send({ items: [{ url, quantity: 1 }] })
        .expect(400);
    }
    await request(app)
      .post('/api/v1/orders')
      .set(bearer(customer))
      .send({ items: [{ url: 'https://jp.mercari.com/item/m1', quantity: 1, imagePaths: [`requests/${other.uid}/a.jpg`] }] })
      .expect(400);
    await request(app)
      .post('/api/v1/orders')
      .set(bearer(customer))
      .send({ items: Array.from({ length: 21 }, () => ({ url: 'https://a.jp/x', quantity: 1 })) })
      .expect(400);
  });

  it('customers cannot use admin endpoints', async () => {
    await request(app).post(`/api/v1/admin/orders/${orderId}/status`).set(bearer(customer)).send({ to: 'under_review' }).expect(403);
    await request(app).get('/api/v1/admin/settings/pricing').set(bearer(customer)).expect(403);
  });

  it('a customer cannot cancel someone else’s order', async () => {
    await request(app).post(`/api/v1/orders/${orderId}/cancel`).set(bearer(other)).send({}).expect(404);
  });

  it('suspended customers cannot submit', async () => {
    await request(app).patch(`/api/v1/admin/customers/${other.uid}/status`).set(bearer(orderAdmin)).send({ status: 'suspended', reason: 'test' }).expect(200);
    await request(app).post('/api/v1/orders').set(bearer(other)).send(sampleOrder).expect(403);
    await request(app).patch(`/api/v1/admin/customers/${other.uid}/status`).set(bearer(orderAdmin)).send({ status: 'active' }).expect(200);
  });
});

describe('admin order management', () => {
  let orderId = '';
  let itemId = '';

  beforeAll(async () => {
    const r = await request(app).post('/api/v1/orders').set(bearer(customer)).send(sampleOrder).expect(201);
    orderId = r.body.id;
    const items = await db().collection('orders').doc(orderId).collection('items').orderBy('position').get();
    itemId = items.docs[0]!.id;
  });

  it('order admin moves status forward with an event and audit log', async () => {
    await request(app)
      .post(`/api/v1/admin/orders/${orderId}/status`)
      .set(bearer(orderAdmin))
      .send({ to: 'under_review', note: 'Sedang dicek' })
      .expect(200);
    const order = (await db().collection('orders').doc(orderId).get()).data()!;
    expect(order.status).toBe('under_review');
    const audits = await db().collection('auditLogs').where('targetId', '==', orderId).get();
    expect(audits.size).toBe(1);
    expect(audits.docs[0]!.data().actorId).toBe(orderAdmin.uid);
  });

  it('blocks invalid transitions', async () => {
    const r = await request(app)
      .post(`/api/v1/admin/orders/${orderId}/status`)
      .set(bearer(orderAdmin))
      .send({ to: 'delivered' })
      .expect(409);
    expect(r.body.error.message).toMatch(/Tidak bisa/);
  });

  it('finance cannot change order status (no permission)', async () => {
    await request(app).post(`/api/v1/admin/orders/${orderId}/status`).set(bearer(finance)).send({ to: 'quotation_sent' }).expect(403);
  });

  it('order admin edits product details while under review', async () => {
    await request(app)
      .patch(`/api/v1/admin/orders/${orderId}/items/${itemId}`)
      .set(bearer(orderAdmin))
      .send({ priceJpy: 12800, name: 'Porter Tanker Shoulder', category: 'bags' })
      .expect(200);
    const item = (await db().collection('orders').doc(orderId).collection('items').doc(itemId).get()).data()!;
    expect(item.priceJpy).toBe(12800);
    const audits = await db().collection('auditLogs').where('action', '==', 'order.item.update').get();
    expect(audits.docs.some((d) => d.data().targetId === `${orderId}/${itemId}`)).toBe(true);
  });

  it('japan ops cannot edit product details', async () => {
    await request(app).patch(`/api/v1/admin/orders/${orderId}/items/${itemId}`).set(bearer(japanOps)).send({ priceJpy: 1 }).expect(403);
  });

  it('workflow statuses cannot be set manually', async () => {
    const r = await request(app).post(`/api/v1/admin/orders/${orderId}/status`).set(bearer(orderAdmin)).send({ to: 'quotation_sent' }).expect(409);
    expect(r.body.error.message).toMatch(/otomatis/);
  });

  it('locks price fields after the quotation is sent, but not product status', async () => {
    await setPaymentMethods();
    const items = await db().collection('orders').doc(orderId).collection('items').orderBy('position').get();
    await request(app).patch(`/api/v1/admin/orders/${orderId}/items/${items.docs[1]!.id}`).set(bearer(orderAdmin)).send({ priceJpy: 1500 }).expect(200);
    await request(app).post(`/api/v1/admin/orders/${orderId}/quotations`).set(bearer(orderAdmin)).send({}).expect(201);
    await request(app).patch(`/api/v1/admin/orders/${orderId}/items/${itemId}`).set(bearer(orderAdmin)).send({ priceJpy: 1 }).expect(409);
    await request(app)
      .patch(`/api/v1/admin/orders/${orderId}/items/${itemId}`)
      .set(bearer(orderAdmin))
      .send({ productStatus: 'purchasing' })
      .expect(200);
    // statuses with their own action (purchase, receive, ...) cannot be set by hand
    const r = await request(app).patch(`/api/v1/admin/orders/${orderId}/items/${itemId}`).set(bearer(orderAdmin)).send({ productStatus: 'received' }).expect(409);
    expect(r.body.error.message).toMatch(/tombol aksi/);
    await request(app).patch(`/api/v1/admin/orders/${orderId}/items/${itemId}`).set(bearer(orderAdmin)).send({ productStatus: 'cancelled' }).expect(409);
  });

  it('customers can no longer cancel once quoted', async () => {
    await request(app).post(`/api/v1/orders/${orderId}/cancel`).set(bearer(customer)).send({}).expect(409);
  });

  it('customers can cancel a new request', async () => {
    const r = await request(app).post('/api/v1/orders').set(bearer(customer)).send(sampleOrder).expect(201);
    await request(app).post(`/api/v1/orders/${r.body.id}/cancel`).set(bearer(customer)).send({ reason: 'salah ukuran' }).expect(200);
    const order = (await db().collection('orders').doc(r.body.id).get()).data()!;
    expect(order.status).toBe('cancelled');
  });

  it('internal notes are hidden from the customer by default', async () => {
    const r = await request(app).post(`/api/v1/admin/orders/${orderId}/notes`).set(bearer(orderAdmin)).send({ note: 'Seller lambat' }).expect(201);
    const ev = (await db().collection('orders').doc(orderId).collection('events').doc(r.body.id).get()).data()!;
    expect(ev.visibleToCustomer).toBe(false);
  });
});

describe('settings and pricing', () => {
  it('order admin reads pricing but cannot change it', async () => {
    const r = await request(app).get('/api/v1/admin/settings/pricing').set(bearer(orderAdmin)).expect(200);
    expect(r.body.value.referenceRate).toBe(110);
    expect(r.body.version).toBe(1);
    await request(app).put('/api/v1/admin/settings/pricing').set(bearer(orderAdmin)).send({ value: r.body.value }).expect(403);
  });

  it('japan ops cannot read pricing', async () => {
    await request(app).get('/api/v1/admin/settings/pricing').set(bearer(japanOps)).expect(403);
  });

  it('hides internal cargo cost from roles without permission', async () => {
    const asOrder = await request(app).get('/api/v1/admin/settings/cargo').set(bearer(orderAdmin)).expect(200);
    expect(asOrder.body.value.internalCostPerKg).toBeUndefined();
    expect(asOrder.body.value.customerTariffPerKg).toBe(295000);
    const asFinance = await request(app).get('/api/v1/admin/settings/cargo').set(bearer(finance)).expect(200);
    expect(asFinance.body.value.internalCostPerKg).toBe(230000);
  });

  it('preview uses current settings; internal cost hidden from order admin', async () => {
    const body = { priceJpy: 10000, quantity: 1, weightKg: 3.2, lengthCm: 40, widthCm: 30, heightCm: 20 };
    const r = await request(app).post('/api/v1/admin/pricing/preview').set(bearer(orderAdmin)).send(body).expect(200);
    expect(r.body.product.totalIdr).toBe(1_288_000);
    expect(r.body.cargo.chargeableKg).toBe(5);
    expect(r.body.cargo.customerChargeIdr).toBe(1_475_000);
    expect(r.body.cargo.internalCostIdr).toBeUndefined();
    const f = await request(app).post('/api/v1/admin/pricing/preview').set(bearer(finance)).send(body).expect(200);
    expect(f.body.cargo.internalCostIdr).toBe(1_150_000);
    expect(f.body.cargo.marginIdr).toBe(325_000);
  });

  it('super admin edits pricing; a new version is stored and preview follows', async () => {
    const current = await request(app).get('/api/v1/admin/settings/pricing').set(bearer(superAdmin)).expect(200);
    const value = { ...current.body.value, rateMode: 'manual', referenceRate: 105, tiers: [...current.body.value.tiers, { minIdr: 10_000_000, markupPercent: 8 }] };
    const r = await request(app).put('/api/v1/admin/settings/pricing').set(bearer(superAdmin)).send({ value, reason: 'Kurs turun' }).expect(200);
    expect(r.body.version).toBe(2);
    const v1 = (await db().collection('settingsVersions').doc('pricing_v1').get()).data()!;
    expect(v1.value.referenceRate).toBe(110);
    const v2 = (await db().collection('settingsVersions').doc('pricing_v2').get()).data()!;
    expect(v2.value.referenceRate).toBe(105);
    expect(v2.reason).toBe('Kurs turun');
    const p = await request(app).post('/api/v1/admin/pricing/preview').set(bearer(orderAdmin)).send({ priceJpy: 10000, quantity: 1 }).expect(200);
    expect(p.body.product.rate).toBe(107);
    expect(p.body.pricingVersion).toBe(2);
    const audit = await db().collection('auditLogs').where('action', '==', 'settings.pricing.update').get();
    expect(audit.size).toBe(1);
  });

  it('rejects invalid pricing settings', async () => {
    const current = await request(app).get('/api/v1/admin/settings/pricing').set(bearer(superAdmin)).expect(200);
    await request(app)
      .put('/api/v1/admin/settings/pricing')
      .set(bearer(superAdmin))
      .send({ value: { ...current.body.value, tiers: [{ minIdr: 100, markupPercent: 10 }] } })
      .expect(400);
    await request(app)
      .put('/api/v1/admin/settings/pricing')
      .set(bearer(superAdmin))
      .send({ value: { ...current.body.value, referenceRate: -1 } })
      .expect(400);
  });

  it('super admin edits cargo settings', async () => {
    const current = await request(app).get('/api/v1/admin/settings/cargo').set(bearer(superAdmin)).expect(200);
    const r = await request(app)
      .put('/api/v1/admin/settings/cargo')
      .set(bearer(superAdmin))
      .send({ value: { ...current.body.value, customerTariffPerKg: 300000, minChargeableKg: 1 } })
      .expect(200);
    expect(r.body.version).toBe(2);
    const versions = await request(app).get('/api/v1/admin/settings/cargo/versions').set(bearer(superAdmin)).expect(200);
    expect(versions.body.map((v: { version: number }) => v.version)).toEqual([2, 1]);
  });
});

describe('user management', () => {
  it('only super admin manages roles', async () => {
    await request(app).post('/api/v1/admin/users/role').set(bearer(orderAdmin)).send({ email: 'budi@example.com', role: 'finance' }).expect(403);
  });

  it('grants a role, which takes effect after re-login', async () => {
    const newbie = await createUser('staff2@example.com');
    // revocation has 1-second resolution
    await new Promise((r) => setTimeout(r, 1100));
    await request(app).post('/api/v1/admin/users/role').set(bearer(superAdmin)).send({ email: newbie.email, role: 'cargo_admin' }).expect(200);
    // old token was revoked
    await request(app).get('/api/v1/me').set(bearer(newbie)).expect(401);
    const fresh = { ...newbie, token: await signIn(newbie.email) };
    const me = await request(app).get('/api/v1/me').set(bearer(fresh)).expect(200);
    expect(me.body.role).toBe('cargo_admin');
    const list = await request(app).get('/api/v1/admin/users').set(bearer(superAdmin)).expect(200);
    expect(list.body.some((u: { email: string; role: string }) => u.email === newbie.email && u.role === 'cargo_admin')).toBe(true);
  });

  it('unknown emails return 404', async () => {
    await request(app).post('/api/v1/admin/users/role').set(bearer(superAdmin)).send({ email: 'ghost@example.com', role: 'finance' }).expect(404);
  });

  it('audit log is super admin only', async () => {
    await request(app).get('/api/v1/admin/audit').set(bearer(finance)).expect(403);
    const r = await request(app).get('/api/v1/admin/audit').set(bearer(superAdmin)).expect(200);
    expect(r.body.length).toBeGreaterThan(0);
  });
});
