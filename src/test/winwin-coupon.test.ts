import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  WINWIN_STAKE,
  buildBody,
  getCouponBody,
  loadCoupon,
  saveCoupon,
  validateLegs,
} from "@/lib/winwin-coupon";
import type { Http, WinWinLeg } from "@/lib/winwin-coupon";

const win: WinWinLeg = { gameId: 10, type: 1, param: 0, odd: 1.504, live: true, virtual: true };
const over: WinWinLeg = { gameId: 11, type: 9, param: 2.5, odd: 1.8, live: false, virtual: false };

interface Call {
  url: string;
  body: unknown;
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
    calls.push({ url, body: raw.success ? JSON.parse(raw.data) : null });
    const answer = url.endsWith("/SaveCoupon") ? routes.save : routes.get;
    return Promise.resolve(answer?.() ?? json({ Success: false }, 503));
  };
  return { http, calls };
}

const deadHttp: Http = () => Promise.reject(new Error("timeout"));

const sentSchema = z.object({
  partner: z.number(),
  Summ: z.number(),
  CheckCf: z.number(),
  notWait: z.boolean(),
  Events: z.array(z.object({ Kind: z.number(), Price: z.number(), Param: z.number() })),
});

function event() {
  return {
    GameId: 773_612_678,
    Opp1: "Atlético de Madrid",
    Opp2: "Real Betis Balompié",
    Liga: "Espagne. La Liga",
    MarketName: "V1",
    GroupName: "1x2",
    Coef: 1.504,
    Start: 1_796_587_200,
    Type: 1,
    Param: 0,
    Expired: 0,
    Block: false,
  };
}

describe("WinWin coupon", () => {
  it("sends partner 304, stake 500 and the 1xBet engine fields", () => {
    const body = buildBody([win]);
    expect(body).toMatchObject({ partner: 304, Summ: WINWIN_STAKE, CheckCf: 1, Vid: 0 });
    expect(body).not.toHaveProperty("Type");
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

  it("gives Kind 1 to these virtual matches and accepts both teams score and exact score", () => {
    expect(buildBody([win]).Events[0]?.Kind).toBe(1);
    expect(validateLegs([{ ...win, type: 180 }])).toBeNull();
    expect(validateLegs([{ ...win, type: 731, param: 2.001 }])).toBeNull();
  });

  it("keeps the line of a total and makes a prematch real match Kind 3", () => {
    expect(buildBody([over]).Events[0]).toMatchObject({ Kind: 3, Param: 2.5 });
    expect(buildBody([{ ...over, live: true }]).Events[0]?.Kind).toBe(1);
  });

  it("asks for the coupon with the code and partner 304", () => {
    expect(getCouponBody("626zf")).toEqual({ Guid: "626ZF", Lng: "fr", partner: 304 });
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
      save: () => json({ Value: "626ZF", Id: 0, Success: true, Error: "", ErrorCode: 0 }),
      get: () =>
        json({
          Value: { Summ: 500, Events: [{ ...event(), GameId: 10 }] },
          Success: true,
          ErrorCode: 0,
        }),
    });
    const res = await saveCoupon([win], http);
    expect(res).toEqual({
      success: true,
      code: "626ZF",
      host: "winwin-27480.pro",
      verified: true,
      error: null,
    });
    expect(sentSchema.parse(calls[0]?.body)).toMatchObject({ partner: 304, Summ: 500 });
    expect(calls[1]?.url).toContain("/GetCoupon");
  });

  it("marks a code whose bets do not come back as not verified", async () => {
    const { http } = fakeHttp({
      save: () => json({ Value: "626ZF", Success: true }),
      get: () =>
        json({
          Value: { Summ: 500, Events: [{ ...event(), GameId: 999 }] },
          Success: true,
        }),
    });
    const res = await saveCoupon([win], http);
    expect(res.success).toBe(true);
    expect(res.verified).toBe(false);
  });

  it("leaves the code unverified when GetCoupon cannot be read", async () => {
    const { http } = fakeHttp({
      save: () => json({ Value: "626ZF", Success: true }),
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
      calls.push({ url, body: raw.success ? JSON.parse(raw.data) : null });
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

describe("loading a WinWin coupon", () => {
  it("returns the events of the code", async () => {
    const { http } = fakeHttp({
      get: () => json({ Value: { Summ: 500, Events: [event()] }, Success: true, ErrorCode: 0 }),
    });
    const res = await loadCoupon(" 626ZF ", http);
    expect(res).toMatchObject({ success: true, code: "626ZF", summ: 500 });
    expect(res.events).toEqual([
      {
        gameId: 773_612_678,
        home: "Atlético de Madrid",
        away: "Real Betis Balompié",
        league: "Espagne. La Liga",
        market: "V1",
        group: "1x2",
        odd: 1.504,
        start: 1_796_587_200,
      },
    ]);
  });

  it("reports an unknown code with the bookmaker message", async () => {
    const { http } = fakeHttp({
      get: () => json({ Success: false, Error: "Code incorrect", ErrorCode: 100_849 }),
    });
    const res = await loadCoupon("626ZF", http);
    expect(res).toMatchObject({ success: false, events: [], error: "Code incorrect" });
  });

  it("refuses a malformed code without calling the bookmaker", async () => {
    const { http, calls } = fakeHttp({});
    const res = await loadCoupon("12", http);
    expect(res.success).toBe(false);
    expect(res.error).toContain("invalide");
    expect(calls).toHaveLength(0);
  });

  it("treats a coupon without events as not found", async () => {
    const { http } = fakeHttp({ get: () => json({ Success: true, Value: { Events: [] } }) });
    const res = await loadCoupon("626ZF", http);
    expect(res.error).toBe("Code introuvable chez WinWin.");
  });
});
