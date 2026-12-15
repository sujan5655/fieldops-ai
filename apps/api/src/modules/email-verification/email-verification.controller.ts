import type { Request, Response } from "express";
import { prisma } from "../../config/prisma";
import { AuthRequest } from "../../middleware/auth.middleware";
import {
  createEmailVerificationToken,
  verifyEmailToken,
} from "./email-verification.service";

export async function verifyEmail(req: Request, res: Response) {
  try {
    const token = req.query.token;

    if (typeof token !== "string" || !token) {
      return res.status(400).json({
        success: false,
        message: "Verification token is required.",
      });
    }

    const result = await verifyEmailToken(token);

    return res.status(200).json({
      success: true,
      message: "Email verified successfully.",
      data: result,
    });
  } catch (error) {
    const errorCode = error instanceof Error ? error.message : "";

    const messages: Record<string, string> = {
      INVALID_VERIFICATION_TOKEN: "Invalid verification link.",
      VERIFICATION_TOKEN_ALREADY_USED:
        "This verification link has already been used.",
      VERIFICATION_TOKEN_EXPIRED: "This verification link has expired.",
      EMAIL_ALREADY_VERIFIED: "This email is already verified.",
    };

    return res.status(400).json({
      success: false,
      message: messages[errorCode] || "Email verification failed.",
    });
  }
}

export async function resendVerificationEmail(req: AuthRequest, res: Response) {
  try {
    const userId = req.user?.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Authentication required.",
      });
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        emailVerifiedAt: true,
      },
    });

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found.",
      });
    }

    if (user.emailVerifiedAt) {
      return res.status(400).json({
        success: false,
        message: "Your email is already verified.",
      });
    }

    await createEmailVerificationToken(user.id, user.email);

    return res.status(200).json({
      success: true,
      message: "A new verification link has been generated.",
    });
  } catch (error) {
    console.error("Resend verification error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not generate a verification link.",
    });
  }
}
