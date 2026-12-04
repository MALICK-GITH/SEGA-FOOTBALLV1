import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  STORED_PRICE_WARNING,
  createCode,
  encodeScore,
  feedUrl,
  getCouponBody,
  kindFor,
  priceLegs,
  saveCouponBody,
  validateLegs,
  verifyCode,
} from "@/lib/coldbet-coupon";
import type { Http, Leg } from "@/lib/coldbet-coupon";

interface Call {
  url: string;
  body: unknown;
}

interface Reply {
  Success?: boolean;
  Error?: string;
  Value?: unknown;
}

function json(data: Reply, status = 200): Response {
  return new Response(JSON.stringify(data), { status });
}

// Simulated bookmaker: answers by path, records every call; no real network.
interface Routes {
  feed?: () => Response;
  save?: Array<() => Response>;
  get?: () => Response;
}

interface Fake {
  http: Http;
  calls: Array<Call>;
}

function fakeHttp(routes: Routes): Fake {
  const calls: Array<Call> = [];
  let saves = 0;
  const http: Http = (url, init) => {
    const raw = z.string().safeParse(init.body);
    const body: unknown = raw.success ? JSON.parse(raw.data) : null;
    calls.push({ url, body });
    if (url.includes("Get1x2_VZip")) {
      return Promise.resolve(routes.feed?.() ?? json({ Value: [] }));
    }
    if (url.endsWith("/SaveCoupon")) {
      const answer = routes.save?.[saves];
      saves += 1;
      return Promise.resolve(answer?.() ?? json({ Success: false, Error: "no route" }));
    }
    return Promise.resolve(routes.get?.() ?? json({ Value: null }));
  };
  return { http, calls };
}

function changed(): Response {
  return json({ Success: false, Error: "Price changed" });
}

function timeoutHttp(): Promise<Response> {
  return Promise.reject(new Error("timeout"));
}

const virtualLeg: Leg = {
  gameId: 11,
  type: 1,
  param: 0,
  storedOdd: 2.5,
  sport: "virtual",
  live: true,
};
const footLeg: Leg = {
  gameId: 22,
  type: 9,
  param: 2.5,
  storedOdd: 1.8,
  sport: "football",
  live: false,
};

interface CouponReply {
  Success: boolean;
  Value: { Events: Array<object> };
}

function events(n: number): CouponReply {
  return { Success: true, Value: { Events: Array.from({ length: n }, () => ({})) } };
}

describe("feed URL", () => {
  it("has partner 421 and no gr=", () => {
    const url = new URL(feedUrl());
    expect(url.host).toBe("coldbet1f.com");
    expect(url.searchParams.get("partner")).toBe("421");
    expect(url.searchParams.has("gr")).toBe(false);
  });
});

describe("Kind", () => {
  it("is 1 for virtual, 3 for real football before kick-off, 1 for real football live", () => {
    expect(kindFor(virtualLeg)).toBe(1);
    expect(kindFor(footLeg)).toBe(3);
    expect(kindFor({ ...footLeg, live: true })).toBe(1);
  });
});

describe("request bodies", () => {
  it("SaveCoupon carries partner 421, the right Kind per leg and Type 2 for several legs", () => {
    const { events: evs } = priceLegs([virtualLeg, footLeg], new Map());
    const body = saveCouponBody(evs);
    expect(body).toMatchObject({ partner: 421, Type: 2, Summ: "0", Lng: "fr" });
    expect(evs.map((e) => e.Kind)).toEqual([1, 3]);
    expect(saveCouponBody(evs.slice(0, 1))).toMatchObject({ Type: 1 });
  });
  it("GetCoupon carries the code and partner 421", () => {
    expect(getCouponBody("ABC")).toEqual({ Guid: "ABC", Lng: "fr", partner: 421 });
  });
});

describe("markets", () => {
  it("refuses an unknown market before any network call", async () => {
    const { http, calls } = fakeHttp({});
    const res = await createCode([{ ...virtualLeg, type: 999 }], http);
    expect(res.success).toBe(false);
    expect(res.error).toContain("999");
    expect(calls).toHaveLength(0);
  });
  it("encodes exact score as home + away / 1000", () => {
    expect(encodeScore(2, 1)).toBeCloseTo(2.001);
    expect(validateLegs([{ ...virtualLeg, type: 731, param: encodeScore(1, 0) }])).toBeNull();
  });
});

describe("price strategy", () => {
  it("uses the live odd when the feed has it", () => {
    const priced = priceLegs([virtualLeg], new Map([["11:1:0.000", 2.7]]));
    expect(priced.source).toBe("live");
    expect(priced.events[0]?.Coef).toBe(2.7);
    expect(priced.warnings).toEqual([]);
  });
  it("falls back to the stored odd with a warning", async () => {
    const { http } = fakeHttp({
      save: [() => json({ Success: true, Value: "XYZ" })],
      get: () => json(events(1)),
    });
    const res = await createCode([virtualLeg], http);
    expect(res.price_source).toBe("stored");
    expect(res.warnings.join(" ")).toContain(STORED_PRICE_WARNING);
    expect(res).toMatchObject({ success: true, code: "XYZ", verified: true });
  });
  it("retries once with fresh odds on Price changed, never more", async () => {
    const { http, calls } = fakeHttp({ save: [changed, changed, changed] });
    const res = await createCode([virtualLeg], http);
    expect(res.success).toBe(false);
    expect(calls.filter((c) => c.url.endsWith("/SaveCoupon"))).toHaveLength(2);
  });
});

describe("errors", () => {
  it("returns the bookmaker message on Success=false and no code", async () => {
    const { http } = fakeHttp({
      save: [() => json({ Success: false, Error: "Événement terminé" })],
    });
    const res = await createCode([virtualLeg], http);
    expect(res).toMatchObject({ success: false, code: null, error: "Événement terminé" });
  });
  it("returns a gateway error when HTTP is not 200", async () => {
    const { http } = fakeHttp({ save: [() => json({}, 502)] });
    const res = await createCode([virtualLeg], http);
    expect(res.code).toBeNull();
    expect(res.error).toContain("502");
  });
  it("reports a missing code", async () => {
    const { http } = fakeHttp({ save: [() => json({ Success: true, Value: {} })] });
    const res = await createCode([virtualLeg], http);
    expect(res.error).toBe("Le bookmaker n'a renvoyé aucun code");
  });
});

describe("verification", () => {
  it("is invalid when fewer matches are found than expected", async () => {
    const { http } = fakeHttp({ get: () => json(events(1)) });
    expect(await verifyCode("ABC", 2, http)).toEqual({
      valid: false,
      verified: true,
      found: 1,
      expected: 2,
      reason: "Matchs expirés (1/2)",
    });
  });
  it("is never valid when the check fails", async () => {
    const { http } = fakeHttp({ get: () => json({}, 500) });
    const res = await verifyCode("ABC", 1, http);
    expect(res.valid).toBe(false);
    expect(res.verified).toBe(false);
  });
  it("is never valid on a timeout", async () => {
    const res = await verifyCode("ABC", 1, timeoutHttp);
    expect(res).toMatchObject({ valid: false, verified: false });
  });
});

describe("example", () => {
  it("creates a code for two legs", async () => {
    const { http, calls } = fakeHttp({
      feed: () => json({ Value: [{ I: 11, E: [{ T: 1, C: 2.6 }] }] }),
      save: [() => json({ Success: true, Value: { Guid: "MUKJA" } })],
      get: () => json(events(2)),
    });
    const res = await createCode(
      [virtualLeg, { ...virtualLeg, gameId: 12, type: 180, storedOdd: 1.9 }],
      http,
    );
    expect(res).toMatchObject({
      success: true,
      code: "MUKJA",
      host: "coldbet1f.com",
      verified: true,
      price_source: "stored",
    });
    const saved = calls.find((c) => c.url.endsWith("/SaveCoupon"));
    expect(saved?.body).toMatchObject({ partner: 421, Type: 2 });
  });
});
