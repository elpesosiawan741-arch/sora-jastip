import { FieldValue, Timestamp, type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import {
  buildQuotation,
  canTransition,
  hasPermission,
  hematRules,
  type CargoSettings,
  type OrderStatus,
  type PricingSettings,
  type QuoteResult,
  type ShippingMode,
  type quotationInputSchema,
} from '@sora/shared';
import type { z } from 'zod';
import { db } from '../firebase';
import { badRequest, conflict, forbidden, notFound } from '../http';
import type { AuthUser } from '../middleware/auth';
import { writeAudit } from './audit';
import { getCargo, getGeneral, getPricing } from './settings';

type QuotationInput = z.output<typeof quotationInputSchema>;

/** Order statuses from which staff may send a (new) quotation. */
const QUOTABLE: OrderStatus[] = ['under_review', 'quotation_sent'];

/**
 * Splits a quote into what the customer may see and what stays internal.
 * Customer lines show one price per product line (product + service fee), never the markup or rate.
 */
export function customerView(q: QuoteResult, etaText?: string) {
  return {
    lines: q.lines.map((l) => ({
      itemId: l.itemId,
      position: l.position,
      name: l.name,
      quantity: l.quantity,
      priceJpy: l.priceJpy,
      lineTotalIdr: l.lineTotalIdr,
    })),
    extras: q.extras,
    cargo: q.cargo
      ? {
          estimatedWeightKg: q.cargo.estimatedWeightKg,
          dimensions: q.cargo.dimensions,
          volumetricKg: q.cargo.volumetricKg,
          chargeableKg: q.cargo.chargeableKg,
          tariffPerKg: q.cargo.tariffPerKg,
          amountIdr: q.cargo.amountIdr,
          mode: q.cargo.mode ?? 'langsung',
          ...(q.cargo.mode === 'hemat' ? { quotedWeightKg: q.cargo.quotedWeightKg, repackFeeIdr: q.cargo.repackFeeIdr ?? 0 } : {}),
          ...(etaText ? { etaText } : {}),
        }
      : null,
    serviceCharge: q.serviceCharge,
    adjustmentIdr: q.adjustment?.amountIdr ?? 0,
    totals: {
      itemsIdr: q.totals.productIdr + q.totals.markupIdr,
      extrasIdr: q.totals.extrasIdr,
      cargoIdr: q.totals.cargoIdr,
      serviceIdr: q.totals.serviceIdr,
      adjustmentIdr: q.totals.adjustmentIdr,
      totalIdr: q.totals.totalIdr,
      dueNowIdr: q.totals.dueNowIdr,
      dueLaterIdr: q.totals.dueLaterIdr,
    },
    paymentPolicy: q.paymentPolicy,
  };
}

async function loadQuoteItems(orderRef: DocumentReference, tx?: Transaction) {
  const q = orderRef.collection('items').orderBy('position');
  const snap = tx ? await tx.get(q) : await q.get();
  const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Record<string, unknown> & { id: string });
  const missing = items.filter((i) => i.priceJpy === null || i.priceJpy === undefined);
  if (items.length === 0) throw conflict('Order tidak punya produk');
  if (missing.length) {
    throw conflict(`Isi harga JPY dulu untuk produk #${missing.map((m) => (m.position as number) + 1).join(', #')}`);
  }
  return items
    .filter((i) => i.productStatus !== 'cancelled')
    .map((i) => ({
      itemId: i.id,
      position: i.position as number,
      name: (i.name as string) || `Produk #${(i.position as number) + 1}`,
      quantity: i.quantity as number,
      priceJpy: i.priceJpy as number,
      category: (i.category as string) || null,
    }));
}

function quoteInput(items: Awaited<ReturnType<typeof loadQuoteItems>>, input: QuotationInput, mode: ShippingMode = 'langsung') {
  return {
    items,
    extras: input.extras,
    cargo: input.cargo ? { estimatedWeightKg: input.cargo.estimatedWeightKg, dimensions: input.cargo.dimensions, mode } : null,
    serviceChargeIdr: input.serviceChargeIdr,
    serviceChargeLabel: input.serviceChargeLabel,
    adjustment: input.adjustment,
  };
}

function build(input: Parameters<typeof buildQuotation>[0], p: PricingSettings, c: CargoSettings, policy: Parameters<typeof buildQuotation>[3]) {
  try {
    return buildQuotation(input, p, c, policy);
  } catch (e) {
    throw badRequest((e as Error).message);
  }
}

/**
 * The main quote is Langsung. When Hemat is switched on and the admin allows it for this order
 * (and there is a cargo estimate), the Hemat version is built too so the customer can choose.
 */
function buildBoth(
  items: Awaited<ReturnType<typeof loadQuoteItems>>,
  input: QuotationInput,
  p: PricingSettings,
  c: CargoSettings,
  policy: Parameters<typeof buildQuotation>[3],
) {
  const langsung = build(quoteInput(items, input, 'langsung'), p, c, policy);
  const h = hematRules(c);
  const offerHemat = h.hematEnabled && !!input.cargo && input.cargo.allowHemat !== false;
  const hemat = offerHemat ? build(quoteInput(items, input, 'hemat'), p, c, policy) : null;
  return { langsung, hemat, eta: { langsung: h.langsungEtaText, hemat: h.hematEtaText } };
}

function hematOptionView(hemat: QuoteResult | null, eta: string) {
  if (!hemat?.cargo) return null;
  const v = customerView(hemat, eta);
  return { cargo: v.cargo!, totals: v.totals };
}

/** Dry run for the admin builder: same maths as createQuotation, nothing is saved. */
export async function previewQuotation(actor: AuthUser, orderId: string, input: QuotationInput) {
  if (input.adjustment && !hasPermission(actor.role, 'quotations.adjust')) {
    throw forbidden('Hanya Super Admin yang boleh memberi penyesuaian harga');
  }
  const orderRef = db().collection('orders').doc(orderId);
  const orderSnap = await orderRef.get();
  if (!orderSnap.exists) throw notFound('Order tidak ditemukan');
  const [items, pricing, cargo, general] = await Promise.all([loadQuoteItems(orderRef), getPricing(), getCargo(), getGeneral()]);
  const both = buildBoth(items, input, pricing.value, cargo.value, general.value.paymentPolicy);
  const q = both.langsung;
  const canSeeCargoCost = hasPermission(actor.role, 'cargo.readInternal');
  return {
    customer: { ...customerView(q, both.eta.langsung), hematOption: hematOptionView(both.hemat, both.eta.hemat) },
    internal: {
      rate: q.rate,
      lines: q.lines,
      productMarkupIdr: q.internal.productMarkupIdr,
      ...(canSeeCargoCost ? { cargoInternalCostIdr: q.internal.cargoInternalCostIdr, cargoMarginIdr: q.internal.cargoMarginIdr } : {}),
      ...(canSeeCargoCost && both.hemat
        ? { hematCargoInternalCostIdr: both.hemat.internal.cargoInternalCostIdr, hematCargoMarginIdr: both.hemat.internal.cargoMarginIdr }
        : {}),
    },
    pricingVersion: pricing.version,
    cargoVersion: cargo.version,
  };
}

export async function createQuotation(actor: AuthUser, orderId: string, input: QuotationInput, ip?: string) {
  if (input.adjustment && !hasPermission(actor.role, 'quotations.adjust')) {
    throw forbidden('Hanya Super Admin yang boleh memberi penyesuaian harga');
  }
  const [pricing, cargo, general] = await Promise.all([getPricing(), getCargo(), getGeneral()]);
  const methods = general.value.paymentMethods.filter((m) => m.active);
  if (methods.length === 0) throw conflict('Belum ada metode pembayaran aktif. Isi dulu di Pengaturan Umum.');

  const orderRef = db().collection('orders').doc(orderId);
  const quotationRef = db().collection('quotations').doc();

  return db().runTransaction(async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) throw notFound('Order tidak ditemukan');
    const order = orderSnap.data()!;
    const from = order.status as OrderStatus;
    if (!QUOTABLE.includes(from)) {
      throw conflict('Penawaran hanya bisa dibuat saat order Sedang Ditinjau atau Penawaran Dikirim');
    }
    const items = await loadQuoteItems(orderRef, tx);
    const prevId = order.currentQuotationId as string | undefined;
    const prevSnap = prevId ? await tx.get(db().collection('quotations').doc(prevId)) : null;

    const both = buildBoth(items, input, pricing.value, cargo.value, general.value.paymentPolicy);
    const q = both.langsung;
    const version = ((order.quotationCount as number | undefined) ?? 0) + 1;
    const now = FieldValue.serverTimestamp();
    const expiresAt = Timestamp.fromMillis(Date.now() + pricing.value.quotationValidityHours * 3600_000);

    tx.set(quotationRef, {
      orderId,
      orderNo: order.orderNo,
      customerId: order.customerId,
      version,
      status: 'sent',
      ...customerView(q, both.eta.langsung),
      hematOption: hematOptionView(both.hemat, both.eta.hemat),
      paymentMethods: methods.map(({ active: _a, ...m }) => m),
      customerMessage: input.customerMessage,
      expiresAt,
      createdAt: now,
      createdBy: actor.uid,
      decidedAt: null,
      rejectReason: '',
    });
    tx.set(db().collection('quotationInternals').doc(quotationRef.id), {
      orderId,
      quotationId: quotationRef.id,
      rate: q.rate,
      lines: q.lines,
      totals: q.totals,
      internal: q.internal,
      adjustment: q.adjustment,
      cargo: q.cargo,
      hematOption: both.hemat ? { cargo: both.hemat.cargo, totals: both.hemat.totals, internal: both.hemat.internal } : null,
      cargoEstimateSource: input.cargo?.source ?? null,
      aiEstimateId: input.cargo?.aiEstimateId ?? null,
      pricingVersion: pricing.version,
      pricingSnapshot: pricing.value,
      cargoVersion: cargo.version,
      cargoSnapshot: cargo.value,
      generalVersion: general.version,
      createdAt: now,
      createdBy: actor.uid,
    });
    if (prevSnap?.exists && prevSnap.data()!.status === 'sent') {
      tx.update(prevSnap.ref, { status: 'superseded', decidedAt: now });
    }
    tx.update(orderRef, {
      status: 'quotation_sent' satisfies OrderStatus,
      currentQuotationId: quotationRef.id,
      quotationCount: version,
      totalIdr: q.totals.totalIdr,
      dueNowIdr: q.totals.dueNowIdr,
      paidIdr: (order.paidIdr as number | undefined) ?? 0,
      quotationExpiresAt: expiresAt,
      ...(from !== 'quotation_sent' ? { statusUpdatedAt: now } : {}),
      updatedAt: now,
    });
    tx.set(orderRef.collection('events').doc(), {
      customerId: order.customerId,
      type: 'quotation_sent',
      from,
      to: 'quotation_sent',
      note: version > 1 ? `Penawaran harga revisi ke-${version} dikirim` : 'Penawaran harga dikirim',
      visibleToCustomer: true,
      actorId: actor.uid,
      actorRole: actor.role,
      actorName: actor.email,
      createdAt: now,
    });
    writeAudit(
      tx,
      actor,
      {
        action: 'quotation.create',
        targetType: 'quotation',
        targetId: quotationRef.id,
        after: { orderId, version, totalIdr: q.totals.totalIdr, pricingVersion: pricing.version, cargoVersion: cargo.version },
        meta: q.adjustment ? { adjustment: q.adjustment } : undefined,
      },
      ip,
    );
    return { id: quotationRef.id, version, totalIdr: q.totals.totalIdr };
  });
}

type Decision = { ok: true; status: 'accepted' | 'rejected' } | { ok: false; expired: true };

/** Customer accepts or rejects the current quotation. Expiry is checked here (lazily). */
export async function decideQuotation(
  actor: AuthUser,
  orderId: string,
  quotationId: string,
  decision: 'accept' | 'reject',
  reason = '',
  shippingMode: ShippingMode = 'langsung',
) {
  const orderRef = db().collection('orders').doc(orderId);
  const qRef = db().collection('quotations').doc(quotationId);
  const result = await db().runTransaction<Decision>(async (tx) => {
    const [orderSnap, qSnap] = await Promise.all([tx.get(orderRef), tx.get(qRef)]);
    if (!orderSnap.exists || orderSnap.data()!.customerId !== actor.uid) throw notFound('Order tidak ditemukan');
    if (!qSnap.exists || qSnap.data()!.orderId !== orderId) throw notFound('Penawaran tidak ditemukan');
    const order = orderSnap.data()!;
    const quote = qSnap.data()!;
    if (order.currentQuotationId !== quotationId || quote.status !== 'sent' || order.status !== 'quotation_sent') {
      throw conflict('Penawaran ini sudah tidak berlaku');
    }
    const now = FieldValue.serverTimestamp();
    const event = (to: OrderStatus, note: string) =>
      tx.set(orderRef.collection('events').doc(), {
        customerId: order.customerId,
        type: 'quotation_' + (to === 'awaiting_payment' ? 'accepted' : 'returned'),
        from: 'quotation_sent',
        to,
        note,
        visibleToCustomer: true,
        actorId: actor.uid,
        actorRole: actor.role,
        actorName: order.customerName,
        createdAt: now,
      });

    if ((quote.expiresAt as Timestamp).toMillis() < Date.now()) {
      tx.update(qRef, { status: 'expired', decidedAt: now });
      tx.update(orderRef, { status: 'under_review', statusUpdatedAt: now, updatedAt: now });
      event('under_review', 'Penawaran kedaluwarsa. Admin akan mengirim penawaran baru dengan kurs terbaru.');
      return { ok: false, expired: true };
    }
    if (decision === 'accept') {
      if (!canTransition('quotation_sent', 'awaiting_payment')) throw conflict('Transisi tidak valid');
      const hemat = shippingMode === 'hemat' ? (quote.hematOption as { cargo: unknown; totals: { totalIdr: number; dueNowIdr: number } } | null) : null;
      if (shippingMode === 'hemat' && !hemat) throw conflict('Penawaran ini tidak menawarkan pengiriman Hemat');
      if (hemat) {
        // Swap the Hemat figures in, so payment, weighing and reports read one set of numbers.
        const internalRef = db().collection('quotationInternals').doc(quotationId);
        const internal = (await tx.get(internalRef)).data();
        const hi = internal?.hematOption as { cargo: unknown; totals: unknown; internal: unknown } | null | undefined;
        if (!hi) throw conflict('Rincian Hemat tidak ditemukan. Minta admin mengirim ulang penawaran.');
        tx.update(qRef, { status: 'accepted', decidedAt: now, shippingMode: 'hemat', cargo: hemat.cargo, totals: hemat.totals });
        tx.update(internalRef, { shippingMode: 'hemat', cargo: hi.cargo, totals: hi.totals, internal: hi.internal });
        tx.update(orderRef, {
          status: 'awaiting_payment',
          shippingMode: 'hemat',
          totalIdr: hemat.totals.totalIdr,
          dueNowIdr: hemat.totals.dueNowIdr,
          statusUpdatedAt: now,
          updatedAt: now,
        });
      } else {
        tx.update(qRef, { status: 'accepted', decidedAt: now, shippingMode: 'langsung' });
        tx.update(orderRef, { status: 'awaiting_payment', shippingMode: 'langsung', statusUpdatedAt: now, updatedAt: now });
      }
      event('awaiting_payment', `Pelanggan menyetujui penawaran (pengiriman ${hemat ? 'Hemat' : 'Langsung'})`);
      return { ok: true, status: 'accepted' };
    }
    tx.update(qRef, { status: 'rejected', decidedAt: now, rejectReason: reason });
    tx.update(orderRef, { status: 'under_review', statusUpdatedAt: now, updatedAt: now });
    event('under_review', reason ? `Pelanggan menolak penawaran: ${reason}` : 'Pelanggan menolak penawaran');
    return { ok: true, status: 'rejected' };
  });
  if (!result.ok) throw conflict('Penawaran sudah kedaluwarsa. Admin akan mengirim penawaran baru.');
  return { id: quotationId, status: result.status };
}

/**
 * Called inside a manual status change that leaves the quotation workflow
 * (back to review, or cancelled): the open quotation must not stay payable.
 */
export async function cancelOpenQuotation(tx: Transaction, order: FirebaseFirestore.DocumentData) {
  const id = order.currentQuotationId as string | undefined;
  if (!id) return () => undefined;
  const ref = db().collection('quotations').doc(id);
  const snap = await tx.get(ref);
  return () => {
    if (snap.exists && ['sent', 'accepted'].includes(snap.data()!.status as string)) {
      tx.update(ref, { status: 'cancelled', decidedAt: FieldValue.serverTimestamp() });
    }
  };
}

export async function getQuotationInternal(quotationId: string, actor: AuthUser) {
  const snap = await db().collection('quotationInternals').doc(quotationId).get();
  if (!snap.exists) throw notFound('Penawaran tidak ditemukan');
  const data = snap.data()!;
  const canSeeCargoCost = hasPermission(actor.role, 'cargo.readInternal');
  const { internal, cargoSnapshot, ...rest } = data as Record<string, any>;
  return {
    ...rest,
    orderId: data.orderId as string,
    createdAt: (data.createdAt as Timestamp | undefined)?.toDate().toISOString() ?? null,
    internal: canSeeCargoCost ? internal : { productMarkupIdr: internal.productMarkupIdr },
    cargoSnapshot: canSeeCargoCost ? cargoSnapshot : { ...cargoSnapshot, internalCostPerKg: undefined },
  };
}
