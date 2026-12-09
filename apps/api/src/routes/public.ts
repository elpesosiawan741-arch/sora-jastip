import { Router } from 'express';
import { fillLegalPlaceholders, legalPageFromSlug, type LegalSettings } from '@sora/shared';
import { getGeneral, getSettings } from '../services/settings';
import { notFound } from '../http';

export const publicRouter = Router();

publicRouter.get('/settings', async (_req, res) => {
  const general = await getGeneral();
  const v = general.value;
  res.json({
    businessName: v.businessName,
    whatsappNumber: v.whatsappNumber,
    supportEmail: v.supportEmail,
    paymentMethods: v.paymentMethods.filter((m) => m.active),
  });
});

/** Policy pages (terms, privacy, refund, prohibited items) with business details filled in from Setting Umum. */
publicRouter.get('/legal/:slug', async (req, res) => {
  const page = legalPageFromSlug(String(req.params.slug));
  if (!page) throw notFound('Halaman tidak ditemukan');
  const [legal, general] = await Promise.all([getSettings<LegalSettings>('legal'), getGeneral()]);
  const g = general.value;
  const p = legal.value.pages[page];
  res.set('Cache-Control', 'public, max-age=300');
  res.json({
    page,
    title: p.title,
    body: fillLegalPlaceholders(p.body, { businessName: g.businessName, whatsapp: g.whatsappNumber, email: g.supportEmail, website: g.customerSiteUrl ?? '' }),
    updatedAt: legal.updatedAt,
    version: legal.version,
  });
});
