import { describe, expect, it } from "vitest";
import { z } from "zod";

import { MAX_ATTEMPTS, buildBody, save1xBetCoupon, validateLegs } from "@/lib/onexbet-coupon";
import type { Http, OneXLeg } from "@/lib/onexbet-coupon";

const win: OneXLeg = { gameId: 10, type: 1, param: 0, odd: 2.1, live: true, virtual: true };
const over: OneXLeg = { gameId: 11, type: 9, param: 2.5, odd: 1.8, live: true, virtual: true };

const bodySchema = z.object({ Type: z.number(), Events: z.array(z.object({ Coef: z.number() })) });

interface Routes {
  save?: Array<() => Response>;
  get?: () => Response;
}

interface Fake {
  http: Http;
  urls: Array<string>;
  bodies: Array<z.infer<typeof bodySchema>>;
}

function fake(routes: Routes): Fake {
  const urls: Array<string> = [];
  const bodies: Array<z.infer<typeof bodySchema>> = [];
  let saves = 0;
  const http: Http = (url, init) => {
    urls.push(url);
    if (url.endsWith("/SaveCoupon")) {
      bodies.push(bodySchema.parse(JSON.parse(z.string().parse(init.body))));
      const next = routes.save?.[saves] ?? routes.save?.at(-1);
      saves += 1;
      return next === undefined ? Promise.reject(new Error("none")) : Promise.resolve(next());
    }
    const answer = routes.get;
    return answer === undefined
      ? Promise.resolve(new Response("", { status: 503 }))
      : Promise.resolve(answer());
  };
  return { http, urls, bodies };
}

const ok = (): Response => new Response(JSON.stringify({ Success: true, Value: "F2PXX" }));
const refused = (): Response =>
  new Response(JSON.stringify({ Success: false, Error: "Cote changée", ErrorCode: 12 }));
const noRefresh = (): Promise<Map<string, number>> => Promise.resolve(new Map<string, number>());
const fresh = (): Promise<Map<string, number>> =>
  Promise.resolve(new Map<string, number>([["10:1:0.000", 2.4]]));

function coupon(events: Array<{ GameId: number; Type: number; Param?: number }>): () => Response {
  return () =>
    new Response(
      JSON.stringify({
        Success: true,
        Value: {
          Events: events.map((event) => ({ Param: 0, Expired: 0, Block: false, ...event })),
        },
      }),
    );
}

describe("1xBet coupon", () => {
  it("one match is a single bet (Type 1), several a combo (Type 2)", () => {
    expect(buildBody([win], new Map()).Type).toBe(1);
    expect(buildBody([win, over], new Map()).Type).toBe(2);
  });

  it("virtual and live games use Kind 1, a real prematch game Kind 3, partner 1, Summ '0', Coef = Price", () => {
    const b = buildBody([win], new Map());
    expect(b.Events[0]).toMatchObject({ Kind: 1, Coef: 2.1, Price: 2.1, Param: 0 });
    expect(b.partner).toBe(1);
    expect(b.Summ).toBe("0");
    expect(
      buildBody([{ ...win, live: false, virtual: false, gameId: 12 }], new Map()).Events[0]?.Kind,
    ).toBe(3);
  });

  it("takes the markets the model picks: both teams score, exact score, totals", () => {
    expect(
      validateLegs([
        { ...win, type: 180 },
        { ...win, gameId: 13, type: 731, param: 2.001 },
      ]),
    ).toBeNull();
    expect(buildBody([{ ...win, type: 731, param: 2.001 }], new Map()).Events[0]?.Param).toBe(
      2.001,
    );
  });

  it("over/under needs its line", () => {
    expect(validateLegs([{ ...over, param: 0 }])).toContain("Seuil");
    expect(buildBody([over], new Map()).Events[0]?.Param).toBe(2.5);
  });

  it("returns the official code and verifies it against the legs", async () => {
    const f = fake({ save: [ok], get: coupon([{ GameId: 10, Type: 1 }]) });
    const r = await save1xBetCoupon([win], f.http, noRefresh);
    expect(r).toMatchObject({
      success: true,
      code: "F2PXX",
      host: "1x-bet.com",
      attempts: 1,
      verified: true,
    });
    expect(f.urls[1]).toContain("/GetCoupon");
  });

  it("marks a code whose bets do not come back as not verified", async () => {
    const f = fake({ save: [ok], get: coupon([{ GameId: 99, Type: 1 }]) });
    const r = await save1xBetCoupon([win], f.http, noRefresh);
    expect(r.success).toBe(true);
    expect(r.verified).toBe(false);
  });

  it("leaves the code unverified when GetCoupon cannot be read", async () => {
    const f = fake({ save: [ok], get: () => new Response("", { status: 503 }) });
    const r = await save1xBetCoupon([win], f.http, noRefresh);
    expect(r.success).toBe(true);
    expect(r.verified).toBeNull();
  });

  it("falls back to 1xbet.mobi when 1x-bet.com fails", async () => {
    const f = fake({
      save: [() => new Response("", { status: 503 }), ok],
      get: coupon([{ GameId: 10, Type: 1 }]),
    });
    const r = await save1xBetCoupon([win], f.http, noRefresh);
    expect(r.host).toBe("1xbet.mobi");
    expect(f.urls[1]).toContain("1xbet.mobi");
  });

  it("retries with refreshed odds, at most 3 times", async () => {
    const f = fake({ save: [refused] });
    const r = await save1xBetCoupon([win], f.http, fresh);
    expect(r.success).toBe(false);
    expect(r.verified).toBeNull();
    expect(r.error).toBe("Cote changée");
    expect(f.bodies).toHaveLength(MAX_ATTEMPTS);
    expect(f.bodies[1]?.Events[0]?.Coef).toBe(2.4);
  });
});
