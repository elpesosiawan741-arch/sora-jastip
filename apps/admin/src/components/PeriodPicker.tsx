import { Field, Input } from '@sora/client';

/** Month picker producing an ISO [from, to) range in Jakarta time. */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const from = new Date(Date.UTC(y, m - 1, 1) - 7 * 3600_000);
  const to = new Date(Date.UTC(y, m, 1) - 7 * 3600_000);
  return { from: from.toISOString(), to: to.toISOString() };
}

export function currentMonth(): string {
  const d = new Date(Date.now() + 7 * 3600_000);
  return d.toISOString().slice(0, 7);
}

export function periodQuery(month: string) {
  const { from, to } = monthRange(month);
  return `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
}

export function MonthPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field label="Periode (bulan)" className="sm:max-w-[200px]">
      <Input type="month" value={value} onChange={(e) => e.target.value && onChange(e.target.value)} />
    </Field>
  );
}
