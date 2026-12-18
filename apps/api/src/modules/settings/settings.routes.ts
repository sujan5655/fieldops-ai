import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { asyncHandler, ok } from "../../lib/http";
import { parse } from "../../lib/validate";
import { requireRole, ROLES, type OrgRequest } from "../../middleware/org.middleware";
import { availableGateways } from "../billing/gateways";
import { aiStatus } from "../ai/ai.service";

const router = Router({ mergeParams: true });

router.get("/", requireRole(ROLES.ALL), asyncHandler<OrgRequest>(async (req, res) => {
  const org = await prisma.organization.findUnique({
    where: { id: req.org.organizationId },
    select: { id: true, name: true, slug: true, email: true, phone: true, address: true, city: true, currency: true, taxRate: true, timezone: true, plan: true, createdAt: true,
      _count: { select: { members: true, customers: true, workOrders: true } } },
  });
  ok(res, { ...org, role: req.org.role, membershipId: req.org.membershipId, gateways: availableGateways(), ai: aiStatus() });
}));

router.patch("/", requireRole(ROLES.MANAGE), asyncHandler<OrgRequest>(async (req, res) => {
  const body = parse(z.object({
    name: z.string().trim().min(2).max(100).optional(),
    email: z.string().trim().email().optional().nullable(),
    phone: z.string().trim().max(30).optional().nullable(),
    address: z.string().trim().max(240).optional().nullable(),
    city: z.string().trim().max(80).optional().nullable(),
    taxRate: z.number().min(0).max(50).optional(),
  }), req.body);
  ok(res, await prisma.organization.update({ where: { id: req.org.organizationId }, data: body }), "Settings saved");
}));

router.get("/activity", requireRole(ROLES.MANAGE), asyncHandler<OrgRequest>(async (req, res) => {
  const take = Math.min(100, Number(req.query.take) || 50);
  ok(res, await prisma.activityLog.findMany({
    where: { organizationId: req.org.organizationId }, orderBy: { createdAt: "desc" }, take,
    include: { actor: { select: { firstName: true, lastName: true } } },
  }));
}));

export default router;
