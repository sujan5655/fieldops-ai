import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { AppError, asyncHandler, notFound, ok } from "../../lib/http";
import { round2 } from "../../lib/money";
import { parse } from "../../lib/validate";
import { requireRole, ROLES, type OrgRequest } from "../../middleware/org.middleware";
import { technicianLeaderboard } from "../analytics/analytics.service";

const router = Router({ mergeParams: true });
const category = z.enum(["HVAC", "ELECTRICAL", "PLUMBING", "APPLIANCE", "EQUIPMENT", "GENERAL"]);
const availability = z.enum(["AVAILABLE", "ON_JOB", "OFF_DUTY", "ON_LEAVE"]);

router.get("/", requireRole(ROLES.ALL), asyncHandler<OrgRequest>(async (req, res) => {
  const [techs, stats] = await Promise.all([
    prisma.membership.findMany({
      where: { organizationId: req.org.organizationId, role: "TECHNICIAN", isActive: true },
      include: { user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } }, technicianProfile: true },
      orderBy: { user: { firstName: "asc" } },
    }),
    technicianLeaderboard(req.org.organizationId, 30),
  ]);
  const byId = new Map(stats.map((s) => [s.membershipId, s]));
  ok(res, techs.map((t) => ({
    membershipId: t.id, joinedAt: t.joinedAt, user: t.user, profile: t.technicianProfile,
    stats: byId.get(t.id) ?? null,
  })));
}));

router.get("/:membershipId", requireRole(ROLES.ALL), asyncHandler<OrgRequest>(async (req, res) => {
  const id = String(req.params.membershipId);
  if (req.org.role === "TECHNICIAN" && id !== req.org.membershipId) throw new AppError(403, "INSUFFICIENT_PERMISSIONS", "You can only view your own profile");
  const t = await prisma.membership.findFirst({
    where: { id, organizationId: req.org.organizationId, isActive: true },
    include: {
      user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
      technicianProfile: true,
      assignedWorkOrders: {
        orderBy: { updatedAt: "desc" }, take: 25,
        select: { id: true, number: true, title: true, status: true, category: true, scheduledStart: true, completedAt: true, customerRating: true, customer: { select: { name: true } } },
      },
      timeEntries: { where: { startedAt: { gte: new Date(Date.now() - 30 * 86400000) } }, select: { minutes: true, startedAt: true } },
    },
  });
  if (!t) throw notFound("Technician");
  const ratings = t.assignedWorkOrders.map((w) => w.customerRating).filter((r): r is number => r != null);
  ok(res, {
    ...t,
    summary: {
      hours30: round2(t.timeEntries.reduce((s, e) => s + (e.minutes ?? 0), 0) / 60),
      completed: t.assignedWorkOrders.filter((w) => w.completedAt).length,
      rating: ratings.length ? round2(ratings.reduce((a, b) => a + b, 0) / ratings.length) : null,
    },
  });
}));

router.put("/:membershipId/profile", requireRole(ROLES.OPS), asyncHandler<OrgRequest>(async (req, res) => {
  const body = parse(z.object({
    skills: z.array(category).max(6).default([]),
    certifications: z.array(z.string().trim().max(80)).max(10).default([]),
    hourlyRate: z.number().min(0).max(100000).default(800),
    serviceArea: z.string().max(120).optional().nullable(),
    baseLatitude: z.number().min(-90).max(90).optional().nullable(),
    baseLongitude: z.number().min(-180).max(180).optional().nullable(),
    color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    availability: availability.optional(),
  }), req.body);
  const member = await prisma.membership.findFirst({ where: { id: String(req.params.membershipId), organizationId: req.org.organizationId } });
  if (!member) throw notFound("Technician");
  ok(res, await prisma.technicianProfile.upsert({
    where: { membershipId: member.id },
    create: { membershipId: member.id, ...body },
    update: body,
  }), "Profile saved");
}));

router.patch("/:membershipId/availability", requireRole(ROLES.FIELD), asyncHandler<OrgRequest>(async (req, res) => {
  const id = String(req.params.membershipId);
  if (req.org.role === "TECHNICIAN" && id !== req.org.membershipId) throw new AppError(403, "INSUFFICIENT_PERMISSIONS", "You can only change your own availability");
  const body = parse(z.object({ availability }), req.body);
  const member = await prisma.membership.findFirst({ where: { id, organizationId: req.org.organizationId } });
  if (!member) throw notFound("Technician");
  ok(res, await prisma.technicianProfile.upsert({ where: { membershipId: id }, create: { membershipId: id, availability: body.availability }, update: body }), "Availability updated");
}));

export default router;
