import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { loadGames } from "./feed.functions";
import { oddKey, save1xBetCoupon } from "./onexbet-coupon";

const legSchema = z.object({
  gameId: z.number().int().positive(),
  type: z.number().int(),
  param: z.number(),
  odd: z.number(),
  live: z.boolean(),
  virtual: z.boolean(),
});

async function freshOdds(): Promise<ReadonlyMap<string, number>> {
  const odds = new Map<string, number>();
  const feed = await loadGames();
  for (const g of feed.games) {
    for (const m of g.markets) {
      for (const o of m.outcomes) {
        if (!o.blocked) {
          odds.set(oddKey(g.id, o.type, o.line ?? 0), Number(o.odd));
        }
      }
    }
  }
  return odds;
}

export const save1xBetCode = createServerFn({ method: "POST" })
  .validator(z.object({ legs: z.array(legSchema).max(30) }))
  .handler(({ data }) => save1xBetCoupon(data.legs, fetch, freshOdds));
