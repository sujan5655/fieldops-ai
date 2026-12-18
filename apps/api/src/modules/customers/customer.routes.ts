import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { logActivity } from "../../lib/activity";
import { asyncHandler, notFound, ok } from "../../lib/http";
import { pageParams, parse, str } from "../../lib/validate";
import { requireRole, ROLES, type OrgRequest } from "../../middleware/org.middleware";

const router = Router({ mergeParams: true });

const customerSchema = z.object({
  type: z.enum(["RESIDENTIAL", "COMMERCIAL"]).default("RESIDENTIAL"),
  name: z.string().trim().min(2).max(120),
  companyName: z.string().trim().max(160).optional().nullable(),
  email: z.string().trim().email().optional().nullable().or(z.literal("").transform(() => null)),
  phone: z.string().trim().min(7).max(20),
  address: z.string().trim().min(3).max(240),
  city: z.string().trim().max(80).default("Kathmandu"),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
  tags: z.array(z.string().trim().max(30)).max(10).default([]),
});

router.get("/", requireRole(ROLES.ALL), asyncHandler<OrgRequest>(async (req, res) => {
  const { page, pageSize, skip, take } = pageParams(req.query);
  const search = str(req.query.search);
  const type = str(req.query.type);
  const where: Prisma.CustomerWhereInput = {
    organizationId: req.org.organizationId,
    ...(type === "RESIDENTIAL" || type === "COMMERCIAL" ? { type } : {}),
    ...(search ? {
      OR: [
        { name: { contains: search, mode: "insensitive" } },
        { companyName: { contains: search, mode: "insensitive" } },
        { phone: { contains: search } },
        { email: { contains: search, mode: "insensitive" } },
        { address: { contains: search, mode: "insensitive" } },
      ],
    } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.customer.findMany({
      where, skip, take, orderBy: { createdAt: "desc" },
      include: {
        _count: { select: { workOrders: true } },
        workOrders: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true, status: true } },
        invoices: { where: { status: { notIn: ["VOID", "DRAFT"] } }, select: { total: true, amountPaid: true } },
      },
    }),
    prisma.customer.count({ where }),
  ]);

  ok(res, {
    items: items.map(({ invoices, workOrders, _count, ...c }) => ({
      ...c,
      jobCount: _count.workOrders,
      lastJobAt: workOrders[0]?.createdAt ?? null,
      lifetimeValue: invoices.reduce((s, i) => s + Number(i.total), 0),
      balance: invoices.reduce((s, i) => s + Number(i.total) - Number(i.amountPaid), 0),
    })),
    total, page, pageSize,
  });
}));

router.get("/:id", requireRole(ROLES.ALL), asyncHandler<OrgRequest>(async (req, res) => {
  const customer = await prisma.customer.findFirst({
    where: { id: String(req.params.id), organizationId: req.org.organizationId },
    include: {
      workOrders: {
        orderBy: { createdAt: "desc" }, take: 50,
        select: { id: true, number: true, title: true, status: true, category: true, priority: true, createdAt: true, completedAt: true, scheduledStart: true,
          technician: { select: { user: { select: { firstName: true, lastName: true } } } } },
      },
      serviceRequests: { orderBy: { createdAt: "desc" }, take: 20, select: { id: true, number: true, title: true, status: true, createdAt: true } },
      invoices: { orderBy: { issueDate: "desc" }, take: 30, select: { id: true, number: true, status: true, total: true, amountPaid: true, issueDate: true, dueDate: true } },
      quotations: { orderBy: { issueDate: "desc" }, take: 20, select: { id: true, number: true, status: true, total: true, issueDate: true, title: true } },
      communications: { orderBy: { createdAt: "desc" }, take: 50, include: { author: { select: { firstName: true, lastName: true } } } },
    },
  });
  if (!customer) throw notFound("Customer");
  const billed = customer.invoices.filter((i) => i.status !== "VOID" && i.status !== "DRAFT");
  ok(res, {
    ...customer,
    stats: {
      jobs: customer.workOrders.length,
      completedJobs: customer.workOrders.filter((w) => w.completedAt).length,
      lifetimeValue: billed.reduce((s, i) => s + Number(i.total), 0),
      balance: billed.reduce((s, i) => s + Number(i.total) - Number(i.amountPaid), 0),
    },
  });
}));

router.post("/", requireRole([...ROLES.OPS, "ACCOUNTANT"]), asyncHandler<OrgRequest>(async (req, res) => {
  const data = parse(customerSchema, req.body);
  const customer = await prisma.customer.create({ data: { ...data, organizationId: req.org.organizationId } });
  await logActivity(prisma, { organizationId: req.org.organizationId, actorId: req.user!.userId, entityType: "customer", entityId: customer.id, action: "created", message: `Added customer ${customer.name}` });
  ok(res, customer, "Customer created", 201);
}));

router.patch("/:id", requireRole([...ROLES.OPS, "ACCOUNTANT"]), asyncHandler<OrgRequest>(async (req, res) => {
  const data = parse(customerSchema.partial(), req.body);
  const existing = await prisma.customer.findFirst({ where: { id: String(req.params.id), organizationId: req.org.organizationId } });
  if (!existing) throw notFound("Customer");
  ok(res, await prisma.customer.update({ where: { id: existing.id }, data }), "Customer updated");
}));

router.delete("/:id", requireRole(ROLES.MANAGE), asyncHandler<OrgRequest>(async (req, res) => {
  const existing = await prisma.customer.findFirst({ where: { id: String(req.params.id), organizationId: req.org.organizationId } });
  if (!existing) throw notFound("Customer");
  await prisma.customer.delete({ where: { id: existing.id } });
  ok(res, null, "Customer deleted");
}));

router.post("/:id/communications", requireRole(ROLES.ALL), asyncHandler<OrgRequest>(async (req, res) => {
  const data = parse(z.object({ channel: z.enum(["CALL", "EMAIL", "SMS", "WHATSAPP", "VISIT", "NOTE"]), summary: z.string().trim().min(2).max(2000) }), req.body);
  const existing = await prisma.customer.findFirst({ where: { id: String(req.params.id), organizationId: req.org.organizationId } });
  if (!existing) throw notFound("Customer");
  const comm = await prisma.customerCommunication.create({
    data: { ...data, customerId: existing.id, authorId: req.user!.userId },
    include: { author: { select: { firstName: true, lastName: true } } },
  });
  ok(res, comm, "Communication logged", 201);
}));

export default router;
