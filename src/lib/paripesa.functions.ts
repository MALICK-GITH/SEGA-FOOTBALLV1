import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { saveParipesaCoupon } from "./paripesa-coupon";

const legSchema = z.object({
  gameId: z.number().int().positive(),
  type: z.number().int(),
  param: z.number(),
  odd: z.number(),
  live: z.boolean(),
  virtual: z.boolean(),
});

export const saveParipesaCode = createServerFn({ method: "POST" })
  .validator(z.object({ legs: z.array(legSchema).max(30) }))
  .handler(({ data }) => saveParipesaCoupon(data.legs, fetch));
