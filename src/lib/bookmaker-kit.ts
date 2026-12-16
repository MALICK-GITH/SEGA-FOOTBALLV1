import { z } from "zod";

// Shared base for the five bookmaker coupon modules: the 1xBet engine (1xBet, WinWin, Paripesa,
// Betwinner, Coldbet) speaks the same market types, the same event shape and the same Save/Get
// reply. Everything network-bound stays in the callers through the injected `http`.

export type Http = (url: string, init: RequestInit) => Promise<Response>;

export const ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36";
export const DESKTOP_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";

// JSON headers shared by every engine call; each module spreads them to add its own language or UA.
export const JSON_HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json, text/plain, */*",
} satisfies Record<string, string>;

// Market types the engine accepts: no-line markets carry param 0, line markets carry the line and
// the exact score carries the encoded score.
export const NO_LINE_TYPES = new Set([1, 2, 3, 4, 5, 6, 180, 181, 182, 183]);
export const LINE_TYPES = new Set([7, 8, 9, 10, 11, 12, 13, 14]);
export const EXACT_SCORE_TYPE = 731;
export const LINE_REQUIRED_TYPES = new Set([9, 10]);

export interface CouponLeg {
  gameId: number;
  type: number;
  param: number;
}

export function paramFor(type: number, param: number): number {
  return NO_LINE_TYPES.has(type) ? 0 : param;
}

// Live odds map key: one entry per game, market type and line (the encoded score for exact score).
export function oddKey(gameId: number, type: number, param: number): string {
  return `${String(gameId)}:${String(type)}:${param.toFixed(3)}`;
}

export function knownType(type: number): boolean {
  return NO_LINE_TYPES.has(type) || LINE_TYPES.has(type) || type === EXACT_SCORE_TYPE;
}

export interface LegCheck<T extends CouponLeg> {
  bookmaker: string;
  odd: (leg: T) => number;
  // Totals (over/under) need their line: a missing one would silently buy another market.
  requireLine: boolean;
}

// Content check done before any network call; the first problem wins, null means the legs are sound.
export function couponLegsError<T extends CouponLeg>(
  legs: ReadonlyArray<T>,
  check: LegCheck<T>,
): string | null {
  if (legs.length === 0) {
    return "Le coupon est vide.";
  }
  const games = new Set<number>();
  for (const leg of legs) {
    if (!knownType(leg.type)) {
      return `Marché non pris en charge par ${check.bookmaker} (type ${String(leg.type)}).`;
    }
    if (check.requireLine && LINE_REQUIRED_TYPES.has(leg.type) && !(leg.param > 0)) {
      return `Seuil manquant pour le pari Plus/Moins du match ${String(leg.gameId)}.`;
    }
    const odd = check.odd(leg);
    if (!Number.isFinite(odd) || odd <= 1) {
      return `Cote invalide sur le match ${String(leg.gameId)}.`;
    }
    if (games.has(leg.gameId)) {
      return `Deux paris sur le même match (${String(leg.gameId)}).`;
    }
    games.add(leg.gameId);
  }
  return null;
}

// SEGA games are virtual and in play at every bookmaker, whatever the feed's `nonStarted` says:
// they take Kind 1. Only a real match before kick-off is Kind 3.
export function kindFor(leg: { live: boolean; virtual: boolean }): 1 | 3 {
  return leg.virtual || leg.live ? 1 : 3;
}

export interface StandardEvent {
  GameId: number;
  Kind: 1 | 3;
  Type: number;
  Coef: number;
  Price: number;
  Param: number;
  PlayerId: 0;
  Seconds: 0;
}

// The plain engine event (1xBet, Paripesa, Coldbet): Coef and Price both carry the odd.
export function standardEvent(leg: CouponLeg, kind: 1 | 3, odd: number): StandardEvent {
  return {
    GameId: leg.gameId,
    Kind: kind,
    Type: leg.type,
    Coef: odd,
    Price: odd,
    Param: paramFor(leg.type, leg.param),
    PlayerId: 0,
    Seconds: 0,
  };
}

export interface EngineEvent {
  GameId: number;
  Type: number;
  Coef: number;
  Param: number;
  PV: null;
  PlayerId: 0;
  Kind: 1 | 3;
  InstrumentId: 0;
  Seconds: 0;
  Price: 0;
  Expired: 0;
  PlayersDuel: [];
}

// The richer engine event (WinWin, Betwinner): the odd only goes in Coef, Price stays 0.
export function engineEvent(leg: CouponLeg, kind: 1 | 3, odd: number): EngineEvent {
  return {
    GameId: leg.gameId,
    Type: leg.type,
    Coef: odd,
    Param: paramFor(leg.type, leg.param),
    PV: null,
    PlayerId: 0,
    Kind: kind,
    InstrumentId: 0,
    Seconds: 0,
    Price: 0,
    Expired: 0,
    PlayersDuel: [],
  };
}

export interface StandardCouponBody {
  Events: Array<StandardEvent>;
  Summ: "0";
  Lng: "fr";
  Vid: 0;
  Source: 0;
  Type: 1 | 2;
  CfView: 0;
  notWait: false;
  partner: number;
}

export function standardCouponBody(
  events: Array<StandardEvent>,
  partner: number,
): StandardCouponBody {
  return {
    Events: events,
    Summ: "0",
    Lng: "fr",
    Vid: 0,
    Source: 0,
    Type: events.length > 1 ? 2 : 1,
    CfView: 0,
    notWait: false,
    partner,
  };
}

export interface CouponReadBody {
  Guid: string;
  Lng: "fr";
  partner: number;
}

export function normalizeCode(input: string): string {
  return input.trim().toUpperCase();
}

export function couponReadBody(code: string, partner: number): CouponReadBody {
  return { Guid: code, Lng: "fr", partner };
}

// Value is either the code itself or an object holding it under Guid, Code or Coupon.
export const couponCodeSchema = z.union([
  z.string().min(1),
  z.object({ Guid: z.string().min(1) }).transform((v) => v.Guid),
  z.object({ Code: z.string().min(1) }).transform((v) => v.Code),
  z.object({ Coupon: z.string().min(1) }).transform((v) => v.Coupon),
]);

export const saveReplySchema = z.object({
  Success: z.boolean(),
  Value: z.unknown().optional(),
  Error: z.string().nullish(),
  ErrorCode: z.number().nullish(),
});

export type SaveReplyBody = z.infer<typeof saveReplySchema>;

export type SaveReply = { kind: "code"; code: string } | { kind: "refused"; error: string };

// Reads a SaveCoupon answer that already passed saveReplySchema: the code, or a refusal the
// bookmaker explained. A body the schema refused never reaches this function.
export function parseSaveReply(reply: SaveReplyBody, bookmaker: string): SaveReply {
  const code = couponCodeSchema.safeParse(reply.Value);
  if (!reply.Success || !code.success) {
    const message = reply.Success ? "Le bookmaker n'a renvoyé aucun code" : reply.Error;
    return {
      kind: "refused",
      error:
        message === null || message === undefined || message === ""
          ? `${bookmaker} a refusé le coupon.`
          : message,
    };
  }
  return { kind: "code", code: code.data };
}

export type Posted<T> = { kind: "json"; value: T } | { kind: "unreachable"; error: string };

export interface PostTarget<T> {
  bookmaker: string;
  headers: () => Record<string, string>;
  // The reply is parsed at this boundary, so callers only ever see the schema's output type.
  schema: z.ZodType<T>;
  timeoutMs?: number;
  // Follow 301/302/303/307/308 by hand so the POST survives the hop; fetch would turn it into a GET.
  maxHops?: number;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

// The two request shapes the engine endpoints take: a coupon to save (its Events), or a code to
// read back (its Guid). Every module's own body interface matches one of these by structure.
export interface SavedEventLike {
  GameId: number;
  Type: number;
  Param: number;
}

export interface CouponSaveRequest {
  Events: ReadonlyArray<SavedEventLike>;
}

export interface CouponGuidRequest {
  Guid: string;
}

export type CouponRequestBody = CouponSaveRequest | CouponGuidRequest;

export function postJson<T>(
  http: Http,
  url: string,
  body: CouponRequestBody,
  target: PostTarget<T>,
): Promise<Posted<T>> {
  return postAt(http, url, body, target, 0);
}

async function postAt<T>(
  http: Http,
  url: string,
  body: CouponRequestBody,
  target: PostTarget<T>,
  hop: number,
): Promise<Posted<T>> {
  const init: RequestInit = {
    method: "POST",
    headers: target.headers(),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(target.timeoutMs ?? 7000),
  };
  if (target.maxHops !== undefined) {
    init.redirect = "manual";
  }
  let res: Response;
  try {
    res = await http(url, init);
  } catch {
    return {
      kind: "unreachable",
      error: `Passerelle ${target.bookmaker} injoignable (délai dépassé ou réseau).`,
    };
  }
  if (target.maxHops !== undefined && REDIRECT_STATUSES.has(res.status)) {
    const location = res.headers.get("location");
    if (location === null || hop >= target.maxHops) {
      return { kind: "unreachable", error: `Redirection ${target.bookmaker} en boucle.` };
    }
    return postAt(http, new URL(location, url).toString(), body, target, hop + 1);
  }
  if (res.status !== 200) {
    return {
      kind: "unreachable",
      error: `Erreur de passerelle ${target.bookmaker} (HTTP ${String(res.status)}).`,
    };
  }
  try {
    const parsed = target.schema.safeParse(await res.json());
    if (!parsed.success) {
      return { kind: "unreachable", error: `Réponse illisible de ${target.bookmaker}.` };
    }
    return { kind: "json", value: parsed.data };
  } catch {
    return { kind: "unreachable", error: `Réponse illisible de ${target.bookmaker}.` };
  }
}

// Tries each host in order (sequential on purpose, hence the recursion); returns the first answer
// that is not null, or null when every host failed to answer.
export async function firstReachable<T>(
  hosts: ReadonlyArray<string>,
  probe: (host: string) => Promise<T | null>,
  index = 0,
): Promise<T | null> {
  const host = hosts[index];
  if (host === undefined) {
    return null;
  }
  return (await probe(host)) ?? firstReachable(hosts, probe, index + 1);
}

// The host that answered the save is asked first on the read-back, then the others in order.
export function hostOrder(
  preferred: string | null,
  hosts: ReadonlyArray<string>,
): Array<string> {
  if (preferred === null) {
    return [...hosts];
  }
  const first = preferred.startsWith("https://") ? preferred : `https://${preferred}`;
  return [first, ...hosts.filter((host) => host !== first)];
}

export interface StoredEvent {
  GameId: number;
  Type?: number | null | undefined;
  Param?: number | null | undefined;
  Expired?: number | null | undefined;
  Block?: boolean | null | undefined;
}

// Every sent leg must come back from GetCoupon with the same type and param, unexpired and
// unblocked. The coefficient is not compared: some bookmakers rewrite a live odd on load.
export function storedEventsMatch(
  events: ReadonlyArray<StoredEvent>,
  legs: ReadonlyArray<CouponLeg>,
): boolean {
  if (events.length === 0 || events.length !== legs.length) {
    return false;
  }
  const byGame = new Map(events.map((event) => [event.GameId, event]));
  for (const leg of legs) {
    const event = byGame.get(leg.gameId);
    if (event === undefined) {
      return false;
    }
    const sameBet =
      event.Type === leg.type &&
      Math.abs((event.Param ?? 0) - paramFor(leg.type, leg.param)) < 0.001;
    if (!sameBet) {
      return false;
    }
    if (event.Expired === 1 || event.Block === true) {
      return false;
    }
  }
  return true;
}

// Same leg shape the four standard bookmaker server functions validate, capped at 30 legs.
export const standardLegSchema = z.object({
  gameId: z.number().int().positive(),
  type: z.number().int(),
  param: z.number(),
  odd: z.number(),
  live: z.boolean(),
  virtual: z.boolean(),
});

export const standardLegsInput = z.object({ legs: z.array(standardLegSchema).max(30) });
