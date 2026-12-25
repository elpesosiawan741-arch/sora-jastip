import { useEffect, useState, type ReactNode } from 'react';
import { ApiError, api, cx, errorMessage } from '@sora/client';
import { ESTIMATE_LIMITS, formatIdr, formatJpy, type PublicEstimate, type ShippingMode } from '@sora/shared';

const num = (s: string) => {
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
};
const over = (n: number | null, max: number) => n != null && n > max;
const kg = (n: number) => `${n.toLocaleString('id-ID', { maximumFractionDigits: 2 })} kg`;

function NumberField({ label, prefix, unit, value, onChange, decimal = false, error }: { label: string; prefix?: string; unit?: string; value: string; onChange: (v: string) => void; decimal?: boolean; error?: string | false }) {
  return (
    <label className="block text-sm font-semibold text-ink-900">
      {label}
      <span
        className={cx(
          'mt-1.5 flex items-center gap-2 rounded-xl border-[1.5px] bg-white px-3.5 text-ink-600 focus-within:ring-1',
          error ? 'border-shu-600 focus-within:ring-shu-600' : 'border-[#a89f90] focus-within:border-ink-900 focus-within:ring-ink-900',
        )}
      >
        {prefix}
        <input
          inputMode={decimal ? 'decimal' : 'numeric'}
          value={value}
          aria-invalid={!!error}
          onChange={(e) => onChange(e.target.value.replace(decimal ? /[^\d.,]/g : /\D/g, ''))}
          className="h-12 w-full min-w-0 bg-transparent text-lg font-semibold tabular-nums text-ink-900 outline-none"
        />
        {unit}
      </span>
      {error && <span className="mt-1 block text-sm text-shu-600">{error}</span>}
    </label>
  );
}

function Row({ label, note, value }: { label: string; note?: ReactNode; value: number }) {
  return (
    <div className="flex justify-between gap-4 border-b border-white/35 py-3.5">
      <dt>
        {label}
        {note && <span className="block text-sm">{note}</span>}
      </dt>
      <dd className="whitespace-nowrap font-bold tabular-nums">{formatIdr(value)}</dd>
    </div>
  );
}

/** Price calculator using the live rate and tariffs. `fallback` shows while the API does not have the endpoint yet. */
export function PriceEstimator({ fallback }: { fallback: ReactNode }) {
  const [form, setForm] = useState({ yen: '4200', kg: '0,4', p: '', l: '', t: '' });
  const [mode, setMode] = useState<ShippingMode>('hemat');
  const [data, setData] = useState<PublicEstimate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const set = (key: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [key]: v }));

  const priceJpy = num(form.yen);
  const weightKg = num(form.kg);
  const sides = [num(form.p), num(form.l), num(form.t)];
  const priceTooBig = over(priceJpy, ESTIMATE_LIMITS.priceJpy);
  const weightTooBig = over(weightKg, ESTIMATE_LIMITS.weightKg);
  const sideTooBig = sides.some((n) => over(n, ESTIMATE_LIMITS.sideCm));
  // an oversized box only affects Langsung, so Hemat can still be calculated without it
  const [lengthCm, widthCm, heightCm] = sideTooBig ? [null, null, null] : sides;
  const ready = !!priceJpy && !!weightKg && !priceTooBig && !weightTooBig;

  useEffect(() => {
    if (missing) return;
    if (!ready) {
      setError(null);
      return;
    }
    let stale = false;
    const timer = setTimeout(() => {
      api<PublicEstimate>('/public/estimate', { auth: false, body: { priceJpy, weightKg, lengthCm, widthCm, heightCm } })
        .then((d) => {
          if (stale) return;
          setData(d);
          setError(null);
        })
        .catch((e) => {
          if (stale) return;
          if (e instanceof ApiError && e.status === 404) setMissing(true);
          else if (e instanceof ApiError && e.status === 400) setError('Angkanya belum bisa dihitung. Periksa lagi isian di atas.');
          else setError(errorMessage(e));
        });
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [missing, ready, priceJpy, weightKg, lengthCm, widthCm, heightCm]);

  if (missing) return <>{fallback}</>;

  // the last answer stays in `data`, so the mode and size fields never disappear while a number is being corrected
  const shown = data ? (mode === 'hemat' && data.hemat ? data.hemat : data.langsung) : null;
  const langsung = shown?.mode === 'langsung';
  const modes = data?.hemat ? [data.hemat, data.langsung] : [];
  const problem = priceTooBig
    ? 'Harga barang terlalu besar untuk dihitung di sini. Tanyakan lewat WhatsApp, kami bantu hitung.'
    : weightTooBig
      ? `Kalkulator ini menghitung sampai ${ESTIMATE_LIMITS.weightKg} kg. Untuk barang yang lebih berat, tanyakan lewat WhatsApp.`
      : langsung && sideTooBig
        ? `Kalkulator ini menghitung ukuran sampai ${ESTIMATE_LIMITS.sideCm} cm per sisi. Periksa lagi angkanya, atau tanyakan lewat WhatsApp untuk barang yang lebih besar.`
        : error;

  return (
    <div className="grid gap-6">
      <div className="grid grid-cols-2 gap-3.5">
        <NumberField label="Harga barang" prefix="¥" value={form.yen} onChange={set('yen')} error={priceTooBig && `Maks. ${formatJpy(ESTIMATE_LIMITS.priceJpy)}`} />
        <NumberField label="Perkiraan berat" unit="kg" decimal value={form.kg} onChange={set('kg')} error={weightTooBig && `Maks. ${ESTIMATE_LIMITS.weightKg} kg`} />
        {modes.length > 0 && (
          <fieldset className="col-span-2 grid grid-cols-2 gap-2.5">
            <legend className="mb-1.5 text-sm font-semibold text-ink-900">Cara kirim</legend>
            {modes.map((o) => (
              <label
                key={o.mode}
                className={cx(
                  'relative cursor-pointer rounded-xl border-[1.5px] px-3.5 py-3 text-sm has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-shu-500',
                  shown?.mode === o.mode ? 'border-ink-900 bg-ink-900 text-white' : 'border-[#a89f90] text-ink-700',
                )}
              >
                <input type="radio" name="estimate-mode" className="absolute opacity-0" checked={shown?.mode === o.mode} onChange={() => setMode(o.mode)} />
                <b className="block text-base">{o.mode === 'hemat' ? 'Hemat' : 'Langsung'}</b>
                {o.etaText}
              </label>
            ))}
          </fieldset>
        )}
        {langsung && (
          <fieldset className="col-span-2">
            <legend className="text-sm text-ink-600">Kardusnya besar? Isi ukurannya, karena ongkir Langsung memakai berat volume.</legend>
            <div className="mt-2 grid grid-cols-3 gap-2.5">
              <NumberField label="Panjang" unit="cm" decimal value={form.p} onChange={set('p')} error={over(sides[0] ?? null, ESTIMATE_LIMITS.sideCm) && `Maks. ${ESTIMATE_LIMITS.sideCm} cm`} />
              <NumberField label="Lebar" unit="cm" decimal value={form.l} onChange={set('l')} error={over(sides[1] ?? null, ESTIMATE_LIMITS.sideCm) && `Maks. ${ESTIMATE_LIMITS.sideCm} cm`} />
              <NumberField label="Tinggi" unit="cm" decimal value={form.t} onChange={set('t')} error={over(sides[2] ?? null, ESTIMATE_LIMITS.sideCm) && `Maks. ${ESTIMATE_LIMITS.sideCm} cm`} />
            </div>
          </fieldset>
        )}
      </div>
      <div className="min-h-[21rem] rounded-md bg-shu-500 p-6 text-white sm:p-9" aria-live="polite">
        {ready && !problem && data && shown ? (
          <>
            <dl>
              <Row label="Harga barang" note={`${formatJpy(priceJpy ?? 0)} × ${formatIdr(data.rate)}`} value={data.productIdr} />
              <Row label="Biaya jasa" value={data.serviceIdr} />
              <Row label="Ongkos kargo" note={`${kg(shown.chargeableKg)} × ${formatIdr(data.tariffPerKg)}`} value={shown.cargoIdr} />
              {shown.repackFeeIdr > 0 && <Row label="Kemas ulang" value={shown.repackFeeIdr} />}
            </dl>
            <p className="mt-5 font-serif text-4xl font-bold tabular-nums sm:text-5xl">{formatIdr(shown.totalIdr)}</p>
            <p className="mt-3 text-sm">Perkiraan dengan kurs dan tarif hari ini. Harga akhir ada di penawaran, setelah tim kami mengecek barangnya. Ongkir di dalam Jepang dan kurir di Indonesia belum termasuk.</p>
          </>
        ) : (
          <p className="font-semibold">{problem ?? (ready ? 'Menghitung…' : 'Isi harga dan berat untuk melihat perkiraannya.')}</p>
        )}
      </div>
    </div>
  );
}
