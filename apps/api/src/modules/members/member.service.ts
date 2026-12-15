import { prisma } from "../../config/prisma";

export class MemberService {
  async getOrganizationMembers(organizationId: string, userId: string) {
    // 1. Verify the requesting user's membership.
    const requester = await prisma.membership.findUnique({
      where: {
        userId_organizationId: {
          userId,
          organizationId,
        },
      },
    });

    if (!requester || !requester.isActive) {
      throw new Error("NOT_AN_ORGANIZATION_MEMBER");
    }

    // 2. Only OWNER and ADMIN can view members.
    if (!["OWNER", "ADMIN"].includes(requester.role)) {
      throw new Error("INSUFFICIENT_PERMISSIONS");
    }

    // 3. Retrieve active organization members.
    const members = await prisma.membership.findMany({
      where: {
        organizationId,
        isActive: true,
      },
      select: {
        id: true,
        role: true,
        joinedAt: true,
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            emailVerifiedAt: true,
            createdAt: true,
          },
        },
      },
      orderBy: {
        joinedAt: "asc",
      },
    });

    return members;
  }

  async updateMemberRole(
    organizationId: string,
    memberId: string,
    requesterId: string,
    newRole: "ADMIN" | "DISPATCHER" | "TECHNICIAN" | "ACCOUNTANT",
  ) {
    // 1. Verify requester membership.
    const requester = await prisma.membership.findUnique({
      where: {
        userId_organizationId: {
          userId: requesterId,
          organizationId,
        },
      },
    });

    if (!requester || !requester.isActive) {
      throw new Error("NOT_AN_ORGANIZATION_MEMBER");
    }

    if (!["OWNER", "ADMIN"].includes(requester.role)) {
      throw new Error("INSUFFICIENT_PERMISSIONS");
    }

    // 2. Find target member.
    const targetMember = await prisma.membership.findFirst({
      where: {
        id: memberId,
        organizationId,
        isActive: true,
      },
    });

    if (!targetMember) {
      throw new Error("MEMBER_NOT_FOUND");
    }

    // 3. Prevent changing the owner's role.
    if (targetMember.role === "OWNER") {
      throw new Error("CANNOT_CHANGE_OWNER_ROLE");
    }

    // 4. ADMIN cannot assign ADMIN.
    if (requester.role === "ADMIN" && newRole === "ADMIN") {
      throw new Error("ADMIN_CANNOT_ASSIGN_ADMIN");
    }

    // 5. Prevent self-promotion.
    if (targetMember.userId === requesterId) {
      throw new Error("CANNOT_CHANGE_OWN_ROLE");
    }

    // 6. Update member role.
    return prisma.membership.update({
      where: {
        id: memberId,
      },
      data: {
        role: newRole,
      },
      select: {
        id: true,
        role: true,
        joinedAt: true,
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
      },
    });
  }
}

export const memberService = new MemberService();
