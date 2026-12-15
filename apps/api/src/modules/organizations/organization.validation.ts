import { z } from "zod";
export const createOrganizationSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Organization name must contain at least 2 characters")
    .max(100, "Organization name is too long"),
});

export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;
