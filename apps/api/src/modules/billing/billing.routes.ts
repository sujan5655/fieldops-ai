import { Router } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { logActivity } from "../../lib/activity";
import { AppError, asyncHandler, notFound, ok } from "../../lib/http";
import { computeTotals } from "../../lib/money";
import { nextNumber } from "../../lib/sequence";
import { pageParams, parse, str } from "../../lib/validate";
import { requireRole, ROLES, type OrgRequest } from "../../middleware/org.middleware";
import { refreshOverdue } from "../analytics/analytics.service";
import { applyPayment, createInvoice, invoiceInclude, linesFromWorkOrder } from "./billing.service";

const DAY = 24 * 60 * 60 * 1000;
const line = z.object({
  kind: z.enum(["LABOR", "PART", "SERVICE", "OTHER"]).default("SERVICE"),
  description: z.string().trim().min(1).max(240),
  quantity: z.number().positive().max(100000),
  unitPrice: z.number().min(0).max(100000000),
});
const clientUrl = () => process.env.CLIENT_URL || "http://localhost:3000";

// ═════════════════════════════ Quotations ═════════════════════════════
export const quotationRouter = Router({ mergeParams: true });
const QUOTE_ROLES = [...ROLES.OPS, "ACCOUNTANT"] as const;

quotationRouter.get("/", requireRole(QUOTE_ROLES), asyncHandler<OrgRequest>(async (req, res) => {
  const { page, pageSize, skip, take } = pageParams(req.query);
  const status = str(req.query.status);
  const search = str(req.query.search);
  // Mark sent quotes past validity as expired.
  await prisma.quotation.updateMany({ where: { organizationId: req.org.organizationId, status: "SENT", validUntil: { lt: new Date() } }, data: { status: "EXPIRED" } });
  const where: Prisma.QuotationWhereInput = {
    organizationId: req.org.organizationId,
    ...(status ? { status: status as never } : {}),
    ...(search ? { OR: [{ number: { contains: search, mode: "insensitive" } }, { title: { contains: search, mode: "insensitive" } }, { customer: { name: { contains: search, mode: "insensitive" } } }] } : {}),
  };
  const [items, total, counts] = await Promise.all([
    prisma.quotation.findMany({ where, skip, take, orderBy: { createdAt: "desc" }, include: { customer: { select: { id: true, name: true } }, workOrder: { select: { id: true, number: true } } } }),
    prisma.quotation.count({ where }),
    prisma.quotation.groupBy({ by: ["status"], where: { organizationId: req.org.organizationId }, _count: true, _sum: { total: true } }),
  ]);
  ok(res, { items, total, page, pageSize, statusCounts: Object.fromEntries(counts.map((c) => [c.status, { count: c._count, total: Number(c._sum.total ?? 0) }])) });
}));

quotationRouter.get("/:id", requireRole(QUOTE_ROLES), asyncHandler<OrgRequest>(async (req, res) => {
  const q = await prisma.quotation.findFirst({
    where: { id: String(req.params.id), organizationId: req.org.organizationId },
    include: { customer: true, items: { orderBy: { position: "asc" } }, workOrder: { select: { id: true, number: true, title: true } }, invoice: { select: { id: true, number: true, status: true } },
      organization: { select: { name: true, email: true, phone: true, address: true, city: true, currency: true } } },
  });
  if (!q) throw notFound("Quotation");
  ok(res, q);
}));

const quoteSchema = z.object({
  customerId: z.string().uuid(),
  workOrderId: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(3).max(160),
  items: z.array(line).min(1).max(50),
  discount: z.number().min(0).default(0),
  validDays: z.number().int().min(1).max(90).default(15),
  notes: z.string().max(2000).optional().nullable(),
  aiGenerated: z.boolean().default(false),
});

quotationRouter.post("/", requireRole(QUOTE_ROLES), asyncHandler<OrgRequest>(async (req, res) => {
  const body = parse(quoteSchema, req.body);
  const q = await prisma.$transaction(async (tx) => {
    const customer = await tx.customer.findFirst({ where: { id: body.customerId, organizationId: req.org.organizationId } });
    if (!customer) throw notFound("Customer");
    if (body.workOrderId && !(await tx.workOrder.findFirst({ where: { id: body.workOrderId, organizationId: req.org.organizationId } }))) throw notFound("Work order");
    const totals = computeTotals(body.items, req.org.taxRate, body.discount);
    const number = await nextNumber(tx, req.org.organizationId, "quoteSeq");
    const created = await tx.quotation.create({
      data: {
        organizationId: req.org.organizationId, number, customerId: customer.id, workOrderId: body.workOrderId ?? null,
        title: body.title, notes: body.notes ?? null, aiGenerated: body.aiGenerated,
        validUntil: new Date(Date.now() + body.validDays * DAY),
        subtotal: totals.subtotal, discount: totals.discount, taxRate: totals.taxRate, taxAmount: totals.taxAmount, total: totals.total,
        items: { create: totals.lines },
      },
    });
    await logActivity(tx, { organizationId: req.org.organizationId, actorId: req.user!.userId, entityType: "quotation", entityId: created.id, action: "created", message: `Drafted quotation ${number} for ${customer.name}` });
    return created;
  });
  ok(res, q, "Quotation created", 201);
}));

quotationRouter.put("/:id", requireRole(QUOTE_ROLES), asyncHandler<OrgRequest>(async (req, res) => {
  const body = parse(quoteSchema.omit({ customerId: true, aiGenerated: true }), req.body);
  const existing = await prisma.quotation.findFirst({ where: { id: String(req.params.id), organizationId: req.org.organizationId } });
  if (!existing) throw notFound("Quotation");
  if (!["DRAFT", "SENT"].includes(existing.status)) throw new AppError(409, "LOCKED", "Only draft or sent quotations can be edited");
  const totals = computeTotals(body.items, Number(existing.taxRate), body.discount);
  const q = await prisma.$transaction(async (tx) => {
    await tx.quotationItem.deleteMany({ where: { quotationId: existing.id } });
    return tx.quotation.update({
      where: { id: existing.id },
      data: {
        title: body.title, notes: body.notes ?? null, workOrderId: body.workOrderId ?? existing.workOrderId,
        validUntil: new Date(existing.issueDate.getTime() + body.validDays * DAY),
        subtotal: totals.subtotal, discount: totals.discount, taxAmount: totals.taxAmount, total: totals.total,
        items: { create: totals.lines },
      },
    });
  });
  ok(res, q, "Quotation updated");
}));

quotationRouter.post("/:id/status", requireRole(QUOTE_ROLES), asyncHandler<OrgRequest>(async (req, res) => {
  const { status } = parse(z.object({ status: z.enum(["SENT", "APPROVED", "REJECTED", "DRAFT"]) }), req.body);
  const q = await prisma.quotation.findFirst({ where: { id: String(req.params.id), organizationId: req.org.organizationId } });
  if (!q) throw notFound("Quotation");
  const allowed: Record<string, string[]> = { DRAFT: ["SENT"], SENT: ["APPROVED", "REJECTED", "DRAFT"], EXPIRED: ["SENT"], REJECTED: ["DRAFT"], APPROVED: [], CONVERTED: [] };
  if (!allowed[q.status]?.includes(status)) throw new AppError(409, "INVALID_TRANSITION", `A ${q.status.toLowerCase()} quotation cannot be marked ${status.toLowerCase()}`);
  const updated = await prisma.quotation.update({
    where: { id: q.id },
    data: { status, ...(status === "SENT" && q.validUntil < new Date() ? { validUntil: new Date(Date.now() + 15 * DAY) } : {}) },
  });
  await logActivity(prisma, { organizationId: req.org.organizationId, actorId: req.user!.userId, entityType: "quotation", entityId: q.id, action: `status.${status.toLowerCase()}`, message: `Quotation ${q.number} ${status === "SENT" ? "sent to customer" : status.toLowerCase()}` });
  ok(res, updated, "Quotation updated");
}));

quotationRouter.post("/:id/convert", requireRole([...ROLES.MANAGE, "ACCOUNTANT", "DISPATCHER"]), asyncHandler<OrgRequest>(async (req, res) => {
  const q = await prisma.quotation.findFirst({ where: { id: String(req.params.id), organizationId: req.org.organizationId }, include: { items: { orderBy: { position: "asc" } } } });
  if (!q) throw notFound("Quotation");
  if (q.status !== "APPROVED") throw new AppError(409, "NOT_APPROVED", "Only approved quotations can be invoiced");
  const invoice = await prisma.$transaction(async (tx) => {
    const inv = await createInvoice(tx, req.org, req.user!.userId, {
      customerId: q.customerId, workOrderId: q.workOrderId, quotationId: q.id, discount: Number(q.discount), notes: q.notes, issue: true,
      items: q.items.map((i) => ({ kind: i.kind, description: i.description, quantity: Number(i.quantity), unitPrice: Number(i.unitPrice) })),
    });
    await tx.quotation.update({ where: { id: q.id }, data: { status: "CONVERTED" } });
    return inv;
  });
  ok(res, invoice, "Invoice created from quotation", 201);
}));

quotationRouter.delete("/:id", requireRole(QUOTE_ROLES), asyncHandler<OrgRequest>(async (req, res) => {
  const q = await prisma.quotation.findFirst({ where: { id: String(req.params.id), organizationId: req.org.organizationId } });
  if (!q) throw notFound("Quotation");
  if (q.status !== "DRAFT") throw new AppError(409, "LOCKED", "Only drafts can be deleted");
  await prisma.quotation.delete({ where: { id: q.id } });
  ok(res, null, "Quotation deleted");
}));

// ═════════════════════════════ Invoices ═════════════════════════════
export const invoiceRouter = Router({ mergeParams: true });

invoiceRouter.get("/", requireRole([...ROLES.FINANCE, "DISPATCHER"]), asyncHandler<OrgRequest>(async (req, res) => {
  await refreshOverdue(req.org.organizationId);
  const { page, pageSize, skip, take } = pageParams(req.query);
  const status = str(req.query.status);
  const search = str(req.query.search);
  const where: Prisma.InvoiceWhereInput = {
    organizationId: req.org.organizationId,
    ...(status === "OPEN" ? { status: { in: ["ISSUED", "PARTIALLY_PAID", "OVERDUE"] } } : status ? { status: status as never } : {}),
    ...(str(req.query.customerId) ? { customerId: str(req.query.customerId) } : {}),
    ...(search ? { OR: [{ number: { contains: search, mode: "insensitive" } }, { customer: { name: { contains: search, mode: "insensitive" } } }] } : {}),
  };
  const [items, total, counts] = await Promise.all([
    prisma.invoice.findMany({ where, skip, take, orderBy: { issueDate: "desc" }, include: { customer: { select: { id: true, name: true, phone: true } }, workOrder: { select: { id: true, number: true } } } }),
    prisma.invoice.count({ where }),
    prisma.invoice.groupBy({ by: ["status"], where: { organizationId: req.org.organizationId }, _count: true, _sum: { total: true, amountPaid: true } }),
  ]);
  ok(res, {
    items, total, page, pageSize,
    statusCounts: Object.fromEntries(counts.map((c) => [c.status, { count: c._count, total: Number(c._sum.total ?? 0), due: Number(c._sum.total ?? 0) - Number(c._sum.amountPaid ?? 0) }])),
  });
}));

invoiceRouter.get("/:id", requireRole([...ROLES.FINANCE, "DISPATCHER"]), asyncHandler<OrgRequest>(async (req, res) => {
  const inv = await prisma.invoice.findFirst({ where: { id: String(req.params.id), organizationId: req.org.organizationId }, include: invoiceInclude });
  if (!inv) throw notFound("Invoice");
  ok(res, { ...inv, payLink: `${clientUrl()}/invoice/${inv.publicToken}` });
}));

invoiceRouter.post("/", requireRole(ROLES.FINANCE), asyncHandler<OrgRequest>(async (req, res) => {
  const body = parse(z.object({
    customerId: z.string().uuid(), workOrderId: z.string().uuid().optional().nullable(),
    items: z.array(line).min(1).max(50), discount: z.number().min(0).default(0),
    notes: z.string().max(2000).optional().nullable(), dueDays: z.number().int().min(0).max(120).default(14), issue: z.boolean().default(false),
  }), req.body);
  const inv = await prisma.$transaction((tx) => createInvoice(tx, req.org, req.user!.userId, body));
  ok(res, inv, "Invoice created", 201);
}));

invoiceRouter.post("/from-work-order/:workOrderId", requireRole([...ROLES.FINANCE, "DISPATCHER"]), asyncHandler<OrgRequest>(async (req, res) => {
  const inv = await prisma.$transaction(async (tx) => {
    const { wo, lines } = await linesFromWorkOrder(tx, req.org.organizationId, String(req.params.workOrderId));
    if (!["COMPLETED", "APPROVED"].includes(wo.status)) throw new AppError(409, "JOB_NOT_COMPLETE", "Complete the job before invoicing");
    const existing = await tx.invoice.findFirst({ where: { workOrderId: wo.id, status: { not: "VOID" } } });
    if (existing) throw new AppError(409, "ALREADY_INVOICED", `This job is already on invoice ${existing.number}`);
    return createInvoice(tx, req.org, req.user!.userId, { customerId: wo.customerId, workOrderId: wo.id, items: lines, notes: wo.aiSummary, issue: false });
  });
  ok(res, inv, "Draft invoice created from job", 201);
}));

invoiceRouter.put("/:id", requireRole(ROLES.FINANCE), asyncHandler<OrgRequest>(async (req, res) => {
  const body = parse(z.object({ items: z.array(line).min(1).max(50), discount: z.number().min(0).default(0), notes: z.string().max(2000).optional().nullable(), dueDate: z.coerce.date().optional() }), req.body);
  const inv = await prisma.invoice.findFirst({ where: { id: String(req.params.id), organizationId: req.org.organizationId } });
  if (!inv) throw notFound("Invoice");
  if (inv.status !== "DRAFT") throw new AppError(409, "LOCKED", "Only draft invoices can be edited");
  const totals = computeTotals(body.items, Number(inv.taxRate), body.discount);
  const updated = await prisma.$transaction(async (tx) => {
    await tx.invoiceItem.deleteMany({ where: { invoiceId: inv.id } });
    return tx.invoice.update({ where: { id: inv.id }, data: {
      notes: body.notes ?? null, dueDate: body.dueDate ?? inv.dueDate,
      subtotal: totals.subtotal, discount: totals.discount, taxAmount: totals.taxAmount, total: totals.total, items: { create: totals.lines },
    } });
  });
  ok(res, updated, "Invoice updated");
}));

invoiceRouter.post("/:id/issue", requireRole(ROLES.FINANCE), asyncHandler<OrgRequest>(async (req, res) => {
  const inv = await prisma.invoice.findFirst({ where: { id: String(req.params.id), organizationId: req.org.organizationId } });
  if (!inv) throw notFound("Invoice");
  if (inv.status !== "DRAFT") throw new AppError(409, "ALREADY_ISSUED", "Invoice is already issued");
  const termDays = Math.max(0, Math.round((inv.dueDate.getTime() - inv.issueDate.getTime()) / DAY));
  const now = new Date();
  const updated = await prisma.invoice.update({ where: { id: inv.id }, data: { status: "ISSUED", issueDate: now, dueDate: new Date(now.getTime() + termDays * DAY) } });
  await logActivity(prisma, { organizationId: req.org.organizationId, actorId: req.user!.userId, entityType: "invoice", entityId: inv.id, action: "issued", message: `Issued invoice ${inv.number}` });
  ok(res, updated, "Invoice issued");
}));

invoiceRouter.post("/:id/void", requireRole(ROLES.FINANCE), asyncHandler<OrgRequest>(async (req, res) => {
  const inv = await prisma.invoice.findFirst({ where: { id: String(req.params.id), organizationId: req.org.organizationId } });
  if (!inv) throw notFound("Invoice");
  if (Number(inv.amountPaid) > 0) throw new AppError(409, "HAS_PAYMENTS", "Invoices with payments cannot be voided");
  const updated = await prisma.invoice.update({ where: { id: inv.id }, data: { status: "VOID" } });
  await logActivity(prisma, { organizationId: req.org.organizationId, actorId: req.user!.userId, entityType: "invoice", entityId: inv.id, action: "voided", message: `Voided invoice ${inv.number}` });
  ok(res, updated, "Invoice voided");
}));

invoiceRouter.post("/:id/payments", requireRole(ROLES.FINANCE), asyncHandler<OrgRequest>(async (req, res) => {
  const body = parse(z.object({ amount: z.number().positive(), method: z.enum(["CASH", "BANK_TRANSFER", "KHALTI", "ESEWA", "STRIPE"]), reference: z.string().max(120).optional().nullable() }), req.body);
  const payment = await prisma.$transaction((tx) => applyPayment(tx, { ...body, invoiceId: String(req.params.id), organizationId: req.org.organizationId, actorId: req.user!.userId }));
  ok(res, payment, "Payment recorded", 201);
}));

// ═════════════════════════════ Payments ═════════════════════════════
export const paymentRouter = Router({ mergeParams: true });

paymentRouter.get("/", requireRole(ROLES.FINANCE), asyncHandler<OrgRequest>(async (req, res) => {
  const { page, pageSize, skip, take } = pageParams(req.query);
  const method = str(req.query.method);
  const where: Prisma.PaymentWhereInput = {
    organizationId: req.org.organizationId,
    ...(method ? { method: method as never } : {}),
    ...(str(req.query.status) ? { status: str(req.query.status) as never } : {}),
  };
  const [items, total, byMethod] = await Promise.all([
    prisma.payment.findMany({ where, skip, take, orderBy: { createdAt: "desc" }, include: { invoice: { select: { id: true, number: true, customer: { select: { id: true, name: true } } } } } }),
    prisma.payment.count({ where }),
    prisma.payment.groupBy({ by: ["method"], where: { organizationId: req.org.organizationId, status: "COMPLETED" }, _sum: { amount: true }, _count: true }),
  ]);
  ok(res, { items, total, page, pageSize, byMethod: byMethod.map((m) => ({ method: m.method, count: m._count, total: Number(m._sum.amount ?? 0) })) });
}));

paymentRouter.get("/:id/receipt", requireRole(ROLES.FINANCE), asyncHandler<OrgRequest>(async (req, res) => {
  const p = await prisma.payment.findFirst({
    where: { id: String(req.params.id), organizationId: req.org.organizationId, status: "COMPLETED" },
    include: { invoice: { include: { customer: true, organization: { select: { name: true, address: true, city: true, phone: true, email: true } } } } },
  });
  if (!p) throw notFound("Receipt");
  ok(res, p);
}));
