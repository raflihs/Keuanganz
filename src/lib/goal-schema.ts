import { z } from "zod";

export const goalSchema = z.object({
  name: z.string().trim().min(1).max(100),
  target_amount: z.coerce.number().positive().max(999999999999),
  deadline: z.string().date().optional().nullable(),
});
