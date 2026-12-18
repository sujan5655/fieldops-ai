import { Router } from "express";
import { asyncHandler, ok } from "../../lib/http";
import { requireRole, ROLES, type OrgRequest } from "../../middleware/org.middleware";
import { dashboard, monthlySeries, technicianLeaderboard } from "./analytics.service";

const router = Router({ mergeParams: true });

router.get("/dashboard", requireRole(ROLES.ALL), asyncHandler<OrgRequest>(async (req, res) => {
  ok(res, await dashboard(req.org.organizationId));
}));

router.get("/revenue", requireRole(ROLES.FINANCE), asyncHandler<OrgRequest>(async (req, res) => {
  const months = Math.min(24, Math.max(3, Number(req.query.months) || 12));
  ok(res, await monthlySeries(req.org.organizationId, months));
}));

router.get("/technicians", requireRole(ROLES.OPS), asyncHandler<OrgRequest>(async (req, res) => {
  const days = Math.min(365, Math.max(7, Number(req.query.days) || 30));
  ok(res, await technicianLeaderboard(req.org.organizationId, days));
}));

export default router;
