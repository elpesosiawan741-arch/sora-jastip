import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '../src/firebase';
import { setProductAi } from '../src/services/productAi';
import { parseProductHtml, rakutenItemCode, setProductFetcher } from '../src/services/productFetch';
import { app, bearer, createUser, resetEmulators, seed, setPaymentMethods, type TestUser } from './helpers';

let customer: TestUser;
let orderAdmin: TestUser;
let japanOps: TestUser;
let finance: TestUser;
let superAdmin: TestUser;

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

let pageCalls = 0;
let aiCalls = 0;

beforeAll(async () => {
  await resetEmulators();
  await seed();
  await setPaymentMethods();
  [customer, orderAdmin, japanOps, finance, superAdmin] = await Promise.all([
    createUser('shopper@example.com'),
    createUser('catalog@example.com', 'order_admin'),
    createUser('japan3@example.com', 'japan_ops'),
    createUser('finance3@example.com', 'finance'),
    createUser('owner3@example.com', 'super_admin'),
  ]);
  await request(app).put('/api/v1/me/profile').set(bearer(customer)).send({ name: 'Pembeli', whatsapp: '081234567890' }).expect(200);

  setProductFetcher({
    async page(url) {
      pageCalls++;
      if (url.includes('broken')) throw new Error('down');
      if (url.includes('blank')) {
        return { name: '', description: '', priceJpy: null, imageUrls: [], storeName: '', available: null, shippingIncluded: null, via: 'page', pageInfo: { bytes: 2048, title: '' } };
      }
      return {
        name: '東京ばな奈 8個入',
        description: 'バナナカスタード',
        priceJpy: 1200,
        imageUrls: ['https://image.example.jp/a.png'],
        storeName: 'Tokyo Banana Shop',
        available: true,
        shippingIncluded: false,
        via: 'page',
      };
    },
    async image() {
      return { data: PNG, contentType: 'image/png' };
    },
  });
  setProductAi(async (input) => {
    aiCalls++;
    return {
      model: 'fake',
      usage: null,
      result: {
        nameId: input.originalName ? 'Tokyo Banana isi 8' : 'Gantungan kunci Daiso',
        descriptionId: 'Kue bolu isi krim pisang khas Tokyo.',
        shopCategory: 'snack',
        unitWeightKg: 0.3,
        packageSizeCm: { lengthCm: 20, widthCm: 15, heightCm: 6 },
        priceJpy: input.originalName ? null : 110,
        prohibitedRisk: 'none',
        prohibitedNote: '',
        confidence: 'medium',
        notes: 'Cek berat kardus.',
        optionNamesId: input.options ? input.options.names.map((n) => (n === 'カラー' ? 'Warna' : n === 'サイズ' ? 'Ukuran' : n)) : [],
        variants: (input.options?.variants ?? []).map((v) => ({
          key: v.key,
          optionsId: v.values.map((x) => ({ ブラック: 'Hitam', ホワイト: 'Putih' })[x] ?? x),
          unitWeightKg: v.values.includes('L') ? 0.5 : 0.3,
          packageSizeCm: { lengthCm: 30, widthCm: 20, heightCm: v.values.includes('L') ? 8 : 5 },
        })),
      },
    };
  });
});

afterAll(() => {
  setProductFetcher(null);
  setProductAi(null);
});

describe('HTML parsing', () => {
  it('reads JSON-LD Product data, falling back to Open Graph', () => {
    const html = `<html><head><title>T</title>
      <meta property="og:title" content="OG name &amp; co">
      <meta property="og:image" content="/img/og.jpg">
      <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Product","name":"LD name","image":["https://x.jp/1.jpg"],"offers":{"@type":"Offer","price":"1,980","priceCurrency":"JPY","availability":"https://schema.org/InStock"}}]}</script>
      </head></html>`;
    const r = parseProductHtml(html, 'https://shop.example.jp/item/1');
    expect(r.name).toBe('LD name');
    expect(r.priceJpy).toBe(1980);
    expect(r.available).toBe(true);
    expect(r.imageUrls).toEqual(['https://x.jp/1.jpg', 'https://shop.example.jp/img/og.jpg']);
    const og = parseProductHtml('<meta property="og:title" content="Only OG"><meta property="product:price:amount" content="500">', 'https://a.jp/');
    expect(og).toMatchObject({ name: 'Only OG', priceJpy: 500 });
  });

  it('reads colours/sizes from a schema.org ProductGroup', () => {
    const html = `<script type="application/ld+json">{"@context":"https://schema.org","@type":"ProductGroup","name":"Tee","variesBy":["https://schema.org/color","https://schema.org/size"],
      "hasVariant":[{"@type":"Product","sku":"T-BK-M","color":"Black","size":"M","image":"https://x.jp/bk.jpg","offers":{"price":1990,"priceCurrency":"JPY","availability":"https://schema.org/InStock"}},
      {"@type":"Product","sku":"T-WH-M","color":"White","size":"M","image":["https://x.jp/wh.jpg"],"offers":{"price":2190,"priceCurrency":"JPY","availability":"https://schema.org/OutOfStock"}}]}</script>`;
    const r = parseProductHtml(html, 'https://shop.example.jp/tee');
    expect(r.name).toBe('Tee');
    expect(r.priceJpy).toBe(1990);
    expect(r.variants).toEqual({
      optionNames: ['Warna', 'Ukuran'],
      items: [
        { key: 'T-BK-M', options: ['Black', 'M'], priceJpy: 1990, imageUrls: ['https://x.jp/bk.jpg'], available: true },
        { key: 'T-WH-M', options: ['White', 'M'], priceJpy: 2190, imageUrls: ['https://x.jp/wh.jpg'], available: false },
      ],
    });
  });

  it('Rakuten pages: seller name from the title, not "楽天市場"', () => {
    const html =
      '<title>【楽天市場】ソニー PS5 デジタル・エディション：Joshin web 家電とPCの大型専門店</title><meta property="og:site_name" content="楽天市場">';
    const r = parseProductHtml(html, 'https://item.rakuten.co.jp/jism/1/');
    expect(r.storeName).toBe('Joshin web 家電とPCの大型専門店');
    expect(r.name).toBe('ソニー PS5 デジタル・エディション');
  });

  it('builds Rakuten item codes from item URLs', () => {
    expect(rakutenItemCode('https://item.rakuten.co.jp/tokyobanana/10000001/')).toBe('tokyobanana:10000001');
    expect(rakutenItemCode('https://search.rakuten.co.jp/search/mall/x')).toBeNull();
  });
});

describe('admin catalog', () => {
  let productId = '';

  it('only allowlisted shops can be imported, and only by catalog staff', async () => {
    await request(app).post('/api/v1/admin/products/import').set(bearer(orderAdmin)).send({ url: 'http://169.254.169.254/' }).expect(400);
    await request(app).post('/api/v1/admin/products/import').set(bearer(orderAdmin)).send({ url: 'https://evil.example.com/x' }).expect(400);
    await request(app).post('/api/v1/admin/products/import').set(bearer(japanOps)).send({ url: 'https://item.rakuten.co.jp/a/b/' }).expect(403);
    await request(app).post('/api/v1/admin/products/import').set(bearer(customer)).send({ url: 'https://item.rakuten.co.jp/a/b/' }).expect(403);
  });

  it('import fills data from the store, photos into Storage, and gaps from AI', async () => {
    const r = await request(app).post('/api/v1/admin/products/import').set(bearer(orderAdmin)).send({ url: 'https://item.rakuten.co.jp/tokyobanana/1/' }).expect(201);
    productId = r.body.id;
    expect(r.body).toMatchObject({
      status: 'draft',
      name: 'Tokyo Banana isi 8',
      originalName: '東京ばな奈 8個入',
      shopCategory: 'snack',
      storeName: 'Tokyo Banana Shop',
      sourceType: 'online',
      fieldSources: { name: 'ai', priceJpy: 'marketplace', weightKg: 'ai', sizeCm: 'ai', imagePaths: 'marketplace' },
    });
    // AI size 20×15×6 cm = 0.36 kg volumetric, heavier than 0.3 kg actual
    expect(r.body.variants[0]).toMatchObject({ priceJpy: 1200, weightKg: 0.3, lengthCm: 20, widthCm: 15, heightCm: 6, billableKg: 0.36, stock: null });
    expect(r.body.variants[0].priceIdr).toBeGreaterThan(0);
    expect(r.body.imagePaths).toHaveLength(1);
    expect(r.body.imagePaths[0]).toMatch(new RegExp(`^products/${productId}/`));
    expect(r.body.importNotes.join(' ')).toContain('ongkir domestik');
    expect(r.body.problems).toEqual([]);
  });

  it('saving the whole edit form right after an import keeps the imported photos', async () => {
    const p = (await request(app).get(`/api/v1/admin/products/${productId}`).set(bearer(orderAdmin)).expect(200)).body;
    const { name, description, shopCategory, category, storeName, sourceUrl, sourceType, domesticShippingJpy, imagePaths, adminNotes, featured } = p;
    const variants = p.variants.map((v: Record<string, unknown>) => ({ id: v.id, label: v.label, priceJpy: v.priceJpy, weightKg: v.weightKg, lengthCm: v.lengthCm, widthCm: v.widthCm, heightCm: v.heightCm, stock: v.stock }));
    const r = await request(app)
      .patch(`/api/v1/admin/products/${productId}`)
      .set(bearer(orderAdmin))
      .send({ name, description, shopCategory, category, storeName, sourceUrl, sourceType, domesticShippingJpy, imagePaths: [...imagePaths].reverse(), variants, adminNotes, featured });
    expect(r.body.error?.message).toBeUndefined();
    expect(r.status).toBe(200);
  });

  it('photos already on a product stay valid even when they sit in another folder', async () => {
    const legacy = `products/legacyfolder1/old.jpg`;
    const { db } = await import('../src/firebase');
    const original = (await db().collection('products').doc(productId).get()).data()!.imagePaths;
    await db().collection('products').doc(productId).update({ imagePaths: [legacy] });
    const r = await request(app).patch(`/api/v1/admin/products/${productId}`).set(bearer(orderAdmin)).send({ imagePaths: [legacy] });
    expect(r.status).toBe(200);
    const other = await request(app).patch(`/api/v1/admin/products/${productId}`).set(bearer(orderAdmin)).send({ imagePaths: [legacy, 'products/legacyfolder1/new.jpg'] }).expect(400);
    expect(other.body.error.message).toContain('products/legacyfolder1/new.jpg');
    await db().collection('products').doc(productId).update({ imagePaths: original });
  });

  it('a page that cannot be read still gives a draft to finish by hand', async () => {
    const r = await request(app).post('/api/v1/admin/products/import').set(bearer(orderAdmin)).send({ url: 'https://item.rakuten.co.jp/broken/1/' }).expect(201);
    expect(r.body.importNotes[0]).toContain('tidak bisa diambil');
    expect(r.body.problems).toContain('belum ada foto');
    await request(app).post(`/api/v1/admin/products/${r.body.id}/status`).set(bearer(orderAdmin)).send({ status: 'published' }).expect(409);
  });

  it('a page with no product data says so and points to the Rakuten API', async () => {
    const r = await request(app).post('/api/v1/admin/products/import').set(bearer(orderAdmin)).send({ url: 'https://item.rakuten.co.jp/blank/1/' }).expect(201);
    expect(r.body.importNotes.join(' ')).toContain('tidak berisi data produk');
    expect(r.body.importNotes.join(' ')).toContain('RAKUTEN_APP_ID');
  });

  it('a page captured in the admin browser becomes a draft without fetching the page', async () => {
    const before = pageCalls;
    const html =
      '<title>Amazon.co.jp: ソニー PS5</title><meta property="og:image" content="https://m.media-amazon.com/images/I/og.jpg">';
    const r = await request(app)
      .post('/api/v1/admin/products/import-page')
      .set(bearer(orderAdmin))
      .send({
        url: 'https://www.amazon.co.jp/dp/B0GP9QHQ3Y?ref=x',
        html,
        name: 'ソニー PlayStation 5 デジタル・エディション',
        priceJpy: 55000,
        imageUrls: ['https://m.media-amazon.com/images/I/main.jpg'],
        pageText: '梱包サイズ 45 x 40 x 15 cm; 4.5 kg',
      })
      .expect(201);
    expect(pageCalls).toBe(before);
    expect(r.body.variants[0].priceJpy).toBe(55000);
    expect(r.body.fieldSources.priceJpy).toBe('marketplace');
    expect(r.body.imagePaths.length).toBeGreaterThan(0);
    expect(r.body.originalName).toContain('PlayStation 5');
    // weight and size come from the page's details (梱包サイズ), not from the AI guess (0.3 kg, 20×15×6)
    expect(r.body.variants[0]).toMatchObject({ weightKg: 4.5, lengthCm: 45, widthCm: 40, heightCm: 15 });
    expect(r.body.fieldSources.weightKg).toBe('marketplace');
    expect(r.body.fieldSources.sizeCm).toBe('marketplace');
    expect(r.body.importNotes.join(' ')).toContain('diambil dari info produk toko');
    await request(app).post('/api/v1/admin/products/import-page').set(bearer(orderAdmin)).send({ url: 'https://evil.example/x', html: '' }).expect(400);
    await request(app).post('/api/v1/admin/products/import-page').set(bearer(japanOps)).send({ url: 'https://www.amazon.co.jp/dp/X' }).expect(403);
  });

  it('Amazon "Product Details": package size and weight are used as they are; AI runs again without overwriting them', async () => {
    const r = await request(app)
      .post('/api/v1/admin/products/import-page')
      .set(bearer(orderAdmin))
      .send({
        url: 'https://www.amazon.co.jp/dp/B09C1M5KHT',
        html: '<title>Amazon.co.jp: カシオ F-91W</title>',
        name: 'CASIO F-91WS-2JH',
        priceJpy: 1980,
        imageUrls: ['https://m.media-amazon.com/images/I/watch.jpg'],
        specText: 'Batteries : 1 Lithium Metal batteries required.\nPackage Dimensions \u200f : \u200e 14.71 x 5.51 x 2.39 cm; 21 g\nASIN : B09C1M5KHT',
      })
      .expect(201);
    expect(r.body.variants[0]).toMatchObject({ weightKg: 0.03, lengthCm: 14.7, widthCm: 5.5, heightCm: 2.4 }); // 21 g rounded up
    expect(r.body.fieldSources).toMatchObject({ weightKg: 'marketplace', sizeCm: 'marketplace' });
    const again = await request(app).post(`/api/v1/admin/products/${r.body.id}/ai`).set(bearer(orderAdmin)).expect(200);
    expect(again.body.variants[0]).toMatchObject({ weightKg: 0.03, lengthCm: 14.7 });
    expect(again.body.fieldSources).toMatchObject({ weightKg: 'marketplace', sizeCm: 'marketplace' });
  });

  it('an item weight without packaging is a lower bound: the larger AI estimate wins and is marked AI', async () => {
    const r = await request(app)
      .post('/api/v1/admin/products/import-page')
      .set(bearer(orderAdmin))
      .send({ url: 'https://www.amazon.co.jp/dp/B0ITEMONLY1', name: 'ハンカチ', priceJpy: 500, imageUrls: [], specText: '商品の重量 : 40 g' })
      .expect(201);
    expect(r.body.variants[0].weightKg).toBe(0.3);
    expect(r.body.fieldSources.weightKg).toBe('ai');
    const heavy = await request(app)
      .post('/api/v1/admin/products/import-page')
      .set(bearer(orderAdmin))
      .send({ url: 'https://www.amazon.co.jp/dp/B0ITEMONLY2', name: '鍋', priceJpy: 5000, imageUrls: [], pageText: '本体重量：1.2kg' })
      .expect(201);
    expect(heavy.body.variants[0].weightKg).toBe(1.2);
    expect(heavy.body.fieldSources.weightKg).toBe('marketplace');
    expect(heavy.body.importNotes.join(' ')).toContain('tanpa kemasan');
  });

  it('Yodobashi: imported from the bookmark, shop name instead of the brand, item figures as a lower bound, stock noted', async () => {
    const r = await request(app)
      .post('/api/v1/admin/products/import-page')
      .set(bearer(orderAdmin))
      .send({
        url: 'https://www.yodobashi.com/product/100000001009730565/',
        html: '<title>ヨドバシ.com - ワコム MovinkPad 通販【全品無料配達】</title><script type="application/ld+json">{"@type":"Product","brand":{"name":"ワコム"}}</script>',
        name: 'ワコム WACOM Wacom MovinkPad Pro EVA Edition DTHA140EL0Z',
        priceJpy: 181280,
        available: false,
        imageUrls: ['https://image.yodobashi.com/product/100/000/001/009/730/565/100000001009730565_10201_001.jpg'],
        specText: '重量 : 0.699kg\n幅 : 323mm\n高さ : 5.9mm\n奥行き : 210mm',
      })
      .expect(201);
    expect(r.body).toMatchObject({ storeName: 'Yodobashi', originalName: 'ワコム WACOM Wacom MovinkPad Pro EVA Edition DTHA140EL0Z' });
    // 699 g beats the AI's 0.3 kg; the bare 32.3×21×0.6 cm is smaller than the AI's 20×15×6 packed size
    expect(r.body.variants[0]).toMatchObject({ priceJpy: 181280, weightKg: 0.7, lengthCm: 20, widthCm: 15, heightCm: 6 });
    expect(r.body.fieldSources).toMatchObject({ priceJpy: 'marketplace', weightKg: 'marketplace', sizeCm: 'ai' });
    expect(r.body.importNotes.join(' ')).toContain('sedang habis');
  });

  it('staff corrections are marked manual and kept when AI runs again', async () => {
    const r = await request(app)
      .patch(`/api/v1/admin/products/${productId}`)
      .set(bearer(orderAdmin))
      .send({ name: 'Tokyo Banana Original 8 pcs', domesticShippingJpy: 0 })
      .expect(200);
    expect(r.body.fieldSources.name).toBe('manual');
    const v = r.body.variants[0];
    const sized = await request(app)
      .patch(`/api/v1/admin/products/${productId}`)
      .set(bearer(orderAdmin))
      .send({ variants: [{ id: v.id, label: v.label, priceJpy: v.priceJpy, weightKg: v.weightKg, lengthCm: 10, widthCm: 10, heightCm: 5, stock: null }] })
      .expect(200);
    expect(sized.body.fieldSources.sizeCm).toBe('manual');
    expect(sized.body.variants[0]).toMatchObject({ lengthCm: 10, billableKg: 0.3 });
    const again = await request(app).post(`/api/v1/admin/products/${productId}/ai`).set(bearer(orderAdmin)).expect(200);
    expect(again.body.name).toBe('Tokyo Banana Original 8 pcs');
    expect(again.body.variants[0]).toMatchObject({ lengthCm: 10, widthCm: 10, heightCm: 5 });
  });

  it('offline product: empty draft, photo, then AI fills name, price and weight', async () => {
    const r = await request(app).post('/api/v1/admin/products').set(bearer(orderAdmin)).send({ storeName: 'Daiso' }).expect(201);
    const id = r.body.id as string;
    expect(r.body.sourceType).toBe('offline');
    await request(app).patch(`/api/v1/admin/products/${id}`).set(bearer(orderAdmin)).send({ imagePaths: [`products/other/x.jpg`] }).expect(400);
    const path = `products/${id}/foto.png`;
    const { storageBucket } = await import('../src/firebase');
    await storageBucket().file(path).save(PNG, { contentType: 'image/png', resumable: false });
    await request(app).patch(`/api/v1/admin/products/${id}`).set(bearer(orderAdmin)).send({ imagePaths: [path] }).expect(200);
    const ai = await request(app).post(`/api/v1/admin/products/${id}/ai`).set(bearer(orderAdmin)).expect(200);
    expect(ai.body).toMatchObject({ name: 'Gantungan kunci Daiso', fieldSources: { name: 'ai', priceJpy: 'ai', weightKg: 'ai' } });
    expect(ai.body.variants[0]).toMatchObject({ priceJpy: 110, weightKg: 0.3 });
  });

  it('drafts are not in the shop; publishing lists them', async () => {
    let list = await request(app).get('/api/v1/store/products').expect(200);
    expect(list.body.products).toHaveLength(0);
    await request(app).post(`/api/v1/admin/products/${productId}/status`).set(bearer(orderAdmin)).send({ status: 'published' }).expect(200);
    list = await request(app).get('/api/v1/store/products').expect(200);
    expect(list.body.products).toHaveLength(1);
    expect(list.body.categories).toEqual(['snack']);
    const card = list.body.products[0];
    expect(card).toMatchObject({ id: productId, name: 'Tokyo Banana Original 8 pcs', soldOut: false });
    // never leak internal fields
    const raw = JSON.stringify(list.body);
    expect(raw).not.toContain('priceJpy');
    expect(raw).not.toContain('rakuten');
    // the shop the item is bought from stays internal
    expect(raw).not.toContain('Tokyo Banana Shop');
    expect(card).not.toHaveProperty('storeName');
    const detail = await request(app).get(`/api/v1/store/products/${card.slug}`).expect(200);
    expect(detail.body.variants[0]).toMatchObject({ id: 'std', available: true, stockLeft: null });
    expect(JSON.stringify(detail.body)).not.toContain('priceJpy');
    expect(JSON.stringify(detail.body)).not.toContain('adminNotes');
    expect(detail.body).not.toHaveProperty('storeName');
  });

  it('japan ops can read the catalog (source links) but not edit', async () => {
    await request(app).get(`/api/v1/admin/products/${productId}`).set(bearer(japanOps)).expect(200);
    await request(app).patch(`/api/v1/admin/products/${productId}`).set(bearer(japanOps)).send({ name: 'x' }).expect(403);
    await request(app).get('/api/v1/admin/products').set(bearer(finance)).expect(403);
  });
});

describe('cart and checkout', () => {
  let productId = '';
  let slug = '';

  beforeAll(async () => {
    const r = await request(app).post('/api/v1/admin/products/import').set(bearer(orderAdmin)).send({ url: 'https://jp.mercari.com/item/m1' }).expect(201);
    productId = r.body.id;
    await request(app)
      .patch(`/api/v1/admin/products/${productId}`)
      .set(bearer(orderAdmin))
      .send({ variants: [{ id: 'std', label: 'Bekas, kondisi bagus', priceJpy: 3000, weightKg: 0.5, stock: 1 }] })
      .expect(200);
    const p = await request(app).post(`/api/v1/admin/products/${productId}/status`).set(bearer(orderAdmin)).send({ status: 'published' }).expect(200);
    slug = p.body.slug;
  });

  it('quotes a cart without login, with the cargo minimum as its own amount', async () => {
    const r = await request(app).post('/api/v1/store/quote').send({ items: [{ productId, variantId: 'std', quantity: 1 }] }).expect(200);
    expect(r.body.totalWeightKg).toBe(0.5);
    expect(r.body.chargeableKg).toBe(1);
    expect(r.body.cargoAdjustmentIdr).toBe(147_500); // 0.5 kg more × Rp295.000
    expect(r.body.totalIdr).toBe(r.body.listedTotalIdr + r.body.cargoAdjustmentIdr);
    const tooMany = await request(app).post('/api/v1/store/quote').send({ items: [{ productId, variantId: 'std', quantity: 2 }] }).expect(200);
    expect(tooMany.body.problems[0].message).toBe('Stok tinggal 1');
  });

  it('checkout needs login, a customer account and the price the shopper saw', async () => {
    const items = [{ productId, variantId: 'std', quantity: 1 }];
    await request(app).post('/api/v1/store/checkout').send({ items }).expect(401);
    await request(app).post('/api/v1/store/checkout').set(bearer(orderAdmin)).send({ items }).expect(403);
    await request(app).post('/api/v1/store/checkout').set(bearer(customer)).send({ items, expectedTotalIdr: 1 }).expect(409);
  });

  let orderId = '';
  it('creates an order waiting for payment with an accepted quotation, and reserves stock', async () => {
    const quote = await request(app).post('/api/v1/store/quote').send({ items: [{ productId, variantId: 'std', quantity: 1 }] }).expect(200);
    const r = await request(app)
      .post('/api/v1/store/checkout')
      .set(bearer(customer))
      .send({ items: [{ productId, variantId: 'std', quantity: 1 }], expectedTotalIdr: quote.body.totalIdr })
      .expect(201);
    orderId = r.body.id;
    expect(r.body.totalIdr).toBe(quote.body.totalIdr);
    const order = (await db().collection('orders').doc(orderId).get()).data()!;
    expect(order).toMatchObject({ source: 'store', status: 'awaiting_payment', totalIdr: quote.body.totalIdr, paidIdr: 0 });
    const q = (await db().collection('quotations').doc(order.currentQuotationId).get()).data()!;
    expect(q.status).toBe('accepted');
    expect(q.cargo.chargeableKg).toBe(1);
    const items = await db().collection('orders').doc(orderId).collection('items').get();
    expect(items.docs[0]!.data()).toMatchObject({ priceJpy: 3000, productId, productStatus: 'waiting_for_purchase', url: '' });
    expect(q.lines[0].itemId).toBe(items.docs[0]!.id);
    // the one-off item is now sold out
    const detail = await request(app).get(`/api/v1/store/products/${slug}`).expect(200);
    expect(detail.body.soldOut).toBe(true);
    await request(app).post('/api/v1/store/checkout').set(bearer(customer)).send({ items: [{ productId, variantId: 'std', quantity: 1 }] }).expect(409);
  });

  it('payment then follows the normal flow', async () => {
    const order = (await db().collection('orders').doc(orderId).get()).data()!;
    await request(app)
      .post(`/api/v1/orders/${orderId}/payments`)
      .set(bearer(customer))
      .send({ quotationId: order.currentQuotationId, methodId: 'bca', amountIdr: order.totalIdr, paidAt: new Date().toISOString(), proofPath: `payments/${customer.uid}/bukti.jpg` })
      .expect(201);
    expect((await db().collection('orders').doc(orderId).get()).data()!.status).toBe('payment_verification');
  });

  it('cancelling an unpaid shop order puts the stock back', async () => {
    // second product, limited stock 2
    const r = await request(app).post('/api/v1/admin/products/import').set(bearer(orderAdmin)).send({ url: 'https://jp.mercari.com/item/m2' }).expect(201);
    const pid = r.body.id;
    await request(app).patch(`/api/v1/admin/products/${pid}`).set(bearer(orderAdmin)).send({ variants: [{ id: 'std', label: 'Baru', priceJpy: 500, weightKg: 0.2, stock: 2 }] }).expect(200);
    await request(app).post(`/api/v1/admin/products/${pid}/status`).set(bearer(orderAdmin)).send({ status: 'published' }).expect(200);
    const c = await request(app).post('/api/v1/store/checkout').set(bearer(customer)).send({ items: [{ productId: pid, variantId: 'std', quantity: 2 }] }).expect(201);
    expect((await db().collection('products').doc(pid).get()).data()!).toMatchObject({ status: 'sold_out' });
    await request(app).post(`/api/v1/orders/${c.body.id}/cancel`).set(bearer(customer)).send({}).expect(200);
    const p = (await db().collection('products').doc(pid).get()).data()!;
    expect(p.status).toBe('published');
    expect(p.variants[0].stock).toBe(2);
    const order = (await db().collection('orders').doc(c.body.id).get()).data()!;
    expect(order).toMatchObject({ status: 'cancelled', stockReleased: true });
    const q = (await db().collection('quotations').doc(order.currentQuotationId).get()).data()!;
    expect(q.status).toBe('cancelled');
  });

  it('super admin can archive; archived products disappear from the shop', async () => {
    await request(app).post(`/api/v1/admin/products/${productId}/status`).set(bearer(superAdmin)).send({ status: 'archived' }).expect(200);
    await request(app).get(`/api/v1/store/products/${slug}`).expect(404);
  });

  it('import and AI were called through the fakes only', () => {
    expect(pageCalls).toBeGreaterThan(0);
    expect(aiCalls).toBeGreaterThan(0);
  });
});

describe('variants with their own photos (Amazon colour/size)', () => {
  let id = '';
  const capture = {
    url: 'https://www.amazon.co.jp/dp/B0AAAAAAA1?th=1',
    html: '<title>Amazon.co.jp: Tシャツ</title>',
    name: 'ベーシック Tシャツ',
    priceJpy: 1980,
    imageUrls: ['https://m.media-amazon.com/images/I/black-1.jpg'],
    pageText: '綿100%',
    variants: {
      optionNames: ['カラー', 'サイズ'],
      items: [
        { key: 'B0AAAAAAA1', options: ['ブラック', 'M'], priceJpy: 1980, imageUrls: ['https://m.media-amazon.com/images/I/black-1.jpg', 'https://m.media-amazon.com/images/I/black-2.jpg'], available: true },
        { key: 'B0AAAAAAA2', options: ['ブラック', 'L'], priceJpy: 2180, imageUrls: ['https://m.media-amazon.com/images/I/black-1.jpg'], available: true },
        { key: 'B0AAAAAAA3', options: ['ホワイト', 'M'], priceJpy: null, imageUrls: ['https://m.media-amazon.com/images/I/white-1.jpg'], available: true },
        { key: 'B0AAAAAAA4', options: ['ホワイト', 'L'], priceJpy: 2180, imageUrls: ['https://m.media-amazon.com/images/I/white-1.jpg'], available: false },
      ],
    },
  };

  it('a captured page with variants becomes one product with a variant per colour/size', async () => {
    const r = await request(app).post('/api/v1/admin/products/import-page').set(bearer(orderAdmin)).send(capture).expect(201);
    id = r.body.id;
    expect(r.body.optionNames).toEqual(['Warna', 'Ukuran']);
    expect(r.body.variants).toHaveLength(4);
    const [bm, bl, wm, wl] = r.body.variants;
    expect(bm).toMatchObject({ id: 'B0AAAAAAA1', options: ['Hitam', 'M'], label: 'Hitam / M', priceJpy: 1980, weightKg: 0.3, heightCm: 5, stock: null });
    expect(bl).toMatchObject({ options: ['Hitam', 'L'], priceJpy: 2180, weightKg: 0.5, heightCm: 8 });
    expect(wm).toMatchObject({ options: ['Putih', 'M'], priceJpy: 1980 }); // no price on its page: main price, flagged
    expect(wl).toMatchObject({ stock: 0 });
    expect(bm.imagePaths).toHaveLength(2);
    // the same photo is stored once and shared
    expect(bl.imagePaths[0]).toBe(bm.imagePaths[0]);
    expect(wm.imagePaths[0]).not.toBe(bm.imagePaths[0]);
    for (const p of [...bm.imagePaths, ...wm.imagePaths]) expect(p.startsWith(`products/${id}/`)).toBe(true);
    expect(r.body.importNotes.join(' ')).toContain('4 varian');
    expect(r.body.fieldSources.weightKg).toBe('ai');

    expect(r.body.importNotes.join(' ')).toContain('tanpa harga');
    expect(r.body.problems).toEqual([]);
  });

  it("each Amazon variant uses its own details page; a variant without one falls back to AI", async () => {
    const items = capture.variants.items.map((v, i) => ({ ...v, specText: i === 0 ? '梱包サイズ : 25 x 18 x 2 cm; 180 g' : i === 1 ? '梱包サイズ : 27 x 20 x 3 cm; 230 g' : '' }));
    const r = await request(app)
      .post('/api/v1/admin/products/import-page')
      .set(bearer(orderAdmin))
      .send({ ...capture, url: 'https://www.amazon.co.jp/dp/B0AAAAAAA1?th=2', variants: { ...capture.variants, items } })
      .expect(201);
    const [bm, bl, wm] = r.body.variants;
    expect(bm).toMatchObject({ weightKg: 0.18, lengthCm: 25, heightCm: 2 });
    expect(bl).toMatchObject({ weightKg: 0.23, lengthCm: 27, heightCm: 3 });
    expect(wm).toMatchObject({ weightKg: 0.3, heightCm: 5 }); // its page could not be read: AI
    expect(r.body.fieldSources.weightKg).toBe('ai'); // mixed: still asks for a check
    expect(r.body.importNotes.join(' ')).toContain('Berat (2 dari 4 varian) diambil dari info produk toko');
  });

  it('saving the form keeps variant photos; foreign photos and incomplete options are refused', async () => {
    const p = (await request(app).get(`/api/v1/admin/products/${id}`).set(bearer(orderAdmin)).expect(200)).body;
    const variants = p.variants.map(({ priceIdr, billableKg, ...v }: Record<string, unknown>) => v);
    await request(app).patch(`/api/v1/admin/products/${id}`).set(bearer(orderAdmin)).send({ optionNames: p.optionNames, imagePaths: p.imagePaths, variants }).expect(200);
    const foreign = variants.map((v: any, i: number) => (i === 0 ? { ...v, imagePaths: ['products/OtherProduct1/x.jpg'] } : v));
    const bad = await request(app).patch(`/api/v1/admin/products/${id}`).set(bearer(orderAdmin)).send({ variants: foreign }).expect(400);
    expect(bad.body.error.message).toContain('products/OtherProduct1/x.jpg');
    const missing = variants.map((v: any, i: number) => (i === 0 ? { ...v, options: ['Hitam'] } : v));
    await request(app).patch(`/api/v1/admin/products/${id}`).set(bearer(orderAdmin)).send({ variants: missing }).expect(400);
    const dup = variants.map((v: any, i: number) => (i === 1 ? { ...v, options: ['Hitam', 'M'] } : v));
    await request(app).patch(`/api/v1/admin/products/${id}`).set(bearer(orderAdmin)).send({ variants: dup }).expect(400);
    // renaming an option value renames the variant
    const renamed = variants.map((v: any, i: number) => (i === 0 ? { ...v, options: ['Hitam Pekat', 'M'] } : v));
    const ok = await request(app).patch(`/api/v1/admin/products/${id}`).set(bearer(orderAdmin)).send({ variants: renamed }).expect(200);
    expect(ok.body).toBeTruthy();
    const after = (await request(app).get(`/api/v1/admin/products/${id}`).set(bearer(orderAdmin)).expect(200)).body;
    expect(after.variants[0].label).toBe('Hitam Pekat / M');
  });

  it('the shop shows options and each variant with its own photos; the cart names the variant', async () => {
    await request(app).post(`/api/v1/admin/products/${id}/status`).set(bearer(orderAdmin)).send({ status: 'published' }).expect(200);
    const list = await request(app).get('/api/v1/store/products').expect(200);
    const card = list.body.products.find((c: any) => c.id === id);
    expect(card.variantCount).toBe(4);
    expect(card.imagePath).toBeTruthy();
    const d = (await request(app).get(`/api/v1/store/products/${card.slug}`).expect(200)).body;
    expect(d.optionNames).toEqual(['Warna', 'Ukuran']);
    expect(d.variants[1]).toMatchObject({ options: ['Hitam', 'L'], label: 'Hitam / L', available: true });
    expect(d.variants[1].imagePaths.length).toBeGreaterThan(0);
    expect(d.variants[3]).toMatchObject({ available: false });
    expect(d.variants[1].priceIdr).toBeGreaterThan(d.variants[0].priceIdr); // heavier and dearer
    const q = await request(app)
      .post('/api/v1/store/quote')
      .send({ items: [{ productId: id, variantId: 'B0AAAAAAA2', quantity: 1 }] })
      .expect(200);
    expect(q.body.lines[0].name).toContain('(Hitam / L)');
  });
});
