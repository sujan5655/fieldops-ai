import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware";
import { memberController } from "./member.controller";

const router = Router();

router.use(authenticate);

router.get("/:organizationId", memberController.getOrganizationMembers);
router.patch(
  "/:organizationId/:memberId/role",
  memberController.updateMemberRole,
);

export default router;
