import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { asyncHandler, notFound, ok } from "../../lib/http";
import { parse } from "../../lib/validate";
import { requireRole, ROLES, type OrgRequest } from "../../middleware/org.middleware";
import {
  aiStatus, analyzeRequest, askAnalyst, estimateQuote, generateInstructions, operationalInsights,
  predictiveMaintenance, recommendTechnicians, summarizeWorkOrder,
} from "./ai.service";

const router = Router({ mergeParams: true });
const category = z.enum(["HVAC", "ELECTRICAL", "PLUMBING", "APPLIANCE", "EQUIPMENT", "GENERAL"]);

router.get("/status", (_req, res) => { ok(res, aiStatus()); });

router.post("/classify", requireRole(ROLES.OPS), asyncHandler<OrgRequest>(async (req, res) => {
  const body = parse(z.object({ title: z.string().min(2).max(200), description: z.string().min(3).max(4000) }), req.body);
  ok(res, await analyzeRequest(body));
}));

router.post("/recommend-technicians", requireRole(ROLES.OPS), asyncHandler<OrgRequest>(async (req, res) => {
  const body = parse(z.object({
    workOrderId: z.string().uuid().optional(),
    category: category.optional(),
    scheduledStart: z.coerce.date().optional(),
    customerId: z.string().uuid().optional(),
  }), req.body);

  let input: Parameters<typeof recommendTechnicians>[1] = { category: body.category ?? "GENERAL", scheduledStart: body.scheduledStart };
  if (body.workOrderId) {
    const wo = await prisma.workOrder.findFirst({ where: { id: body.workOrderId, organizationId: req.org.organizationId }, include: { customer: true } });
    if (!wo) throw notFound("Work order");
    input = { category: wo.category, scheduledStart: body.scheduledStart ?? wo.scheduledStart, latitude: wo.customer.latitude, longitude: wo.customer.longitude, excludeWorkOrderId: wo.id };
  } else if (body.customerId) {
    const c = await prisma.customer.findFirst({ where: { id: body.customerId, organizationId: req.org.organizationId } });
    if (c) { input.latitude = c.latitude; input.longitude = c.longitude; }
  }
  ok(res, await recommendTechnicians(req.org.organizationId, input));
}));

router.post("/work-orders/:id/instructions", requireRole(ROLES.FIELD), asyncHandler<OrgRequest>(async (req, res) => {
  ok(res, await generateInstructions(req.org.organizationId, String(req.params.id)));
}));

router.post("/work-orders/:id/summary", requireRole(ROLES.ALL), asyncHandler<OrgRequest>(async (req, res) => {
  ok(res, await summarizeWorkOrder(req.org.organizationId, String(req.params.id)));
}));

router.post("/estimate", requireRole([...ROLES.OPS, "ACCOUNTANT"]), asyncHandler<OrgRequest>(async (req, res) => {
  const body = parse(z.object({
    category, description: z.string().min(3).max(4000),
    priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
  }), req.body);
  ok(res, await estimateQuote(req.org.organizationId, body));
}));

router.post("/analyst", requireRole([...ROLES.MANAGE, "ACCOUNTANT", "DISPATCHER"]), asyncHandler<OrgRequest>(async (req, res) => {
  const body = parse(z.object({
    question: z.string().min(2).max(1000),
    history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) })).max(20).optional(),
  }), req.body);
  ok(res, await askAnalyst(req.org.organizationId, body.question, body.history));
}));

router.get("/insights", requireRole(ROLES.ALL), asyncHandler<OrgRequest>(async (req, res) => {
  ok(res, await operationalInsights(req.org.organizationId));
}));

router.get("/predictive-maintenance", requireRole(ROLES.OPS), asyncHandler<OrgRequest>(async (req, res) => {
  ok(res, await predictiveMaintenance(req.org.organizationId));
}));

export default router;
