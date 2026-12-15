import { z } from "zod";

export const updateMemberRoleSchema = z.object({
  role: z.enum(["ADMIN", "DISPATCHER", "TECHNICIAN", "ACCOUNTANT"]),
});

export type UpdateMemberRoleInput = z.infer<typeof updateMemberRoleSchema>;
