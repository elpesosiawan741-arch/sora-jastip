import { describe, expect, it } from 'vitest';
import { checkProductUrl, createOrderSchema, normalizeWhatsapp, profileInputSchema, cleanText } from './schemas';
import { canTransition } from './status';
import { hasPermission } from './roles';

describe('checkProductUrl', () => {
  it('accepts marketplace URLs', () => {
    expect(checkProductUrl('https://jp.mercari.com/item/m123').ok).toBe(true);
    expect(checkProductUrl('https://www.amazon.co.jp/dp/B000').ok).toBe(true);
  });
  it('rejects unsupported schemes, IPs, localhost and credentials', () => {
    for (const bad of [
      'javascript:alert(1)',
      'file:///etc/passwd',
      'ftp://example.com/x',
      'http://127.0.0.1/admin',
      'http://169.254.169.254/latest/meta-data',
      'http://localhost:8080',
      'http://[::1]/',
      'https://user:pass@example.com',
      'http://metadata.internal/',
      'not a url',
    ]) {
      expect(checkProductUrl(bad).ok, bad).toBe(false);
    }
  });
});

describe('normalizeWhatsapp', () => {
  it('normalises Indonesian numbers', () => {
    expect(normalizeWhatsapp('0812-3456-7890')).toBe('6281234567890');
    expect(normalizeWhatsapp('+62 812 3456 7890')).toBe('6281234567890');
    expect(normalizeWhatsapp('81234567890')).toBe('6281234567890');
  });
  it('rejects non-mobile numbers', () => {
    expect(normalizeWhatsapp('021123456')).toBeNull();
    expect(normalizeWhatsapp('abc')).toBeNull();
  });
});

describe('createOrderSchema', () => {
  it('cleans and validates items', () => {
    const r = createOrderSchema.parse({
      items: [{ url: 'https://jp.mercari.com/item/m1', name: '  Tas\u0000  ', quantity: '2' }],
    });
    expect(r.items[0]?.name).toBe('Tas');
    expect(r.items[0]?.quantity).toBe(2);
    expect(r.items[0]?.imagePaths).toEqual([]);
  });
  it('rejects bad image paths and empty item lists', () => {
    expect(createOrderSchema.safeParse({ items: [] }).success).toBe(false);
    expect(
      createOrderSchema.safeParse({
        items: [{ url: 'https://a.jp/x', quantity: 1, imagePaths: ['payments/abc123/x.jpg'] }],
      }).success,
    ).toBe(false);
  });
});

describe('profileInputSchema', () => {
  it('requires a name and valid WhatsApp', () => {
    expect(profileInputSchema.safeParse({ name: 'A', whatsapp: '0812345678' }).success).toBe(false);
    expect(profileInputSchema.parse({ name: 'Budi', whatsapp: '081234567890' }).whatsapp).toBe('6281234567890');
  });
});

describe('cleanText', () => {
  it('strips control characters', () => {
    expect(cleanText(' a\u0007b\n ')).toBe('a\u0007b'.replace('\u0007', ''));
  });
});

describe('status transitions', () => {
  it('allows forward steps and blocks skipping', () => {
    expect(canTransition('new_request', 'under_review')).toBe(true);
    expect(canTransition('new_request', 'delivered')).toBe(false);
    expect(canTransition('completed', 'cancelled')).toBe(false);
  });
});

describe('permissions', () => {
  it('super admin can do everything; others are limited', () => {
    expect(hasPermission('super_admin', 'pricing.edit')).toBe(true);
    expect(hasPermission('order_admin', 'pricing.edit')).toBe(false);
    expect(hasPermission('finance', 'cargo.readInternal')).toBe(true);
    expect(hasPermission('customer', 'orders.read')).toBe(false);
  });
});
