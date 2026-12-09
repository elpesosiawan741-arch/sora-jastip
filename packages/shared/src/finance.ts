/** Finance maths over ledger entries. Pure, shared by the API reports and tests. */

export interface LedgerLike {
  type: string;
  direction: 'in' | 'out';
  amountIdr: number;
  orderId?: string | null;
}

export interface OrderFinance {
  customerPaymentsIdr: number;
  refundsIdr: number;
  /** What the customer finally paid us. */
  netRevenueIdr: number;
  purchaseCostIdr: number;
  cargoCostIdr: number;
  otherCostIdr: number;
  totalCostIdr: number;
  /** Net revenue minus direct costs (purchase + cargo + customs + other order costs). */
  contributionIdr: number;
  marginPercent: number | null;
}

export function summarizeOrderLedger(entries: LedgerLike[]): OrderFinance {
  let pay = 0;
  let refund = 0;
  let purchase = 0;
  let cargo = 0;
  let other = 0;
  for (const e of entries) {
    const amt = e.amountIdr;
    switch (e.type) {
      case 'customer_payment':
        pay += amt;
        break;
      case 'refund':
        refund += amt;
        break;
      case 'purchase_cost':
        purchase += amt;
        break;
      case 'cargo_cost':
      case 'customs_cost':
        cargo += amt;
        break;
      case 'other_cost':
        other += amt;
        break;
      default:
        break;
    }
  }
  const netRevenueIdr = pay - refund;
  const totalCostIdr = purchase + cargo + other;
  const contributionIdr = netRevenueIdr - totalCostIdr;
  return {
    customerPaymentsIdr: pay,
    refundsIdr: refund,
    netRevenueIdr,
    purchaseCostIdr: purchase,
    cargoCostIdr: cargo,
    otherCostIdr: other,
    totalCostIdr,
    contributionIdr,
    marginPercent: netRevenueIdr > 0 ? Math.round((contributionIdr / netRevenueIdr) * 1000) / 10 : null,
  };
}

/** Cash movement over a period: every ledger entry, signed by direction. Expense reversals count as cash in. */
export function cashFlow(entries: LedgerLike[]) {
  let inIdr = 0;
  let outIdr = 0;
  for (const e of entries) {
    // A reversal cancels a mistaken expense entry: it reduces cash out rather than counting as money received.
    if (e.type === 'expense_reversal') outIdr -= e.amountIdr;
    else if (e.direction === 'in') inIdr += e.amountIdr;
    else outIdr += e.amountIdr;
  }
  return { inIdr, outIdr, netIdr: inIdr - outIdr };
}

export const DEFAULT_EXPENSE_CATEGORIES = [
  { id: 'ads', label: 'Iklan & promosi', active: true },
  { id: 'payroll', label: 'Gaji & komisi', active: true },
  { id: 'jp_warehouse', label: 'Sewa gudang Jepang', active: true },
  { id: 'software', label: 'Software & langganan', active: true },
  { id: 'packing', label: 'Bahan packing', active: true },
  { id: 'bank_fees', label: 'Biaya bank & transfer', active: true },
  { id: 'other', label: 'Lainnya', active: true },
];

/** Minimal CSV (RFC 4180) with formula-injection guard for spreadsheet apps. */
export function toCsv(rows: Record<string, unknown>[], columns: { key: string; label: string }[]): string {
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.map((c) => cell(c.label)).join(',')];
  for (const r of rows) lines.push(columns.map((c) => cell(r[c.key])).join(','));
  return lines.join('\r\n') + '\r\n';
}
