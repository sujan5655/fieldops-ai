import { Router } from "express";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { logActivity } from "../../lib/activity";
import { AppError, asyncHandler, notFound, ok } from "../../lib/http";
import { pageParams, parse, str } from "../../lib/validate";
import { requireRole, ROLES, type OrgRequest } from "../../middleware/org.middleware";
import { createWorkOrder } from "../work-orders/work-order.service";
import type { RequestAnalysis } from "../ai/ai.service";
import { createServiceRequest, triageRequest } from "./service-request.service";

const router = Router({ mergeParams: true });
const category = z.enum(["HVAC", "ELECTRICAL", "PLUMBING", "APPLIANCE", "EQUIPMENT", "GENERAL"]);
const priority = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);

router.get("/", requireRole(ROLES.OPS), asyncHandler<OrgRequest>(async (req, res) => {
  const { page, pageSize, skip, take } = pageParams(req.query);
  const status = str(req.query.status);
  const search = str(req.query.search);
  const where: Prisma.ServiceRequestWhereInput = {
    organizationId: req.org.organizationId,
    ...(status && ["NEW", "REVIEWED", "CONVERTED", "REJECTED"].includes(status) ? { status: status as never } : {}),
    ...(search ? { OR: [
      { number: { contains: search, mode: "insensitive" } },
      { title: { contains: search, mode: "insensitive" } },
      { contactName: { contains: search, mode: "insensitive" } },
      { contactPhone: { contains: search } },
    ] } : {}),
  };
  const [items, total, counts] = await Promise.all([
    prisma.serviceRequest.findMany({
      where, skip, take, orderBy: [{ createdAt: "desc" }],
      include: { customer: { select: { id: true, name: true } }, workOrder: { select: { id: true, number: true, status: true } } },
    }),
    prisma.serviceRequest.count({ where }),
    prisma.serviceRequest.groupBy({ by: ["status"], where: { organizationId: req.org.organizationId }, _count: true }),
  ]);
  ok(res, { items, total, page, pageSize, statusCounts: Object.fromEntries(counts.map((c) => [c.status, c._count])) });
}));

router.get("/:id", requireRole(ROLES.OPS), asyncHandler<OrgRequest>(async (req, res) => {
  const request = await prisma.serviceRequest.findFirst({
    where: { id: String(req.params.id), organizationId: req.org.organizationId },
    include: {
      customer: { include: { workOrders: { orderBy: { createdAt: "desc" }, take: 5, select: { id: true, number: true, title: true, status: true, createdAt: true, category: true } } } },
      workOrder: { select: { id: true, number: true, status: true } },
    },
  });
  if (!request) throw notFound("Service request");
  ok(res, request);
}));

router.post("/", requireRole(ROLES.OPS), asyncHandler<OrgRequest>(async (req, res) => {
  const body = parse(z.object({
    customerId: z.string().uuid().optional().nullable(),
    contactName: z.string().trim().min(2).max(120),
    contactPhone: z.string().trim().min(7).max(20),
    contactEmail: z.string().trim().email().optional().nullable().or(z.literal("").transform(() => null)),
    address: z.string().trim().min(3).max(240),
    title: z.string().trim().min(3).max(160),
    description: z.string().trim().min(5).max(4000),
    category: category.optional().nullable(),
    priority: priority.default("MEDIUM"),
    source: z.enum(["PHONE", "WHATSAPP", "EMAIL", "WALK_IN", "PORTAL"]).default("PHONE"),
    preferredDate: z.coerce.date().optional().nullable(),
  }), req.body);
  if (body.customerId) {
    const c = await prisma.customer.findFirst({ where: { id: body.customerId, organizationId: req.org.organizationId } });
    if (!c) throw notFound("Customer");
  }
  ok(res, await createServiceRequest(req.org.organizationId, req.user!.userId, body), "Service request logged", 201);
}));

router.post("/:id/analyze", requireRole(ROLES.OPS), asyncHandler<OrgRequest>(async (req, res) => {
  const existing = await prisma.serviceRequest.findFirst({ where: { id: String(req.params.id), organizationId: req.org.organizationId } });
  if (!existing) throw notFound("Service request");
  ok(res, await triageRequest(existing.id), "Request analyzed");
}));

router.patch("/:id", requireRole(ROLES.OPS), asyncHandler<OrgRequest>(async (req, res) => {
  const body = parse(z.object({
    status: z.enum(["NEW", "REVIEWED", "REJECTED"]).optional(),
    category: category.optional(),
    priority: priority.optional(),
    customerId: z.string().uuid().nullable().optional(),
  }), req.body);
  const existing = await prisma.serviceRequest.findFirst({ where: { id: String(req.params.id), organizationId: req.org.organizationId } });
  if (!existing) throw notFound("Service request");
  if (existing.status === "CONVERTED") throw new AppError(409, "ALREADY_CONVERTED", "This request is already a work order");
  const updated = await prisma.serviceRequest.update({ where: { id: existing.id }, data: body });
  if (body.status && body.status !== existing.status) {
    await logActivity(prisma, { organizationId: req.org.organizationId, actorId: req.user!.userId, entityType: "service_request", entityId: existing.id, action: `status.${body.status.toLowerCase()}`, message: `${existing.number} marked ${body.status.toLowerCase()}` });
  }
  ok(res, updated, "Request updated");
}));

/** Converts a request into a work order, creating the customer record if needed. */
router.post("/:id/convert", requireRole(ROLES.OPS), asyncHandler<OrgRequest>(async (req, res) => {
  const body = parse(z.object({
    customerId: z.string().uuid().optional().nullable(),
    title: z.string().trim().min(3).max(160).optional(),
    description: z.string().trim().min(3).max(4000).optional(),
    category: category.optional(),
    priority: priority.optional(),
    scheduledStart: z.coerce.date().optional().nullable(),
    technicianId: z.string().uuid().optional().nullable(),
    estimatedHours: z.number().min(0.25).max(200).optional().nullable(),
  }), req.body ?? {});

  const request = await prisma.serviceRequest.findFirst({ where: { id: String(req.params.id), organizationId: req.org.organizationId } });
  if (!request) throw notFound("Service request");
  if (request.status === "CONVERTED") throw new AppError(409, "ALREADY_CONVERTED", "This request is already a work order");
  const analysis = request.aiAnalysis as unknown as RequestAnalysis | null;

  const wo = await prisma.$transaction(async (tx) => {
    let customerId = body.customerId ?? request.customerId;
    if (!customerId) {
      const customer = await tx.customer.create({
        data: {
          organizationId: req.org.organizationId, name: request.contactName, phone: request.contactPhone,
          email: request.contactEmail, address: request.address, tags: ["from-request"],
        },
      });
      customerId = customer.id;
      await logActivity(tx, { organizationId: req.org.organizationId, actorId: req.user!.userId, entityType: "customer", entityId: customer.id, action: "created", message: `Added customer ${customer.name} from ${request.number}` });
    }

    const created = await createWorkOrder(tx, req.org, req.user!.userId, {
      customerId,
      serviceRequestId: request.id,
      title: body.title ?? request.title,
      description: body.description ?? request.description,
      category: body.category ?? request.category ?? analysis?.category ?? "GENERAL",
      priority: body.priority ?? request.priority,
      address: request.address,
      scheduledStart: body.scheduledStart ?? null,
      technicianId: body.technicianId ?? null,
      estimatedHours: body.estimatedHours ?? analysis?.estimatedHours ?? null,
      checklist: analysis?.checklist,
    });
    await tx.serviceRequest.update({ where: { id: request.id }, data: { status: "CONVERTED", customerId } });
    return created;
  });
  ok(res, wo, "Work order created from request", 201);
}));

export default router;
