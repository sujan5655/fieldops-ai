import { z } from "zod";

export const createInvitationSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .transform((value) => value.toLowerCase()),

  role: z.enum(["ADMIN", "DISPATCHER", "TECHNICIAN", "ACCOUNTANT"]),
});

export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;
