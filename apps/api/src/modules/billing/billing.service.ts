import { randomBytes } from "crypto";
import type { PaymentMethod, Prisma } from "@prisma/client";
import { logActivity } from "../../lib/activity";
import { AppError, notFound } from "../../lib/http";
import { computeTotals, round2, type LineInput } from "../../lib/money";
import { nextNumber } from "../../lib/sequence";
import type { OrgContext } from "../../middleware/org.middleware";

type Tx = Prisma.TransactionClient;
const DAY = 24 * 60 * 60 * 1000;

export const invoiceInclude = {
  customer: true,
  items: { orderBy: { position: "asc" } },
  payments: { orderBy: { createdAt: "desc" } },
  workOrder: { select: { id: true, number: true, title: true, aiSummary: true, completedAt: true } },
  quotation: { select: { id: true, number: true } },
  organization: { select: { name: true, email: true, phone: true, address: true, city: true, currency: true } },
} satisfies Prisma.InvoiceInclude;

export async function createInvoice(
  tx: Tx,
  org: OrgContext,
  actorId: string,
  input: {
    customerId: string; workOrderId?: string | null; quotationId?: string | null;
    items: LineInput[]; discount?: number; notes?: string | null; dueDays?: number; issue?: boolean;
  },
) {
  const customer = await tx.customer.findFirst({ where: { id: input.customerId, organizationId: org.organizationId } });
  if (!customer) throw notFound("Customer");
  if (!input.items.length) throw new AppError(400, "NO_ITEMS", "Add at least one line item");

  const totals = computeTotals(input.items, org.taxRate, input.discount ?? 0);
  const number = await nextNumber(tx, org.organizationId, "invoiceSeq");
  const now = new Date();
  const invoice = await tx.invoice.create({
    data: {
      organizationId: org.organizationId,
      number,
      publicToken: randomBytes(24).toString("base64url"),
      customerId: customer.id,
      workOrderId: input.workOrderId ?? null,
      quotationId: input.quotationId ?? null,
      status: input.issue ? "ISSUED" : "DRAFT",
      issueDate: now,
      dueDate: new Date(now.getTime() + (input.dueDays ?? 14) * DAY),
      notes: input.notes ?? null,
      subtotal: totals.subtotal, discount: totals.discount, taxRate: totals.taxRate, taxAmount: totals.taxAmount, total: totals.total,
      items: { create: totals.lines },
    },
  });
  await logActivity(tx, {
    organizationId: org.organizationId, actorId, entityType: "invoice", entityId: invoice.id, action: "created",
    message: `${input.issue ? "Issued" : "Drafted"} invoice ${number} for ${customer.name} · ${org.currency} ${totals.total.toLocaleString("en-IN")}`,
  });
  return invoice;
}

/** Builds invoice lines from a completed job: visit fee, logged labour and materials used. */
export async function linesFromWorkOrder(tx: Tx, organizationId: string, workOrderId: string) {
  const wo = await tx.workOrder.findFirst({
    where: { id: workOrderId, organizationId },
    include: {
      timeEntries: true,
      materials: { include: { inventoryItem: true } },
      technician: { include: { technicianProfile: true } },
      quotations: { where: { status: { in: ["APPROVED", "CONVERTED"] } }, include: { items: true }, take: 1 },
    },
  });
  if (!wo) throw notFound("Work order");

  // An approved quote for this job takes precedence over time & materials.
  if (wo.quotations[0]) {
    return {
      wo,
      lines: wo.quotations[0].items.map((i) => ({ kind: i.kind, description: i.description, quantity: Number(i.quantity), unitPrice: Number(i.unitPrice) })),
    };
  }

  const lines: LineInput[] = [{ kind: "SERVICE", description: `Service call — ${wo.title}`, quantity: 1, unitPrice: 500 }];
  const minutes = wo.timeEntries.reduce((s, t) => s + (t.minutes ?? 0), 0);
  const hours = Math.max(0.5, Math.ceil((minutes / 60) * 2) / 2);
  const rate = Number(wo.technician?.technicianProfile?.hourlyRate ?? 900);
  lines.push({ kind: "LABOR", description: "Technician labour", quantity: minutes ? hours : Number(wo.estimatedHours ?? 1), unitPrice: rate });
  for (const m of wo.materials) {
    lines.push({ kind: "PART", description: `${m.inventoryItem.name} (${m.inventoryItem.sku})`, quantity: Number(m.quantity), unitPrice: Number(m.unitPrice) });
  }
  return { wo, lines };
}

/** Records a completed payment and rolls the invoice status forward. */
export async function applyPayment(
  tx: Tx,
  input: { invoiceId: string; organizationId: string; amount: number; method: PaymentMethod; reference?: string | null; actorId?: string | null; paymentId?: string; gatewayPayload?: Prisma.InputJsonValue },
) {
  const invoice = await tx.invoice.findFirst({ where: { id: input.invoiceId, organizationId: input.organizationId } });
  if (!invoice) throw notFound("Invoice");
  if (invoice.status === "VOID" || invoice.status === "DRAFT") throw new AppError(409, "INVOICE_NOT_PAYABLE", "Issue the invoice before taking payment");
  const balance = round2(Number(invoice.total) - Number(invoice.amountPaid));
  if (balance <= 0) throw new AppError(409, "ALREADY_PAID", "This invoice is already paid in full");
  if (input.amount > balance + 0.01) throw new AppError(400, "OVERPAYMENT", `Amount exceeds the balance of ${balance}`);

  const receiptNumber = await nextNumber(tx, input.organizationId, "paymentSeq");
  const now = new Date();
  const payment = input.paymentId
    ? await tx.payment.update({
        where: { id: input.paymentId },
        data: { status: "COMPLETED", paidAt: now, receiptNumber, amount: input.amount, reference: input.reference ?? undefined, gatewayPayload: input.gatewayPayload },
      })
    : await tx.payment.create({
        data: {
          organizationId: input.organizationId, invoiceId: invoice.id, amount: input.amount, method: input.method,
          status: "COMPLETED", paidAt: now, reference: input.reference ?? null, receiptNumber,
        },
      });

  const paid = round2(Number(invoice.amountPaid) + input.amount);
  await tx.invoice.update({
    where: { id: invoice.id },
    data: { amountPaid: paid, status: paid >= Number(invoice.total) - 0.01 ? "PAID" : "PARTIALLY_PAID" },
  });
  await logActivity(tx, {
    organizationId: input.organizationId, actorId: input.actorId ?? null, entityType: "payment", entityId: payment.id, action: "received",
    message: `Received NPR ${input.amount.toLocaleString("en-IN")} via ${input.method.replace("_", " ").toLowerCase()} for ${invoice.number}`,
  });
  return payment;
}
