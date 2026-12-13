import { describe, expect, it } from "vitest";
import { goalSchema } from "@/lib/goal-schema";

describe("goalSchema", () => {
  it("accepts a goal with an optional deadline and coerces the target amount", () => {
    expect(goalSchema.parse({ name: " Dana darurat ", target_amount: "1000000", deadline: null })).toEqual({
      name: "Dana darurat",
      target_amount: 1000000,
      deadline: null,
    });
  });

  it("rejects empty names, non-positive amounts, and invalid deadlines", () => {
    expect(goalSchema.safeParse({ name: " ", target_amount: 1000, deadline: null }).success).toBe(false);
    expect(goalSchema.safeParse({ name: "Dana", target_amount: 0, deadline: null }).success).toBe(false);
    expect(goalSchema.safeParse({ name: "Dana", target_amount: 1000, deadline: "2026-02-30" }).success).toBe(false);
  });
});
