import { z } from 'zod';
import { cargoOptions, priceProductLine, type CargoOption, type CargoSettings, type PricingSettings, type ShippingMode } from './pricing';

const side = z.coerce.number().positive().max(300).nullish();

/** Input of the public price calculator on the landing page. */
export const publicEstimateSchema = z.object({
  priceJpy: z.coerce.number().int().min(1, 'Isi harga barang').max(10_000_000, 'Harga terlalu besar'),
  weightKg: z.coerce.number().positive('Isi perkiraan berat').max(100, 'Berat maksimal 100 kg'),
  lengthCm: side,
  widthCm: side,
  heightCm: side,
});
export type PublicEstimateInput = z.output<typeof publicEstimateSchema>;

export interface PublicEstimateOption {
  mode: ShippingMode;
  chargeableKg: number;
  cargoIdr: number;
  repackFeeIdr: number;
  etaText: string;
  totalIdr: number;
}

/** The same amounts a customer sees on a quotation, never the markup percent, tiers, or internal cargo cost. */
export interface PublicEstimate {
  rate: number;
  tariffPerKg: number;
  productIdr: number;
  serviceIdr: number;
  langsung: PublicEstimateOption;
  /** Null when Hemat is switched off in settings. */
  hemat: PublicEstimateOption | null;
}

/** One item, no category rule: an indication before the team has reviewed the product. */
export function publicEstimate(input: PublicEstimateInput, pricing: PricingSettings, cargo: CargoSettings): PublicEstimate {
  const line = priceProductLine({ priceJpy: input.priceJpy, quantity: 1 }, pricing);
  const { lengthCm, widthCm, heightCm } = input;
  const size = lengthCm && widthCm && heightCm ? { lengthCm, widthCm, heightCm } : null;
  const options = cargoOptions(input.weightKg, size, cargo);
  const view = (o: CargoOption): PublicEstimateOption => ({
    mode: o.mode,
    chargeableKg: o.chargeableKg,
    cargoIdr: o.cargoIdr,
    repackFeeIdr: o.repackFeeIdr,
    etaText: o.etaText,
    totalIdr: line.totalIdr + o.totalIdr,
  });
  return {
    rate: line.rate,
    tariffPerKg: cargo.customerTariffPerKg,
    productIdr: line.productIdr,
    serviceIdr: line.markupIdr,
    langsung: view(options.langsung),
    hemat: options.hemat && view(options.hemat),
  };
}
