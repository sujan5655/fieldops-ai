import type { Response } from "express";
import type { AuthRequest } from "../../middleware/auth.middleware";

import { invitationService } from "./invitation.service";
import { createInvitationSchema } from "./invitation.validation";

export class InvitationController {
  async create(req: AuthRequest, res: Response) {
    const validation = createInvitationSchema.safeParse(req.body);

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

    const { organizationId } = req.params as Record<string, string>;

    if (!organizationId) {
      return res.status(400).json({
        success: false,
        message: "Organization ID is required",
      });
    }

    try {
      const invitation = await invitationService.createInvitation(
        organizationId,
        req.user.userId,
        validation.data,
      );

      return res.status(201).json({
        success: true,
        message: "Invitation created successfully",
        data: invitation,
      });
    } catch (error) {
      if (error instanceof Error) {
        const errors: Record<string, { status: number; message: string }> = {
          NOT_AN_ORGANIZATION_MEMBER: {
            status: 403,
            message: "You are not a member of this organization",
          },
          ORGANIZATION_INACTIVE: {
            status: 403,
            message: "This organization is inactive",
          },
          INSUFFICIENT_PERMISSIONS: {
            status: 403,
            message: "Only organization owners and admins can invite members",
          },
          USER_ALREADY_MEMBER: {
            status: 409,
            message: "This user is already a member of the organization",
          },
          INVITATION_ALREADY_EXISTS: {
            status: 409,
            message: "A pending invitation already exists for this email",
          },
        };

        const knownError = errors[error.message];

        if (knownError) {
          return res.status(knownError.status).json({
            success: false,
            message: knownError.message,
          });
        }
      }

      console.error("Create invitation error:", error);

      return res.status(500).json({
        success: false,
        message: "Something went wrong",
      });
    }
  }

  async accept(req: AuthRequest, res: Response) {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const token = req.body?.token;

    if (typeof token !== "string" || !/^[a-f0-9]{64}$/i.test(token)) {
      return res.status(400).json({
        success: false,
        message: "A valid invitation token is required",
      });
    }

    try {
      const membership = await invitationService.acceptInvitation(
        req.user.userId,
        token,
      );

      return res.status(200).json({
        success: true,
        message: "Organization invitation accepted successfully",
        data: membership,
      });
    } catch (error) {
      if (error instanceof Error) {
        const errors: Record<string, { status: number; message: string }> = {
          INVALID_INVITATION_TOKEN: {
            status: 404,
            message: "Invalid invitation link",
          },
          INVITATION_NOT_PENDING: {
            status: 409,
            message: "This invitation has already been used or revoked",
          },
          INVITATION_EXPIRED: {
            status: 410,
            message: "This invitation has expired",
          },
          INVITATION_NO_LONGER_AVAILABLE: {
            status: 409,
            message: "This invitation is no longer available",
          },
          INVITATION_EMAIL_MISMATCH: {
            status: 403,
            message: "This invitation belongs to a different email address",
          },
          EMAIL_NOT_VERIFIED: {
            status: 403,
            message: "Please verify your email before accepting the invitation",
          },
          USER_ALREADY_MEMBER: {
            status: 409,
            message: "You are already a member of this organization",
          },
          ORGANIZATION_INACTIVE: {
            status: 403,
            message: "This organization is inactive",
          },
          USER_NOT_FOUND: {
            status: 404,
            message: "User not found",
          },
        };

        const knownError = errors[error.message];

        if (knownError) {
          return res.status(knownError.status).json({
            success: false,
            message: knownError.message,
          });
        }
      }

      console.error("Accept invitation error:", error);

      return res.status(500).json({
        success: false,
        message: "Something went wrong",
      });
    }
  }

  async getOrganizationInvitations(req: AuthRequest, res: Response) {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const { organizationId } = req.params as Record<string, string>;

    try {
      const invitations = await invitationService.getOrganizationInvitations(
        organizationId,
        req.user.userId,
      );

      return res.status(200).json({
        success: true,
        message: "Invitations retrieved successfully",
        data: invitations,
      });
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === "NOT_AN_ORGANIZATION_MEMBER") {
          return res.status(403).json({
            success: false,
            message: "You are not a member of this organization",
          });
        }

        if (error.message === "INSUFFICIENT_PERMISSIONS") {
          return res.status(403).json({
            success: false,
            message: "Only organization owners and admins can view invitations",
          });
        }
      }

      console.error("Get invitations error:", error);

      return res.status(500).json({
        success: false,
        message: "Something went wrong",
      });
    }
  }

  async revoke(req: AuthRequest, res: Response) {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const { organizationId, invitationId } = req.params as Record<string, string>;

    try {
      const result = await invitationService.revokeInvitation(
        organizationId,
        invitationId,
        req.user.userId,
      );

      return res.status(200).json({
        success: true,
        message: "Invitation revoked successfully",
        data: result,
      });
    } catch (error) {
      if (error instanceof Error) {
        const errors: Record<string, { status: number; message: string }> = {
          NOT_AN_ORGANIZATION_MEMBER: {
            status: 403,
            message: "You are not a member of this organization",
          },
          INSUFFICIENT_PERMISSIONS: {
            status: 403,
            message:
              "Only organization owners and admins can revoke invitations",
          },
          INVITATION_NOT_FOUND: {
            status: 404,
            message: "Invitation not found",
          },
          INVITATION_NOT_PENDING: {
            status: 409,
            message: "Only pending invitations can be revoked",
          },
          INVITATION_EXPIRED: {
            status: 410,
            message: "This invitation has expired",
          },
        };

        const knownError = errors[error.message];

        if (knownError) {
          return res.status(knownError.status).json({
            success: false,
            message: knownError.message,
          });
        }
      }

      console.error("Revoke invitation error:", error);

      return res.status(500).json({
        success: false,
        message: "Something went wrong",
      });
    }
  }

  async resend(req: AuthRequest, res: Response) {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const { organizationId, invitationId } = req.params as Record<string, string>;

    try {
      const invitation = await invitationService.resendInvitation(
        organizationId,
        invitationId,
        req.user.userId,
      );

      return res.status(200).json({
        success: true,
        message: "Invitation resent successfully",
        data: invitation,
      });
    } catch (error) {
      if (error instanceof Error) {
        const errors: Record<string, { status: number; message: string }> = {
          NOT_AN_ORGANIZATION_MEMBER: {
            status: 403,
            message: "You are not a member of this organization",
          },
          INSUFFICIENT_PERMISSIONS: {
            status: 403,
            message: "Only owners and admins can resend invitations",
          },
          INVITATION_NOT_FOUND: {
            status: 404,
            message: "Invitation not found",
          },
          INVITATION_CANNOT_BE_RESENT: {
            status: 409,
            message: "This invitation cannot be resent",
          },
          ORGANIZATION_INACTIVE: {
            status: 403,
            message: "This organization is inactive",
          },
        };

        const knownError = errors[error.message];

        if (knownError) {
          return res.status(knownError.status).json({
            success: false,
            message: knownError.message,
          });
        }
      }

      console.error("Resend invitation error:", error);

      return res.status(500).json({
        success: false,
        message: "Something went wrong",
      });
    }
  }
}

export const invitationController = new InvitationController();
