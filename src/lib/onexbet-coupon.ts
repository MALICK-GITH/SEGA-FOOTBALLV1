import { z } from "zod";

import {
  DESKTOP_UA,
  JSON_HEADERS,
  couponLegsError,
  couponReadBody,
  firstReachable,
  hostOrder,
  kindFor as legKind,
  oddKey,
  paramFor,
  parseSaveReply,
  postJson,
  saveReplySchema,
  standardCouponBody,
  standardEvent,
  storedEventsMatch,
} from "./bookmaker-kit";
import type {
  CouponReadBody,
  Http,
  StandardCouponBody,
  StandardEvent,
} from "./bookmaker-kit";

export { oddKey };
export type { Http };

// Official 1xBet share codes: isolated module, no secret. Network goes through the injected `http`
// and fresh odds through the injected `refresh`, so tests never call the bookmaker.

export const ONEXBET_HOSTS = ["https://1x-bet.com", "https://1xbet.mobi"];
const SAVE_PATH = "/service-api/LiveBet/Open/SaveCoupon";
const GET_PATH = "/service-api/LiveBet/Open/GetCoupon";
const PARTNER = 1;
const TIMEOUT_MS = 7000;
export const MAX_ATTEMPTS = 3;
const HEADERS = { ...JSON_HEADERS, "User-Agent": DESKTOP_UA };

// Current odds keyed by oddKey(); an empty map when they cannot be read.
export type Refresh = () => Promise<ReadonlyMap<string, number>>;

export interface OneXLeg {
  gameId: number;
  type: number;
  param: number;
  odd: number;
  live: boolean;
  virtual: boolean;
}

export type OneXEvent = StandardEvent;
export type OneXBody = StandardCouponBody;

export interface OneXResult {
  success: boolean;
  code: string | null;
  host: string | null;
  attempts: number;
  // true when GetCoupon returned the same bets, false when it did not, null when it could not be read.
  verified: boolean | null;
  error: string | null;
}

// SEGA games are virtual and in play for 1xBet, whatever the feed says: they take Kind 1. Only a real
// match before kick-off is Kind 3. Checked on the live API: Kind 3 gives "événements terminés".
export function kindFor(leg: OneXLeg): 1 | 3 {
  return legKind(leg);
}

export function validateLegs(legs: ReadonlyArray<OneXLeg>): string | null {
  return couponLegsError(legs, {
    bookmaker: "1xBet",
    odd: (leg) => leg.odd,
    requireLine: true,
  });
}

export function buildBody(legs: Array<OneXLeg>, fresh: ReadonlyMap<string, number>): OneXBody {
  const events = legs.map((leg): OneXEvent => {
    const param = paramFor(leg.type, leg.param);
    const odd = fresh.get(oddKey(leg.gameId, leg.type, param)) ?? leg.odd;
    return standardEvent(leg, kindFor(leg), odd);
  });
  return standardCouponBody(events, PARTNER);
}

const couponEventSchema = z.object({
  GameId: z.number(),
  Type: z.number(),
  Param: z.number().nullish(),
  Expired: z.number().nullish(),
  Block: z.boolean().nullish(),
});

const couponSchema = z.object({
  Success: z.boolean().optional(),
  Value: z
    .object({
      Events: z.array(couponEventSchema).nullish(),
    })
    .nullish(),
  Error: z.string().nullish(),
});

export type OneXVerifyBody = CouponReadBody;

export function getCouponBody(code: string): OneXVerifyBody {
  return couponReadBody(code, PARTNER);
}

// Reads the code back and compares every event with the legs that were sent. null means the
// bookmaker did not answer, so the code is neither confirmed nor denied.
async function verifyOn(
  http: Http,
  host: string,
  code: string,
  legs: Array<OneXLeg>,
): Promise<boolean | null> {
  const posted = await postJson(http, `${host}${GET_PATH}`, getCouponBody(code), {
    bookmaker: "1xBet",
    headers: () => HEADERS,
    schema: couponSchema,
    timeoutMs: TIMEOUT_MS,
  });
  if (posted.kind === "unreachable") {
    return null;
  }
  if (posted.value.Success === false) {
    return false;
  }
  return storedEventsMatch(posted.value.Value?.Events ?? [], legs);
}

function verify(
  http: Http,
  origin: string,
  code: string,
  legs: Array<OneXLeg>,
): Promise<boolean | null> {
  return firstReachable(hostOrder(origin, ONEXBET_HOSTS), (host) =>
    verifyOn(http, host, code, legs),
  );
}

type Sent =
  | { kind: "code"; code: string; host: string; origin: string }
  | { kind: "refused"; error: string }
  | { kind: "network"; error: string };

async function sendTo(http: Http, host: string, body: OneXBody): Promise<Sent | null> {
  const posted = await postJson(http, `${host}${SAVE_PATH}`, body, {
    bookmaker: "1xBet",
    headers: () => HEADERS,
    schema: saveReplySchema,
    timeoutMs: TIMEOUT_MS,
  });
  if (posted.kind === "unreachable") {
    return null;
  }
  const reply = parseSaveReply(posted.value, "1xBet");
  if (reply.kind === "refused") {
    return { kind: "refused", error: reply.error };
  }
  return {
    kind: "code",
    code: reply.code,
    host: host.replace("https://", ""),
    origin: host,
  };
}

// Tries each host in order (sequential on purpose); moves on only when a host is unreachable.
async function send(http: Http, body: OneXBody, index = 0): Promise<Sent> {
  const host = ONEXBET_HOSTS[index];
  if (host === undefined) {
    return { kind: "network", error: "1xBet est injoignable pour le moment. Réessayez." };
  }
  const sent = await sendTo(http, host, body);
  return sent ?? send(http, body, index + 1);
}

async function attemptFrom(
  legs: Array<OneXLeg>,
  http: Http,
  refresh: Refresh,
  attempt: number,
): Promise<OneXResult> {
  const fresh: ReadonlyMap<string, number> = attempt > 1 ? await refresh() : new Map();
  const sent = await send(http, buildBody(legs, fresh));
  if (sent.kind === "code") {
    const verified = await verify(http, sent.origin, sent.code, legs);
    return {
      success: true,
      code: sent.code,
      host: sent.host,
      attempts: attempt,
      verified,
      error: null,
    };
  }
  if (attempt >= MAX_ATTEMPTS) {
    return {
      success: false,
      code: null,
      host: null,
      attempts: attempt,
      verified: null,
      error: sent.error,
    };
  }
  return attemptFrom(legs, http, refresh, attempt + 1);
}

// Up to MAX_ATTEMPTS sends; before each retry the odds are refreshed (fast-moving virtual odds).
export function save1xBetCoupon(
  legs: Array<OneXLeg>,
  http: Http,
  refresh: Refresh,
): Promise<OneXResult> {
  const invalid = validateLegs(legs);
  if (invalid !== null) {
    return Promise.resolve({
      success: false,
      code: null,
      host: null,
      attempts: 0,
      verified: null,
      error: invalid,
    });
  }
  return attemptFrom(legs, http, refresh, 1);
}
