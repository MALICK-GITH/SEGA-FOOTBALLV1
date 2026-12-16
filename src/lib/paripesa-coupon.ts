import { z } from "zod";

import {
  ANDROID_UA,
  JSON_HEADERS,
  couponLegsError,
  couponReadBody,
  firstReachable,
  kindFor as legKind,
  normalizeCode,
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

// Paripesa coupon codes: isolated module, no secret. Network access goes through the injected `http`
// so tests never call the bookmaker. Paripesa runs the 1xBet engine too, with partner 188; the mirror
// answers with 301/302 to another host, and the POST has to survive the hop.

export const PARIPESA_HOSTS = ["https://paripesa.ci", "https://paripesa.com"];
export const PARIPESA_PARTNER = 188;
const SAVE_PATH = "/service-api/LiveBet/Open/SaveCoupon";
const GET_PATH = "/service-api/LiveBet/Open/GetCoupon";
const TIMEOUT_MS = 7000;
export const MAX_HOPS = 4;
const HEADERS = {
  ...JSON_HEADERS,
  "Accept-Language": "fr,fr-FR;q=0.9,en;q=0.8",
  "User-Agent": ANDROID_UA,
};

export interface PariLeg {
  gameId: number;
  type: number;
  param: number;
  odd: number;
  live: boolean;
  virtual: boolean;
}

export type PariEvent = StandardEvent;
export type PariBody = StandardCouponBody;

export type GetCouponBody = CouponReadBody;

export interface SaveResult {
  success: boolean;
  code: string | null;
  host: string | null;
  verified: boolean;
  found: number | null;
  expected: number;
  error: string | null;
}

export interface CheckResult {
  valid: boolean;
  verified: boolean;
  found: number | null;
  expected: number;
  reason: string | null;
}

// Virtual SEGA games are in play for Paripesa, whatever the feed says: Kind 1. A real match before
// kick-off is Kind 3.
export function kindFor(leg: PariLeg): 1 | 3 {
  return legKind(leg);
}

export function validateLegs(legs: ReadonlyArray<PariLeg>): string | null {
  return couponLegsError(legs, {
    bookmaker: "Paripesa",
    odd: (leg) => leg.odd,
    requireLine: true,
  });
}

export function buildBody(legs: ReadonlyArray<PariLeg>): PariBody {
  const events = legs.map((leg): PariEvent => standardEvent(leg, kindFor(leg), leg.odd));
  return standardCouponBody(events, PARIPESA_PARTNER);
}

export function getCouponBody(code: string): GetCouponBody {
  return couponReadBody(normalizeCode(code), PARIPESA_PARTNER);
}

// Redirects are followed by hand in postJson: fetch turns a 301/302 POST into a GET, and Paripesa
// only answers the POST. The body and the method are kept on every hop.
function post<T>(
  http: Http,
  host: string,
  path: string,
  body: PariBody | GetCouponBody,
  schema: z.ZodType<T>,
): Promise<Posted<T>> {
  return postJson(http, `${host}${path}`, body, {
    bookmaker: "Paripesa",
    headers: () => HEADERS,
    schema,
    timeoutMs: TIMEOUT_MS,
    maxHops: MAX_HOPS,
  });
}

const couponSchema = z.object({
  Success: z.boolean().optional(),
  Value: z.object({ Events: z.array(z.unknown()).nullish() }).nullish(),
});

async function saveOn(http: Http, host: string, body: PariBody): Promise<SaveResult | null> {
  const posted = await post(http, host, SAVE_PATH, body, saveReplySchema);
  if (posted.kind === "unreachable") {
    return null;
  }
  const short = host.replace("https://", "");
  const reply = parseSaveReply(posted.value, "Paripesa");
  if (reply.kind === "refused") {
    return {
      success: false,
      code: null,
      host: short,
      verified: false,
      found: null,
      expected: body.Events.length,
      error: reply.error,
    };
  }
  return {
    success: true,
    code: reply.code,
    host: short,
    verified: false,
    found: null,
    expected: body.Events.length,
    error: null,
  };
}

async function saveFrom(
  hosts: ReadonlyArray<string>,
  http: Http,
  body: PariBody,
): Promise<SaveResult> {
  const saved = await firstReachable(hosts, (host) => saveOn(http, host, body));
  return (
    saved ?? {
      success: false,
      code: null,
      host: null,
      verified: false,
      found: null,
      expected: body.Events.length,
      error: "Paripesa est injoignable pour le moment. Réessayez.",
    }
  );
}

async function checkOn(
  http: Http,
  host: string,
  code: string,
  expected: number,
): Promise<CheckResult | null> {
  const posted = await post(http, host, GET_PATH, getCouponBody(code), couponSchema);
  if (posted.kind === "unreachable") {
    return null;
  }
  const found = posted.value.Value?.Events?.length ?? 0;
  if (posted.value.Success === false || found === 0) {
    return {
      valid: false,
      verified: true,
      found,
      expected,
      reason: "Code introuvable chez Paripesa.",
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

// Reads the code back: the bookmaker answers with the events it kept.
export async function verifyCode(
  code: string,
  expected: number,
  http: Http,
  hosts: ReadonlyArray<string> = PARIPESA_HOSTS,
): Promise<CheckResult> {
  const answer = await firstReachable(hosts, (host) => checkOn(http, host, code, expected));
  return (
    answer ?? {
      valid: false,
      verified: false,
      found: null,
      expected,
      reason: "Passerelle Paripesa injoignable.",
    }
  );
}

// Creates a code and reads it back, so a code the bookmaker did not keep is never shown as good.
export async function saveParipesaCoupon(
  legs: ReadonlyArray<PariLeg>,
  http: Http,
  hosts: ReadonlyArray<string> = PARIPESA_HOSTS,
): Promise<SaveResult> {
  const invalid = validateLegs(legs);
  const expected = legs.length;
  if (invalid !== null) {
    return {
      success: false,
      code: null,
      host: null,
      verified: false,
      found: null,
      expected,
      error: invalid,
    };
  }
  const saved = await saveFrom(hosts, http, buildBody(legs));
  if (!saved.success || saved.code === null) {
    return saved;
  }
  const check = await verifyCode(saved.code, expected, http, hosts);
  return {
    ...saved,
    verified: check.valid,
    found: check.found,
    error: check.reason === null ? null : `Code non vérifié : ${check.reason}`,
  };
}
