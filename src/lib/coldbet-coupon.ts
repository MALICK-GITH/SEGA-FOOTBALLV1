import { z } from "zod";

// Coldbet coupon codes: isolated module, no secret. Network access goes through the injected `http`
// so tests never call the bookmaker.

export const COLDBET_BASE_URL = "https://coldbet1f.com";
export const COLDBET_HOST = "coldbet1f.com";
const PARTNER = 421;
const TIMEOUT_MS = 7000;
const HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json",
  "User-Agent":
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36",
  "Accept-Language": "fr",
};

export const STORED_PRICE_WARNING =
  "cote du moment de la sélection, le bookmaker peut l'avoir ajustée";

export type Http = (url: string, init: RequestInit) => Promise<Response>;

export interface Leg {
  gameId: number;
  type: number;
  // 0 for markets without a line, the line for totals/handicaps, the encoded score for exact score.
  param: number;
  storedOdd: number;
  sport: "virtual" | "football";
  live: boolean;
}

export interface CouponEvent {
  GameId: number;
  Kind: 1 | 3;
  Type: number;
  Coef: number;
  Price: number;
  Param: number;
  PlayerId: 0;
  Seconds: 0;
}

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

const NO_LINE_TYPES = new Set([1, 2, 3, 4, 5, 6, 180, 181, 182, 183]);
const LINE_TYPES = new Set([7, 8, 9, 10, 11, 12, 13, 14]);
const EXACT_SCORE_TYPE = 731;

// Exact score is sent as home + away / 1000 (2:1 -> 2.001), as the bookmaker feeds encode it.
export function encodeScore(home: number, away: number): number {
  return home + away / 1000;
}

export function kindFor(leg: Leg): 1 | 3 {
  return leg.sport === "football" && !leg.live ? 3 : 1;
}

// Content check done before any network call.
export function validateLegs(legs: Array<Leg>): string | null {
  if (legs.length === 0) {
    return "Le coupon est vide.";
  }
  const games = new Set<number>();
  for (const leg of legs) {
    const known =
      NO_LINE_TYPES.has(leg.type) || LINE_TYPES.has(leg.type) || leg.type === EXACT_SCORE_TYPE;
    if (!known) {
      return `Marché non pris en charge par Coldbet (type ${String(leg.type)}).`;
    }
    if (!Number.isFinite(leg.param) || !Number.isFinite(leg.storedOdd) || leg.storedOdd <= 1) {
      return `Pari invalide sur le match ${String(leg.gameId)}.`;
    }
    if (games.has(leg.gameId)) {
      return `Deux paris sur le même match (${String(leg.gameId)}).`;
    }
    games.add(leg.gameId);
  }
  return null;
}

function paramFor(leg: Leg): number {
  return NO_LINE_TYPES.has(leg.type) ? 0 : leg.param;
}

function oddKey(gameId: number, type: number, param: number): string {
  return `${String(gameId)}:${String(type)}:${param.toFixed(3)}`;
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
    const param = paramFor(leg);
    const liveOdd = live.get(oddKey(leg.gameId, leg.type, param));
    if (liveOdd === undefined) {
      warnings.push(`Pari ${String(i + 1)} : ${STORED_PRICE_WARNING}.`);
    }
    const odd = liveOdd ?? leg.storedOdd;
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
  return { events, source: warnings.length > 0 ? "stored" : "live", warnings };
}

export interface SaveCouponBody {
  Events: Array<CouponEvent>;
  Summ: "0";
  Lng: "fr";
  Vid: 0;
  Source: 0;
  Type: 1 | 2;
  CfView: 0;
  notWait: false;
  partner: number;
}

export interface GetCouponBody {
  Guid: string;
  Lng: "fr";
  partner: number;
}

export function saveCouponBody(events: Array<CouponEvent>): SaveCouponBody {
  return {
    Events: events,
    Summ: "0",
    Lng: "fr",
    Vid: 0,
    Source: 0,
    Type: events.length === 1 ? 1 : 2,
    CfView: 0,
    notWait: false,
    partner: PARTNER,
  };
}

export function getCouponBody(code: string): GetCouponBody {
  return { Guid: code, Lng: "fr", partner: PARTNER };
}

type PostResult = { ok: true; json: unknown } | { ok: false; error: string };

async function post(
  http: Http,
  path: string,
  body: SaveCouponBody | GetCouponBody,
): Promise<PostResult> {
  let res: Response;
  try {
    res = await http(`${COLDBET_BASE_URL}/service-api/LiveBet/Open/${path}`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { ok: false, error: "Passerelle Coldbet injoignable (délai dépassé ou réseau)." };
  }
  if (res.status !== 200) {
    return { ok: false, error: `Erreur de passerelle Coldbet (HTTP ${String(res.status)}).` };
  }
  try {
    return { ok: true, json: await res.json() };
  } catch {
    return { ok: false, error: "Réponse illisible de Coldbet." };
  }
}

// Value is either the code itself or an object holding it under Guid, Code or Coupon.
const codeSchema = z.union([
  z.string().min(1),
  z.object({ Guid: z.string().min(1) }).transform((v) => v.Guid),
  z.object({ Code: z.string().min(1) }).transform((v) => v.Code),
  z.object({ Coupon: z.string().min(1) }).transform((v) => v.Coupon),
]);

const saveSchema = z.object({
  Success: z.boolean(),
  Error: z.string().nullish(),
  Value: z.unknown().optional(),
});

function isPriceChanged(message: string): boolean {
  return /price changed|cote.{0,20}(chang|modifi)/iu.test(message);
}

type SaveOutcome =
  { kind: "code"; code: string } | { kind: "error"; error: string; priceChanged: boolean };

async function save(http: Http, events: Array<CouponEvent>): Promise<SaveOutcome> {
  const res = await post(http, "SaveCoupon", saveCouponBody(events));
  if (!res.ok) {
    return { kind: "error", error: res.error, priceChanged: false };
  }
  const body = saveSchema.safeParse(res.json);
  if (!body.success) {
    return { kind: "error", error: "Réponse illisible de Coldbet.", priceChanged: false };
  }
  if (!body.data.Success) {
    const message = body.data.Error ?? "";
    return {
      kind: "error",
      error: message === "" ? "Coldbet a refusé le coupon." : message,
      priceChanged: isPriceChanged(message),
    };
  }
  const code = codeSchema.safeParse(body.data.Value);
  if (!code.success) {
    return { kind: "error", error: "Le bookmaker n'a renvoyé aucun code", priceChanged: false };
  }
  return { kind: "code", code: code.data };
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
  const res = await post(http, "GetCoupon", getCouponBody(code));
  if (!res.ok) {
    return { valid: false, verified: false, found: null, expected, reason: res.error };
  }
  const body = couponSchema.safeParse(res.json);
  if (!body.success) {
    return {
      valid: false,
      verified: false,
      found: null,
      expected,
      reason: "Réponse illisible de Coldbet.",
    };
  }
  const found = body.data.Value?.Events?.length ?? 0;
  if (body.data.Success === false || found === 0) {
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
