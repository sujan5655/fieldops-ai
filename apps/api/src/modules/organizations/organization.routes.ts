import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware";
import { organizationController } from "./organization.controller";

const router = Router();

router.use(authenticate);

router.post("/", (req, res) => organizationController.create(req, res));

router.get("/mine", (req, res) => organizationController.getMine(req, res));

export default router;
