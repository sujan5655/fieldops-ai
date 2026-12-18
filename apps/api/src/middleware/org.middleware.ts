import type { NextFunction, Response } from "express";
import type { MembershipRole } from "@prisma/client";
import { prisma } from "../config/prisma";
import { AppError, asyncHandler } from "../lib/http";
import type { AuthRequest } from "./auth.middleware";

export interface OrgContext {
  organizationId: string;
  membershipId: string;
  role: MembershipRole;
  name: string;
  currency: string;
  taxRate: number;
}

export interface OrgRequest extends AuthRequest {
  org: OrgContext;
}

export const ROLES = {
  MANAGE: ["OWNER", "ADMIN"],
  OPS: ["OWNER", "ADMIN", "DISPATCHER"],
  FINANCE: ["OWNER", "ADMIN", "ACCOUNTANT"],
  FIELD: ["OWNER", "ADMIN", "DISPATCHER", "TECHNICIAN"],
  ALL: ["OWNER", "ADMIN", "DISPATCHER", "TECHNICIAN", "ACCOUNTANT"],
} satisfies Record<string, MembershipRole[]>;

/**
 * Resolves `:orgId` into the caller's active membership.
 * Every tenant-scoped route sits behind this, so queries can trust req.org.organizationId.
 */
export const orgContext = asyncHandler<OrgRequest>(async (req, _res, next) => {
  if (!req.user) throw new AppError(401, "UNAUTHORIZED", "Unauthorized");
  const organizationId = String(req.params.orgId ?? "");
  if (!organizationId || !/^[0-9a-f-]{36}$/i.test(organizationId)) {
    throw new AppError(400, "INVALID_ORGANIZATION", "Invalid organization id");
  }

  const membership = await prisma.membership.findUnique({
    where: { userId_organizationId: { userId: req.user.userId, organizationId } },
    include: { organization: true },
  });

  if (!membership || !membership.isActive || !membership.organization.isActive) {
    throw new AppError(403, "NOT_AN_ORGANIZATION_MEMBER", "You are not a member of this organization");
  }

  req.org = {
    organizationId,
    membershipId: membership.id,
    role: membership.role,
    name: membership.organization.name,
    currency: membership.organization.currency,
    taxRate: Number(membership.organization.taxRate),
  };
  next();
});

export const requireRole =
  (roles: readonly MembershipRole[]) =>
  (req: AuthRequest, _res: Response, next: NextFunction) => {
    const org = (req as OrgRequest).org;
    if (!org || !roles.includes(org.role)) {
      return next(
        new AppError(403, "INSUFFICIENT_PERMISSIONS", "Your role does not allow this action"),
      );
    }
    next();
  };
