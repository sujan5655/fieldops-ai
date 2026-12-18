import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import healthRoutes from "./routes/health.routes";
import authRoutes from "./modules/auth/auth.routes";
import organizationRoutes from "./modules/organizations/organization.routes";
import emailVerificationRoutes from "./modules/email-verification/email-verfication.routes";
import invitationRoutes from "./modules/invitations/invitation.routes";
import memberRoutes from "./modules/members/member.routes";
import customerRoutes from "./modules/customers/customer.routes";
import serviceRequestRoutes from "./modules/service-requests/service-request.routes";
import workOrderRoutes from "./modules/work-orders/work-order.routes";
import technicianRoutes from "./modules/technicians/technician.routes";
import inventoryRoutes from "./modules/inventory/inventory.routes";
import { invoiceRouter, paymentRouter, quotationRouter } from "./modules/billing/billing.routes";
import analyticsRoutes from "./modules/analytics/analytics.routes";
import aiRoutes from "./modules/ai/ai.routes";
import settingsRoutes from "./modules/settings/settings.routes";
import publicRoutes from "./modules/public/public.routes";
import adminRoutes from "./modules/admin/admin.routes";
import { authenticate } from "./middleware/auth.middleware";
import { orgContext } from "./middleware/org.middleware";
import { errorHandler, notFoundHandler } from "./middleware/error.middleware";
import { UPLOAD_DIR } from "./lib/upload";

const app = express();

app.set("trust proxy", 1);

// Security middleware. Uploaded images are loaded cross-origin by the web app.
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));

const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:3000")
  .split(",")
  .map((o) => o.trim());

app.use(
  cors({
    origin: (origin, cb) => cb(null, !origin || allowedOrigins.includes(origin)),
    credentials: true,
  }),
);

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());

app.use("/uploads", express.static(UPLOAD_DIR, { maxAge: "7d", fallthrough: false }));

app.get("/api/health", (_req, res) => {
  res.status(200).json({ success: true, message: "FieldOps AI API is running!" });
});

// Identity & tenancy (existing modules)
app.use("/api/run", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/organizations", organizationRoutes);
app.use("/api/email-verification", emailVerificationRoutes);
app.use("/api/invitations", invitationRoutes);
app.use("/api/members", memberRoutes);

// Tenant-scoped business modules: /api/orgs/:orgId/...
const org = express.Router({ mergeParams: true });
org.use(authenticate, orgContext);
org.use("/settings", settingsRoutes);
org.use("/customers", customerRoutes);
org.use("/service-requests", serviceRequestRoutes);
org.use("/work-orders", workOrderRoutes);
org.use("/technicians", technicianRoutes);
org.use("/inventory", inventoryRoutes);
org.use("/quotations", quotationRouter);
org.use("/invoices", invoiceRouter);
org.use("/payments", paymentRouter);
org.use("/analytics", analyticsRoutes);
org.use("/ai", aiRoutes);
app.use("/api/orgs/:orgId", org);

// Customer-facing portal and payment callbacks
app.use("/api/public", publicRoutes);

// SaaS operator
app.use("/api/admin", adminRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
