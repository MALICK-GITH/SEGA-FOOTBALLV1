import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { saveCoupon } from "./betwinner-coupon";

const legSchema = z.object({
  gameId: z.number().int().positive(),
  type: z.number().int(),
  param: z.number(),
  odd: z.number(),
  live: z.boolean(),
  virtual: z.boolean(),
});

export const saveBetwinnerCode = createServerFn({ method: "POST" })
  .validator(z.object({ legs: z.array(legSchema).max(30) }))
  .handler(({ data }) => saveCoupon(data.legs, fetch));
