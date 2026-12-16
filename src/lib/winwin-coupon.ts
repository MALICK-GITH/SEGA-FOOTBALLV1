import { z } from "zod";

import {
  DESKTOP_UA,
  JSON_HEADERS,
  couponLegsError,
  couponReadBody,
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
import type {
  CouponReadBody,
  EngineEvent,
  Http,
  Posted,
} from "./bookmaker-kit";

export { normalizeCode };
export type { Http };

// WinWin coupon codes: isolated module, no secret. Network access goes through the injected `http`
// so tests never call the bookmaker. WinWin runs the 1xBet engine on a mirror domain, so the paths
// and the market types are the ones the 1xBet module already uses.

export const WINWIN_HOSTS = ["https://winwin-27480.pro"];
export const WINWIN_PARTNER = 304;
// The stake the coupon panel shows; it is stored with the code and no money is staked here.
export const WINWIN_STAKE = 500;
const SAVE_PATH = "/service-api/LiveBet/Open/SaveCoupon";
const GET_PATH = "/service-api/LiveBet/Open/GetCoupon";
const TIMEOUT_MS = 7000;
const CODE_PATTERN = /^[A-Z0-9]{4,8}$/u;
const HEADERS = {
  ...JSON_HEADERS,
  "Accept-Language": "fr",
  "User-Agent": DESKTOP_UA,
};

export interface WinWinLeg {
  gameId: number;
  type: number;
  param: number;
  odd: number;
  live: boolean;
  virtual: boolean;
}

export type WinWinEvent = EngineEvent;

export interface WinWinBody {
  notWait: true;
  CheckCf: 1;
  partner: number;
  AntiExpressCoef: 1;
  Summ: number;
  Events: Array<WinWinEvent>;
  Vid: 0;
}

export type GetCouponBody = CouponReadBody;

export interface SaveResult {
  success: boolean;
  code: string | null;
  host: string | null;
  // true when GetCoupon returned the same bets, false when it did not, null when it could not be read.
  verified: boolean | null;
  error: string | null;
}

export interface LoadedEvent {
  gameId: number;
  home: string;
  away: string;
  league: string;
  market: string;
  group: string;
  odd: number;
  start: number | null;
}

export interface LoadResult {
  success: boolean;
  code: string;
  summ: number | null;
  events: Array<LoadedEvent>;
  error: string | null;
}

// SEGA games are virtual and in play for WinWin, whatever the feed says: they take Kind 1. Only a real
// match before kick-off is Kind 3. Checked on the live API: Kind 3 gives "événements terminés".
export function kindFor(leg: WinWinLeg): 1 | 3 {
  return legKind(leg);
}

export function validateLegs(legs: ReadonlyArray<WinWinLeg>): string | null {
  return couponLegsError(legs, {
    bookmaker: "WinWin",
    odd: (leg) => leg.odd,
    requireLine: true,
  });
}

export function buildBody(legs: ReadonlyArray<WinWinLeg>): WinWinBody {
  const events = legs.map((leg): WinWinEvent => engineEvent(leg, kindFor(leg), leg.odd));
  return {
    notWait: true,
    CheckCf: 1,
    partner: WINWIN_PARTNER,
    AntiExpressCoef: 1,
    Summ: WINWIN_STAKE,
    Events: events,
    Vid: 0,
  };
}

export function getCouponBody(code: string): GetCouponBody {
  return couponReadBody(normalizeCode(code), WINWIN_PARTNER);
}

function post<T>(
  http: Http,
  host: string,
  path: string,
  body: WinWinBody | GetCouponBody,
  schema: z.ZodType<T>,
): Promise<Posted<T>> {
  return postJson(http, `${host}${path}`, body, {
    bookmaker: "WinWin",
    headers: () => HEADERS,
    schema,
    timeoutMs: TIMEOUT_MS,
  });
}

const loadedSchema = z.object({
  GameId: z.number(),
  Opp1: z.string().nullish(),
  Opp2: z.string().nullish(),
  Liga: z.string().nullish(),
  MarketName: z.string().nullish(),
  GroupName: z.string().nullish(),
  Coef: z.number(),
  Start: z.number().nullish(),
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
      Summ: z.number().nullish(),
      Events: z.array(loadedSchema).nullish(),
    })
    .nullish(),
  Error: z.string().nullish(),
  ErrorCode: z.number().nullish(),
});

async function saveOn(http: Http, host: string, body: WinWinBody): Promise<SaveResult | null> {
  const posted = await post(http, host, SAVE_PATH, body, saveReplySchema);
  if (posted.kind === "unreachable") {
    return null;
  }
  const short = host.replace("https://", "");
  const reply = parseSaveReply(posted.value, "WinWin");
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
  body: WinWinBody,
): Promise<SaveResult> {
  const saved = await firstReachable(hosts, (host) => saveOn(http, host, body));
  return (
    saved ?? {
      success: false,
      code: null,
      host: null,
      verified: null,
      error: "WinWin est injoignable pour le moment. Réessayez.",
    }
  );
}

// The mirror domain changes often: WINWIN_HOSTS carries the current one and the caller may pass another.
export async function saveCoupon(
  legs: ReadonlyArray<WinWinLeg>,
  http: Http,
  hosts: ReadonlyArray<string> = WINWIN_HOSTS,
): Promise<SaveResult> {
  const invalid = validateLegs(legs);
  if (invalid !== null) {
    return { success: false, code: null, host: null, verified: null, error: invalid };
  }
  const saved = await saveFrom(hosts, http, buildBody(legs));
  if (!saved.success || saved.code === null) {
    return saved;
  }
  const verified = await verify(legs, saved.code, http, saved.host, hosts);
  return { ...saved, verified };
}

function toLoadedEvent(event: z.infer<typeof loadedSchema>): LoadedEvent {
  return {
    gameId: event.GameId,
    home: event.Opp1 ?? "",
    away: event.Opp2 ?? "",
    league: event.Liga ?? "",
    market: event.MarketName ?? "",
    group: event.GroupName ?? "",
    odd: event.Coef,
    start: event.Start ?? null,
  };
}

function loadError(code: string, message: string): LoadResult {
  return { success: false, code, summ: null, events: [], error: message };
}

// Reads the code back and compares every event with the legs that were sent. null means the
// bookmaker did not answer, so the code is neither confirmed nor denied.
async function verifyOn(
  http: Http,
  host: string,
  code: string,
  legs: ReadonlyArray<WinWinLeg>,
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
  legs: ReadonlyArray<WinWinLeg>,
  code: string,
  http: Http,
  savedHost: string | null,
  hosts: ReadonlyArray<string>,
): Promise<boolean | null> {
  return firstReachable(hostOrder(savedHost, hosts), (host) =>
    verifyOn(http, host, code, legs),
  );
}

// Loads a shared coupon by its code, without an account: the bookmaker answers with its events.
// An unreachable host falls through to the next mirror; a refusal from the bookmaker is the answer.
export async function loadCoupon(
  input: string,
  http: Http,
  hosts: ReadonlyArray<string> = WINWIN_HOSTS,
): Promise<LoadResult> {
  const code = normalizeCode(input);
  if (!CODE_PATTERN.test(code)) {
    return loadError(code, "Code coupon invalide (5 caractères attendus).");
  }
  const answered = await firstReachable(hosts, async (host) => {
    const posted = await post(http, host, GET_PATH, getCouponBody(code), couponSchema);
    if (posted.kind === "unreachable") {
      return null;
    }
    const events = posted.value.Value?.Events ?? [];
    if (posted.value.Success === false || events.length === 0) {
      const message = posted.value.Error ?? "";
      return loadError(code, message === "" ? "Code introuvable chez WinWin." : message);
    }
    return {
      success: true,
      code,
      summ: posted.value.Value?.Summ ?? null,
      events: events.map((event) => toLoadedEvent(event)),
      error: null,
    };
  });
  return answered ?? loadError(code, "WinWin est injoignable pour le moment. Réessayez.");
}
