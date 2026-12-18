import { Router } from "express";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { logActivity } from "../../lib/activity";
import { AppError, asyncHandler, notFound, ok } from "../../lib/http";
import { pageParams, parse, str } from "../../lib/validate";
import { requireRole, ROLES, type OrgRequest } from "../../middleware/org.middleware";

const router = Router({ mergeParams: true });
const STOCK_ROLES = [...ROLES.OPS, "ACCOUNTANT"] as const;

const itemSchema = z.object({
  sku: z.string().trim().min(2).max(40).transform((s) => s.toUpperCase()),
  name: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(60),
  unit: z.string().trim().min(1).max(20).default("pcs"),
  reorderLevel: z.number().min(0).default(5),
  costPrice: z.number().min(0).default(0),
  sellPrice: z.number().min(0).default(0),
  location: z.string().max(80).optional().nullable(),
  supplier: z.string().max(120).optional().nullable(),
});

router.get("/items", requireRole(ROLES.ALL), asyncHandler<OrgRequest>(async (req, res) => {
  const { page, pageSize, skip, take } = pageParams(req.query);
  const search = str(req.query.search);
  const cat = str(req.query.category);
  const low = req.query.low === "1";
  const baseWhere = Prisma.sql`"organizationId" = ${req.org.organizationId}::uuid AND "isActive"`;
  let idFilter: string[] | undefined;
  if (low) {
    const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT id FROM inventory_items WHERE ${baseWhere} AND quantity <= "reorderLevel"`);
    idFilter = rows.map((r) => r.id);
  }
  const where: Prisma.InventoryItemWhereInput = {
    organizationId: req.org.organizationId, isActive: true,
    ...(idFilter ? { id: { in: idFilter } } : {}),
    ...(cat ? { category: cat } : {}),
    ...(search ? { OR: [{ name: { contains: search, mode: "insensitive" } }, { sku: { contains: search, mode: "insensitive" } }, { supplier: { contains: search, mode: "insensitive" } }] } : {}),
  };
  const [items, total, categories, valuation] = await Promise.all([
    prisma.inventoryItem.findMany({ where, skip, take, orderBy: [{ category: "asc" }, { name: "asc" }] }),
    prisma.inventoryItem.count({ where }),
    prisma.inventoryItem.groupBy({ by: ["category"], where: { organizationId: req.org.organizationId, isActive: true }, _count: true }),
    prisma.$queryRaw<{ value: unknown; low: bigint; total: bigint }[]>(Prisma.sql`
      SELECT COALESCE(SUM(quantity * "costPrice"),0) AS value, COUNT(*) FILTER (WHERE quantity <= "reorderLevel") AS low, COUNT(*) AS total
      FROM inventory_items WHERE ${baseWhere}`),
  ]);
  ok(res, {
    items: items.map((i) => ({ ...i, isLow: Number(i.quantity) <= Number(i.reorderLevel) })),
    total, page, pageSize,
    categories: categories.map((c) => ({ category: c.category, count: c._count })),
    summary: { stockValue: Number(valuation[0]?.value ?? 0), lowStock: Number(valuation[0]?.low ?? 0), totalItems: Number(valuation[0]?.total ?? 0) },
  });
}));

router.get("/items/:id", requireRole(ROLES.ALL), asyncHandler<OrgRequest>(async (req, res) => {
  const item = await prisma.inventoryItem.findFirst({
    where: { id: String(req.params.id), organizationId: req.org.organizationId },
    include: { transactions: { orderBy: { createdAt: "desc" }, take: 50, include: { createdBy: { select: { firstName: true, lastName: true } } } } },
  });
  if (!item) throw notFound("Item");
  ok(res, item);
}));

router.post("/items", requireRole(STOCK_ROLES), asyncHandler<OrgRequest>(async (req, res) => {
  const body = parse(itemSchema.extend({ quantity: z.number().min(0).default(0) }), req.body);
  const item = await prisma.$transaction(async (tx) => {
    const created = await tx.inventoryItem.create({ data: { ...body, organizationId: req.org.organizationId } });
    if (body.quantity > 0) {
      await tx.inventoryTransaction.create({ data: { organizationId: req.org.organizationId, itemId: created.id, type: "PURCHASE", quantity: body.quantity, balanceAfter: body.quantity, note: "Opening stock", createdById: req.user!.userId } });
    }
    return created;
  });
  ok(res, item, "Item added", 201);
}));

router.patch("/items/:id", requireRole(STOCK_ROLES), asyncHandler<OrgRequest>(async (req, res) => {
  const body = parse(itemSchema.partial(), req.body);
  const item = await prisma.inventoryItem.findFirst({ where: { id: String(req.params.id), organizationId: req.org.organizationId } });
  if (!item) throw notFound("Item");
  ok(res, await prisma.inventoryItem.update({ where: { id: item.id }, data: body }), "Item updated");
}));

router.delete("/items/:id", requireRole(ROLES.MANAGE), asyncHandler<OrgRequest>(async (req, res) => {
  const item = await prisma.inventoryItem.findFirst({ where: { id: String(req.params.id), organizationId: req.org.organizationId } });
  if (!item) throw notFound("Item");
  await prisma.inventoryItem.update({ where: { id: item.id }, data: { isActive: false } });
  ok(res, null, "Item archived");
}));

router.post("/items/:id/adjust", requireRole(STOCK_ROLES), asyncHandler<OrgRequest>(async (req, res) => {
  const body = parse(z.object({
    type: z.enum(["PURCHASE", "ADJUSTMENT"]),
    quantity: z.number().refine((n) => n !== 0, "Quantity cannot be zero"),
    note: z.string().max(300).optional(),
    reference: z.string().max(80).optional(),
    unitCost: z.number().min(0).optional(),
  }), req.body);
  if (body.type === "PURCHASE" && body.quantity < 0) throw new AppError(400, "INVALID_QUANTITY", "Purchases must add stock");

  const result = await prisma.$transaction(async (tx) => {
    const item = await tx.inventoryItem.findFirst({ where: { id: String(req.params.id), organizationId: req.org.organizationId } });
    if (!item) throw notFound("Item");
    const next = Number(item.quantity) + body.quantity;
    if (next < 0) throw new AppError(409, "INSUFFICIENT_STOCK", `Cannot remove more than the ${Number(item.quantity)} ${item.unit} in stock`);
    const updated = await tx.inventoryItem.update({
      where: { id: item.id },
      data: { quantity: next, ...(body.unitCost !== undefined ? { costPrice: body.unitCost } : {}) },
    });
    await tx.inventoryTransaction.create({
      data: { organizationId: req.org.organizationId, itemId: item.id, type: body.type, quantity: body.quantity, balanceAfter: next, note: body.note, reference: body.reference, createdById: req.user!.userId },
    });
    await logActivity(tx, { organizationId: req.org.organizationId, actorId: req.user!.userId, entityType: "inventory", entityId: item.id, action: body.type.toLowerCase(), message: `${body.type === "PURCHASE" ? "Received" : "Adjusted"} ${Math.abs(body.quantity)} ${item.unit} ${item.name}` });
    return updated;
  });
  ok(res, result, "Stock updated");
}));

router.get("/transactions", requireRole(ROLES.ALL), asyncHandler<OrgRequest>(async (req, res) => {
  const { page, pageSize, skip, take } = pageParams(req.query);
  const type = str(req.query.type);
  const where: Prisma.InventoryTransactionWhereInput = { organizationId: req.org.organizationId, ...(type ? { type: type as never } : {}) };
  const [items, total] = await Promise.all([
    prisma.inventoryTransaction.findMany({ where, skip, take, orderBy: { createdAt: "desc" }, include: { item: { select: { id: true, name: true, sku: true, unit: true } }, createdBy: { select: { firstName: true, lastName: true } } } }),
    prisma.inventoryTransaction.count({ where }),
  ]);
  ok(res, { items, total, page, pageSize });
}));

export default router;
