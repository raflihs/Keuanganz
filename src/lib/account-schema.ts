import { z } from "zod";

export const accountSchema = z.object({
  name: z.string().trim().min(1).max(80),
  type: z.enum(["cash", "bank", "ewallet", "custom"]),
  initial_balance: z.coerce.number().min(0).max(999999999999),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#31d6a0"),
});
