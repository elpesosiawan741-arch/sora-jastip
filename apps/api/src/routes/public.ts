import { Router } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { fillLegalPlaceholders, legalPageFromSlug, publicEstimate, publicEstimateSchema, type LegalSettings } from '@sora/shared';
import { getCargo, getGeneral, getPricing, getSettings } from '../services/settings';
import { env } from '../env';
import { notFound, parse } from '../http';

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

const estimateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: env.isTest ? 1000 : 60,
  keyGenerator: (req) => ipKeyGenerator(req.ip ?? '0.0.0.0'),
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { code: 'rate_limited', message: 'Terlalu banyak permintaan. Coba lagi sebentar.' } },
});

/** Price calculator on the landing page: customer-facing amounts from the current settings, no login. */
publicRouter.post('/estimate', estimateLimiter, async (req, res) => {
  const input = parse(publicEstimateSchema, req.body);
  const [pricing, cargo] = await Promise.all([getPricing(), getCargo()]);
  res.json(publicEstimate(input, pricing.value, cargo.value));
});
