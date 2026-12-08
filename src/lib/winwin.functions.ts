import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { loadCoupon, saveCoupon } from "./winwin-coupon";

const legSchema = z.object({
  gameId: z.number().int().positive(),
  type: z.number().int(),
  param: z.number(),
  odd: z.number(),
  live: z.boolean(),
  virtual: z.boolean(),
});

export const saveWinWinCode = createServerFn({ method: "POST" })
  .validator(z.object({ legs: z.array(legSchema).max(30) }))
  .handler(({ data }) => saveCoupon(data.legs, fetch));

export const loadWinWinCoupon = createServerFn({ method: "POST" })
  .validator(z.object({ code: z.string().min(1).max(20) }))
  .handler(({ data }) => loadCoupon(data.code, fetch));
