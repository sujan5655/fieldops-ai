import { createHash, randomBytes } from "crypto";
import { MembershipRole, Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import type { CreateInvitationInput } from "./invitation.validation";

const INVITATION_EXPIRY_DAYS = 7;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export class InvitationService {
  async createInvitation(
    organizationId: string,
    inviterId: string,
    input: CreateInvitationInput,
  ) {
    // 1. Check organization and inviter membership.
    const membership = await prisma.membership.findUnique({
      where: {
        userId_organizationId: {
          userId: inviterId,
          organizationId,
        },
      },
      include: {
        organization: true,
      },
    });

    if (!membership || !membership.isActive) {
      throw new Error("NOT_AN_ORGANIZATION_MEMBER");
    }

    if (!membership.organization.isActive) {
      throw new Error("ORGANIZATION_INACTIVE");
    }

    // 2. Only OWNER and ADMIN can invite users.
    if (!["OWNER", "ADMIN"].includes(membership.role)) {
      throw new Error("INSUFFICIENT_PERMISSIONS");
    }

    // 3. Prevent inviting someone who is already a member.
    const existingUser = await prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    });

    if (existingUser) {
      const existingMembership = await prisma.membership.findUnique({
        where: {
          userId_organizationId: {
            userId: existingUser.id,
            organizationId,
          },
        },
      });

      if (existingMembership) {
        throw new Error("USER_ALREADY_MEMBER");
      }
    }

    // 4. Reject an existing pending invitation.
    const existingInvitation = await prisma.organizationInvitation.findFirst({
      where: {
        organizationId,
        email: input.email,
        status: "PENDING",
        expiresAt: { gt: new Date() },
      },
    });

    if (existingInvitation) {
      throw new Error("INVITATION_ALREADY_EXISTS");
    }

    // 5. Mark any expired pending invitation as EXPIRED.
    await prisma.organizationInvitation.updateMany({
      where: {
        organizationId,
        email: input.email,
        status: "PENDING",
        expiresAt: { lte: new Date() },
      },
      data: {
        status: "EXPIRED",
      },
    });

    // 6. Generate a secure random token.
    const token = randomBytes(32).toString("hex");
    const tokenHash = hashToken(token);

    const expiresAt = new Date(
      Date.now() + INVITATION_EXPIRY_DAYS * 24 * 60 * 60 * 1000,
    );

    // 7. Create the invitation.
    const invitation = await prisma.organizationInvitation.create({
      data: {
        organizationId,
        invitedById: inviterId,
        email: input.email,
        role: input.role as MembershipRole,
        tokenHash,
        expiresAt,
      },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        expiresAt: true,
        createdAt: true,
        organization: {
          select: {
            name: true,
          },
        },
      },
    });

    // 8. Development only: log invitation link.
    const invitationUrl =
      `${process.env.CLIENT_URL?.split(",")[0] || "http://localhost:3000"}` +
      `/invite?token=${token}`;

    console.log("\n--- ORGANIZATION INVITATION (DEVELOPMENT) ---");
    console.log(`To: ${input.email}`);
    console.log(`Organization: ${membership.organization.name}`);
    console.log(`Role: ${input.role}`);
    console.log(`Invitation link: ${invitationUrl}`);
    console.log("---------------------------------------------\n");

    return { ...invitation, ...(process.env.NODE_ENV === "production" ? {} : { devInviteUrl: invitationUrl }) };
  }

  async acceptInvitation(userId: string, token: string) {
    // 1. Hash the raw token.
    const tokenHash = hashToken(token);

    // 2. Find the invitation.
    const invitation = await prisma.organizationInvitation.findUnique({
      where: { tokenHash },
      include: {
        organization: true,
      },
    });

    if (!invitation) {
      throw new Error("INVALID_INVITATION_TOKEN");
    }

    if (invitation.status !== "PENDING") {
      throw new Error("INVITATION_NOT_PENDING");
    }

    if (invitation.expiresAt <= new Date()) {
      await prisma.organizationInvitation.update({
        where: { id: invitation.id },
        data: { status: "EXPIRED" },
      });

      throw new Error("INVITATION_EXPIRED");
    }

    if (!invitation.organization.isActive) {
      throw new Error("ORGANIZATION_INACTIVE");
    }

    // 3. Verify the currently authenticated user.
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        emailVerifiedAt: true,
      },
    });

    if (!user) {
      throw new Error("USER_NOT_FOUND");
    }

    if (!user.emailVerifiedAt) {
      throw new Error("EMAIL_NOT_VERIFIED");
    }

    // 4. Ensure the invitation belongs to this user's email.
    if (user.email.toLowerCase() !== invitation.email.toLowerCase()) {
      throw new Error("INVITATION_EMAIL_MISMATCH");
    }

    // 5. Accept the invitation and create membership atomically.
    return prisma.$transaction(async (tx) => {
      const existingMembership = await tx.membership.findUnique({
        where: {
          userId_organizationId: {
            userId,
            organizationId: invitation.organizationId,
          },
        },
      });

      if (existingMembership) {
        throw new Error("USER_ALREADY_MEMBER");
      }

      // Conditional update prevents two simultaneous acceptances.
      const updatedInvitation = await tx.organizationInvitation.updateMany({
        where: {
          id: invitation.id,
          status: "PENDING",
          expiresAt: { gt: new Date() },
        },
        data: {
          status: "ACCEPTED",
          acceptedAt: new Date(),
        },
      });

      if (updatedInvitation.count !== 1) {
        throw new Error("INVITATION_NO_LONGER_AVAILABLE");
      }

      const membership = await tx.membership.create({
        data: {
          userId,
          organizationId: invitation.organizationId,
          role: invitation.role,
        },
        select: {
          id: true,
          role: true,
          joinedAt: true,
          organization: {
            select: {
              id: true,
              name: true,
              slug: true,
            },
          },
        },
      });

      return membership;
    });
  }

  async getOrganizationInvitations(organizationId: string, userId: string) {
    // Verify organization membership and permissions.
    const membership = await prisma.membership.findUnique({
      where: {
        userId_organizationId: {
          userId,
          organizationId,
        },
      },
    });

    if (!membership || !membership.isActive) {
      throw new Error("NOT_AN_ORGANIZATION_MEMBER");
    }

    if (!["OWNER", "ADMIN"].includes(membership.role)) {
      throw new Error("INSUFFICIENT_PERMISSIONS");
    }

    // Update expired pending invitations.
    await prisma.organizationInvitation.updateMany({
      where: {
        organizationId,
        status: "PENDING",
        expiresAt: {
          lte: new Date(),
        },
      },
      data: {
        status: "EXPIRED",
      },
    });

    // Retrieve invitations.
    const invitations = await prisma.organizationInvitation.findMany({
      where: {
        organizationId,
      },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        expiresAt: true,
        acceptedAt: true,
        revokedAt: true,
        createdAt: true,
        invitedBy: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    return invitations;
  }

  async revokeInvitation(
    organizationId: string,
    invitationId: string,
    userId: string,
  ) {
    const membership = await prisma.membership.findUnique({
      where: {
        userId_organizationId: {
          userId,
          organizationId,
        },
      },
    });

    if (!membership || !membership.isActive) {
      throw new Error("NOT_AN_ORGANIZATION_MEMBER");
    }

    if (!["OWNER", "ADMIN"].includes(membership.role)) {
      throw new Error("INSUFFICIENT_PERMISSIONS");
    }

    const invitation = await prisma.organizationInvitation.findFirst({
      where: {
        id: invitationId,
        organizationId,
      },
    });

    if (!invitation) {
      throw new Error("INVITATION_NOT_FOUND");
    }

    if (invitation.status !== "PENDING") {
      throw new Error("INVITATION_NOT_PENDING");
    }

    if (invitation.expiresAt <= new Date()) {
      await prisma.organizationInvitation.update({
        where: { id: invitationId },
        data: { status: "EXPIRED" },
      });

      throw new Error("INVITATION_EXPIRED");
    }

    const result = await prisma.organizationInvitation.updateMany({
      where: {
        id: invitationId,
        organizationId,
        status: "PENDING",
        expiresAt: { gt: new Date() },
      },
      data: {
        status: "REVOKED",
        revokedAt: new Date(),
      },
    });

    if (result.count !== 1) {
      throw new Error("INVITATION_NOT_PENDING");
    }

    return {
      id: invitationId,
      status: "REVOKED",
    };
  }

  async resendInvitation(
    organizationId: string,
    invitationId: string,
    userId: string,
  ) {
    // 1. Verify organization membership.
    const membership = await prisma.membership.findUnique({
      where: {
        userId_organizationId: {
          userId,
          organizationId,
        },
      },
    });

    if (!membership || !membership.isActive) {
      throw new Error("NOT_AN_ORGANIZATION_MEMBER");
    }

    // 2. Check permissions.
    if (!["OWNER", "ADMIN"].includes(membership.role)) {
      throw new Error("INSUFFICIENT_PERMISSIONS");
    }

    // 3. Find invitation.
    const invitation = await prisma.organizationInvitation.findFirst({
      where: {
        id: invitationId,
        organizationId,
      },
      include: {
        organization: true,
      },
    });

    if (!invitation) {
      throw new Error("INVITATION_NOT_FOUND");
    }

    if (!invitation.organization.isActive) {
      throw new Error("ORGANIZATION_INACTIVE");
    }

    // 4. Only pending or expired invitations can be resent.
    if (!["PENDING", "EXPIRED"].includes(invitation.status)) {
      throw new Error("INVITATION_CANNOT_BE_RESENT");
    }

    // 5. Generate a fresh token.
    const token = randomBytes(32).toString("hex");
    const tokenHash = hashToken(token);

    const expiresAt = new Date(
      Date.now() + INVITATION_EXPIRY_DAYS * 24 * 60 * 60 * 1000,
    );

    // 6. Replace old token and reset invitation status.
    const result = await prisma.organizationInvitation.updateMany({
      where: {
        id: invitationId,
        organizationId,
        status: invitation.status,
      },
      data: {
        tokenHash,
        status: "PENDING",
        expiresAt,
        acceptedAt: null,
        revokedAt: null,
      },
    });

    if (result.count !== 1) {
      throw new Error("INVITATION_CANNOT_BE_RESENT");
    }

    // 7. Generate development invitation link.
    const invitationUrl =
      `${process.env.CLIENT_URL?.split(",")[0] || "http://localhost:3000"}` +
      `/invite?token=${token}`;

    console.log("\n--- RESENT ORGANIZATION INVITATION (DEVELOPMENT) ---");
    console.log(`To: ${invitation.email}`);
    console.log(`Organization: ${invitation.organization.name}`);
    console.log(`Role: ${invitation.role}`);
    console.log(`Invitation link: ${invitationUrl}`);
    console.log("----------------------------------------------------\n");

    return {
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      status: "PENDING",
      expiresAt,
      ...(process.env.NODE_ENV === "production" ? {} : { devInviteUrl: invitationUrl }),
    };
  }
}

export const invitationService = new InvitationService();
