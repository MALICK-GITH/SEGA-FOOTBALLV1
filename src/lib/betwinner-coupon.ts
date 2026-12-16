import { z } from "zod";

import {
  DESKTOP_UA,
  JSON_HEADERS,
  couponLegsError,
  engineEvent,
  firstReachable,
  hostOrder,
  kindFor as legKind,
  normalizeCode,
  parseSaveReply,
  postJson,
  saveReplySchema,
  storedEventsMatch,
} from "./bookmaker-kit";
import type { EngineEvent, Http, Posted } from "./bookmaker-kit";

export { normalizeCode };
export type { Http };

// Betwinner coupon codes: isolated module, no secret. Network access goes through the injected
// `http` so tests never call the bookmaker. Betwinner runs the 1xBet engine, so the event fields and
// the GetCoupon answer are the ones the 1xBet and WinWin modules already read; only the saved body
// and the site constants differ.

export const BETWINNER_HOSTS = ["https://betwinner.ci"];
// partner, Group, Country and Currency come from the site configuration of betwinner.ci.
export const BETWINNER_PARTNER = 152;
export const BETWINNER_GROUP = 2625;
export const BETWINNER_COUNTRY = 96;
export const BETWINNER_CURRENCY = 27;
const SAVE_PATH = "/service-api/LiveBet/Open/SaveCoupon";
const GET_PATH = "/service-api/LiveBet/Open/GetCoupon";
const TIMEOUT_MS = 7000;

export interface BetwinnerLeg {
  gameId: number;
  type: number;
  param: number;
  odd: number;
  live: boolean;
  virtual: boolean;
}

export type BetwinnerEvent = EngineEvent;

export interface BetwinnerBody {
  Events: Array<BetwinnerEvent>;
  Vid: 0;
  partner: number;
  Lng: "fr";
  CfView: 0;
  CalcSystemsMin: false;
  Group: number;
  Country: number;
  Currency: number;
  SaleBetId: 0;
  IsPowerBet: false;
  WithLobby: false;
}

// partner is mandatory on the read: without it Betwinner answers ErrorCode 1, "Неверный код".
export interface GetCouponBody {
  Guid: string;
  partner: number;
}

export interface SaveResult {
  success: boolean;
  code: string | null;
  host: string | null;
  // true when GetCoupon returned the same bets, false when it did not, null when it could not be read.
  verified: boolean | null;
  error: string | null;
}

// SEGA games are virtual and in play for Betwinner, whatever the feed says: they take Kind 1. Only a
// real match before kick-off is Kind 3. Checked on the live APIs: Kind 3 gives "événements terminés".
export function kindFor(leg: BetwinnerLeg): 1 | 3 {
  return legKind(leg);
}

export function validateLegs(legs: ReadonlyArray<BetwinnerLeg>): string | null {
  return couponLegsError(legs, {
    bookmaker: "Betwinner",
    odd: (leg) => leg.odd,
    requireLine: true,
  });
}

export function buildBody(legs: ReadonlyArray<BetwinnerLeg>): BetwinnerBody {
  const events = legs.map((leg): BetwinnerEvent => engineEvent(leg, kindFor(leg), leg.odd));
  return {
    Events: events,
    Vid: 0,
    partner: BETWINNER_PARTNER,
    Lng: "fr",
    CfView: 0,
    CalcSystemsMin: false,
    Group: BETWINNER_GROUP,
    Country: BETWINNER_COUNTRY,
    Currency: BETWINNER_CURRENCY,
    SaleBetId: 0,
    IsPowerBet: false,
    WithLobby: false,
  };
}

export function getCouponBody(code: string): GetCouponBody {
  return { Guid: normalizeCode(code), partner: BETWINNER_PARTNER };
}

function headersFor(host: string) {
  return {
    ...JSON_HEADERS,
    "Accept-Language": "fr",
    // The site's own request marks itself as the betting app; the endpoints answer without a signed
    // header but reject a body that does not look like the site's.
    "is-srv": "false",
    "x-app-n": "__BETTING_APP__",
    "x-svc-source": "__BETTING_APP__",
    "x-requested-with": "XMLHttpRequest",
    Origin: host,
    Referer: `${host}/fr`,
    "User-Agent": DESKTOP_UA,
  } satisfies Record<string, string>;
}

// An unreachable host (network, HTTP error, unreadable body) is worth trying on the next mirror;
// a business refusal is parsed from the JSON and answers for every mirror.
function post<T>(
  http: Http,
  host: string,
  path: string,
  body: BetwinnerBody | GetCouponBody,
  schema: z.ZodType<T>,
): Promise<Posted<T>> {
  return postJson(http, `${host}${path}`, body, {
    bookmaker: "Betwinner",
    headers: () => headersFor(host),
    schema,
    timeoutMs: TIMEOUT_MS,
  });
}

const loadedSchema = z.object({
  GameId: z.number(),
  // Read back from GetCoupon so a saved code can be checked against the legs that were sent.
  Type: z.number().nullish(),
  Param: z.number().nullish(),
  Expired: z.number().nullish(),
  Block: z.boolean().nullish(),
});

const couponSchema = z.object({
  Success: z.boolean().optional(),
  Value: z
    .object({
      Events: z.array(loadedSchema).nullish(),
    })
    .nullish(),
  Error: z.string().nullish(),
  ErrorCode: z.number().nullish(),
});

async function saveOn(http: Http, host: string, body: BetwinnerBody): Promise<SaveResult | null> {
  const posted = await post(http, host, SAVE_PATH, body, saveReplySchema);
  if (posted.kind === "unreachable") {
    return null;
  }
  const short = host.replace("https://", "");
  const reply = parseSaveReply(posted.value, "Betwinner");
  if (reply.kind === "refused") {
    return {
      success: false,
      code: null,
      host: short,
      verified: null,
      error: reply.error,
    };
  }
  return { success: true, code: reply.code, host: short, verified: null, error: null };
}

// Tries each host in order (sequential on purpose); moves on only when a host is unreachable,
// because a refusal is the bookmaker's answer and the next mirror would repeat it.
async function saveFrom(
  hosts: ReadonlyArray<string>,
  http: Http,
  body: BetwinnerBody,
): Promise<SaveResult> {
  const saved = await firstReachable(hosts, (host) => saveOn(http, host, body));
  return (
    saved ?? {
      success: false,
      code: null,
      host: null,
      verified: null,
      error: "Betwinner est injoignable pour le moment. Réessayez.",
    }
  );
}

// The mirror domain changes: BETWINNER_HOSTS carries the current one and the caller may pass another.
export async function saveCoupon(
  legs: ReadonlyArray<BetwinnerLeg>,
  http: Http,
  hosts: ReadonlyArray<string> = BETWINNER_HOSTS,
): Promise<SaveResult> {
  const invalid = validateLegs(legs);
  if (invalid !== null) {
    return { success: false, code: null, host: null, verified: null, error: invalid };
  }
  const saved = await saveFrom(hosts, http, buildBody(legs));
  if (!saved.success || saved.code === null) {
    return saved;
  }
  const verified = await verify(http, saved.code, legs, hosts, saved.host);
  return { ...saved, verified };
}

// Reads the code back and compares every event with the legs that were sent. null means the
// bookmaker did not answer, so the code is neither confirmed nor denied. The coefficient is not
// compared: Betwinner rewrites a live odd on load.
async function verifyOn(
  http: Http,
  host: string,
  code: string,
  legs: ReadonlyArray<BetwinnerLeg>,
): Promise<boolean | null> {
  const posted = await post(http, host, GET_PATH, getCouponBody(code), couponSchema);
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
  code: string,
  legs: ReadonlyArray<BetwinnerLeg>,
  hosts: ReadonlyArray<string>,
  savedHost: string | null,
): Promise<boolean | null> {
  return firstReachable(hostOrder(savedHost, hosts), (host) =>
    verifyOn(http, host, code, legs),
  );
}
