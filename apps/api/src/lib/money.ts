export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export interface LineInput {
  kind?: "LABOR" | "PART" | "SERVICE" | "OTHER";
  description: string;
  quantity: number;
  unitPrice: number;
}

/** Computes line totals, subtotal, tax and grand total (tax applied after discount). */
export function computeTotals(items: LineInput[], taxRate: number, discount = 0) {
  const lines = items.map((item, position) => ({
    kind: item.kind ?? "SERVICE",
    description: item.description,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    total: round2(item.quantity * item.unitPrice),
    position,
  }));
  const subtotal = round2(lines.reduce((sum, l) => sum + l.total, 0));
  const safeDiscount = Math.min(Math.max(discount, 0), subtotal);
  const taxable = subtotal - safeDiscount;
  const taxAmount = round2((taxable * taxRate) / 100);
  const total = round2(taxable + taxAmount);
  return { lines, subtotal, discount: safeDiscount, taxRate, taxAmount, total };
}
