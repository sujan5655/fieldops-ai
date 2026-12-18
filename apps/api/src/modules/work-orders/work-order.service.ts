import type { Prisma, Priority, ServiceCategory, WorkOrderStatus } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { logActivity } from "../../lib/activity";
import { AppError, notFound } from "../../lib/http";
import { nextNumber } from "../../lib/sequence";
import type { OrgContext } from "../../middleware/org.middleware";

export const OPEN_STATUSES: WorkOrderStatus[] = ["PENDING", "SCHEDULED", "DISPATCHED", "IN_PROGRESS", "ON_HOLD"];

export const TRANSITIONS: Record<WorkOrderStatus, WorkOrderStatus[]> = {
  PENDING: ["SCHEDULED", "CANCELLED"],
  SCHEDULED: ["DISPATCHED", "IN_PROGRESS", "PENDING", "CANCELLED"],
  DISPATCHED: ["IN_PROGRESS", "SCHEDULED", "CANCELLED"],
  IN_PROGRESS: ["ON_HOLD", "COMPLETED"],
  ON_HOLD: ["IN_PROGRESS", "CANCELLED"],
  COMPLETED: ["APPROVED", "IN_PROGRESS"],
  APPROVED: [],
  CANCELLED: ["PENDING"],
};

const TECH_ALLOWED: WorkOrderStatus[] = ["DISPATCHED", "IN_PROGRESS", "ON_HOLD", "COMPLETED"];

export const workOrderDetailInclude = {
  customer: true,
  serviceRequest: { select: { id: true, number: true, attachments: true, aiAnalysis: true, source: true, createdAt: true } },
  technician: {
    select: {
      id: true,
      user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
      technicianProfile: { select: { color: true, hourlyRate: true, skills: true } },
    },
  },
  notes: { orderBy: { createdAt: "asc" }, include: { author: { select: { firstName: true, lastName: true } } } },
  checklist: { orderBy: { position: "asc" } },
  timeEntries: { orderBy: { startedAt: "desc" }, include: { membership: { select: { user: { select: { firstName: true, lastName: true } } } } } },
  photos: { orderBy: { createdAt: "asc" } },
  materials: { orderBy: { createdAt: "asc" }, include: { inventoryItem: { select: { id: true, name: true, sku: true, unit: true } } } },
  quotations: { select: { id: true, number: true, status: true, total: true } },
  invoices: { select: { id: true, number: true, status: true, total: true, amountPaid: true } },
} satisfies Prisma.WorkOrderInclude;

export async function getScopedWorkOrder(org: OrgContext, id: string) {
  const wo = await prisma.workOrder.findFirst({ where: { id, organizationId: org.organizationId } });
  if (!wo) throw notFound("Work order");
  if (org.role === "TECHNICIAN" && wo.technicianId !== org.membershipId) {
    throw new AppError(403, "NOT_ASSIGNED", "This job is not assigned to you");
  }
  return wo;
}

export interface CreateWorkOrderInput {
  customerId: string;
  serviceRequestId?: string | null;
  title: string;
  description: string;
  category: ServiceCategory;
  priority: Priority;
  address?: string | null;
  scheduledStart?: Date | null;
  scheduledEnd?: Date | null;
  estimatedHours?: number | null;
  technicianId?: string | null;
  instructions?: string | null;
  checklist?: string[];
}

export async function createWorkOrder(
  tx: Prisma.TransactionClient,
  org: OrgContext,
  actorId: string,
  input: CreateWorkOrderInput,
) {
  const customer = await tx.customer.findFirst({ where: { id: input.customerId, organizationId: org.organizationId } });
  if (!customer) throw notFound("Customer");

  if (input.technicianId) await assertTechnician(tx, org.organizationId, input.technicianId);

  const number = await nextNumber(tx, org.organizationId, "workOrderSeq");
  const status: WorkOrderStatus = input.technicianId && input.scheduledStart ? "SCHEDULED" : "PENDING";
  const scheduledEnd = input.scheduledEnd ?? (input.scheduledStart && input.estimatedHours
    ? new Date(input.scheduledStart.getTime() + input.estimatedHours * 3600000)
    : null);

  const wo = await tx.workOrder.create({
    data: {
      organizationId: org.organizationId,
      number,
      customerId: customer.id,
      serviceRequestId: input.serviceRequestId ?? null,
      title: input.title,
      description: input.description,
      category: input.category,
      priority: input.priority,
      address: input.address || customer.address,
      scheduledStart: input.scheduledStart ?? null,
      scheduledEnd,
      estimatedHours: input.estimatedHours ?? null,
      technicianId: input.technicianId ?? null,
      instructions: input.instructions ?? null,
      status,
      checklist: input.checklist?.length
        ? { create: input.checklist.slice(0, 15).map((label, position) => ({ label, position })) }
        : undefined,
    },
  });

  await logActivity(tx, {
    organizationId: org.organizationId, actorId, entityType: "work_order", entityId: wo.id, action: "created",
    message: `Created ${wo.number} · ${wo.title} for ${customer.name}`,
  });
  return wo;
}

export async function assertTechnician(tx: Prisma.TransactionClient, organizationId: string, membershipId: string) {
  const tech = await tx.membership.findFirst({ where: { id: membershipId, organizationId, isActive: true } });
  if (!tech) throw new AppError(400, "INVALID_TECHNICIAN", "Technician not found in this organization");
  if (!["TECHNICIAN", "OWNER", "ADMIN", "DISPATCHER"].includes(tech.role)) {
    throw new AppError(400, "INVALID_TECHNICIAN", "Selected member cannot be assigned field jobs");
  }
  return tech;
}

export async function changeStatus(
  org: OrgContext,
  actorId: string,
  id: string,
  input: { status: WorkOrderStatus; note?: string; resolution?: string; approvedByName?: string; customerRating?: number },
) {
  const wo = await getScopedWorkOrder(org, id);
  const target = input.status;

  if (org.role === "TECHNICIAN" && !TECH_ALLOWED.includes(target)) {
    throw new AppError(403, "INSUFFICIENT_PERMISSIONS", "Technicians can only start, pause or complete jobs");
  }
  if (org.role === "ACCOUNTANT") throw new AppError(403, "INSUFFICIENT_PERMISSIONS", "Your role cannot change job status");
  if (!TRANSITIONS[wo.status].includes(target)) {
    throw new AppError(409, "INVALID_TRANSITION", `Cannot move a job from ${wo.status.replace("_", " ").toLowerCase()} to ${target.replace("_", " ").toLowerCase()}`);
  }
  if (["SCHEDULED", "DISPATCHED", "IN_PROGRESS"].includes(target) && !wo.technicianId) {
    throw new AppError(409, "NO_TECHNICIAN", "Assign a technician first");
  }
  if (target === "SCHEDULED" && !wo.scheduledStart) {
    throw new AppError(409, "NOT_SCHEDULED", "Set a scheduled time first");
  }

  const now = new Date();
  const data: Prisma.WorkOrderUpdateInput = { status: target };
  if (target === "IN_PROGRESS" && !wo.startedAt) data.startedAt = now;
  if (target === "COMPLETED") {
    data.completedAt = now;
    if (input.resolution) data.resolution = input.resolution;
  }
  if (target === "APPROVED") {
    data.approvedAt = now;
    data.approvedByName = input.approvedByName ?? null;
    if (input.customerRating) data.customerRating = input.customerRating;
  }
  if (target === "IN_PROGRESS" && wo.status === "COMPLETED") data.completedAt = null;

  return prisma.$transaction(async (tx) => {
    // Close any open timers when the job leaves the active state.
    if (["ON_HOLD", "COMPLETED", "CANCELLED"].includes(target)) {
      const open = await tx.timeEntry.findMany({ where: { workOrderId: wo.id, endedAt: null } });
      for (const t of open) {
        await tx.timeEntry.update({ where: { id: t.id }, data: { endedAt: now, minutes: Math.max(1, Math.round((now.getTime() - t.startedAt.getTime()) / 60000)) } });
      }
    }
    // Auto-start a timer for the assigned technician.
    if (target === "IN_PROGRESS" && wo.technicianId) {
      const running = await tx.timeEntry.findFirst({ where: { workOrderId: wo.id, membershipId: wo.technicianId, endedAt: null } });
      if (!running) await tx.timeEntry.create({ data: { workOrderId: wo.id, membershipId: wo.technicianId, startedAt: now } });
    }
    // Keep technician availability in sync with field status.
    if (wo.technicianId) {
      const availability = target === "IN_PROGRESS" || target === "DISPATCHED" ? "ON_JOB" : ["COMPLETED", "ON_HOLD", "CANCELLED"].includes(target) ? "AVAILABLE" : null;
      if (availability) {
        await tx.technicianProfile.updateMany({ where: { membershipId: wo.technicianId, availability: { in: ["AVAILABLE", "ON_JOB"] } }, data: { availability } });
      }
    }

    const updated = await tx.workOrder.update({ where: { id: wo.id }, data });

    if (input.note) {
      await tx.workOrderNote.create({ data: { workOrderId: wo.id, authorId: actorId, body: input.note, isInternal: true } });
    }

    const verbs: Partial<Record<WorkOrderStatus, string>> = {
      SCHEDULED: "scheduled", DISPATCHED: "dispatched", IN_PROGRESS: "started", ON_HOLD: "put on hold",
      COMPLETED: "completed", APPROVED: "approved", CANCELLED: "cancelled", PENDING: "reopened",
    };
    await logActivity(tx, {
      organizationId: org.organizationId, actorId, entityType: "work_order", entityId: wo.id, action: `status.${target.toLowerCase()}`,
      message: `${wo.number} ${verbs[target] ?? target.toLowerCase()}${input.approvedByName ? ` by ${input.approvedByName}` : ""}`,
      metadata: { from: wo.status, to: target },
    });
    return updated;
  });
}
