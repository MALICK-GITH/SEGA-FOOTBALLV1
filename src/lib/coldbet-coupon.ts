import { z } from "zod";

import {
  ANDROID_UA,
  JSON_HEADERS,
  couponLegsError,
  couponReadBody,
  oddKey,
  paramFor,
  parseSaveReply,
  postJson,
  saveReplySchema,
  standardCouponBody,
  standardEvent,
} from "./bookmaker-kit";
import type {
  CouponReadBody,
  Http,
  Posted,
  StandardCouponBody,
  StandardEvent,
} from "./bookmaker-kit";

export type { Http };

// Coldbet coupon codes: isolated module, no secret. Network access goes through the injected `http`
// so tests never call the bookmaker.

export const COLDBET_BASE_URL = "https://coldbet1f.com";
export const COLDBET_HOST = "coldbet1f.com";
const PARTNER = 421;
const TIMEOUT_MS = 7000;
const HEADERS = {
  ...JSON_HEADERS,
  Accept: "application/json",
  "User-Agent": ANDROID_UA,
  "Accept-Language": "fr",
};

export const STORED_PRICE_WARNING =
  "cote du moment de la sélection, le bookmaker peut l'avoir ajustée";

export interface Leg {
  gameId: number;
  type: number;
  // 0 for markets without a line, the line for totals/handicaps, the encoded score for exact score.
  param: number;
  storedOdd: number;
  sport: "virtual" | "football";
  live: boolean;
}

export type CouponEvent = StandardEvent;
export type SaveCouponBody = StandardCouponBody;

export interface CreateResult {
  success: boolean;
  code: string | null;
  host: string;
  verified: boolean;
  price_source: "live" | "stored" | null;
  warnings: Array<string>;
  error: string | null;
}

export interface VerifyResult {
  valid: boolean;
  verified: boolean;
  found: number | null;
  expected: number;
  reason: string | null;
}

// Exact score is sent as home + away / 1000 (2:1 -> 2.001), as the bookmaker feeds encode it.
export function encodeScore(home: number, away: number): number {
  return home + away / 1000;
}

export function kindFor(leg: Leg): 1 | 3 {
  return leg.sport === "football" && !leg.live ? 3 : 1;
}

// Content check done before any network call.
export function validateLegs(legs: Array<Leg>): string | null {
  return couponLegsError(legs, {
    bookmaker: "Coldbet",
    odd: (leg) => leg.storedOdd,
    requireLine: false,
  });
}

export function feedUrl(): string {
  const q = new URLSearchParams({
    sports: "85",
    count: "50",
    lng: "fr",
    mode: "4",
    country: "96",
    partner: String(PARTNER),
    getEmpty: "true",
    virtualSports: "true",
    noFilterBlockEvent: "true",
  });
  return `${COLDBET_BASE_URL}/service-api/LiveFeed/Get1x2_VZip?${q.toString()}`;
}

const feedOddSchema = z.object({ T: z.number(), P: z.number().optional(), C: z.number() });
const feedGameSchema = z.object({
  I: z.number(),
  E: z.array(feedOddSchema).optional(),
  AE: z.array(z.object({ ME: z.array(feedOddSchema).optional() })).optional(),
});

// Live odds by game/type/param; an empty map when the feed cannot be read.
export async function loadLiveOdds(http: Http): Promise<Map<string, number>> {
  const odds = new Map<string, number>();
  try {
    const res = await http(feedUrl(), {
      method: "GET",
      headers: HEADERS,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status !== 200) {
      return odds;
    }
    const body = z.object({ Value: z.array(z.unknown()) }).safeParse(await res.json());
    if (!body.success) {
      return odds;
    }
    for (const raw of body.data.Value) {
      const game = feedGameSchema.safeParse(raw);
      if (!game.success) {
        continue;
      }
      const all = [...(game.data.E ?? []), ...(game.data.AE ?? []).flatMap((a) => a.ME ?? [])];
      for (const o of all) {
        odds.set(oddKey(game.data.I, o.T, o.P ?? 0), o.C);
      }
    }
  } catch {
    return odds;
  }
  return odds;
}

export interface Priced {
  events: Array<CouponEvent>;
  source: "live" | "stored";
  warnings: Array<string>;
}

export function priceLegs(legs: Array<Leg>, live: ReadonlyMap<string, number>): Priced {
  const warnings: Array<string> = [];
  const events = legs.map((leg, i): CouponEvent => {
    const param = paramFor(leg.type, leg.param);
    const liveOdd = live.get(oddKey(leg.gameId, leg.type, param));
    if (liveOdd === undefined) {
      warnings.push(`Pari ${String(i + 1)} : ${STORED_PRICE_WARNING}.`);
    }
    const odd = liveOdd ?? leg.storedOdd;
    return standardEvent(leg, kindFor(leg), odd);
  });
  return { events, source: warnings.length > 0 ? "stored" : "live", warnings };
}

export function saveCouponBody(events: Array<CouponEvent>): SaveCouponBody {
  return standardCouponBody(events, PARTNER);
}

export type GetCouponBody = CouponReadBody;

export function getCouponBody(code: string): GetCouponBody {
  return couponReadBody(code, PARTNER);
}

function post<T>(
  http: Http,
  path: string,
  body: SaveCouponBody | GetCouponBody,
  schema: z.ZodType<T>,
): Promise<Posted<T>> {
  return postJson(http, `${COLDBET_BASE_URL}/service-api/LiveBet/Open/${path}`, body, {
    bookmaker: "Coldbet",
    headers: () => HEADERS,
    schema,
    timeoutMs: TIMEOUT_MS,
  });
}

function isPriceChanged(message: string): boolean {
  return /price changed|cote.{0,20}(chang|modifi)/iu.test(message);
}

type SaveOutcome =
  | { kind: "code"; code: string }
  | { kind: "error"; error: string; priceChanged: boolean };

async function save(http: Http, events: Array<CouponEvent>): Promise<SaveOutcome> {
  const res = await post(http, "SaveCoupon", saveCouponBody(events), saveReplySchema);
  if (res.kind === "unreachable") {
    return { kind: "error", error: res.error, priceChanged: false };
  }
  const reply = parseSaveReply(res.value, "Coldbet");
  if (reply.kind === "refused") {
    return { kind: "error", error: reply.error, priceChanged: isPriceChanged(reply.error) };
  }
  return { kind: "code", code: reply.code };
}

const couponSchema = z.object({
  Success: z.boolean().optional(),
  Value: z.object({ Events: z.array(z.unknown()).nullish() }).nullish(),
});

export async function verifyCode(
  code: string,
  expected: number,
  http: Http,
): Promise<VerifyResult> {
  const res = await post(http, "GetCoupon", getCouponBody(code), couponSchema);
  if (res.kind === "unreachable") {
    return { valid: false, verified: false, found: null, expected, reason: res.error };
  }
  const found = res.value.Value?.Events?.length ?? 0;
  if (res.value.Success === false || found === 0) {
    return {
      valid: false,
      verified: true,
      found,
      expected,
      reason: "Code introuvable chez Coldbet.",
    };
  }
  if (found < expected) {
    return {
      valid: false,
      verified: true,
      found,
      expected,
      reason: `Matchs expirés (${String(found)}/${String(expected)})`,
    };
  }
  return { valid: true, verified: true, found, expected, reason: null };
}

export async function createCode(legs: Array<Leg>, http: Http): Promise<CreateResult> {
  const base = { host: COLDBET_HOST, code: null, verified: false, warnings: [] };
  const invalid = validateLegs(legs);
  if (invalid !== null) {
    return { ...base, success: false, price_source: null, error: invalid };
  }
  let priced = priceLegs(legs, await loadLiveOdds(http));
  let saved = await save(http, priced.events);
  if (saved.kind === "error" && saved.priceChanged) {
    // One retry with fresh odds, never more.
    priced = priceLegs(legs, await loadLiveOdds(http));
    saved = await save(http, priced.events);
  }
  if (saved.kind === "error") {
    return {
      ...base,
      success: false,
      price_source: priced.source,
      warnings: priced.warnings,
      error: saved.error,
    };
  }
  const check = await verifyCode(saved.code, legs.length, http);
  const warnings =
    check.valid || check.reason === null
      ? priced.warnings
      : [...priced.warnings, `Code non vérifié : ${check.reason}`];
  return {
    success: true,
    code: saved.code,
    host: COLDBET_HOST,
    verified: check.valid,
    price_source: priced.source,
    warnings,
    error: null,
  };
}
