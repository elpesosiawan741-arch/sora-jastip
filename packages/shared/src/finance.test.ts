import { describe, expect, it } from 'vitest';
import { cashFlow, summarizeOrderLedger, toCsv } from './finance';

describe('summarizeOrderLedger', () => {
  it('computes contribution and margin from ledger entries', () => {
    const f = summarizeOrderLedger([
      { type: 'customer_payment', direction: 'in', amountIdr: 2_510_200 },
      { type: 'customer_payment', direction: 'in', amountIdr: 295_000 },
      { type: 'purchase_cost', direction: 'out', amountIdr: 1_392_300 },
      { type: 'cargo_cost', direction: 'out', amountIdr: 950_000 },
      { type: 'refund', direction: 'out', amountIdr: 100_000 },
      { type: 'expense', direction: 'out', amountIdr: 999 },
    ]);
    expect(f.netRevenueIdr).toBe(2_705_200);
    expect(f.totalCostIdr).toBe(2_342_300);
    expect(f.contributionIdr).toBe(362_900);
    expect(f.marginPercent).toBe(13.4);
  });
  it('has no margin without revenue', () => {
    expect(summarizeOrderLedger([]).marginPercent).toBeNull();
  });
});

describe('cashFlow', () => {
  it('nets ins and outs', () => {
    expect(cashFlow([{ type: 'a', direction: 'in', amountIdr: 10 }, { type: 'b', direction: 'out', amountIdr: 3 }])).toEqual({ inIdr: 10, outIdr: 3, netIdr: 7 });
  });
  it('treats an expense reversal as less cash out, not cash in', () => {
    expect(
      cashFlow([
        { type: 'expense', direction: 'out', amountIdr: 50 },
        { type: 'expense_reversal', direction: 'in', amountIdr: 50 },
      ]),
    ).toEqual({ inIdr: 0, outIdr: 0, netIdr: 0 });
  });
});

describe('toCsv', () => {
  it('quotes and neutralises formulas', () => {
    const csv = toCsv([{ a: 'x,"y"', b: '=HYPERLINK("evil")', c: -5 }], [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }, { key: 'c', label: 'C' }]);
    expect(csv).toBe('A,B,C\r\n"x,""y""","\'=HYPERLINK(""evil"")",-5\r\n');
  });
});
