import type { Response } from "express";
import type { AuthRequest } from "../../middleware/auth.middleware";

import { organizationService } from "./organization.service";
import { createOrganizationSchema } from "./organization.validation";

export class OrganizationController {
  async create(req: AuthRequest, res: Response) {
    const validation = createOrganizationSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: validation.error.flatten().fieldErrors,
      });
    }

    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    try {
      const organization = await organizationService.createOrganization(
        req.user.userId,
        validation.data,
      );

      return res.status(201).json({
        success: true,
        message: "Organization created successfully",
        data: organization,
      });
    } catch (error) {
      if (error instanceof Error) {
        switch (error.message) {
          case "ORGANIZATION_SLUG_ALREADY_EXISTS":
            return res.status(409).json({
              success: false,
              message: "An organization with this name already exists",
            });

          case "INVALID_ORGANIZATION_NAME":
            return res.status(400).json({
              success: false,
              message: "Please provide a valid organization name",
            });

          case "EMAIL_NOT_VERIFIED":
            return res.status(403).json({
              success: false,
              message:
                "Please verify your email before creating an organization.",
              code: "EMAIL_NOT_VERIFIED",
            });

          case "USER_NOT_FOUND":
            return res.status(404).json({
              success: false,
              message: "User not found",
            });
        }
      }

      console.error("Create organization error:", error);

      return res.status(500).json({
        success: false,
        message: "Something went wrong",
      });
    }
  }

  async getMine(req: AuthRequest, res: Response) {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    try {
      const organizations = await organizationService.getMyOrganizations(
        req.user.userId,
      );

      return res.status(200).json({
        success: true,
        message: "Organizations retrieved successfully",
        data: organizations,
      });
    } catch (error) {
      console.error("Get organizations error:", error);

      return res.status(500).json({
        success: false,
        message: "Something went wrong",
      });
    }
  }
}

export const organizationController = new OrganizationController();
