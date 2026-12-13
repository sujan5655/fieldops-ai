import express from "express";
import cors from "cors";
import helmet from "helmet";

const app = express();

// Security middleware
app.use(helmet());

// Cross-origin configuration
app.use(cors());

// Parse incoming JSON
app.use(express.json());

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "FieldOps AI API is running!",
  });
});

export default app;
