import { randomBytes } from "crypto";
import type { Prisma, Priority, RequestSource, ServiceCategory } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { logActivity } from "../../lib/activity";
import { nextNumber } from "../../lib/sequence";
import { analyzeRequest } from "../ai/ai.service";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function trackingCode() {
  const bytes = randomBytes(8);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

export interface NewRequestInput {
  contactName: string;
  contactPhone: string;
  contactEmail?: string | null;
  address: string;
  title: string;
  description: string;
  category?: ServiceCategory | null;
  priority?: Priority;
  source: RequestSource;
  preferredDate?: Date | null;
  attachments?: string[];
  customerId?: string | null;
}

/** Normalises Nepali phone numbers for matching (drops +977, spaces, dashes). */
export const normalisePhone = (p: string) => p.replace(/[^\d]/g, "").replace(/^977/, "");

export async function createServiceRequest(organizationId: string, actorId: string | null, input: NewRequestInput) {
  const request = await prisma.$transaction(async (tx) => {
    let customerId = input.customerId ?? null;
    if (!customerId) {
      // Link to an existing customer when the phone number matches.
      const digits = normalisePhone(input.contactPhone);
      const candidates = await tx.customer.findMany({
        where: { organizationId, phone: { contains: digits.slice(-8) } },
        select: { id: true, phone: true },
        take: 5,
      });
      customerId = candidates.find((c) => normalisePhone(c.phone) === digits)?.id ?? null;
    }

    const number = await nextNumber(tx, organizationId, "requestSeq");
    const created = await tx.serviceRequest.create({
      data: {
        organizationId, number, trackingCode: trackingCode(), customerId,
        contactName: input.contactName, contactPhone: input.contactPhone, contactEmail: input.contactEmail ?? null,
        address: input.address, title: input.title, description: input.description,
        category: input.category ?? null, priority: input.priority ?? "MEDIUM", source: input.source,
        preferredDate: input.preferredDate ?? null, attachments: input.attachments ?? [],
      },
    });
    await logActivity(tx, {
      organizationId, actorId, entityType: "service_request", entityId: created.id, action: "created",
      message: `New ${input.source === "PORTAL" ? "portal" : input.source.toLowerCase().replace("_", "-")} request ${created.number} from ${input.contactName}`,
    });
    return created;
  });

  // Triage in the background so the requester is not kept waiting on the LLM.
  void triageRequest(request.id).catch((e) => console.error("[ai] triage failed", e));
  return request;
}

export async function triageRequest(id: string) {
  const request = await prisma.serviceRequest.findUnique({ where: { id } });
  if (!request) return null;
  const analysis = await analyzeRequest({ title: request.title, description: request.description });
  return prisma.serviceRequest.update({
    where: { id },
    data: {
      aiAnalysis: analysis as unknown as Prisma.InputJsonValue,
      category: request.category ?? analysis.category,
      // Only escalate priority automatically, never downgrade what a human set.
      priority: ["LOW", "MEDIUM", "HIGH", "URGENT"].indexOf(analysis.priority) > ["LOW", "MEDIUM", "HIGH", "URGENT"].indexOf(request.priority) ? analysis.priority : request.priority,
    },
  });
}
