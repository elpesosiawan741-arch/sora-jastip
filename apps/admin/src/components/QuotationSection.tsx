import { useState, type FormEvent } from 'react';
import { collection, doc, orderBy, query, where } from 'firebase/firestore';
import { Alert, Button, Card, Field, Input, TextArea, WhatsAppIcon, api, buttonClass, cx, errorMessage, fb, useAuth, useCollection, useDocument } from '@sora/client';
import {
  QUOTATION_STATUS_LABELS,
  formatDateTime,
  formatIdr,
  formatJpy,
  hasPermission,
  whatsappLink,
  type OrderDoc,
  type QuotationDoc,
  describeCargoWeight,
} from '@sora/shared';

interface Extra {
  label: string;
  amountJpy: string;
}

interface AiEstimate {
  id: string;
  model: string;
  items: { position: number; unitWeightKg: number; confidence: 'low' | 'medium' | 'high'; reasoning: string }[];
  package: { totalWeightKg: number; lengthCm: number; widthCm: number; heightCm: number };
  notes: string;
}

interface PreviewResult {
  customer: Omit<QuotationDoc, 'id' | 'orderId' | 'orderNo' | 'customerId' | 'version' | 'status' | 'paymentMethods' | 'customerMessage' | 'expiresAt' | 'createdAt' | 'createdBy' | 'decidedAt' | 'rejectReason'>;
  internal: {
    rate: number;
    lines: { position: number; name: string; productIdr: number; markupIdr: number; markupPercent: number; minMarkupApplied: boolean; markupSource: string }[];
    productMarkupIdr: number;
    cargoInternalCostIdr?: number;
    cargoMarginIdr?: number;
    hematCargoInternalCostIdr?: number;
    hematCargoMarginIdr?: number;
  };
  pricingVersion: number;
  cargoVersion: number;
}

const CONFIDENCE = { low: 'rendah', medium: 'sedang', high: 'tinggi' };

export function QuotationSection({ order }: { order: OrderDoc & { id: string } }) {
  const { role } = useAuth();
  const quotes = useCollection<QuotationDoc>(
    query(collection(fb().db, 'quotations'), where('orderId', '==', order.id), orderBy('version', 'desc')),
    [order.id],
  );
  const general = useDocument<{ value: { customerSiteUrl?: string; businessName: string } }>(doc(fb().db, 'settings', 'general'), []);
  const canCreate = hasPermission(role, 'quotations.create') && (order.status === 'under_review' || order.status === 'quotation_sent');
  const current = quotes.data.find((q) => q.id === order.currentQuotationId);
  const [building, setBuilding] = useState(false);

  const siteUrl = general.data?.value.customerSiteUrl?.replace(/\/$/, '');
  const waMessage = current
    ? [
        `Halo ${order.customerName}, penawaran harga untuk pesanan ${order.orderNo} sudah kami kirim.`,
        `Total: ${formatIdr(current.totals.totalIdr)} (berlaku sampai ${formatDateTime(current.expiresAt)}).`,
        siteUrl ? `Silakan cek dan setujui di sini: ${siteUrl}/akun/pesanan/${order.id}` : 'Silakan cek dan setujui di halaman pesanan Anda.',
        `Terima kasih, ${general.data?.value.businessName ?? 'Sora Jastip'}`,
      ].join('\n')
    : '';

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Penawaran harga</h2>
        <div className="flex flex-wrap gap-2">
          {current?.status === 'sent' && (
            <a href={whatsappLink(order.customerWhatsapp, waMessage)} target="_blank" rel="noopener noreferrer" className={buttonClass('whatsapp', 'sm')}>
              <WhatsAppIcon className="h-4 w-4" /> Kabari pelanggan
            </a>
          )}
          {canCreate && !building && (
            <Button size="sm" onClick={() => setBuilding(true)}>
              {current ? 'Buat revisi penawaran' : 'Buat penawaran'}
            </Button>
          )}
        </div>
      </div>
      {current?.status === 'sent' && !siteUrl && (
        <p className="mt-2 text-xs text-ink-500">Isi "URL website pelanggan" di Setting Umum supaya pesan WhatsApp berisi link langsung.</p>
      )}
      {quotes.error && <Alert tone="error" className="mt-3">{quotes.error}</Alert>}
      {building && <QuotationBuilder order={order} onDone={() => setBuilding(false)} />}
      {quotes.data.length === 0 && !building && <p className="mt-3 text-sm text-ink-500">Belum ada penawaran.</p>}
      <ul className="mt-4 space-y-3">
        {quotes.data.map((q) => (
          <QuotationItem key={q.id} q={q} current={q.id === order.currentQuotationId} />
        ))}
      </ul>
    </Card>
  );
}

function QuotationItem({ q, current }: { q: QuotationDoc & { id: string }; current: boolean }) {
  const { role } = useAuth();
  const [open, setOpen] = useState(current);
  const [internal, setInternal] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadInternal() {
    try {
      setInternal(await api(`/admin/orders/${q.orderId}/quotations/${q.id}/internal`));
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <li className={cx('rounded-xl p-4 ring-1', current ? 'ring-brand-200' : 'ring-ink-100')}>
      <button type="button" className="flex w-full items-center justify-between gap-3 text-left" onClick={() => setOpen((o) => !o)}>
        <span className="text-sm">
          <strong>Versi {q.version}</strong> · {formatIdr(q.totals.totalIdr)} · {formatDateTime(q.createdAt)}
        </span>
        <span className="rounded-full bg-ink-100 px-2.5 py-0.5 text-xs font-medium text-ink-700">{QUOTATION_STATUS_LABELS[q.status]}</span>
      </button>
      {open && (
        <div className="mt-3 space-y-2 text-sm">
          <CustomerBreakdown q={q} />
          {q.status === 'accepted' ? (
            <p className="text-xs font-medium text-ink-700">Pengiriman dipilih: {q.shippingMode === 'hemat' ? 'Hemat (repack)' : 'Langsung'}</p>
          ) : (
            <HematOptionSummary q={q} />
          )}
          <p className="text-xs text-ink-500">
            Berlaku sampai {formatDateTime(q.expiresAt)}
            {q.rejectReason && ` · Alasan tolak: ${q.rejectReason}`}
          </p>
          {hasPermission(role, 'pricing.read') && !internal && (
            <Button size="sm" variant="ghost" onClick={loadInternal}>
              Lihat rincian internal
            </Button>
          )}
          {internal && <InternalSnapshot data={internal} />}
          {error && <Alert tone="error">{error}</Alert>}
        </div>
      )}
    </li>
  );
}

function CustomerBreakdown({ q }: { q: Pick<QuotationDoc, 'lines' | 'extras' | 'cargo' | 'serviceCharge' | 'adjustmentIdr' | 'totals'> }) {
  return (
    <table className="w-full text-sm">
      <tbody className="divide-y divide-ink-100">
        {q.lines.map((l) => (
          <tr key={l.itemId}>
            <td className="py-1.5">
              #{l.position + 1} {l.name} <span className="text-ink-500">({l.quantity} × {formatJpy(l.priceJpy)})</span>
            </td>
            <td className="py-1.5 text-right">{formatIdr(l.lineTotalIdr)}</td>
          </tr>
        ))}
        {q.extras.map((e, i) => (
          <tr key={i}>
            <td className="py-1.5">
              {e.label} <span className="text-ink-500">({formatJpy(e.amountJpy)})</span>
            </td>
            <td className="py-1.5 text-right">{formatIdr(e.amountIdr)}</td>
          </tr>
        ))}
        {q.cargo && (
          <tr>
            <td className="py-1.5">
              Kargo <span className="text-ink-500">({describeCargoWeight(q.cargo).summary})</span>
            </td>
            <td className="py-1.5 text-right">{formatIdr(q.cargo.amountIdr)}</td>
          </tr>
        )}
        {!!q.cargo?.repackFeeIdr && (
          <tr>
            <td className="py-1.5">Biaya repack</td>
            <td className="py-1.5 text-right">{formatIdr(q.cargo.repackFeeIdr)}</td>
          </tr>
        )}
        {q.serviceCharge && (
          <tr>
            <td className="py-1.5">{q.serviceCharge.label}</td>
            <td className="py-1.5 text-right">{formatIdr(q.serviceCharge.amountIdr)}</td>
          </tr>
        )}
        {q.adjustmentIdr !== 0 && (
          <tr>
            <td className="py-1.5">Penyesuaian</td>
            <td className="py-1.5 text-right">{formatIdr(q.adjustmentIdr)}</td>
          </tr>
        )}
        <tr className="font-semibold">
          <td className="py-1.5">Total</td>
          <td className="py-1.5 text-right">{formatIdr(q.totals.totalIdr)}</td>
        </tr>
        {q.totals.dueLaterIdr > 0 && (
          <tr>
            <td className="py-1.5 text-ink-600">Dibayar sekarang / setelah timbang</td>
            <td className="py-1.5 text-right text-ink-600">
              {formatIdr(q.totals.dueNowIdr)} / {formatIdr(q.totals.dueLaterIdr)}
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

function HematOptionSummary({ q }: { q: Pick<QuotationDoc, 'hematOption'> }) {
  const h = q.hematOption;
  if (!h) return <p className="text-xs text-ink-500">Hanya pengiriman Langsung yang ditawarkan.</p>;
  return (
    <div className="rounded-lg bg-emerald-50 p-3 text-xs text-emerald-950 ring-1 ring-emerald-100">
      <p className="font-semibold">Opsi Hemat juga ditawarkan (pelanggan memilih saat menyetujui)</p>
      <p className="mt-1">
        {describeCargoWeight(h.cargo).summary}: kargo {formatIdr(h.cargo.amountIdr)}
        {h.cargo.repackFeeIdr ? ` + repack ${formatIdr(h.cargo.repackFeeIdr)}` : ''} · total {formatIdr(h.totals.totalIdr)}
        {h.cargo.etaText ? ` · ${h.cargo.etaText}` : ''}
      </p>
    </div>
  );
}

function InternalSnapshot({ data }: { data: Record<string, any> }) {
  return (
    <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-950 ring-1 ring-amber-100">
      <p className="font-semibold">Internal — jangan dibagikan ke pelanggan</p>
      <p className="mt-1">
        Kurs penawaran {data.rate} · setting harga v{data.pricingVersion} · setting kargo v{data.cargoVersion} · total markup{' '}
        {formatIdr(data.internal?.productMarkupIdr ?? 0)}
        {data.internal?.cargoInternalCostIdr != null &&
          ` · biaya kargo internal ${formatIdr(data.internal.cargoInternalCostIdr)} · margin kargo ${formatIdr(data.internal.cargoMarginIdr)}`}
      </p>
      {data.cargoEstimateSource && <p>Sumber estimasi berat: {data.cargoEstimateSource === 'ai' ? 'AI' : data.cargoEstimateSource === 'ai_edited' ? 'AI, diedit admin' : 'manual'}</p>}
      {data.adjustment && (
        <p>
          Penyesuaian {formatIdr(data.adjustment.amountIdr)}: {data.adjustment.reason}
        </p>
      )}
    </div>
  );
}

function QuotationBuilder({ order, onDone }: { order: OrderDoc & { id: string }; onDone: () => void }) {
  const { role } = useAuth();
  const canAdjust = hasPermission(role, 'quotations.adjust');
  const [extras, setExtras] = useState<Extra[]>([
    { label: 'Ongkir domestik Jepang', amountJpy: '' },
    { label: 'Pajak Jepang', amountJpy: '' },
  ]);
  const [weight, setWeight] = useState('');
  const [allowHemat, setAllowHemat] = useState(true);
  const [dims, setDims] = useState({ lengthCm: '', widthCm: '', heightCm: '' });
  const [ai, setAi] = useState<AiEstimate | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [service, setService] = useState({ amount: '', label: '' });
  const [adjust, setAdjust] = useState({ amount: '', reason: '' });
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [busy, setBusy] = useState<'preview' | 'send' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const source = !ai ? 'manual' : Number(weight) === ai.package.totalWeightKg && Number(dims.lengthCm) === ai.package.lengthCm ? 'ai' : 'ai_edited';
  const hasDims = dims.lengthCm && dims.widthCm && dims.heightCm;

  function body() {
    return {
      extras: extras.filter((e) => e.label.trim() && Number(e.amountJpy) > 0).map((e) => ({ label: e.label.trim(), amountJpy: Number(e.amountJpy) })),
      cargo: Number(weight) > 0
        ? {
            estimatedWeightKg: Number(weight),
            dimensions: hasDims ? { lengthCm: Number(dims.lengthCm), widthCm: Number(dims.widthCm), heightCm: Number(dims.heightCm) } : null,
            source,
            aiEstimateId: ai?.id ?? null,
            allowHemat,
          }
        : null,
      serviceChargeIdr: Number(service.amount) || 0,
      serviceChargeLabel: service.label,
      adjustment: canAdjust && Number(adjust.amount) ? { amountIdr: Number(adjust.amount), reason: adjust.reason } : null,
      customerMessage: message,
    };
  }

  async function runAi() {
    setAiBusy(true);
    setError(null);
    try {
      const r = await api<AiEstimate>('/admin/ai/estimate-weight', { body: { orderId: order.id } });
      setAi(r);
      setWeight(String(r.package.totalWeightKg));
      setDims({ lengthCm: String(r.package.lengthCm), widthCm: String(r.package.widthCm), heightCm: String(r.package.heightCm) });
      setPreview(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setAiBusy(false);
    }
  }

  async function runPreview(e?: FormEvent) {
    e?.preventDefault();
    setBusy('preview');
    setError(null);
    try {
      setPreview(await api<PreviewResult>(`/admin/orders/${order.id}/quotations/preview`, { body: body() }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  async function send() {
    if (!preview) return;
    if (!Number(weight) && !window.confirm('Penawaran tanpa ongkir kargo. Tetap kirim?')) return;
    setBusy('send');
    setError(null);
    try {
      await api(`/admin/orders/${order.id}/quotations`, { body: body() });
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const changed = () => setPreview(null);

  return (
    <form onSubmit={runPreview} onChange={changed} className="mt-4 space-y-5 rounded-xl bg-ink-50 p-4">
      <p className="text-sm text-ink-700">
        Harga produk diambil dari harga JPY tiap produk dan setting harga terbaru. Pastikan semua produk sudah diisi harganya.
      </p>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Biaya tambahan (JPY, tanpa markup)</legend>
        {extras.map((x, i) => (
          <div key={i} className="grid grid-cols-[1fr_140px_auto] gap-2">
            <Input aria-label="Nama biaya" value={x.label} maxLength={80} onChange={(e) => setExtras(extras.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))} />
            <Input aria-label="Jumlah JPY" type="number" min={0} placeholder="¥" value={x.amountJpy} onChange={(e) => setExtras(extras.map((y, j) => (j === i ? { ...y, amountJpy: e.target.value } : y)))} />
            <Button type="button" size="sm" variant="ghost" onClick={() => setExtras(extras.filter((_, j) => j !== i))}>
              Hapus
            </Button>
          </div>
        ))}
        {extras.length < 10 && (
          <Button type="button" size="sm" variant="secondary" onClick={() => setExtras([...extras, { label: '', amountJpy: '' }])}>
            + Tambah biaya
          </Button>
        )}
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">Estimasi berat & ukuran paket</legend>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={runAi} loading={aiBusy}>
            Estimasi dengan AI
          </Button>
          <span className="text-xs text-ink-500">AI hanya membaca nama/keterangan produk. Cek dan ubah angkanya bila perlu.</span>
        </div>
        {ai && (
          <div className="rounded-lg bg-white p-3 text-xs text-ink-700 ring-1 ring-ink-100">
            <ul className="space-y-1">
              {ai.items.map((it) => (
                <li key={it.position}>
                  #{it.position + 1}: {it.unitWeightKg} kg/unit (keyakinan {CONFIDENCE[it.confidence]}) — {it.reasoning}
                </li>
              ))}
            </ul>
            {ai.notes && <p className="mt-1 text-ink-500">{ai.notes}</p>}
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Berat total (kg)">
            <Input type="number" min={0} step="0.01" value={weight} onChange={(e) => setWeight(e.target.value)} />
          </Field>
          {(['lengthCm', 'widthCm', 'heightCm'] as const).map((k) => (
            <Field key={k} label={k === 'lengthCm' ? 'Panjang (cm)' : k === 'widthCm' ? 'Lebar (cm)' : 'Tinggi (cm)'}>
              <Input type="number" min={0} value={dims[k]} onChange={(e) => setDims({ ...dims, [k]: e.target.value })} />
            </Field>
          ))}
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 rounded" checked={allowHemat} onChange={(e) => setAllowHemat(e.target.checked)} />
          <span>
            Tawarkan juga pengiriman <strong>Hemat</strong> (repack, tanpa berat volume)
            <span className="block text-xs text-ink-500">
              Matikan untuk figure, barang yang kardusnya harus utuh, atau barang besar. Hanya muncul ke pelanggan bila Hemat aktif di Setting Kargo.
            </span>
          </span>
        </label>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Biaya layanan tambahan (Rp)" hint="Opsional, misalnya repacking">
          <Input type="number" min={0} value={service.amount} onChange={(e) => setService({ ...service, amount: e.target.value })} />
        </Field>
        <Field label="Nama biaya layanan">
          <Input value={service.label} maxLength={80} placeholder="Biaya layanan" onChange={(e) => setService({ ...service, label: e.target.value })} />
        </Field>
      </div>

      {canAdjust && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Penyesuaian harga (Rp)" hint="Negatif untuk diskon. Khusus Super Admin, tercatat di audit log.">
            <Input type="number" value={adjust.amount} onChange={(e) => setAdjust({ ...adjust, amount: e.target.value })} />
          </Field>
          <Field label="Alasan penyesuaian (internal)">
            <Input value={adjust.reason} maxLength={500} onChange={(e) => setAdjust({ ...adjust, reason: e.target.value })} />
          </Field>
        </div>
      )}

      <Field label="Pesan untuk pelanggan" hint="Tampil di atas rincian penawaran">
        <TextArea rows={2} value={message} maxLength={1000} onChange={(e) => setMessage(e.target.value)} />
      </Field>

      {preview && (
        <div className="space-y-3 rounded-xl bg-white p-4 ring-1 ring-ink-100">
          <p className="text-sm font-semibold">Yang dilihat pelanggan</p>
          <CustomerBreakdown q={preview.customer} />
          <HematOptionSummary q={preview.customer} />
          <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-950">
            Internal: kurs {preview.internal.rate} · markup{' '}
            {preview.internal.lines.map((l) => `#${l.position + 1} ${l.markupPercent}%${l.minMarkupApplied ? ' (min)' : ''}`).join(', ')} · total markup{' '}
            {formatIdr(preview.internal.productMarkupIdr)}
            {preview.internal.cargoMarginIdr != null && ` · margin kargo ${formatIdr(preview.internal.cargoMarginIdr)}`}
            {preview.internal.hematCargoMarginIdr != null && ` (Hemat ${formatIdr(preview.internal.hematCargoMarginIdr)})`} · setting harga v
            {preview.pricingVersion}, kargo v{preview.cargoVersion}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="secondary" loading={busy === 'preview'}>
          Hitung pratinjau
        </Button>
        <Button type="button" onClick={send} disabled={!preview} loading={busy === 'send'}>
          Kirim ke pelanggan
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Batal
        </Button>
      </div>
      {/* Shown right under the buttons so a failed send is visible without scrolling. */}
      {error && <Alert tone="error">{error}</Alert>}
      {!preview && <p className="text-xs text-ink-500">Hitung pratinjau dulu sebelum mengirim.</p>}
    </form>
  );
}
