import type { Response } from "express";
import type { AuthRequest } from "../../middleware/auth.middleware";
import { memberService } from "./member.service";
import { updateMemberRoleSchema } from "./member.validation";

export class MemberController {
  async getOrganizationMembers(req: AuthRequest, res: Response) {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const { organizationId } = req.params as Record<string, string>;

    try {
      const members = await memberService.getOrganizationMembers(
        organizationId,
        req.user.userId,
      );

      return res.status(200).json({
        success: true,
        message: "Organization members retrieved successfully",
        data: members,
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
            message: "Only organization owners and admins can view members",
          });
        }
      }

      console.error("Get organization members error:", error);

      return res.status(500).json({
        success: false,
        message: "Something went wrong",
      });
    }
  }

  async updateMemberRole(req: AuthRequest, res: Response) {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const validation = updateMemberRoleSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: validation.error.flatten().fieldErrors,
      });
    }

    const { organizationId, memberId } = req.params as Record<string, string>;

    try {
      const member = await memberService.updateMemberRole(
        organizationId,
        memberId,
        req.user.userId,
        validation.data.role,
      );

      return res.status(200).json({
        success: true,
        message: "Member role updated successfully",
        data: member,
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
            message: "You do not have permission to update member roles",
          },
          MEMBER_NOT_FOUND: {
            status: 404,
            message: "Member not found",
          },
          CANNOT_CHANGE_OWNER_ROLE: {
            status: 403,
            message: "The organization owner's role cannot be changed here",
          },
          ADMIN_CANNOT_ASSIGN_ADMIN: {
            status: 403,
            message: "Only the owner can assign the ADMIN role",
          },
          CANNOT_CHANGE_OWN_ROLE: {
            status: 403,
            message: "You cannot change your own role",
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

      console.error("Update member role error:", error);

      return res.status(500).json({
        success: false,
        message: "Something went wrong",
      });
    }
  }
}

export const memberController = new MemberController();
