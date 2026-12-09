import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_LEGAL } from '@sora/shared';
import { app, bearer, createUser, resetEmulators, seed, type TestUser } from './helpers';

let superAdmin: TestUser;
let finance: TestUser;

beforeAll(async () => {
  await resetEmulators();
  await seed();
  [superAdmin, finance] = await Promise.all([createUser('legal-owner@example.com', 'super_admin'), createUser('legal-fin@example.com', 'finance')]);
});

describe('policy pages', () => {
  it('serves the seeded drafts publicly with business details filled in', async () => {
    const r = await request(app).get('/api/v1/public/legal/syarat-layanan').expect(200);
    expect(r.body.title).toBe('Syarat layanan');
    expect(r.body.body).not.toContain('{{');
    expect(r.body.body).toContain('1 kg');
    await request(app).get('/api/v1/public/legal/tidak-ada').expect(404);
  });

  it('only Super Admin edits them, with validation and a new version', async () => {
    const value = structuredClone(DEFAULT_LEGAL);
    value.pages.prohibited.body = '## Dilarang\n- Baterai lepas\n- Senjata dan replika senjata';
    await request(app).put('/api/v1/admin/settings/legal').set(bearer(finance)).send({ value, reason: 'Daftar dari mitra kargo' }).expect(403);
    const bad = structuredClone(value);
    bad.pages.terms.body = 'pendek';
    await request(app).put('/api/v1/admin/settings/legal').set(bearer(superAdmin)).send({ value: bad, reason: 'Coba' }).expect(400);
    const ok = await request(app).put('/api/v1/admin/settings/legal').set(bearer(superAdmin)).send({ value, reason: 'Daftar dari mitra kargo' }).expect(200);
    expect(ok.body.version).toBe(2);
    const r = await request(app).get('/api/v1/public/legal/barang-terlarang').expect(200);
    expect(r.body.body).toContain('Baterai lepas');
    expect(r.body.version).toBe(2);
  });
});
