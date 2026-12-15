import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware";
import { invitationController } from "./invitation.controller";

const router = Router();

router.use(authenticate);

// Accept an invitation.
router.post("/accept", invitationController.accept);

router.post("/:organizationId", invitationController.create);

router.get("/:organizationId", invitationController.getOrganizationInvitations);

router.patch(
  "/:organizationId/:invitationId/revoke",
  invitationController.revoke,
);

router.post(
  "/:organizationId/:invitationId/resend",
  invitationController.resend,
);

export default router;
