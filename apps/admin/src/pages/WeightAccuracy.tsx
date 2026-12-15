import { useState } from 'react';
import { Link } from 'react-router';
import { Alert, Button, Card, EmptyState, Field, PageLoader, Select, apiDownload, cx, errorMessage } from '@sora/client';
import {
  WEIGHT_FLAG_LABELS,
  WEIGHT_SOURCE_LABELS,
  formatDateTime,
  formatIdr,
  type WeightAccuracyFlag,
  type WeightAccuracySummary,
  type WeightEstimateSource,
} from '@sora/shared';
import { MonthPicker, currentMonth, periodQuery } from '../components/PeriodPicker';
import { useApi } from '../useApi';

interface Row {
  orderId: string;
  orderNo: string;
  customerName: string;
  orderSource: 'request' | 'store';
  estimateSource: WeightEstimateSource;
  weighedAt: string;
  aiPredictedKg: number | null;
  quotedWeightKg: number;
  quotedVolumetricKg: number;
  quotedChargeableKg: number;
  actualWeightKg: number;
  actualVolumetricKg: number;
  actualChargeableKg: number;
  differenceKg: number;
  differencePercent: number | null;
  rawDifferencePercent: number | null;
  flag: WeightAccuracyFlag;
  extraChargeIdr: number;
  extraChargeStatus: string | null;
  plannedMarginIdr: number;
  actualMarginIdr: number;
  marginImpactIdr: number;
}

interface Report {
  rules: { tolerancePercent: number; breakEvenPercent: number | null; customerTariffPerKg: number; internalCostPerKg: number };
  summary: WeightAccuracySummary;
  bySource: (WeightAccuracySummary & { source: WeightEstimateSource })[];
  rows: Row[];
}

const FLAG_TONE: Record<WeightAccuracyFlag, string> = {
  under: 'bg-sky-50 text-sky-800 ring-sky-200',
  ok: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  over_tolerance: 'bg-amber-50 text-amber-800 ring-amber-200',
  over_break_even: 'bg-red-50 text-red-800 ring-red-200',
};

const kg = (n: number) => `${n.toLocaleString('id-ID', { maximumFractionDigits: 2 })} kg`;
const num = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 });
const pct = (n: number | null) => (n == null ? '-' : `${n > 0 ? '+' : ''}${n.toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`);
const signedIdr = (n: number) => `${n > 0 ? '+' : ''}${formatIdr(n)}`;

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'good' | 'warn' | 'bad' }) {
  return (
    <div className="rounded-2xl bg-white p-4 ring-1 ring-ink-100">
      <p className="text-xs text-ink-500">{label}</p>
      <p className={cx('mt-1 text-xl font-bold tracking-tight', tone === 'good' && 'text-emerald-700', tone === 'warn' && 'text-amber-700', tone === 'bad' && 'text-red-700')}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-ink-500">{hint}</p>}
    </div>
  );
}

function Weights({ actual, vol, charged, ai }: { actual: number; vol: number; charged: number; ai?: number | null }) {
  return (
    <>
      <span className="font-medium">{kg(charged)}</span>
      <span className="block text-xs text-ink-500">
        berat {kg(actual)}
        {vol > 0 && ` · vol ${kg(vol)}`}
        {ai != null && ai !== actual && ` · AI ${kg(ai)}`}
      </span>
    </>
  );
}

export function WeightAccuracyPage() {
  const [mode, setMode] = useState<'all' | 'month'>('all');
  const [month, setMonth] = useState(currentMonth());
  const qs = mode === 'month' ? `?${periodQuery(month)}` : '';
  const r = useApi<Report>(`/admin/reports/weight-accuracy${qs}`);
  const [error, setError] = useState<string | null>(null);
  const d = r.data;
  const s = d?.summary;
  const be = d?.rules.breakEvenPercent;
  const tol = d?.rules.tolerancePercent;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Prediksi vs berat asli</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-600">
            Berat yang dipakai di penawaran (AI, manual, atau katalog toko) dibanding hasil timbang kargo. Pakai ini untuk menilai apakah bayar penuh di awal masih aman.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Rentang" className="sm:w-40">
            <Select value={mode} onChange={(e) => setMode(e.target.value as 'all' | 'month')}>
              <option value="all">Semua waktu</option>
              <option value="month">Per bulan</option>
            </Select>
          </Field>
          {mode === 'month' && <MonthPicker value={month} onChange={setMonth} />}
          <Button
            variant="secondary"
            onClick={() => apiDownload(`/admin/reports/weight-accuracy.csv${qs}`, `prediksi-vs-berat-asli-${mode === 'month' ? month : 'semua'}.csv`).catch((e) => setError(errorMessage(e)))}
          >
            Unduh CSV
          </Button>
        </div>
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      {r.error && <Alert tone="error">{r.error}</Alert>}
      {r.loading && !d && <PageLoader />}
      {d && s && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Stat label="Order ditimbang" value={String(s.orders)} hint={s.orders < 20 ? 'tinjau lagi setelah 20–30 order' : undefined} />
            <Stat
              label="Rata-rata meleset (berat ditagih)"
              value={s.avgAbsErrorPercent == null ? '-' : `${num(s.avgAbsErrorPercent)}%`}
              hint={
                s.avgErrorPercent == null
                  ? undefined
                  : `sebelum pembulatan ${s.avgAbsRawErrorPercent == null ? '-' : `${num(s.avgAbsRawErrorPercent)}%`} · arah ${pct(s.avgErrorPercent)} (${s.avgErrorPercent > 0 ? 'cenderung terlalu ringan' : s.avgErrorPercent < 0 ? 'cenderung terlalu berat' : 'pas'})`
              }
            />
            <Stat
              label={`Lebih berat > ${tol}%`}
              value={s.overTolerancePercent == null ? '-' : `${num(s.overTolerancePercent)}%`}
              hint={`${s.overTolerance + s.overBreakEven} order kena tagihan tambahan`}
              tone={(s.overTolerancePercent ?? 0) > 20 ? 'warn' : undefined}
            />
            <Stat
              label={`Lebih berat > ${be == null ? '-' : num(be)}% (titik impas)`}
              value={String(s.overBreakEven)}
              hint="ongkir penawaran tidak menutup biaya kargo"
              tone={s.overBreakEven > 0 ? 'bad' : 'good'}
            />
            <Stat
              label="Dampak ke margin kargo"
              value={signedIdr(s.marginImpactIdr)}
              hint={`rencana ${formatIdr(s.plannedMarginIdr)} → aktual ${formatIdr(s.actualMarginIdr)}`}
              tone={s.marginImpactIdr < 0 ? 'bad' : 'good'}
            />
          </div>
          <p className="text-xs text-ink-500">
            Tarif pelanggan {formatIdr(d.rules.customerTariffPerKg)}/kg, biaya partner {formatIdr(d.rules.internalCostPerKg)}/kg. Rugi kargo baru terjadi kalau berat ditagih lebih dari {be == null ? '-' : num(be)}% di atas penawaran dan tagihan
            tambahan tidak dibayar. Margin aktual sudah termasuk tagihan tambahan ({formatIdr(s.extraChargeIdr)}) yang belum ditolak/dibebaskan.
          </p>

          {d.bySource.length > 1 && (
            <Card>
              <h2 className="font-semibold">Per sumber estimasi</h2>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-ink-500">
                    <tr>
                      <th className="py-1.5">Sumber</th>
                      <th className="text-right">Order</th>
                      <th className="text-right">Rata-rata meleset</th>
                      <th className="text-right">&gt; {tol}%</th>
                      <th className="text-right">&gt; titik impas</th>
                      <th className="text-right">Dampak margin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {d.bySource.map((b) => (
                      <tr key={b.source}>
                        <td className="py-1.5">{WEIGHT_SOURCE_LABELS[b.source]}</td>
                        <td className="text-right">{b.orders}</td>
                        <td className="text-right">{b.avgAbsErrorPercent == null ? '-' : `${num(b.avgAbsErrorPercent)}%`}</td>
                        <td className="text-right">{b.overTolerance + b.overBreakEven}</td>
                        <td className={cx('text-right', b.overBreakEven > 0 && 'text-red-700')}>{b.overBreakEven}</td>
                        <td className={cx('text-right', b.marginImpactIdr < 0 && 'text-red-700')}>{signedIdr(b.marginImpactIdr)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          <Card>
            <h2 className="font-semibold">Per order</h2>
            {d.rows.length === 0 ? (
              <EmptyState title="Belum ada order yang ditimbang">Laporan terisi otomatis setiap kali kargo menimbang paket.</EmptyState>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[860px] text-sm">
                  <thead className="text-left text-xs text-ink-500">
                    <tr>
                      <th className="py-1.5">Order</th>
                      <th>Sumber</th>
                      <th>Penawaran</th>
                      <th>Timbang asli</th>
                      <th className="pr-4 text-right">Selisih</th>
                      <th>Status</th>
                      <th className="text-right">Margin kargo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {d.rows.map((o) => (
                      <tr key={o.orderId} className="align-top">
                        <td className="py-2">
                          <Link to={`/orders/${o.orderId}`} className="font-medium text-brand-700">{o.orderNo}</Link>
                          <span className="block text-xs text-ink-500">{o.customerName} · {formatDateTime(o.weighedAt)}</span>
                        </td>
                        <td className="py-2">
                          {WEIGHT_SOURCE_LABELS[o.estimateSource]}
                          {o.orderSource === 'store' && o.estimateSource !== 'store_catalog' && <span className="block text-xs text-ink-500">Toko</span>}
                        </td>
                        <td className="py-2"><Weights actual={o.quotedWeightKg} vol={o.quotedVolumetricKg} charged={o.quotedChargeableKg} ai={o.aiPredictedKg} /></td>
                        <td className="py-2"><Weights actual={o.actualWeightKg} vol={o.actualVolumetricKg} charged={o.actualChargeableKg} /></td>
                        <td className={cx('py-2 pr-4 text-right font-medium', o.flag === 'over_break_even' && 'text-red-700', o.flag === 'over_tolerance' && 'text-amber-700')}>
                          {pct(o.differencePercent)}
                          <span className="block text-xs font-normal text-ink-500">{o.differenceKg > 0 ? '+' : ''}{kg(o.differenceKg)}</span>
                          {o.rawDifferencePercent != null && o.rawDifferencePercent !== o.differencePercent && (
                            <span className="block text-xs font-normal text-ink-500">asli {pct(o.rawDifferencePercent)}</span>
                          )}
                        </td>
                        <td className="py-2">
                          <span className={cx('inline-block rounded-full px-2 py-0.5 text-xs font-medium ring-1', FLAG_TONE[o.flag])}>{WEIGHT_FLAG_LABELS[o.flag]}</span>
                          {o.extraChargeIdr > 0 && <span className="mt-0.5 block text-xs text-ink-500">tambahan {formatIdr(o.extraChargeIdr)}</span>}
                        </td>
                        <td className="py-2 text-right">
                          <span className={cx(o.actualMarginIdr < 0 && 'text-red-700')}>{formatIdr(o.actualMarginIdr)}</span>
                          <span className={cx('block text-xs', o.marginImpactIdr < 0 ? 'text-red-700' : 'text-ink-500')}>{signedIdr(o.marginImpactIdr)} vs rencana</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
