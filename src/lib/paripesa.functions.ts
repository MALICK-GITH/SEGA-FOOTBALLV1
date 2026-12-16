import { createServerFn } from "@tanstack/react-start";
import { standardLegsInput } from "./bookmaker-kit";
import { saveParipesaCoupon } from "./paripesa-coupon";

export const saveParipesaCode = createServerFn({ method: "POST" })
  .validator(standardLegsInput)
  .handler(({ data }) => saveParipesaCoupon(data.legs, fetch));
