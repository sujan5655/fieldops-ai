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
const app = express();

// Security middleware
app.use(helmet());

// Cross-origin configuration
app.use(
  cors({
    origin: process.env.CLIENT_URL || "http://localhost:3001",
    credentials: true,
  }),
);

// Parse incoming JSON
app.use(express.json());
app.use(cookieParser());

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "FieldOps AI API is running!",
  });
});
app.use("/api/run", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/organizations", organizationRoutes);
app.use("/api/email-verification", emailVerificationRoutes);
app.use("/api/invitations", invitationRoutes);
app.use("/api/members", memberRoutes);

export default app;
