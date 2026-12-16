import { createServerFn } from "@tanstack/react-start";
import { standardLegsInput } from "./bookmaker-kit";
import { saveCoupon } from "./betwinner-coupon";

export const saveBetwinnerCode = createServerFn({ method: "POST" })
  .validator(standardLegsInput)
  .handler(({ data }) => saveCoupon(data.legs, fetch));
