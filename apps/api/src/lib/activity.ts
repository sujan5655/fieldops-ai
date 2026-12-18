import type { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";

type Client = Prisma.TransactionClient | typeof prisma;

export async function logActivity(
  client: Client,
  entry: {
    organizationId: string;
    actorId?: string | null;
    entityType: "customer" | "service_request" | "work_order" | "quotation" | "invoice" | "payment" | "inventory" | "member";
    entityId: string;
    action: string;
    message: string;
    metadata?: Prisma.InputJsonValue;
  },
) {
  await client.activityLog.create({ data: { ...entry, actorId: entry.actorId ?? null } });
}
