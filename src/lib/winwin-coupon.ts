import { z } from "zod";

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
  "Content-Type": "application/json",
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "fr",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
};

export type Http = (url: string, init: RequestInit) => Promise<Response>;

export interface WinWinLeg {
  gameId: number;
  type: number;
  param: number;
  odd: number;
  live: boolean;
  virtual: boolean;
}

export interface WinWinEvent {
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

export interface WinWinBody {
  notWait: true;
  CheckCf: 1;
  partner: number;
  AntiExpressCoef: 1;
  Summ: number;
  Events: Array<WinWinEvent>;
  Vid: 0;
}

export interface GetCouponBody {
  Guid: string;
  Lng: "fr";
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

const NO_LINE_TYPES = new Set([1, 2, 3, 4, 5, 6, 180, 181, 182, 183]);
const LINE_TYPES = new Set([7, 8, 9, 10, 11, 12, 13, 14]);
const EXACT_SCORE_TYPE = 731;
const LINE_REQUIRED_TYPES = new Set([9, 10]);

// SEGA games are virtual and in play for WinWin, whatever the feed says: they take Kind 1. Only a real
// match before kick-off is Kind 3. Checked on the live API: Kind 3 gives "événements terminés".
export function kindFor(leg: WinWinLeg): 1 | 3 {
  return leg.virtual || leg.live ? 1 : 3;
}

export function validateLegs(legs: ReadonlyArray<WinWinLeg>): string | null {
  if (legs.length === 0) {
    return "Le coupon est vide.";
  }
  const games = new Set<number>();
  for (const leg of legs) {
    const known =
      NO_LINE_TYPES.has(leg.type) || LINE_TYPES.has(leg.type) || leg.type === EXACT_SCORE_TYPE;
    if (!known) {
      return `Marché non pris en charge par WinWin (type ${String(leg.type)}).`;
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

export function buildBody(legs: ReadonlyArray<WinWinLeg>): WinWinBody {
  const events = legs.map((leg): WinWinEvent => {
    return {
      GameId: leg.gameId,
      Type: leg.type,
      Coef: leg.odd,
      Param: NO_LINE_TYPES.has(leg.type) ? 0 : leg.param,
      PV: null,
      PlayerId: 0,
      Kind: kindFor(leg),
      InstrumentId: 0,
      Seconds: 0,
      Price: 0,
      Expired: 0,
      PlayersDuel: [],
    };
  });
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

export function normalizeCode(input: string): string {
  return input.trim().toUpperCase();
}

export function getCouponBody(code: string): GetCouponBody {
  return { Guid: normalizeCode(code), Lng: "fr", partner: WINWIN_PARTNER };
}

// An unreachable host (network, HTTP error, unreadable body) is worth trying on the next mirror;
// a business refusal is parsed from the JSON and answers for every mirror.
type Posted = { kind: "json"; json: unknown } | { kind: "unreachable"; error: string };

async function post(
  http: Http,
  host: string,
  path: string,
  body: WinWinBody | GetCouponBody,
): Promise<Posted> {
  let res: Response;
  try {
    res = await http(`${host}${path}`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return {
      kind: "unreachable",
      error: "Passerelle WinWin injoignable (délai dépassé ou réseau).",
    };
  }
  if (res.status !== 200) {
    return {
      kind: "unreachable",
      error: `Erreur de passerelle WinWin (HTTP ${String(res.status)}).`,
    };
  }
  try {
    return { kind: "json", json: await res.json() };
  } catch {
    return { kind: "unreachable", error: "Réponse illisible de WinWin." };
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
  Value: z.unknown().optional(),
  Error: z.string().nullish(),
});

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
  const posted = await post(http, host, SAVE_PATH, body);
  if (posted.kind === "unreachable") {
    return null;
  }
  const short = host.replace("https://", "");
  const parsed = saveSchema.safeParse(posted.json);
  if (!parsed.success) {
    return null;
  }
  const code = codeSchema.safeParse(parsed.data.Value);
  if (!parsed.data.Success || !code.success) {
    const message = parsed.data.Success ? "Le bookmaker n'a renvoyé aucun code" : parsed.data.Error;
    return {
      success: false,
      code: null,
      host: short,
      verified: null,
      error:
        message === null || message === undefined || message === ""
          ? "WinWin a refusé le coupon."
          : message,
    };
  }
  return { success: true, code: code.data, host: short, verified: null, error: null };
}

// Tries each host in order (sequential on purpose, hence the recursion); moves on only when a
// host is unreachable, because a refusal is the bookmaker's answer and the next mirror would repeat it.
async function saveFrom(
  hosts: ReadonlyArray<string>,
  http: Http,
  body: WinWinBody,
  index: number,
): Promise<SaveResult> {
  const host = hosts[index];
  if (host === undefined) {
    return {
      success: false,
      code: null,
      host: null,
      verified: null,
      error: "WinWin est injoignable pour le moment. Réessayez.",
    };
  }
  const saved = await saveOn(http, host, body);
  if (saved !== null) {
    return saved;
  }
  return saveFrom(hosts, http, body, index + 1);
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
  const saved = await saveFrom(hosts, http, buildBody(legs), 0);
  if (!saved.success || saved.code === null) {
    return saved;
  }
  const verified = await verify(http, saved.code, legs, hosts, saved.host);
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

function sameBet(event: z.infer<typeof loadedSchema>, leg: WinWinLeg): boolean {
  const param = NO_LINE_TYPES.has(leg.type) ? 0 : leg.param;
  return event.Type === leg.type && Math.abs((event.Param ?? 0) - param) < 0.001;
}

// Reads the code back and compares every event with the legs that were sent. null means the
// bookmaker did not answer, so the code is neither confirmed nor denied.
async function verifyOn(
  http: Http,
  host: string,
  code: string,
  legs: ReadonlyArray<WinWinLeg>,
): Promise<boolean | null> {
  const posted = await post(http, host, GET_PATH, getCouponBody(code));
  if (posted.kind === "unreachable") {
    return null;
  }
  const parsed = couponSchema.safeParse(posted.json);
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
  code: string,
  legs: ReadonlyArray<WinWinLeg>,
  hosts: ReadonlyArray<string>,
  savedHost: string | null,
): Promise<boolean | null> {
  const preferred = savedHost === null ? [] : [`https://${savedHost}`];
  const ordered = [...preferred, ...hosts.filter((host) => !preferred.includes(host))];
  return verifyFrom(http, ordered, code, legs, 0);
}

async function verifyFrom(
  http: Http,
  hosts: ReadonlyArray<string>,
  code: string,
  legs: ReadonlyArray<WinWinLeg>,
  index: number,
): Promise<boolean | null> {
  const host = hosts[index];
  if (host === undefined) {
    return null;
  }
  const result = await verifyOn(http, host, code, legs);
  return result ?? verifyFrom(http, hosts, code, legs, index + 1);
}

async function loadFrom(
  hosts: ReadonlyArray<string>,
  http: Http,
  code: string,
  index: number,
): Promise<LoadResult> {
  const host = hosts[index];
  if (host === undefined) {
    return loadError(code, "WinWin est injoignable pour le moment. Réessayez.");
  }
  const posted = await post(http, host, GET_PATH, getCouponBody(code));
  if (posted.kind === "unreachable") {
    return loadFrom(hosts, http, code, index + 1);
  }
  const parsed = couponSchema.safeParse(posted.json);
  if (!parsed.success) {
    return loadFrom(hosts, http, code, index + 1);
  }
  const events = parsed.data.Value?.Events ?? [];
  if (parsed.data.Success === false || events.length === 0) {
    const message = parsed.data.Error ?? "";
    return loadError(code, message === "" ? "Code introuvable chez WinWin." : message);
  }
  return {
    success: true,
    code,
    summ: parsed.data.Value?.Summ ?? null,
    events: events.map((event) => toLoadedEvent(event)),
    error: null,
  };
}

// Loads a shared coupon by its code, without an account: the bookmaker answers with its events.
export function loadCoupon(
  input: string,
  http: Http,
  hosts: ReadonlyArray<string> = WINWIN_HOSTS,
): Promise<LoadResult> {
  const code = normalizeCode(input);
  if (!CODE_PATTERN.test(code)) {
    return Promise.resolve(loadError(code, "Code coupon invalide (5 caractères attendus)."));
  }
  return loadFrom(hosts, http, code, 0);
}
