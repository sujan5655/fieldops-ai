import { Prisma, type ServiceCategory } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { round2 } from "../../lib/money";

const DAY = 24 * 60 * 60 * 1000;

function monthStart(d: Date, offset = 0) {
  return new Date(d.getFullYear(), d.getMonth() + offset, 1);
}

function dayBounds(d = new Date()) {
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return { start, end: new Date(start.getTime() + DAY) };
}

const num = (v: unknown) => (v == null ? 0 : Number(v));

/** Marks issued invoices past their due date as OVERDUE. Cheap and idempotent. */
export async function refreshOverdue(organizationId: string) {
  await prisma.invoice.updateMany({
    where: {
      organizationId,
      status: { in: ["ISSUED", "PARTIALLY_PAID"] },
      dueDate: { lt: new Date() },
    },
    data: { status: "OVERDUE" },
  });
}

async function revenueBetween(organizationId: string, from: Date, to: Date) {
  const agg = await prisma.payment.aggregate({
    where: { organizationId, status: "COMPLETED", paidAt: { gte: from, lt: to } },
    _sum: { amount: true },
  });
  return num(agg._sum.amount);
}

export async function monthlySeries(organizationId: string, months = 6) {
  const from = monthStart(new Date(), -(months - 1));
  const [paid, invoiced, jobs] = await Promise.all([
    prisma.$queryRaw<{ m: Date; v: unknown }[]>(Prisma.sql`
      SELECT date_trunc('month', "paidAt") AS m, SUM(amount) AS v
      FROM payments WHERE "organizationId" = ${organizationId}::uuid
        AND status = 'COMPLETED' AND "paidAt" >= ${from}
      GROUP BY 1`),
    prisma.$queryRaw<{ m: Date; v: unknown }[]>(Prisma.sql`
      SELECT date_trunc('month', "issueDate") AS m, SUM(total) AS v
      FROM invoices WHERE "organizationId" = ${organizationId}::uuid
        AND status <> 'DRAFT' AND status <> 'VOID' AND "issueDate" >= ${from}
      GROUP BY 1`),
    prisma.$queryRaw<{ m: Date; v: unknown }[]>(Prisma.sql`
      SELECT date_trunc('month', "completedAt") AS m, COUNT(*) AS v
      FROM work_orders WHERE "organizationId" = ${organizationId}::uuid
        AND "completedAt" IS NOT NULL AND "completedAt" >= ${from}
      GROUP BY 1`),
  ]);
  const key = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  const toMap = (rows: { m: Date; v: unknown }[]) =>
    new Map(rows.map((r) => [key(new Date(r.m)), num(r.v)]));
  const p = toMap(paid), i = toMap(invoiced), j = toMap(jobs);
  return Array.from({ length: months }, (_, idx) => {
    const d = monthStart(new Date(), -(months - 1) + idx);
    const k = key(d);
    return { month: k, label: d.toLocaleString("en", { month: "short" }), revenue: round2(p.get(k) ?? 0), invoiced: round2(i.get(k) ?? 0), jobsCompleted: j.get(k) ?? 0 };
  });
}

export async function technicianLeaderboard(organizationId: string, days = 30) {
  const since = new Date(Date.now() - days * DAY);
  const techs = await prisma.membership.findMany({
    where: { organizationId, isActive: true, role: "TECHNICIAN" },
    include: {
      user: { select: { firstName: true, lastName: true } },
      technicianProfile: true,
      assignedWorkOrders: {
        where: { OR: [{ completedAt: { gte: since } }, { status: { in: ["SCHEDULED", "DISPATCHED", "IN_PROGRESS", "ON_HOLD"] } }] },
        select: { status: true, completedAt: true, customerRating: true, startedAt: true, invoices: { select: { total: true, status: true } } },
      },
      timeEntries: { where: { startedAt: { gte: since } }, select: { minutes: true } },
    },
  });

  return techs
    .map((t) => {
      const done = t.assignedWorkOrders.filter((w) => w.completedAt && w.completedAt >= since);
      const ratings = done.map((w) => w.customerRating).filter((r): r is number => r != null);
      const revenue = done.reduce(
        (s, w) => s + w.invoices.filter((i) => i.status !== "VOID").reduce((a, i) => a + num(i.total), 0),
        0,
      );
      return {
        membershipId: t.id,
        name: `${t.user.firstName} ${t.user.lastName}`,
        color: t.technicianProfile?.color ?? "#1E6B52",
        availability: t.technicianProfile?.availability ?? "AVAILABLE",
        completed: done.length,
        open: t.assignedWorkOrders.filter((w) => !w.completedAt).length,
        hours: round2(t.timeEntries.reduce((s, e) => s + (e.minutes ?? 0), 0) / 60),
        revenue: round2(revenue),
        rating: ratings.length ? round2(ratings.reduce((a, b) => a + b, 0) / ratings.length) : null,
      };
    })
    .sort((a, b) => b.completed - a.completed || b.revenue - a.revenue);
}

export async function dashboard(organizationId: string) {
  await refreshOverdue(organizationId);
  const now = new Date();
  const { start: todayStart, end: todayEnd } = dayBounds(now);
  const since30 = new Date(now.getTime() - 30 * DAY);
  const since90 = new Date(now.getTime() - 90 * DAY);

  const [
    revenueThisMonth, revenueLastMonth, revenueLastMonthToDate, outstandingAgg, overdueAgg, openWorkOrders,
    newRequests, byStatus, byCategory, completed30, today, activity, series, leaderboard,
    lowStock, ratingAgg, completedRecent,
  ] = await Promise.all([
    revenueBetween(organizationId, monthStart(now), monthStart(now, 1)),
    revenueBetween(organizationId, monthStart(now, -1), monthStart(now)),
    revenueBetween(organizationId, monthStart(now, -1), new Date(Math.min(monthStart(now).getTime(), new Date(now.getFullYear(), now.getMonth() - 1, now.getDate(), now.getHours(), now.getMinutes()).getTime()))),
    prisma.invoice.aggregate({ where: { organizationId, status: { in: ["ISSUED", "PARTIALLY_PAID", "OVERDUE"] } }, _sum: { total: true, amountPaid: true } }),
    prisma.invoice.aggregate({ where: { organizationId, status: "OVERDUE" }, _sum: { total: true, amountPaid: true }, _count: true }),
    prisma.workOrder.count({ where: { organizationId, status: { in: ["PENDING", "SCHEDULED", "DISPATCHED", "IN_PROGRESS", "ON_HOLD"] } } }),
    prisma.serviceRequest.count({ where: { organizationId, status: "NEW" } }),
    prisma.workOrder.groupBy({ by: ["status"], where: { organizationId }, _count: true }),
    prisma.workOrder.groupBy({ by: ["category"], where: { organizationId, createdAt: { gte: since90 } }, _count: true }),
    prisma.workOrder.count({ where: { organizationId, completedAt: { gte: since30 } } }),
    prisma.workOrder.findMany({
      where: { organizationId, scheduledStart: { gte: todayStart, lt: todayEnd }, status: { not: "CANCELLED" } },
      orderBy: { scheduledStart: "asc" },
      select: {
        id: true, number: true, title: true, status: true, priority: true, category: true, scheduledStart: true, scheduledEnd: true, address: true,
        customer: { select: { name: true } },
        technician: { select: { id: true, user: { select: { firstName: true, lastName: true } }, technicianProfile: { select: { color: true } } } },
      },
    }),
    prisma.activityLog.findMany({
      where: { organizationId }, orderBy: { createdAt: "desc" }, take: 12,
      include: { actor: { select: { firstName: true, lastName: true } } },
    }),
    monthlySeries(organizationId, 6),
    technicianLeaderboard(organizationId, 30),
    prisma.$queryRaw<{ c: bigint }[]>(Prisma.sql`SELECT COUNT(*) AS c FROM inventory_items WHERE "organizationId" = ${organizationId}::uuid AND "isActive" AND quantity <= "reorderLevel"`),
    prisma.workOrder.aggregate({ where: { organizationId, customerRating: { not: null }, completedAt: { gte: since90 } }, _avg: { customerRating: true } }),
    prisma.workOrder.findMany({ where: { organizationId, completedAt: { gte: since30 }, startedAt: { not: null } }, select: { startedAt: true, completedAt: true, createdAt: true } }),
  ]);

  const closedOrCancelled30 = await prisma.workOrder.count({ where: { organizationId, status: "CANCELLED", updatedAt: { gte: since30 } } });
  const avgCompletionHours = completedRecent.length
    ? round2(completedRecent.reduce((s, w) => s + (w.completedAt!.getTime() - w.startedAt!.getTime()), 0) / completedRecent.length / 3600000)
    : 0;
  const avgTurnaroundHours = completedRecent.length
    ? round2(completedRecent.reduce((s, w) => s + (w.completedAt!.getTime() - w.createdAt.getTime()), 0) / completedRecent.length / 3600000)
    : 0;

  return {
    kpis: {
      revenueThisMonth: round2(revenueThisMonth),
      revenueLastMonth: round2(revenueLastMonth),
      revenueLastMonthToDate: round2(revenueLastMonthToDate),
      outstanding: round2(num(outstandingAgg._sum.total) - num(outstandingAgg._sum.amountPaid)),
      overdueAmount: round2(num(overdueAgg._sum.total) - num(overdueAgg._sum.amountPaid)),
      overdueCount: overdueAgg._count,
      openWorkOrders,
      jobsToday: today.length,
      newRequests,
      completed30,
      completionRate: completed30 + closedOrCancelled30 ? round2((completed30 / (completed30 + closedOrCancelled30)) * 100) : 0,
      avgCompletionHours,
      avgTurnaroundHours,
      avgRating: ratingAgg._avg.customerRating ? round2(ratingAgg._avg.customerRating) : null,
      lowStock: Number(lowStock[0]?.c ?? 0),
    },
    revenueSeries: series,
    jobsByStatus: byStatus.map((s) => ({ status: s.status, count: s._count })),
    jobsByCategory: byCategory.map((c) => ({ category: c.category as ServiceCategory, count: c._count })).sort((a, b) => b.count - a.count),
    technicians: leaderboard,
    today,
    recentActivity: activity.map((a) => ({
      id: a.id, action: a.action, message: a.message, entityType: a.entityType, entityId: a.entityId, createdAt: a.createdAt,
      actor: a.actor ? `${a.actor.firstName} ${a.actor.lastName}` : "System",
    })),
  };
}

/** Compact metrics snapshot used to ground the AI business analyst. */
export async function businessSnapshot(organizationId: string) {
  const d = await dashboard(organizationId);
  const since90 = new Date(Date.now() - 90 * DAY);
  const [topCustomers, lowStockItems, categoryRevenue] = await Promise.all([
    prisma.$queryRaw<{ name: string; revenue: unknown; jobs: bigint }[]>(Prisma.sql`
      SELECT c.name, COALESCE(SUM(i.total),0) AS revenue, COUNT(DISTINCT i.id) AS jobs
      FROM customers c JOIN invoices i ON i."customerId" = c.id
      WHERE c."organizationId" = ${organizationId}::uuid AND i.status <> 'VOID' AND i.status <> 'DRAFT'
        AND i."issueDate" >= ${since90}
      GROUP BY c.id ORDER BY revenue DESC LIMIT 5`),
    prisma.$queryRaw<{ name: string; quantity: unknown; reorderLevel: unknown; unit: string }[]>(Prisma.sql`
      SELECT name, quantity, "reorderLevel", unit FROM inventory_items
      WHERE "organizationId" = ${organizationId}::uuid AND "isActive" AND quantity <= "reorderLevel"
      ORDER BY quantity ASC LIMIT 8`),
    prisma.$queryRaw<{ category: string; revenue: unknown; jobs: bigint }[]>(Prisma.sql`
      SELECT w.category::text AS category, COALESCE(SUM(i.total),0) AS revenue, COUNT(DISTINCT w.id) AS jobs
      FROM work_orders w LEFT JOIN invoices i ON i."workOrderId" = w.id AND i.status NOT IN ('VOID','DRAFT')
      WHERE w."organizationId" = ${organizationId}::uuid AND w."createdAt" >= ${since90}
      GROUP BY 1 ORDER BY revenue DESC`),
  ]);
  return {
    kpis: d.kpis,
    revenueSeries: d.revenueSeries,
    jobsByStatus: d.jobsByStatus,
    technicians: d.technicians,
    topCustomers: topCustomers.map((c) => ({ name: c.name, revenue: round2(num(c.revenue)), invoices: Number(c.jobs) })),
    lowStockItems: lowStockItems.map((i) => ({ name: i.name, quantity: num(i.quantity), reorderLevel: num(i.reorderLevel), unit: i.unit })),
    categoryPerformance90d: categoryRevenue.map((c) => ({ category: c.category, revenue: round2(num(c.revenue)), jobs: Number(c.jobs) })),
  };
}
