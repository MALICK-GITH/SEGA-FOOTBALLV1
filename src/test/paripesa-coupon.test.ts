import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  MAX_HOPS,
  PARIPESA_PARTNER,
  buildBody,
  getCouponBody,
  saveParipesaCoupon,
  validateLegs,
  verifyCode,
} from "@/lib/paripesa-coupon";
import type { Http, PariLeg } from "@/lib/paripesa-coupon";

const win: PariLeg = {
  gameId: 773_612_678,
  type: 1,
  param: 0,
  odd: 1.85,
  live: false,
  virtual: true,
};
const over: PariLeg = {
  gameId: 773_612_679,
  type: 9,
  param: 2.5,
  odd: 1.8,
  live: false,
  virtual: false,
};

interface Call {
  url: string;
  method: string;
  body: unknown;
}

interface Answer {
  response?: Response;
  down?: true;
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

function answer(data: Reply): Answer {
  return { response: json(data) };
}

function redirect(location: string): Answer {
  return { response: new Response("", { status: 302, headers: { location } }) };
}

const down: Answer = { down: true };

function fakeHttp(answers: Array<Answer>) {
  const calls: Array<Call> = [];
  let i = 0;
  const http: Http = (url, init) => {
    const raw = z.string().safeParse(init.body);
    calls.push({
      url,
      method: String(init.method),
      body: raw.success ? JSON.parse(raw.data) : null,
    });
    const next = answers[i] ?? answers.at(-1);
    i += 1;
    if (next === undefined) {
      return Promise.reject(new Error("no answer"));
    }
    if (next.down === true) {
      return Promise.reject(new Error("down"));
    }
    return Promise.resolve(next.response ?? new Response("", { status: 500 }));
  };
  return { http, calls };
}

const saved = { Value: "5JYVJ", Id: 0, Success: true, Error: "", ErrorCode: 0 };

function events(n: number) {
  return { Success: true, Value: { Events: Array.from({ length: n }, () => ({})) } };
}

const sentSchema = z.object({
  partner: z.number(),
  Summ: z.string(),
  Type: z.number(),
  notWait: z.boolean(),
  Events: z.array(z.object({ Kind: z.number(), Price: z.number(), Param: z.number() })),
});

describe("Paripesa coupon", () => {
  it("sends partner 188, Summ '0' and the 1xBet engine fields", () => {
    const body = buildBody([win]);
    expect(body).toMatchObject({ partner: PARIPESA_PARTNER, Summ: "0", Type: 1, Vid: 0 });
    expect(body.Events[0]).toMatchObject({
      Kind: 1,
      Coef: 1.85,
      Price: 1.85,
      Param: 0,
      PlayerId: 0,
    });
  });

  it("marks several legs as Type 2 and keeps a total line", () => {
    const body = buildBody([win, over]);
    expect(body.Type).toBe(2);
    expect(body.Events[1]).toMatchObject({ Kind: 3, Param: 2.5 });
  });

  it("keeps an encoded exact score", () => {
    expect(buildBody([{ ...win, type: 731, param: 2.001 }]).Events[0]?.Param).toBe(2.001);
  });

  it("checks the legs before any network call", () => {
    expect(validateLegs([])).toBe("Le coupon est vide.");
    expect(validateLegs([{ ...win, type: 999 }])).toContain("999");
    expect(validateLegs([{ ...over, param: 0 }])).toContain("Seuil");
    expect(validateLegs([win, { ...win }])).toContain("Deux paris");
    expect(validateLegs([win, over])).toBeNull();
  });

  it("does not call the bookmaker with an invalid coupon", async () => {
    const { http, calls } = fakeHttp([]);
    const res = await saveParipesaCoupon([{ ...win, type: 999 }], http);
    expect(res.success).toBe(false);
    expect(calls).toHaveLength(0);
  });

  it("asks for the coupon with the code and partner 188", () => {
    expect(getCouponBody("5jyvj")).toEqual({ Guid: "5JYVJ", Lng: "fr", partner: 188 });
  });

  it("returns a verified code", async () => {
    const { http, calls } = fakeHttp([answer(saved), answer(events(1))]);
    const res = await saveParipesaCoupon([win], http);
    expect(res).toMatchObject({
      success: true,
      code: "5JYVJ",
      host: "paripesa.ci",
      verified: true,
    });
    expect(sentSchema.parse(calls[0]?.body)).toMatchObject({ partner: 188, Summ: "0", Type: 1 });
  });

  it("keeps the POST when the mirror answers 302", async () => {
    const target = "https://mirror.test/service-api/LiveBet/Open/SaveCoupon";
    const { http, calls } = fakeHttp([redirect(target), answer(saved), answer(events(1))]);
    const res = await saveParipesaCoupon([win], http);
    expect(res.success).toBe(true);
    expect(calls[1]).toMatchObject({ url: target, method: "POST" });
    expect(sentSchema.parse(calls[1]?.body)).toMatchObject({ partner: 188 });
  });

  it("gives up after MAX_HOPS redirects", async () => {
    const { http, calls } = fakeHttp([redirect("https://loop.test/next")]);
    const res = await saveParipesaCoupon([win], http);
    expect(res.success).toBe(false);
    expect(res.error).toContain("injoignable");
    expect(calls).toHaveLength((MAX_HOPS + 1) * 2);
  });

  it("falls back to paripesa.com when paripesa.ci is down", async () => {
    const { http, calls } = fakeHttp([down, answer(saved), down, answer(events(1))]);
    const res = await saveParipesaCoupon([win], http);
    expect(res.host).toBe("paripesa.com");
    expect(calls[0]?.url.startsWith("https://paripesa.ci")).toBe(true);
    expect(calls[1]?.url.startsWith("https://paripesa.com")).toBe(true);
  });

  it("returns the bookmaker message on a refusal", async () => {
    const { http, calls } = fakeHttp([answer({ Success: false, Error: "Cote changée" })]);
    const res = await saveParipesaCoupon([win], http);
    expect(res).toMatchObject({ success: false, code: null, error: "Cote changée" });
    expect(calls).toHaveLength(1);
  });

  it("flags a code the bookmaker did not keep in full", async () => {
    const { http } = fakeHttp([answer(saved), answer(events(1))]);
    const res = await saveParipesaCoupon([win, over], http);
    expect(res).toMatchObject({
      success: true,
      code: "5JYVJ",
      verified: false,
      found: 1,
      expected: 2,
    });
    expect(res.error).toContain("Matchs expirés (1/2)");
  });

  it("never reports a code as verified when the check fails", async () => {
    const { http } = fakeHttp([answer({ Success: false, Error: "Code incorrect" })]);
    const res = await verifyCode("5JYVJ", 1, http);
    expect(res).toMatchObject({ valid: false, verified: true, found: 0 });
    const { http: dead } = fakeHttp([down]);
    expect(await verifyCode("5JYVJ", 1, dead)).toMatchObject({ valid: false, verified: false });
  });
});
