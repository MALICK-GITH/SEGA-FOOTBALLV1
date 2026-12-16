import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { standardLegsInput } from "./bookmaker-kit";
import { loadCoupon, saveCoupon } from "./winwin-coupon";

export const saveWinWinCode = createServerFn({ method: "POST" })
  .validator(standardLegsInput)
  .handler(({ data }) => saveCoupon(data.legs, fetch));

export const loadWinWinCoupon = createServerFn({ method: "POST" })
  .validator(z.object({ code: z.string().min(1).max(20) }))
  .handler(({ data }) => loadCoupon(data.code, fetch));
