import { z } from "zod";

// Official 1xBet share codes: isolated module, no secret. Network goes through the injected `http`
// and fresh odds through the injected `refresh`, so tests never call the bookmaker.

export const ONEXBET_HOSTS = ["https://1x-bet.com", "https://1xbet.mobi"];
const SAVE_PATH = "/service-api/LiveBet/Open/SaveCoupon";
const GET_PATH = "/service-api/LiveBet/Open/GetCoupon";
const PARTNER = 1;
const TIMEOUT_MS = 7000;
export const MAX_ATTEMPTS = 3;
const HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json, text/plain, */*",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
};

export type Http = (url: string, init: RequestInit) => Promise<Response>;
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

export interface OneXEvent {
  GameId: number;
  Kind: 1 | 3;
  Type: number;
  Coef: number;
  Price: number;
  Param: number;
  PlayerId: 0;
  Seconds: 0;
}

export interface OneXBody {
  Events: Array<OneXEvent>;
  Summ: "0";
  Lng: "fr";
  Vid: 0;
  Source: 0;
  Type: 1 | 2;
  CfView: 0;
  notWait: false;
  partner: number;
}

export interface OneXResult {
  success: boolean;
  code: string | null;
  host: string | null;
  attempts: number;
  // true when GetCoupon returned the same bets, false when it did not, null when it could not be read.
  verified: boolean | null;
  error: string | null;
}

const NO_LINE_TYPES = new Set([1, 2, 3, 4, 5, 6, 180, 181, 182, 183]);
const LINE_TYPES = new Set([7, 8, 9, 10, 11, 12, 13, 14]);
const EXACT_SCORE_TYPE = 731;
const LINE_REQUIRED_TYPES = new Set([9, 10]);

export function oddKey(gameId: number, type: number, param: number): string {
  return `${String(gameId)}:${String(type)}:${param.toFixed(3)}`;
}

// SEGA games are virtual and in play for 1xBet, whatever the feed says: they take Kind 1. Only a real
// match before kick-off is Kind 3. Checked on the live API: Kind 3 gives "événements terminés".
export function kindFor(leg: OneXLeg): 1 | 3 {
  return leg.virtual || leg.live ? 1 : 3;
}

export function validateLegs(legs: Array<OneXLeg>): string | null {
  if (legs.length === 0) {
    return "Le coupon est vide.";
  }
  const games = new Set<number>();
  for (const leg of legs) {
    const known =
      NO_LINE_TYPES.has(leg.type) || LINE_TYPES.has(leg.type) || leg.type === EXACT_SCORE_TYPE;
    if (!known) {
      return `Marché non pris en charge par 1xBet (type ${String(leg.type)}).`;
    }
    if (LINE_REQUIRED_TYPES.has(leg.type) && !(leg.param > 0)) {
      return `Seuil manquant pour le pari Plus/Moins du match ${String(leg.gameId)}.`;
    }
    if (!Number.isFinite(leg.odd) || leg.odd <= 1) {
      return `Cote invalide sur le match ${String(leg.gameId)}.`;
    }
    if (games.has(leg.gameId)) {
      return `Deux paris sur le même match (${String(leg.gameId)}).`;
    }
    games.add(leg.gameId);
  }
  return null;
}

export function buildBody(legs: Array<OneXLeg>, fresh: ReadonlyMap<string, number>): OneXBody {
  const events = legs.map((leg): OneXEvent => {
    const param = NO_LINE_TYPES.has(leg.type) ? 0 : leg.param;
    const odd = fresh.get(oddKey(leg.gameId, leg.type, param)) ?? leg.odd;
    return {
      GameId: leg.gameId,
      Kind: kindFor(leg),
      Type: leg.type,
      Coef: odd,
      Price: odd,
      Param: param,
      PlayerId: 0,
      Seconds: 0,
    };
  });
  return {
    Events: events,
    Summ: "0",
    Lng: "fr",
    Vid: 0,
    Source: 0,
    Type: events.length > 1 ? 2 : 1,
    CfView: 0,
    notWait: false,
    partner: PARTNER,
  };
}

const replySchema = z.object({
  Success: z.boolean(),
  Value: z.unknown().optional(),
  Error: z.string().nullish(),
});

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

export interface OneXVerifyBody {
  Guid: string;
  Lng: "fr";
  partner: number;
}

export function getCouponBody(code: string): OneXVerifyBody {
  return { Guid: code, Lng: "fr", partner: PARTNER };
}

function sameBet(event: z.infer<typeof couponEventSchema>, leg: OneXLeg): boolean {
  const param = NO_LINE_TYPES.has(leg.type) ? 0 : leg.param;
  return event.Type === leg.type && Math.abs((event.Param ?? 0) - param) < 0.001;
}

// Reads the code back and compares every event with the legs that were sent. null means the
// bookmaker did not answer, so the code is neither confirmed nor denied.
async function verifyOn(
  http: Http,
  host: string,
  code: string,
  legs: Array<OneXLeg>,
): Promise<boolean | null> {
  let json: unknown;
  try {
    const res = await http(`${host}${GET_PATH}`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify(getCouponBody(code)),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status !== 200) {
      return null;
    }
    json = await res.json();
  } catch {
    return null;
  }
  const parsed = couponSchema.safeParse(json);
  if (!parsed.success) {
    return null;
  }
  if (parsed.data.Success === false) {
    return false;
  }
  const events = parsed.data.Value?.Events;
  if (events === undefined || events.length === 0 || events.length !== legs.length) {
    return false;
  }
  const byGame = new Map(events.map((event) => [event.GameId, event]));
  for (const leg of legs) {
    const event = byGame.get(leg.gameId);
    if (event === undefined || !sameBet(event, leg)) {
      return false;
    }
    if (event.Expired === 1 || event.Block === true) {
      return false;
    }
  }
  return true;
}

function verify(
  http: Http,
  origin: string,
  code: string,
  legs: Array<OneXLeg>,
): Promise<boolean | null> {
  const ordered = [origin, ...ONEXBET_HOSTS.filter((host) => host !== origin)];
  return verifyFrom(http, ordered, code, legs, 0);
}

async function verifyFrom(
  http: Http,
  hosts: ReadonlyArray<string>,
  code: string,
  legs: Array<OneXLeg>,
  index: number,
): Promise<boolean | null> {
  const host = hosts[index];
  if (host === undefined) {
    return null;
  }
  const result = await verifyOn(http, host, code, legs);
  return result ?? verifyFrom(http, hosts, code, legs, index + 1);
}

type Sent =
  | { kind: "code"; code: string; host: string; origin: string }
  | { kind: "refused"; error: string }
  | { kind: "network"; error: string };

async function sendTo(http: Http, host: string, body: OneXBody): Promise<Sent | null> {
  let json: unknown;
  try {
    const res = await http(`${host}${SAVE_PATH}`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status !== 200) {
      return null;
    }
    json = await res.json();
  } catch {
    return null;
  }
  const reply = replySchema.safeParse(json);
  if (!reply.success) {
    return null;
  }
  const code = z.string().min(1).safeParse(reply.data.Value);
  if (reply.data.Success && code.success) {
    return {
      kind: "code",
      code: code.data,
      host: host.replace("https://", ""),
      origin: host,
    };
  }
  const message = reply.data.Error ?? "";
  return { kind: "refused", error: message === "" ? "1xBet a refusé le coupon." : message };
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
