import { Router } from 'express';
import {
  cargoCustomerCharge,
  cargoInternalCost,
  chargeableWeight,
  hasPermission,
  priceProductLine,
  pricingPreviewSchema,
} from '@sora/shared';
import { badRequest, parse } from '../../http';
import { requirePermission, requireUser } from '../../middleware/auth';
import { getCargo, getPricing } from '../../services/settings';

export const adminPricingRouter = Router();

/** Calculator using the current settings. Phase 2 quotations reuse the same engine and snapshot the settings. */
adminPricingRouter.post('/preview', requirePermission('pricing.read'), async (req, res) => {
  const user = requireUser(req);
  const input = parse(pricingPreviewSchema, req.body);
  const [pricing, cargo] = await Promise.all([getPricing(), getCargo()]);
  let product;
  try {
    product = priceProductLine(
      { priceJpy: input.priceJpy, quantity: input.quantity, category: input.category || null },
      pricing.value,
    );
  } catch (e) {
    throw badRequest((e as Error).message);
  }

  let cargoResult = null;
  if (input.weightKg != null && input.weightKg > 0) {
    const dims =
      input.lengthCm && input.widthCm && input.heightCm
        ? { lengthCm: input.lengthCm, widthCm: input.widthCm, heightCm: input.heightCm }
        : null;
    const w = chargeableWeight(input.weightKg, dims, cargo.value);
    const customerCharge = cargoCustomerCharge(w.chargeableKg, cargo.value);
    cargoResult = {
      ...w,
      customerChargeIdr: customerCharge,
      ...(hasPermission(user.role, 'cargo.readInternal')
        ? {
            internalCostIdr: cargoInternalCost(w.chargeableKg, cargo.value),
            marginIdr: customerCharge - cargoInternalCost(w.chargeableKg, cargo.value),
          }
        : {}),
    };
  }

  res.json({
    pricingVersion: pricing.version,
    cargoVersion: cargo.version,
    product,
    cargo: cargoResult,
    estimatedTotalIdr: product.totalIdr + (cargoResult?.customerChargeIdr ?? 0),
  });
});
