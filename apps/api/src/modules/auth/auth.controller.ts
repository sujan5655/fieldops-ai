import type { Request, Response } from "express";
import { success, ZodError } from "zod";
import { authService } from "./auth.service";
import { registerSchema, loginSchema } from "./auth.validation";
import { AuthRequest } from "../../middleware/auth.middleware";

const refreshCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/api/auth",
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

const clearRefreshCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/api/auth",
};

export class AuthController {
  async register(req: Request, res: Response) {
    try {
      const validation = registerSchema.safeParse(req.body);

      if (!validation.success) {
        return res.status(400).json({
          success: false,
          message: "Validation failed",
          errors: validation.error.flatten().fieldErrors,
        });
      }

      const user = await authService.register(validation.data);

      return res.status(201).json({
        success: true,
        message: "Account created successfully.",
        data: user,
      });
    } catch (error) {
      if (error instanceof ZodError) {
        return res.status(400).json({
          success: false,
          message: "Invalid request data",
        });
      }

      if (
        error instanceof Error &&
        error.message === "An account with this email already exists."
      ) {
        return res.status(409).json({
          success: false,
          message: error.message,
        });
      }

      console.error("Registration error:", error);

      return res.status(500).json({
        success: false,
        message: "Something went wrong.",
      });
    }
  }

  async login(req: Request, res: Response) {
    const validation = loginSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        success: false,
        message: "Validation failed",
        errors: validation.error.flatten().fieldErrors,
      });
    }

    try {
      const result = await authService.login(validation.data);

      res.cookie("fieldops_refresh", result.refreshToken, refreshCookieOptions);

      return res.status(200).json({
        success: true,
        message: "Login successful",
        data: {
          accessToken: result.accessToken,
          user: result.user,
        },
      });
    } catch (error) {
      if (error instanceof Error && error.message === "INVALID_CREDENTIALS") {
        return res.status(401).json({
          success: false,
          message: "Invalid email or password",
        });
      }

      console.error("Login error:", error);

      return res.status(500).json({
        success: false,
        message: "Something went wrong",
      });
    }
  }

  async refresh(req: Request, res: Response) {
    const token = req.cookies?.fieldops_refresh;

    if (!token || typeof token !== "string") {
      return res.status(401).json({
        success: false,
        message: "Refresh token is missing",
      });
    }

    try {
      const result = await authService.refresh(token);

      res.cookie("fieldops_refresh", result.refreshToken, refreshCookieOptions);

      return res.status(200).json({
        success: true,
        message: "Token refreshed successfully",
        data: {
          accessToken: result.accessToken,
        },
      });
    } catch (error) {
      if (
        error instanceof Error &&
        ["INVALID_REFRESH_TOKEN", "REFRESH_TOKEN_REUSE_DETECTED"].includes(
          error.message,
        )
      ) {
        res.clearCookie("fieldops_refresh", clearRefreshCookieOptions);

        return res.status(401).json({
          success: false,
          message: "Session expired. Please log in again.",
        });
      }

      console.error("Refresh error:", error);

      return res.status(500).json({
        success: false,
        message: "Something went wrong",
      });
    }
  }

  async logout(req: Request, res: Response) {
    try {
      const token = req.cookies?.fieldops_refresh;

      await authService.logout(typeof token === "string" ? token : undefined);

      res.clearCookie("fieldops_refresh", clearRefreshCookieOptions);

      return res.status(200).json({
        success: true,
        message: "Logged out successfully",
      });
    } catch (error) {
      console.error("Logout error:", error);

      return res.status(500).json({
        success: false,
        message: "Something went wrong",
      });
    }
  }

  async me(req: AuthRequest, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
      }

      const user = await authService.getCurrentUser(req.user.userId);

      return res.status(200).json({
        success: true,
        message: "User profile retrieved successfully",
        data: user,
      });
    } catch (error) {
      if (error instanceof Error && error.message === "USER_NOT_FOUND") {
        return res.status(401).json({
          success: false,
          message: "User account is unavailable",
        });
      }

      console.error("Get current user error:", error);

      return res.status(500).json({
        success: false,
        message: "Something went wrong",
      });
    }
  }
}

export const authController = new AuthController();
