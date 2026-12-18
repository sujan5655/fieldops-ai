import { Router, type NextFunction, type Request, type Response } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { logActivity } from "../../lib/activity";
import { AppError, asyncHandler, notFound, ok } from "../../lib/http";
import { round2 } from "../../lib/money";
import { fileUrl, imageUpload } from "../../lib/upload";
import { parse } from "../../lib/validate";
import { refreshOverdue } from "../analytics/analytics.service";
import { applyPayment } from "../billing/billing.service";
import {
  availableGateways, demoPayments, esewaVerify, khaltiLookup, startCheckout, stripeRetrieve, type Gateway,
} from "../billing/gateways";
import { createServiceRequest } from "../service-requests/service-request.service";

/**
 * Customer-facing endpoints: request service, track a job, approve work, pay an invoice.
 * No login — access is by unguessable tracking codes and invoice tokens.
 */
const router = Router();
const clientUrl = () => process.env.CLIENT_URL || "http://localhost:3000";

// Minimal fixed-window rate limiter for unauthenticated writes.
const hits = new Map<string, { count: number; reset: number }>();
function rateLimit(max: number, windowMs: number) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const key = `${req.ip}:${req.baseUrl}${req.route?.path ?? req.path}`;
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.reset < now) hits.set(key, { count: 1, reset: now + windowMs });
    else if (++entry.count > max) return next(new AppError(429, "RATE_LIMITED", "Too many requests. Please wait a few minutes and try again."));
    next();
  };
}

router.get("/orgs/:slug", asyncHandler(async (req, res) => {
  const org = await prisma.organization.findFirst({
    where: { slug: String(req.params.slug), isActive: true },
    select: { name: true, slug: true, phone: true, email: true, city: true, address: true },
  });
  if (!org) throw notFound("Business");
  ok(res, org);
}));

router.post("/orgs/:slug/requests", rateLimit(8, 15 * 60 * 1000), imageUpload.array("photos", 5), asyncHandler(async (req, res) => {
  const org = await prisma.organization.findFirst({ where: { slug: String(req.params.slug), isActive: true } });
  if (!org) throw notFound("Business");
  const body = parse(z.object({
    contactName: z.string().trim().min(2).max(120),
    contactPhone: z.string().trim().regex(/^[+\d][\d\s-]{6,18}$/, "Enter a valid phone number"),
    contactEmail: z.string().trim().email().optional().or(z.literal("").transform(() => undefined)),
    address: z.string().trim().min(3).max(240),
    title: z.string().trim().min(3).max(160),
    description: z.string().trim().min(10, "Please describe the problem in a bit more detail").max(4000),
    preferredDate: z.coerce.date().optional().or(z.literal("").transform(() => undefined)),
  }), req.body);
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  const request = await createServiceRequest(org.id, null, {
    ...body, source: "PORTAL", attachments: files.map((f) => fileUrl(f.filename)),
  });
  ok(res, { number: request.number, trackingCode: request.trackingCode }, "Request received", 201);
}));

router.get("/track/:code", asyncHandler(async (req, res) => {
  const request = await prisma.serviceRequest.findUnique({
    where: { trackingCode: String(req.params.code).toUpperCase() },
    include: {
      organization: { select: { name: true, phone: true, slug: true } },
      workOrder: {
        select: {
          id: true, number: true, status: true, scheduledStart: true, scheduledEnd: true, startedAt: true, completedAt: true, approvedAt: true,
          aiSummary: true, resolution: true, customerRating: true,
          technician: { select: { user: { select: { firstName: true } } } },
          photos: { where: { kind: { in: ["BEFORE", "AFTER"] } }, select: { url: true, kind: true } },
          invoices: { where: { status: { notIn: ["DRAFT", "VOID"] } }, select: { number: true, status: true, total: true, amountPaid: true, publicToken: true, dueDate: true } },
        },
      },
    },
  });
  if (!request) throw notFound("Request");
  const wo = request.workOrder;
  const timeline = [
    { key: "received", label: "Request received", at: request.createdAt, done: true },
    { key: "scheduled", label: wo?.scheduledStart ? "Visit scheduled" : "Scheduling", at: wo?.scheduledStart ?? null, done: Boolean(wo?.scheduledStart) },
    { key: "in_progress", label: "Technician on site", at: wo?.startedAt ?? null, done: Boolean(wo?.startedAt) },
    { key: "completed", label: "Work completed", at: wo?.completedAt ?? null, done: Boolean(wo?.completedAt) },
    { key: "approved", label: "Approved by you", at: wo?.approvedAt ?? null, done: Boolean(wo?.approvedAt) },
  ];
  ok(res, {
    number: request.number,
    title: request.title,
    status: request.status,
    createdAt: request.createdAt,
    organization: request.organization,
    contactName: request.contactName,
    workOrder: wo ? {
      number: wo.number, status: wo.status, scheduledStart: wo.scheduledStart, scheduledEnd: wo.scheduledEnd,
      technician: wo.technician?.user.firstName ?? null, summary: wo.aiSummary ?? wo.resolution, rating: wo.customerRating,
      photos: wo.photos, invoices: wo.invoices,
    } : null,
    timeline,
  });
}));

router.post("/track/:code/approve", rateLimit(10, 15 * 60 * 1000), asyncHandler(async (req, res) => {
  const body = parse(z.object({ name: z.string().trim().min(2).max(120), rating: z.number().int().min(1).max(5), feedback: z.string().max(1000).optional() }), req.body);
  const request = await prisma.serviceRequest.findUnique({ where: { trackingCode: String(req.params.code).toUpperCase() }, include: { workOrder: true } });
  const wo = request?.workOrder;
  if (!request || !wo) throw notFound("Job");
  if (wo.status !== "COMPLETED") throw new AppError(409, "NOT_READY", "This job is not waiting for approval");
  await prisma.$transaction(async (tx) => {
    await tx.workOrder.update({ where: { id: wo.id }, data: { status: "APPROVED", approvedAt: new Date(), approvedByName: body.name, customerRating: body.rating } });
    if (body.feedback) await tx.workOrderNote.create({ data: { workOrderId: wo.id, body: `Customer feedback (${body.rating}★): ${body.feedback}`, isInternal: false } });
    await logActivity(tx, { organizationId: wo.organizationId, entityType: "work_order", entityId: wo.id, action: "status.approved", message: `${wo.number} approved by ${body.name} (${body.rating}★)` });
  });
  ok(res, null, "Thank you — work approved");
}));

// ─── Invoices & payments ───────────────────────────────────
async function invoiceByToken(token: string) {
  const inv = await prisma.invoice.findUnique({
    where: { publicToken: token },
    include: {
      items: { orderBy: { position: "asc" } },
      customer: { select: { name: true, phone: true, email: true, address: true } },
      organization: { select: { id: true, name: true, phone: true, email: true, address: true, city: true, currency: true } },
      payments: { where: { status: "COMPLETED" }, select: { amount: true, method: true, paidAt: true, receiptNumber: true } },
      workOrder: { select: { number: true, title: true } },
    },
  });
  if (!inv || inv.status === "DRAFT" || inv.status === "VOID") throw notFound("Invoice");
  return inv;
}

router.get("/invoices/:token", asyncHandler(async (req, res) => {
  let inv = await invoiceByToken(String(req.params.token));
  await refreshOverdue(inv.organizationId);
  inv = await invoiceByToken(String(req.params.token));
  const { organization, publicToken: _t, organizationId: _o, ...rest } = inv;
  ok(res, { ...rest, organization: { ...organization, id: undefined }, balance: round2(Number(inv.total) - Number(inv.amountPaid)), gateways: availableGateways() });
}));

router.post("/invoices/:token/pay", rateLimit(15, 15 * 60 * 1000), asyncHandler(async (req, res) => {
  const { gateway } = parse(z.object({ gateway: z.enum(["KHALTI", "ESEWA", "STRIPE"]) }), req.body);
  const inv = await invoiceByToken(String(req.params.token));
  const balance = round2(Number(inv.total) - Number(inv.amountPaid));
  if (balance <= 0) throw new AppError(409, "ALREADY_PAID", "This invoice is already paid");
  if (!availableGateways().some((g) => g.gateway === gateway)) throw new AppError(400, "GATEWAY_UNAVAILABLE", `${gateway} is not available`);

  const payment = await prisma.payment.create({
    data: { organizationId: inv.organizationId, invoiceId: inv.id, amount: balance, method: gateway, status: "PENDING" },
  });
  try {
    const checkout = await startCheckout(gateway as Gateway, {
      paymentId: payment.id, invoiceNumber: inv.number, publicToken: inv.publicToken, amount: balance,
      customer: { name: inv.customer.name, email: inv.customer.email, phone: inv.customer.phone }, organizationName: inv.organization.name,
    });
    await prisma.payment.update({ where: { id: payment.id }, data: { gatewayRef: checkout.gatewayRef } });
    ok(res, checkout);
  } catch (error) {
    await prisma.payment.update({ where: { id: payment.id }, data: { status: "FAILED", gatewayPayload: { error: (error as Error).message } } });
    console.error("[payments] checkout failed:", error);
    throw new AppError(502, "GATEWAY_ERROR", "Could not start the payment. Try another method or contact the business.");
  }
}));

async function finalize(paymentId: string, amount: number, ref: string | null, payload: Prisma.InputJsonValue) {
  const payment = await prisma.payment.findUnique({ where: { id: paymentId }, include: { invoice: true } });
  if (!payment) throw notFound("Payment");
  if (payment.status === "COMPLETED") return payment;
  if (Math.abs(amount - Number(payment.amount)) > 0.01) {
    await prisma.payment.update({ where: { id: paymentId }, data: { status: "FAILED", gatewayPayload: payload } });
    throw new AppError(400, "AMOUNT_MISMATCH", "Paid amount does not match");
  }
  return prisma.$transaction((tx) => applyPayment(tx, {
    invoiceId: payment.invoiceId, organizationId: payment.organizationId, amount, method: payment.method,
    reference: ref, paymentId: payment.id, gatewayPayload: payload,
  }));
}

const back = (res: Response, token: string, outcome: "paid" | "failed" | "cancelled") =>
  res.redirect(`${clientUrl()}/invoice/${token}?payment=${outcome}`);

async function failPayment(paymentId: string | undefined, payload: Prisma.InputJsonValue) {
  if (!paymentId) return null;
  const p = await prisma.payment.findUnique({ where: { id: paymentId }, include: { invoice: { select: { publicToken: true } } } });
  if (p && p.status === "PENDING") await prisma.payment.update({ where: { id: p.id }, data: { status: "FAILED", gatewayPayload: payload } });
  return p;
}

router.get("/payments/khalti/callback", asyncHandler(async (req, res) => {
  const pidx = String(req.query.pidx ?? "");
  const paymentId = String(req.query.purchase_order_id ?? "");
  const payment = await prisma.payment.findUnique({ where: { id: paymentId }, include: { invoice: { select: { publicToken: true } } } });
  if (!payment || payment.gatewayRef !== pidx) return res.redirect(clientUrl());
  try {
    const result = await khaltiLookup(pidx);
    if (!result.ok) { await failPayment(payment.id, result.raw as Prisma.InputJsonValue); return back(res, payment.invoice.publicToken, "failed"); }
    await finalize(payment.id, result.amount, result.transactionId, result.raw as Prisma.InputJsonValue);
    back(res, payment.invoice.publicToken, "paid");
  } catch (e) {
    console.error("[payments] khalti verify failed", e);
    back(res, payment.invoice.publicToken, "failed");
  }
}));

router.get("/payments/esewa/success", asyncHandler(async (req, res) => {
  const data = String(req.query.data ?? "");
  const result = await esewaVerify(data).catch(() => null);
  const ref = result?.payload?.transaction_uuid;
  const payment = ref ? await prisma.payment.findUnique({ where: { gatewayRef: ref }, include: { invoice: { select: { publicToken: true } } } }) : null;
  if (!payment) return res.redirect(clientUrl());
  if (!result?.ok) { await failPayment(payment.id, (result?.payload ?? {}) as Prisma.InputJsonValue); return back(res, payment.invoice.publicToken, "failed"); }
  try {
    await finalize(payment.id, result.amount, result.payload.transaction_code ?? ref ?? null, result.payload as Prisma.InputJsonValue);
    back(res, payment.invoice.publicToken, "paid");
  } catch { back(res, payment.invoice.publicToken, "failed"); }
}));

router.get("/payments/esewa/failure", asyncHandler(async (req, res) => {
  const p = await failPayment(String(req.query.pid ?? ""), { reason: "esewa_failure" });
  p ? back(res, p.invoice.publicToken, "cancelled") : res.redirect(clientUrl());
}));

router.get("/payments/stripe/callback", asyncHandler(async (req, res) => {
  const sessionId = String(req.query.session_id ?? "");
  const payment = await prisma.payment.findUnique({ where: { gatewayRef: sessionId }, include: { invoice: { select: { publicToken: true } } } });
  if (!payment) return res.redirect(clientUrl());
  try {
    const s = await stripeRetrieve(sessionId);
    if (!s.ok || s.paymentId !== payment.id) { await failPayment(payment.id, s.raw as unknown as Prisma.InputJsonValue); return back(res, payment.invoice.publicToken, "failed"); }
    await finalize(payment.id, s.amount, s.intent, s.raw as unknown as Prisma.InputJsonValue);
    back(res, payment.invoice.publicToken, "paid");
  } catch (e) {
    console.error("[payments] stripe verify failed", e);
    back(res, payment.invoice.publicToken, "failed");
  }
}));

// Simulated checkout for local demos (PAYMENTS_DEMO=true, never in production).
router.get("/payments/demo/:pid", asyncHandler(async (req, res) => {
  if (!demoPayments()) throw notFound("Payment");
  const p = await prisma.payment.findUnique({ where: { id: String(req.params.pid) }, include: { invoice: { select: { number: true, publicToken: true, organization: { select: { name: true } } } } } });
  if (!p || p.status !== "PENDING") throw notFound("Payment");
  ok(res, { amount: p.amount, method: p.method, invoiceNumber: p.invoice.number, organization: p.invoice.organization.name, token: p.invoice.publicToken });
}));

router.post("/payments/demo/:pid", asyncHandler(async (req, res) => {
  if (!demoPayments()) throw notFound("Payment");
  const { outcome } = parse(z.object({ outcome: z.enum(["success", "cancel"]) }), req.body);
  const p = await prisma.payment.findUnique({ where: { id: String(req.params.pid) }, include: { invoice: { select: { publicToken: true } } } });
  if (!p || p.status !== "PENDING") throw notFound("Payment");
  if (outcome === "cancel") {
    await failPayment(p.id, { demo: true, outcome });
    return ok(res, { redirect: `/invoice/${p.invoice.publicToken}?payment=cancelled` });
  }
  await finalize(p.id, Number(p.amount), p.gatewayRef, { demo: true });
  ok(res, { redirect: `/invoice/${p.invoice.publicToken}?payment=paid` });
}));

export default router;
