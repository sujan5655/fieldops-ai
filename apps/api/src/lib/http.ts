import type { NextFunction, Request, RequestHandler, Response } from "express";

/** Error with an HTTP status and a stable machine-readable code. */
export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message?: string,
    public details?: unknown,
  ) {
    super(message ?? code);
  }
}

export const notFound = (what = "Resource") =>
  new AppError(404, "NOT_FOUND", `${what} not found`);

export const badRequest = (message: string, code = "BAD_REQUEST") =>
  new AppError(400, code, message);

/** Wraps an async route so thrown errors reach the error middleware. */
export const asyncHandler =
  <R extends Request = Request>(
    fn: (req: R, res: Response, next: NextFunction) => Promise<unknown>,
  ): RequestHandler =>
  (req, res, next) => {
    fn(req as R, res, next).catch(next);
  };

export const ok = (res: Response, data: unknown, message = "OK", status = 200) =>
  res.status(status).json({ success: true, message, data });
