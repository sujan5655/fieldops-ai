import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import multer from "multer";
import { AppError } from "../lib/http";

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({ success: false, message: `Route ${req.method} ${req.path} not found` });
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.status).json({
      success: false,
      code: err.code,
      message: err.message,
      ...(err.details ? { errors: err.details } : {}),
    });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return res.status(409).json({ success: false, code: "CONFLICT", message: "A record with these details already exists" });
    }
    if (err.code === "P2025") {
      return res.status(404).json({ success: false, code: "NOT_FOUND", message: "Record not found" });
    }
    if (err.code === "P2003") {
      return res.status(409).json({ success: false, code: "IN_USE", message: "This record is referenced by other records" });
    }
  }

  if (err instanceof multer.MulterError) {
    return res.status(400).json({ success: false, code: err.code, message: err.message });
  }

  if (err instanceof SyntaxError && "body" in err) {
    return res.status(400).json({ success: false, code: "INVALID_JSON", message: "Malformed JSON body" });
  }

  console.error("Unhandled error:", err);
  return res.status(500).json({ success: false, code: "INTERNAL", message: "Something went wrong" });
}
