import { z } from "zod";

const optionalUuid = z.preprocess(
  (value) => value === "" ? null : value,
  z.string().uuid().nullable().optional(),
);

export const transactionSchema = z.object({
  type: z.enum(["income", "expense", "transfer"]),
  amount: z.coerce.number().positive().max(999999999999),
  category_id: optionalUuid,
  account_id: z.string().uuid(),
  transfer_account_id: optionalUuid,
  occurred_at: z.string().datetime(),
  payment_method: z.string().max(60).optional().nullable(),
  description: z.string().trim().min(1).max(180),
  notes: z.string().max(2000).optional().nullable(),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
});

export type TransactionInput = z.infer<typeof transactionSchema>;
