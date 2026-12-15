import { Router } from "express";
import {
  resendVerificationEmail,
  verifyEmail,
} from "./email-verification.controller";
import { authenticate } from "../../middleware/auth.middleware";

const router = Router();

// Public endpoint: user clicks the verification link.
router.get("/verify", verifyEmail);

// Protected endpoint: logged-in user requests a new link.
router.post("/resend", authenticate, resendVerificationEmail);

export default router;
