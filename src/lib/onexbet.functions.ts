import { createServerFn } from "@tanstack/react-start";
import { standardLegsInput } from "./bookmaker-kit";
import { loadGames } from "./feed.functions";
import { oddKey, save1xBetCoupon } from "./onexbet-coupon";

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
  .validator(standardLegsInput)
  .handler(({ data }) => save1xBetCoupon(data.legs, fetch, freshOdds));
