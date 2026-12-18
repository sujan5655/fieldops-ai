import type { ZodType } from "zod";
import { AppError } from "./http";

export function parse<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of result.error.issues) {
      const key = issue.path.join(".") || "_";
      (fieldErrors[key] ??= []).push(issue.message);
    }
    throw new AppError(400, "VALIDATION_FAILED", "Validation failed", fieldErrors);
  }
  return result.data;
}

export function pageParams(query: Record<string, unknown>) {
  const page = Math.max(1, Number(query.page) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 20));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export const str = (v: unknown) =>
  typeof v === "string" && v.trim() ? v.trim() : undefined;
