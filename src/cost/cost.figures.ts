// What a cost comes to: its amount without and with VAT, and what of it counts
// as the work's cost (the share for the work, plus the VAT that can't be
// deducted). Shared by the costs and the dashboard.

export interface CostAmounts {
  amount: number;
  amountIncludesVat: number | boolean;
  vatRate: number;
  professionalUse: number;
  vatDeduction: number;
  validVatInvoice: number | boolean;
}

export interface CostFigures {
  amountExclVat: number;
  vat: number;
  amountInclVat: number;
  deductibleVat: number;
  businessCost: number;
}

const cents = (value: number) => Math.round(value * 100) / 100;

export function costFigures(row: CostAmounts): CostFigures {
  const rate = row.vatRate / 100;
  const amount = Number(row.amount);
  const excl = row.amountIncludesVat ? amount / (1 + rate) : amount;
  const vat = row.amountIncludesVat ? amount - excl : excl * rate;
  // Without a valid VAT invoice (a receipt), none of the VAT comes back
  const deductibleVat = row.validVatInvoice
    ? vat * (row.vatDeduction / 100)
    : 0;
  const share = row.professionalUse / 100;
  return {
    amountExclVat: cents(excl),
    vat: cents(vat),
    amountInclVat: cents(excl + vat),
    deductibleVat: cents(deductibleVat),
    businessCost: cents((excl + vat - deductibleVat) * share),
  };
}
