import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createCode } from "./coldbet-coupon";

const legSchema = z.object({
  gameId: z.number().int().positive(),
  type: z.number().int(),
  param: z.number(),
  storedOdd: z.number(),
  sport: z.enum(["virtual", "football"]),
  live: z.boolean(),
});

export const createColdbetCode = createServerFn({ method: "POST" })
  .validator(z.object({ legs: z.array(legSchema).max(30) }))
  .handler(({ data }) => createCode(data.legs, fetch));
