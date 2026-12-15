import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import type { CreateOrganizationInput } from "./organization.validation";

function generateSlug(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export class OrganizationService {
  async createOrganization(userId: string, input: CreateOrganizationInput) {
    const slug = generateSlug(input.name);

    if (!slug) {
      throw new Error("INVALID_ORGANIZATION_NAME");
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { emailVerifiedAt: true },
    });

    if (!user) {
      throw new Error("USER_NOT_FOUND");
    }

    if (!user.emailVerifiedAt) {
      throw new Error("EMAIL_NOT_VERIFIED");
    }

    try {
      const organization = await prisma.$transaction(async (tx) => {
        const createdOrganization = await tx.organization.create({
          data: {
            name: input.name,
            slug,
          },
        });

        await tx.membership.create({
          data: {
            userId,
            organizationId: createdOrganization.id,
            role: "OWNER",
          },
        });

        return createdOrganization;
      });

      return organization;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new Error("ORGANIZATION_SLUG_ALREADY_EXISTS");
      }

      throw error;
    }
  }

  async getMyOrganizations(userId: string) {
    const memberships = await prisma.membership.findMany({
      where: {
        userId,
        isActive: true,
        organization: {
          isActive: true,
        },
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
            createdAt: true,
          },
        },
      },
      orderBy: {
        joinedAt: "desc",
      },
    });

    return memberships;
  }
}

export const organizationService = new OrganizationService();
