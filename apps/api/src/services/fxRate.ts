/**
 * Daily JPY→IDR reference rate.
 *
 * The API asks Frankfurter (European Central Bank data, free, no key) once a day and, if that fails,
 * open.er-api.com. The result goes into Setting Harga as `referenceRate`, saved as a normal new settings
 * version, so quotations already sent keep the rate they were priced with. The buffer (`rateBuffer`)
 * is still added on top by the pricing engine. In manual mode nothing is fetched.
 */
import { FieldValue } from 'firebase-admin/firestore';
import { isAutoRate, type PricingSettings } from '@sora/shared';
import { db } from '../firebase';
import type { AuthUser } from '../middleware/auth';
import { getPricing, saveSettings } from './settings';
import { toJson } from './serialize';

export interface FxQuote {
  /** IDR per ¥1, mid-market reference. */
  rate: number;
  source: 'frankfurter' | 'open.er-api';
  /** Date the provider says the rate is for (YYYY-MM-DD). */
  rateDate: string;
}

export interface FxStatus {
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  /** Jakarta calendar day of the last successful fetch (YYYY-MM-DD). */
  lastSuccessDay: string | null;
  source: FxQuote['source'] | null;
  marketRate: number | null;
  rateDate: string | null;
  lastError: string | null;
}

type FetchFn = typeof fetch;

export const FX_SOURCES: { name: FxQuote['source']; url: string; read: (json: any) => { rate: number; rateDate: string } }[] = [
  {
    name: 'frankfurter',
    url: 'https://api.frankfurter.dev/v1/latest?base=JPY&symbols=IDR',
    read: (j) => ({ rate: Number(j?.rates?.IDR), rateDate: String(j?.date ?? '') }),
  },
  {
    name: 'open.er-api',
    url: 'https://open.er-api.com/v6/latest/JPY',
    read: (j) => {
      if (j?.result !== 'success') throw new Error(`hasil "${j?.result}"`);
      const t = Number(j?.time_last_update_unix);
      return { rate: Number(j?.rates?.IDR), rateDate: Number.isFinite(t) ? new Date(t * 1000).toISOString().slice(0, 10) : '' };
    },
  },
];

/** Sanity range for IDR per ¥1. Anything outside is treated as a broken response. */
const MIN_RATE = 20;
const MAX_RATE = 1000;
/** A daily move larger than this is not applied automatically; the admin checks and sets it manually. */
export const MAX_DAILY_CHANGE = 0.15;

const SYSTEM_ACTOR: AuthUser = { uid: 'system:kurs-otomatis', email: '', role: 'super_admin', name: 'Kurs otomatis' };

const statusRef = () => db().collection('system').doc('fxRate');

/** Tries each source in order and returns the first sane rate. */
export async function fetchJpyIdr(fetchImpl: FetchFn = fetch): Promise<FxQuote> {
  const errors: string[] = [];
  for (const src of FX_SOURCES) {
    try {
      const res = await fetchImpl(src.url, { signal: AbortSignal.timeout(10_000), headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { rate, rateDate } = src.read(await res.json());
      if (!Number.isFinite(rate) || rate < MIN_RATE || rate > MAX_RATE) throw new Error(`kurs tidak masuk akal (${rate})`);
      return { rate, source: src.name, rateDate };
    } catch (e) {
      errors.push(`${src.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  throw new Error(`Semua sumber kurs gagal. ${errors.join('; ')}`);
}

/** YYYY-MM-DD and hour in Asia/Jakarta (UTC+7, no daylight saving). */
export function jakartaClock(now: Date): { day: string; hour: number } {
  const t = new Date(now.getTime() + 7 * 3600_000);
  return { day: t.toISOString().slice(0, 10), hour: t.getUTCHours() };
}

export async function getFxStatus(): Promise<FxStatus> {
  const snap = await statusRef().get();
  const d = snap.exists ? toJson<Partial<FxStatus>>(snap.data()) : {};
  return {
    lastAttemptAt: d.lastAttemptAt ?? null,
    lastSuccessAt: d.lastSuccessAt ?? null,
    lastSuccessDay: d.lastSuccessDay ?? null,
    source: d.source ?? null,
    marketRate: d.marketRate ?? null,
    rateDate: d.rateDate ?? null,
    lastError: d.lastError ?? null,
  };
}

export type RefreshResult =
  | { status: 'manual' }
  | { status: 'updated'; quote: FxQuote; version: number }
  | { status: 'unchanged'; quote: FxQuote }
  | { status: 'rejected'; quote: FxQuote; reason: string }
  | { status: 'failed'; reason: string };

/**
 * Fetches the rate and stores it as the new reference rate (2 decimals). On any failure the last
 * rate stays in place and the error is recorded for the admin page.
 */
export async function refreshExchangeRate(opts: { fetchImpl?: FetchFn; now?: Date } = {}): Promise<RefreshResult> {
  const now = opts.now ?? new Date();
  const pricing = await getPricing();
  if (!isAutoRate(pricing.value)) return { status: 'manual' };

  await statusRef().set({ lastAttemptAt: FieldValue.serverTimestamp() }, { merge: true });
  let quote: FxQuote;
  try {
    quote = await fetchJpyIdr(opts.fetchImpl);
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    await statusRef().set({ lastError: reason.slice(0, 500) }, { merge: true });
    console.warn(`[kurs] ${reason}`);
    return { status: 'failed', reason };
  }

  const newRate = Math.round(quote.rate * 100) / 100;
  let outcome = { status: 'unchanged', quote } as RefreshResult;
  const saved = await saveSettings(
    'pricing',
    (current: unknown) => {
      const cur = current as PricingSettings | null;
      if (!cur || !isAutoRate(cur)) {
        outcome = { status: 'manual' };
        return null;
      }
      if (cur.referenceRate === newRate) return null;
      const change = Math.abs(newRate - cur.referenceRate) / cur.referenceRate;
      if (change > MAX_DAILY_CHANGE) {
        outcome = {
          status: 'rejected',
          quote,
          reason: `Kurs baru Rp${newRate} beda ${(change * 100).toFixed(1)}% dari kurs sekarang Rp${cur.referenceRate}. Tidak dipakai otomatis; cek lalu isi manual bila benar.`,
        };
        return null;
      }
      return { ...cur, referenceRate: newRate };
    },
    SYSTEM_ACTOR,
    `Kurs otomatis ${quote.source} (${quote.rateDate || 'tanggal tidak diketahui'}): ¥1 = Rp${newRate}`,
  );
  if (saved) outcome = { status: 'updated', quote, version: saved.version };

  const base = { source: quote.source, marketRate: quote.rate, rateDate: quote.rateDate || null };
  if (outcome.status === 'rejected') {
    await statusRef().set({ ...base, lastError: outcome.reason }, { merge: true });
    console.warn(`[kurs] ${outcome.reason}`);
  } else if (outcome.status !== 'manual') {
    await statusRef().set(
      { ...base, lastSuccessAt: FieldValue.serverTimestamp(), lastSuccessDay: jakartaClock(now).day, lastError: null },
      { merge: true },
    );
    console.log(`[kurs] ${quote.source}: ¥1 = Rp${quote.rate} (${outcome.status})`);
  }
  return outcome;
}

/** First hour (Jakarta time) the daily update may run. ECB publishes around 22:00 WIB the day before. */
export const DAILY_HOUR_WIB = 7;

/** One scheduler tick: refresh when automatic, it is past 07:00 WIB and today has no successful update yet. */
export async function fxTick(opts: { fetchImpl?: FetchFn; now?: Date } = {}): Promise<RefreshResult | null> {
  const now = opts.now ?? new Date();
  const { day, hour } = jakartaClock(now);
  if (hour < DAILY_HOUR_WIB) return null;
  const status = await getFxStatus();
  if (status.lastSuccessDay === day) return null;
  return refreshExchangeRate(opts);
}

/**
 * Checks every hour; after a failure the next hour tries again, and the last good rate stays in use.
 * Runs inside the API process, so no cron or extra container is needed. Set FX_AUTO_DISABLED=1 to turn off.
 */
export function startFxScheduler(): () => void {
  const run = () => {
    fxTick().catch((e) => console.error('[kurs] gagal:', e instanceof Error ? e.message : e));
  };
  const first = setTimeout(run, 15_000);
  const every = setInterval(run, 60 * 60_000);
  first.unref();
  every.unref();
  return () => {
    clearTimeout(first);
    clearInterval(every);
  };
}
