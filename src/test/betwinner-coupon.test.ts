import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  BETWINNER_GROUP,
  BETWINNER_PARTNER,
  buildBody,
  getCouponBody,
  saveCoupon,
  validateLegs,
} from "@/lib/betwinner-coupon";
import type { BetwinnerLeg, Http } from "@/lib/betwinner-coupon";

const win: BetwinnerLeg = {
  gameId: 10,
  type: 1,
  param: 0,
  odd: 1.504,
  live: true,
  virtual: true,
};
const over: BetwinnerLeg = {
  gameId: 11,
  type: 9,
  param: 2.5,
  odd: 1.8,
  live: false,
  virtual: false,
};

interface Call {
  url: string;
  body: unknown;
  headers: unknown;
}

interface Routes {
  save?: () => Response;
  get?: () => Response;
}

interface Reply {
  Success?: boolean;
  Error?: string;
  ErrorCode?: number;
  Id?: number;
  Value?: unknown;
}

function json(data: Reply, status = 200): Response {
  return new Response(JSON.stringify(data), { status });
}

function fakeHttp(routes: Routes) {
  const calls: Array<Call> = [];
  const http: Http = (url, init) => {
    const raw = z.string().safeParse(init.body);
    calls.push({
      url,
      body: raw.success ? JSON.parse(raw.data) : null,
      headers: init.headers,
    });
    const answer = url.endsWith("/SaveCoupon") ? routes.save : routes.get;
    return Promise.resolve(answer?.() ?? json({ Success: false }, 503));
  };
  return { http, calls };
}

const deadHttp: Http = () => Promise.reject(new Error("timeout"));

const sentSchema = z.object({
  partner: z.number(),
  Group: z.number(),
  Country: z.number(),
  Currency: z.number(),
  Lng: z.string(),
  IsPowerBet: z.boolean(),
  WithLobby: z.boolean(),
  Events: z.array(
    z.object({ Kind: z.number(), Price: z.number(), Param: z.number(), PlayersDuel: z.array(z.unknown()) }),
  ),
});

function event() {
  return {
    GameId: 10,
    Coef: 1.111,
    Type: 1,
    Param: 0,
    Kind: 1,
    Expired: 0,
    Block: false,
  };
}

describe("Betwinner coupon", () => {
  it("sends partner 152 and the four site constants of betwinner.ci", () => {
    const body = buildBody([win]);
    expect(body).toMatchObject({
      partner: BETWINNER_PARTNER,
      Group: BETWINNER_GROUP,
      Country: 96,
      Currency: 27,
      Lng: "fr",
      Vid: 0,
      CfView: 0,
      CalcSystemsMin: false,
      SaleBetId: 0,
      IsPowerBet: false,
      WithLobby: false,
    });
    expect(body).not.toHaveProperty("Summ");
    expect(body).not.toHaveProperty("notWait");
    expect(body.Events[0]).toMatchObject({
      Kind: 1,
      Coef: 1.504,
      Price: 0,
      Param: 0,
      PlayerId: 0,
      Expired: 0,
      PlayersDuel: [],
    });
  });

  it("gives Kind 1 to these virtual matches and keeps an exact score param", () => {
    expect(buildBody([win]).Events[0]?.Kind).toBe(1);
    expect(buildBody([{ ...win, type: 731, param: 2.001 }]).Events[0]?.Param).toBe(2.001);
    expect(validateLegs([{ ...win, type: 180 }])).toBeNull();
    expect(validateLegs([{ ...win, type: 731, param: 2.001 }])).toBeNull();
  });

  it("makes a prematch real match Kind 3 and drops the param of a line-free market", () => {
    expect(buildBody([over]).Events[0]).toMatchObject({ Kind: 3, Param: 2.5 });
    expect(buildBody([{ ...over, live: true }]).Events[0]?.Kind).toBe(1);
    expect(buildBody([{ ...win, param: 7 }]).Events[0]?.Param).toBe(0);
  });

  it("asks for the coupon with the code and partner 152", () => {
    expect(getCouponBody("m2gt6")).toEqual({ Guid: "M2GT6", partner: 152 });
  });

  it("checks the legs before any network call", () => {
    expect(validateLegs([])).toBe("Le coupon est vide.");
    expect(validateLegs([{ ...win, type: 999 }])).toContain("999");
    expect(validateLegs([{ ...over, param: 0 }])).toContain("Seuil");
    expect(validateLegs([{ ...win, odd: 1 }])).toContain("Cote invalide");
    expect(validateLegs([win, { ...win }])).toContain("Deux paris");
    expect(validateLegs([win, over])).toBeNull();
  });

  it("returns the code and verifies it on the same host", async () => {
    const { http, calls } = fakeHttp({
      save: () => json({ Value: "M2GT6", Id: 0, Success: true, Error: "", ErrorCode: 0 }),
      get: () =>
        json({
          Value: { Events: [event()] },
          Success: true,
          Error: "",
          ErrorCode: 0,
        }),
    });
    const res = await saveCoupon([win], http);
    expect(res).toEqual({
      success: true,
      code: "M2GT6",
      host: "betwinner.ci",
      verified: true,
      error: null,
    });
    expect(sentSchema.parse(calls[0]?.body)).toMatchObject({ partner: 152 });
    expect(calls[1]?.url).toContain("/GetCoupon");
    expect(calls[0]?.headers).toMatchObject({ Origin: "https://betwinner.ci" });
  });

  it("does not compare the coefficient, which Betwinner rewrites on load", async () => {
    const { http } = fakeHttp({
      save: () => json({ Value: "M2GT6", Success: true }),
      get: () => json({ Value: { Events: [{ ...event(), Coef: 1.11 }] }, Success: true }),
    });
    const res = await saveCoupon([{ ...win, odd: 2.736 }], http);
    expect(res.verified).toBe(true);
  });

  it("marks a code whose bets do not come back as not verified", async () => {
    const { http } = fakeHttp({
      save: () => json({ Value: "M2GT6", Success: true }),
      get: () => json({ Value: { Events: [{ ...event(), GameId: 999 }] }, Success: true }),
    });
    const res = await saveCoupon([win], http);
    expect(res.success).toBe(true);
    expect(res.verified).toBe(false);
  });

  it("marks a code with a different market as not verified", async () => {
    const { http } = fakeHttp({
      save: () => json({ Value: "M2GT6", Success: true }),
      get: () => json({ Value: { Events: [{ ...event(), Type: 9, Param: 3.5 }] }, Success: true }),
    });
    const res = await saveCoupon([win], http);
    expect(res.verified).toBe(false);
  });

  it("leaves the code unverified when GetCoupon cannot be read", async () => {
    const { http } = fakeHttp({
      save: () => json({ Value: "M2GT6", Success: true }),
      get: () => json({}, 503),
    });
    const res = await saveCoupon([win], http);
    expect(res.success).toBe(true);
    expect(res.verified).toBeNull();
  });

  it("returns the bookmaker message when it refuses", async () => {
    const { http } = fakeHttp({
      save: () => json({ Success: false, Error: "Cote changée", ErrorCode: 12 }),
    });
    const res = await saveCoupon([win], http);
    expect(res).toMatchObject({ success: false, code: null, error: "Cote changée" });
  });

  it("moves to the next mirror only when a host is unreachable", async () => {
    const calls: Array<Call> = [];
    const http: Http = (url, init) => {
      const raw = z.string().safeParse(init.body);
      calls.push({ url, body: raw.success ? JSON.parse(raw.data) : null, headers: init.headers });
      const answer = url.startsWith("https://down.test")
        ? json({}, 503)
        : json({ Success: true, Value: "AB12C" });
      return Promise.resolve(answer);
    };
    const res = await saveCoupon([win], http, ["https://down.test", "https://up.test"]);
    expect(res).toMatchObject({ success: true, code: "AB12C", host: "up.test" });
    const saves = calls.filter((call) => call.url.endsWith("/SaveCoupon"));
    expect(saves.map((call) => call.url.startsWith("https://down.test"))).toEqual([true, false]);
  });

  it("does not retry a refusal on another mirror", async () => {
    const { http, calls } = fakeHttp({ save: () => json({ Success: false, Error: "Refusé" }) });
    const res = await saveCoupon([win], http, ["https://a.test", "https://b.test"]);
    expect(res.success).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it("reports an unreachable bookmaker", async () => {
    const res = await saveCoupon([win], deadHttp);
    expect(res).toMatchObject({ success: false, code: null, host: null });
    expect(res.error).toContain("injoignable");
  });
});
