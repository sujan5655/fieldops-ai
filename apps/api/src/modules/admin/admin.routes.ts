import { Router, type NextFunction, type Response } from "express";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { AppError, asyncHandler, notFound, ok } from "../../lib/http";
import { parse } from "../../lib/validate";
import { authenticate, type AuthRequest } from "../../middleware/auth.middleware";

/** Platform-level administration for the SaaS operator (Super Admin). */
const router = Router();
router.use(authenticate);
router.use(asyncHandler<AuthRequest>(async (req, _res: Response, next: NextFunction) => {
  const user = await prisma.user.findUnique({ where: { id: req.user!.userId }, select: { isSuperAdmin: true } });
  if (!user?.isSuperAdmin) throw new AppError(403, "SUPER_ADMIN_ONLY", "Super admin access required");
  next();
}));

router.get("/overview", asyncHandler(async (_req, res) => {
  const since = new Date(Date.now() - 30 * 86400000);
  const [orgs, users, workOrders, revenue, newOrgs] = await Promise.all([
    prisma.organization.count(),
    prisma.user.count(),
    prisma.workOrder.count({ where: { createdAt: { gte: since } } }),
    prisma.payment.aggregate({ where: { status: "COMPLETED", paidAt: { gte: since } }, _sum: { amount: true } }),
    prisma.organization.count({ where: { createdAt: { gte: since } } }),
  ]);
  ok(res, { organizations: orgs, users, workOrders30d: workOrders, gmv30d: Number(revenue._sum.amount ?? 0), newOrganizations30d: newOrgs });
}));

router.get("/organizations", asyncHandler(async (_req, res) => {
  const orgs = await prisma.organization.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, slug: true, city: true, plan: true, isActive: true, createdAt: true,
      _count: { select: { members: true, customers: true, workOrders: true } },
      members: { where: { role: "OWNER" }, take: 1, select: { user: { select: { firstName: true, lastName: true, email: true } } } } },
  });
  ok(res, orgs.map(({ members, ...o }) => ({ ...o, owner: members[0]?.user ?? null })));
}));

router.patch("/organizations/:id", asyncHandler(async (req, res) => {
  const body = parse(z.object({ isActive: z.boolean().optional(), plan: z.enum(["starter", "growth", "enterprise"]).optional() }), req.body);
  const org = await prisma.organization.findUnique({ where: { id: String(req.params.id) } });
  if (!org) throw notFound("Organization");
  ok(res, await prisma.organization.update({ where: { id: org.id }, data: body }), "Organization updated");
}));

export default router;
