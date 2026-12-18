import { Router } from "express";
import { Prisma, type WorkOrderStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { logActivity } from "../../lib/activity";
import { AppError, asyncHandler, badRequest, notFound, ok } from "../../lib/http";
import { round2 } from "../../lib/money";
import { fileUrl, imageUpload } from "../../lib/upload";
import { pageParams, parse, str } from "../../lib/validate";
import { requireRole, ROLES, type OrgRequest } from "../../middleware/org.middleware";
import {
  assertTechnician, changeStatus, createWorkOrder, getScopedWorkOrder, OPEN_STATUSES, workOrderDetailInclude,
} from "./work-order.service";

const router = Router({ mergeParams: true });

const category = z.enum(["HVAC", "ELECTRICAL", "PLUMBING", "APPLIANCE", "EQUIPMENT", "GENERAL"]);
const priority = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);
const statusEnum = z.enum(["PENDING", "SCHEDULED", "DISPATCHED", "IN_PROGRESS", "ON_HOLD", "COMPLETED", "APPROVED", "CANCELLED"]);

const createSchema = z.object({
  customerId: z.string().uuid(),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(3).max(4000),
  category: category.default("GENERAL"),
  priority: priority.default("MEDIUM"),
  address: z.string().trim().max(240).optional().nullable(),
  scheduledStart: z.coerce.date().optional().nullable(),
  scheduledEnd: z.coerce.date().optional().nullable(),
  estimatedHours: z.number().min(0.25).max(200).optional().nullable(),
  technicianId: z.string().uuid().optional().nullable(),
  instructions: z.string().max(6000).optional().nullable(),
  checklist: z.array(z.string().trim().min(1).max(200)).max(15).optional(),
});

const listSelect = {
  id: true, number: true, title: true, status: true, priority: true, category: true, address: true,
  scheduledStart: true, scheduledEnd: true, estimatedHours: true, createdAt: true, completedAt: true,
  customer: { select: { id: true, name: true, phone: true } },
  technician: { select: { id: true, user: { select: { firstName: true, lastName: true } }, technicianProfile: { select: { color: true } } } },
  _count: { select: { photos: true, notes: true } },
} satisfies Prisma.WorkOrderSelect;

// List with filters ──────────────────────────────────────────
router.get("/", requireRole(ROLES.ALL), asyncHandler<OrgRequest>(async (req, res) => {
  const { page, pageSize, skip, take } = pageParams(req.query);
  const statuses = str(req.query.status)?.split(",").filter((s) => statusEnum.safeParse(s).success) as WorkOrderStatus[] | undefined;
  const search = str(req.query.search);
  const from = str(req.query.from), to = str(req.query.to);
  const mine = req.org.role === "TECHNICIAN" || req.query.mine === "1";

  const where: Prisma.WorkOrderWhereInput = {
    organizationId: req.org.organizationId,
    ...(statuses?.length ? { status: { in: statuses } } : req.query.open === "1" ? { status: { in: OPEN_STATUSES } } : {}),
    ...(mine ? { technicianId: req.org.membershipId } : str(req.query.technicianId) ? { technicianId: str(req.query.technicianId) } : {}),
    ...(req.query.unassigned === "1" ? { technicianId: null, status: { in: OPEN_STATUSES } } : {}),
    ...(str(req.query.customerId) ? { customerId: str(req.query.customerId) } : {}),
    ...(priority.safeParse(req.query.priority).success ? { priority: req.query.priority as never } : {}),
    ...(category.safeParse(req.query.category).success ? { category: req.query.category as never } : {}),
    ...(from || to ? { scheduledStart: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lt: new Date(to) } : {}) } } : {}),
    ...(search ? {
      OR: [
        { number: { contains: search, mode: "insensitive" } },
        { title: { contains: search, mode: "insensitive" } },
        { customer: { name: { contains: search, mode: "insensitive" } } },
        { address: { contains: search, mode: "insensitive" } },
      ],
    } : {}),
  };

  const sort = str(req.query.sort);
  const orderBy: Prisma.WorkOrderOrderByWithRelationInput[] =
    sort === "schedule" ? [{ scheduledStart: { sort: "asc", nulls: "last" } }] :
    sort === "priority" ? [{ priority: "desc" }, { createdAt: "desc" }] : [{ createdAt: "desc" }];

  const [items, total, counts] = await Promise.all([
    prisma.workOrder.findMany({ where, skip, take, orderBy, select: listSelect }),
    prisma.workOrder.count({ where }),
    prisma.workOrder.groupBy({
      by: ["status"], _count: true,
      where: { organizationId: req.org.organizationId, ...(mine ? { technicianId: req.org.membershipId } : {}) },
    }),
  ]);
  ok(res, { items, total, page, pageSize, statusCounts: Object.fromEntries(counts.map((c) => [c.status, c._count])) });
}));

// Dispatch board: technicians + jobs in a date range + backlog ──
router.get("/board/schedule", requireRole(ROLES.ALL), asyncHandler<OrgRequest>(async (req, res) => {
  const from = new Date(str(req.query.from) ?? new Date().toISOString().slice(0, 10));
  const to = str(req.query.to) ? new Date(str(req.query.to)!) : new Date(from.getTime() + 24 * 3600000);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw badRequest("Invalid date range");

  const techFilter = req.org.role === "TECHNICIAN" ? { id: req.org.membershipId } : {};
  const [technicians, jobs, backlog] = await Promise.all([
    prisma.membership.findMany({
      where: { organizationId: req.org.organizationId, isActive: true, role: "TECHNICIAN", ...techFilter },
      select: { id: true, user: { select: { firstName: true, lastName: true } }, technicianProfile: { select: { color: true, availability: true, skills: true } } },
      orderBy: { user: { firstName: "asc" } },
    }),
    prisma.workOrder.findMany({
      where: { organizationId: req.org.organizationId, scheduledStart: { gte: from, lt: to }, status: { not: "CANCELLED" }, ...(req.org.role === "TECHNICIAN" ? { technicianId: req.org.membershipId } : {}) },
      select: listSelect, orderBy: { scheduledStart: "asc" },
    }),
    req.org.role === "TECHNICIAN" ? Promise.resolve([]) : prisma.workOrder.findMany({
      where: { organizationId: req.org.organizationId, status: { in: ["PENDING", "SCHEDULED"] }, OR: [{ technicianId: null }, { scheduledStart: null }] },
      select: listSelect, orderBy: [{ priority: "desc" }, { createdAt: "asc" }], take: 30,
    }),
  ]);
  ok(res, { from, to, technicians, jobs, backlog });
}));

// Detail ─────────────────────────────────────────────────────
router.get("/:id", requireRole(ROLES.ALL), asyncHandler<OrgRequest>(async (req, res) => {
  await getScopedWorkOrder(req.org, String(req.params.id));
  const wo = await prisma.workOrder.findUnique({ where: { id: String(req.params.id) }, include: workOrderDetailInclude });
  const activity = await prisma.activityLog.findMany({
    where: { entityType: "work_order", entityId: wo!.id }, orderBy: { createdAt: "asc" },
    include: { actor: { select: { firstName: true, lastName: true } } },
  });
  const minutes = wo!.timeEntries.reduce((s, t) => s + (t.minutes ?? 0), 0);
  const materialsTotal = wo!.materials.reduce((s, m) => s + Number(m.quantity) * Number(m.unitPrice), 0);
  ok(res, {
    ...wo,
    activity,
    totals: { minutes, hours: round2(minutes / 60), materialsTotal: round2(materialsTotal), runningTimer: wo!.timeEntries.find((t) => !t.endedAt) ?? null },
  });
}));

router.post("/", requireRole(ROLES.OPS), asyncHandler<OrgRequest>(async (req, res) => {
  const data = parse(createSchema, req.body);
  const wo = await prisma.$transaction((tx) => createWorkOrder(tx, req.org, req.user!.userId, data));
  ok(res, wo, "Work order created", 201);
}));

router.patch("/:id", requireRole(ROLES.FIELD), asyncHandler<OrgRequest>(async (req, res) => {
  const wo = await getScopedWorkOrder(req.org, String(req.params.id));
  const schema = req.org.role === "TECHNICIAN"
    ? z.object({ resolution: z.string().max(4000).optional().nullable() })
    : createSchema.omit({ customerId: true, technicianId: true, checklist: true }).extend({ resolution: z.string().max(4000).optional().nullable() }).partial();
  const data = parse(schema, req.body) as Prisma.WorkOrderUpdateInput;
  ok(res, await prisma.workOrder.update({ where: { id: wo.id }, data }), "Work order updated");
}));

router.post("/:id/assign", requireRole(ROLES.OPS), asyncHandler<OrgRequest>(async (req, res) => {
  const wo = await getScopedWorkOrder(req.org, String(req.params.id));
  const body = parse(z.object({
    technicianId: z.string().uuid().nullable(),
    scheduledStart: z.coerce.date().optional().nullable(),
    scheduledEnd: z.coerce.date().optional().nullable(),
  }), req.body);
  if (["COMPLETED", "APPROVED", "CANCELLED"].includes(wo.status)) throw new AppError(409, "JOB_CLOSED", "Closed jobs cannot be reassigned");

  const result = await prisma.$transaction(async (tx) => {
    const tech = body.technicianId ? await assertTechnician(tx, req.org.organizationId, body.technicianId) : null;
    const start = body.scheduledStart !== undefined ? body.scheduledStart : wo.scheduledStart;
    const hours = wo.estimatedHours ? Number(wo.estimatedHours) : 2;
    const end = body.scheduledEnd !== undefined && body.scheduledEnd !== null ? body.scheduledEnd : start ? new Date(start.getTime() + hours * 3600000) : null;
    const status: WorkOrderStatus =
      !tech ? (wo.status === "SCHEDULED" || wo.status === "DISPATCHED" ? "PENDING" : wo.status) :
      start && wo.status === "PENDING" ? "SCHEDULED" : wo.status;

    const updated = await tx.workOrder.update({
      where: { id: wo.id },
      data: { technicianId: tech?.id ?? null, scheduledStart: start, scheduledEnd: end, status },
      include: { technician: { select: { user: { select: { firstName: true, lastName: true } } } } },
    });
    await logActivity(tx, {
      organizationId: req.org.organizationId, actorId: req.user!.userId, entityType: "work_order", entityId: wo.id, action: "assigned",
      message: updated.technician
        ? `${wo.number} assigned to ${updated.technician.user.firstName} ${updated.technician.user.lastName}${start ? ` for ${start.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kathmandu" })}` : ""}`
        : `${wo.number} unassigned`,
    });
    return updated;
  });
  ok(res, result, "Assignment saved");
}));

router.post("/:id/status", requireRole(ROLES.ALL), asyncHandler<OrgRequest>(async (req, res) => {
  const body = parse(z.object({
    status: statusEnum,
    note: z.string().trim().max(2000).optional(),
    resolution: z.string().trim().max(4000).optional(),
    approvedByName: z.string().trim().max(120).optional(),
    customerRating: z.number().int().min(1).max(5).optional(),
  }), req.body);
  ok(res, await changeStatus(req.org, req.user!.userId, String(req.params.id), body), "Status updated");
}));

// Notes ──────────────────────────────────────────────────────
router.post("/:id/notes", requireRole(ROLES.ALL), asyncHandler<OrgRequest>(async (req, res) => {
  const wo = await getScopedWorkOrder(req.org, String(req.params.id));
  const body = parse(z.object({ body: z.string().trim().min(1).max(4000), isInternal: z.boolean().default(true) }), req.body);
  const note = await prisma.workOrderNote.create({
    data: { workOrderId: wo.id, authorId: req.user!.userId, ...body },
    include: { author: { select: { firstName: true, lastName: true } } },
  });
  ok(res, note, "Note added", 201);
}));

// Checklist ──────────────────────────────────────────────────
router.post("/:id/checklist", requireRole(ROLES.FIELD), asyncHandler<OrgRequest>(async (req, res) => {
  const wo = await getScopedWorkOrder(req.org, String(req.params.id));
  const body = parse(z.object({ label: z.string().trim().min(1).max(200) }), req.body);
  const count = await prisma.checklistItem.count({ where: { workOrderId: wo.id } });
  ok(res, await prisma.checklistItem.create({ data: { workOrderId: wo.id, label: body.label, position: count } }), "Checklist item added", 201);
}));

router.patch("/:id/checklist/:itemId", requireRole(ROLES.FIELD), asyncHandler<OrgRequest>(async (req, res) => {
  const wo = await getScopedWorkOrder(req.org, String(req.params.id));
  const body = parse(z.object({ isDone: z.boolean().optional(), label: z.string().trim().min(1).max(200).optional() }), req.body);
  const item = await prisma.checklistItem.findFirst({ where: { id: String(req.params.itemId), workOrderId: wo.id } });
  if (!item) throw notFound("Checklist item");
  ok(res, await prisma.checklistItem.update({
    where: { id: item.id },
    data: { ...body, ...(body.isDone !== undefined ? { doneAt: body.isDone ? new Date() : null } : {}) },
  }));
}));

router.delete("/:id/checklist/:itemId", requireRole(ROLES.FIELD), asyncHandler<OrgRequest>(async (req, res) => {
  const wo = await getScopedWorkOrder(req.org, String(req.params.id));
  await prisma.checklistItem.deleteMany({ where: { id: String(req.params.itemId), workOrderId: wo.id } });
  ok(res, null, "Checklist item removed");
}));

// Time tracking ──────────────────────────────────────────────
router.post("/:id/time/start", requireRole(ROLES.FIELD), asyncHandler<OrgRequest>(async (req, res) => {
  const wo = await getScopedWorkOrder(req.org, String(req.params.id));
  const running = await prisma.timeEntry.findFirst({ where: { membershipId: req.org.membershipId, endedAt: null }, include: { workOrder: { select: { number: true } } } });
  if (running) throw new AppError(409, "TIMER_RUNNING", `You already have a timer running on ${running.workOrder.number}`);
  ok(res, await prisma.timeEntry.create({ data: { workOrderId: wo.id, membershipId: req.org.membershipId, startedAt: new Date() } }), "Timer started", 201);
}));

router.post("/:id/time/stop", requireRole(ROLES.FIELD), asyncHandler<OrgRequest>(async (req, res) => {
  const wo = await getScopedWorkOrder(req.org, String(req.params.id));
  const body = parse(z.object({ note: z.string().max(500).optional() }), req.body ?? {});
  const running = await prisma.timeEntry.findFirst({ where: { workOrderId: wo.id, endedAt: null, ...(req.org.role === "TECHNICIAN" ? { membershipId: req.org.membershipId } : {}) } });
  if (!running) throw new AppError(409, "NO_TIMER", "No running timer on this job");
  const now = new Date();
  ok(res, await prisma.timeEntry.update({
    where: { id: running.id },
    data: { endedAt: now, minutes: Math.max(1, Math.round((now.getTime() - running.startedAt.getTime()) / 60000)), note: body.note },
  }), "Timer stopped");
}));

router.post("/:id/time", requireRole(ROLES.FIELD), asyncHandler<OrgRequest>(async (req, res) => {
  const wo = await getScopedWorkOrder(req.org, String(req.params.id));
  const body = parse(z.object({ minutes: z.number().int().min(1).max(24 * 60), startedAt: z.coerce.date().optional(), note: z.string().max(500).optional() }), req.body);
  const startedAt = body.startedAt ?? new Date(Date.now() - body.minutes * 60000);
  const membershipId = req.org.role === "TECHNICIAN" ? req.org.membershipId : wo.technicianId ?? req.org.membershipId;
  ok(res, await prisma.timeEntry.create({
    data: { workOrderId: wo.id, membershipId, startedAt, endedAt: new Date(startedAt.getTime() + body.minutes * 60000), minutes: body.minutes, note: body.note },
  }), "Time logged", 201);
}));

// Photos ─────────────────────────────────────────────────────
router.post("/:id/photos", requireRole(ROLES.FIELD), imageUpload.array("photos", 6), asyncHandler<OrgRequest>(async (req, res) => {
  const wo = await getScopedWorkOrder(req.org, String(req.params.id));
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  if (!files.length) throw badRequest("Attach at least one photo");
  const kind = z.enum(["BEFORE", "AFTER", "OTHER"]).catch("OTHER").parse(req.body?.kind);
  const caption = typeof req.body?.caption === "string" ? req.body.caption.slice(0, 200) : null;
  await prisma.workOrderPhoto.createMany({
    data: files.map((f) => ({ workOrderId: wo.id, url: fileUrl(f.filename), kind, caption, uploadedById: req.user!.userId })),
  });
  ok(res, await prisma.workOrderPhoto.findMany({ where: { workOrderId: wo.id }, orderBy: { createdAt: "asc" } }), "Photos uploaded", 201);
}));

router.delete("/:id/photos/:photoId", requireRole(ROLES.FIELD), asyncHandler<OrgRequest>(async (req, res) => {
  const wo = await getScopedWorkOrder(req.org, String(req.params.id));
  await prisma.workOrderPhoto.deleteMany({ where: { id: String(req.params.photoId), workOrderId: wo.id } });
  ok(res, null, "Photo removed");
}));

// Materials (deducts inventory) ─────────────────────────────
router.post("/:id/materials", requireRole(ROLES.FIELD), asyncHandler<OrgRequest>(async (req, res) => {
  const wo = await getScopedWorkOrder(req.org, String(req.params.id));
  const body = parse(z.object({ inventoryItemId: z.string().uuid(), quantity: z.number().positive().max(10000) }), req.body);

  const usage = await prisma.$transaction(async (tx) => {
    const item = await tx.inventoryItem.findFirst({ where: { id: body.inventoryItemId, organizationId: req.org.organizationId, isActive: true } });
    if (!item) throw notFound("Inventory item");
    // Conditional decrement guards against going negative under concurrency.
    const updated = await tx.inventoryItem.updateMany({
      where: { id: item.id, quantity: { gte: body.quantity } },
      data: { quantity: { decrement: body.quantity } },
    });
    if (updated.count !== 1) throw new AppError(409, "INSUFFICIENT_STOCK", `Only ${Number(item.quantity)} ${item.unit} of ${item.name} in stock`);

    await tx.inventoryTransaction.create({
      data: {
        organizationId: req.org.organizationId, itemId: item.id, type: "USAGE", quantity: -body.quantity,
        balanceAfter: Number(item.quantity) - body.quantity, reference: wo.number, createdById: req.user!.userId,
      },
    });
    return tx.materialUsage.create({
      data: { workOrderId: wo.id, inventoryItemId: item.id, quantity: body.quantity, unitPrice: item.sellPrice },
      include: { inventoryItem: { select: { id: true, name: true, sku: true, unit: true } } },
    });
  });
  ok(res, usage, "Material recorded", 201);
}));

router.delete("/:id/materials/:usageId", requireRole(ROLES.FIELD), asyncHandler<OrgRequest>(async (req, res) => {
  const wo = await getScopedWorkOrder(req.org, String(req.params.id));
  await prisma.$transaction(async (tx) => {
    const usage = await tx.materialUsage.findFirst({ where: { id: String(req.params.usageId), workOrderId: wo.id } });
    if (!usage) throw notFound("Material entry");
    const item = await tx.inventoryItem.update({ where: { id: usage.inventoryItemId }, data: { quantity: { increment: usage.quantity } } });
    await tx.inventoryTransaction.create({
      data: { organizationId: req.org.organizationId, itemId: item.id, type: "RETURN", quantity: usage.quantity, balanceAfter: item.quantity, reference: wo.number, createdById: req.user!.userId },
    });
    await tx.materialUsage.delete({ where: { id: usage.id } });
  });
  ok(res, null, "Material returned to stock");
}));

router.delete("/:id", requireRole(ROLES.MANAGE), asyncHandler<OrgRequest>(async (req, res) => {
  const wo = await getScopedWorkOrder(req.org, String(req.params.id));
  if (!["PENDING", "CANCELLED"].includes(wo.status)) throw new AppError(409, "CANNOT_DELETE", "Only pending or cancelled jobs can be deleted. Cancel it instead.");
  await prisma.workOrder.delete({ where: { id: wo.id } });
  await logActivity(prisma, { organizationId: req.org.organizationId, actorId: req.user!.userId, entityType: "work_order", entityId: wo.id, action: "deleted", message: `Deleted ${wo.number}` });
  ok(res, null, "Work order deleted");
}));

export default router;
