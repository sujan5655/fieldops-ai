import type { Prisma } from "@prisma/client";

type SeqField = "requestSeq" | "workOrderSeq" | "quoteSeq" | "invoiceSeq" | "paymentSeq";

const PREFIX: Record<SeqField, string> = {
  requestSeq: "SR",
  workOrderSeq: "WO",
  quoteSeq: "QT",
  invoiceSeq: "INV",
  paymentSeq: "RCPT",
};

/** Atomically increments a per-organization counter and returns a formatted document number. */
export async function nextNumber(
  tx: Prisma.TransactionClient,
  organizationId: string,
  field: SeqField,
) {
  const org = await tx.organization.update({
    where: { id: organizationId },
    data: { [field]: { increment: 1 } },
    select: { [field]: true } as Record<SeqField, true>,
  });
  const value = (org as unknown as Record<SeqField, number>)[field];
  return `${PREFIX[field]}-${String(value).padStart(4, "0")}`;
}
