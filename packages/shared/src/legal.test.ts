import { describe, expect, it } from 'vitest';
import { DEFAULT_LEGAL, fillLegalPlaceholders, legalPageFromSlug, legalSettingsSchema, parseLegal, splitTodo } from './legal';

describe('legal pages', () => {
  it('parses headings, paragraphs and bullets', () => {
    expect(parseLegal('Intro line\ncontinues\n\n## Judul\n- satu\n- dua\nPenutup')).toEqual([
      { type: 'p', text: 'Intro line continues' },
      { type: 'h', text: 'Judul' },
      { type: 'ul', items: ['satu', 'dua'] },
      { type: 'p', text: 'Penutup' },
    ]);
  });
  it('fills business placeholders and marks missing ones as to-do', () => {
    const t = fillLegalPlaceholders('{{businessName}} · {{whatsapp}}', { businessName: 'Sora', whatsapp: '', email: '', website: '' });
    expect(t).toBe('Sora · [[nomor WhatsApp]]');
    expect(splitTodo(t)).toEqual([{ text: 'Sora · ', todo: false }, { text: 'nomor WhatsApp', todo: true }]);
  });
  it('maps slugs and validates the default drafts', () => {
    expect(legalPageFromSlug('barang-terlarang')).toBe('prohibited');
    expect(legalPageFromSlug('x')).toBeNull();
    expect(() => legalSettingsSchema.parse(DEFAULT_LEGAL)).not.toThrow();
  });
});
