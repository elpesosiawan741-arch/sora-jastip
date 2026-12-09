import { Router } from 'express';
import { getGeneral } from '../services/settings';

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
