import { z } from "zod";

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

export type Http = (url: string, init: RequestInit) => Promise<Response>;

export interface BetwinnerLeg {
  gameId: number;
  type: number;
  param: number;
  odd: number;
  live: boolean;
  virtual: boolean;
}

export interface BetwinnerEvent {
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

const NO_LINE_TYPES = new Set([1, 2, 3, 4, 5, 6, 180, 181, 182, 183]);
const LINE_TYPES = new Set([7, 8, 9, 10, 11, 12, 13, 14]);
const EXACT_SCORE_TYPE = 731;
const LINE_REQUIRED_TYPES = new Set([9, 10]);

// SEGA games are virtual and in play for Betwinner, whatever the feed says: they take Kind 1. Only a
// real match before kick-off is Kind 3. Checked on the live APIs: Kind 3 gives "événements terminés".
export function kindFor(leg: BetwinnerLeg): 1 | 3 {
  return leg.virtual || leg.live ? 1 : 3;
}

export function validateLegs(legs: ReadonlyArray<BetwinnerLeg>): string | null {
  if (legs.length === 0) {
    return "Le coupon est vide.";
  }
  const games = new Set<number>();
  for (const leg of legs) {
    const known =
      NO_LINE_TYPES.has(leg.type) || LINE_TYPES.has(leg.type) || leg.type === EXACT_SCORE_TYPE;
    if (!known) {
      return `Marché non pris en charge par Betwinner (type ${String(leg.type)}).`;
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

export function buildBody(legs: ReadonlyArray<BetwinnerLeg>): BetwinnerBody {
  const events = legs.map((leg): BetwinnerEvent => {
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

export function normalizeCode(input: string): string {
  return input.trim().toUpperCase();
}

// partner is mandatory on the read: without it Betwinner answers ErrorCode 1, "Неверный код".
export function getCouponBody(code: string): GetCouponBody {
  return { Guid: normalizeCode(code), partner: BETWINNER_PARTNER };
}

function headersFor(host: string) {
  return {
    "Content-Type": "application/json",
    Accept: "application/json, text/plain, */*",
    "Accept-Language": "fr",
    // The site's own request marks itself as the betting app; the endpoints answer without a signed
    // header but reject a body that does not look like the site's.
    "is-srv": "false",
    "x-app-n": "__BETTING_APP__",
    "x-svc-source": "__BETTING_APP__",
    "x-requested-with": "XMLHttpRequest",
    Origin: host,
    Referer: `${host}/fr`,
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
  } satisfies Record<string, string>;
}

// An unreachable host (network, HTTP error, unreadable body) is worth trying on the next mirror;
// a business refusal is parsed from the JSON and answers for every mirror.
type Posted = { kind: "json"; json: unknown } | { kind: "unreachable"; error: string };

async function post(
  http: Http,
  host: string,
  path: string,
  body: BetwinnerBody | GetCouponBody,
): Promise<Posted> {
  let res: Response;
  try {
    res = await http(`${host}${path}`, {
      method: "POST",
      headers: headersFor(host),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return {
      kind: "unreachable",
      error: "Passerelle Betwinner injoignable (délai dépassé ou réseau).",
    };
  }
  if (res.status !== 200) {
    return {
      kind: "unreachable",
      error: `Erreur de passerelle Betwinner (HTTP ${String(res.status)}).`,
    };
  }
  try {
    return { kind: "json", json: await res.json() };
  } catch {
    return { kind: "unreachable", error: "Réponse illisible de Betwinner." };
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
  ErrorCode: z.number().nullish(),
});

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
          ? "Betwinner a refusé le coupon."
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
  body: BetwinnerBody,
  index: number,
): Promise<SaveResult> {
  const host = hosts[index];
  if (host === undefined) {
    return {
      success: false,
      code: null,
      host: null,
      verified: null,
      error: "Betwinner est injoignable pour le moment. Réessayez.",
    };
  }
  const saved = await saveOn(http, host, body);
  if (saved !== null) {
    return saved;
  }
  return saveFrom(hosts, http, body, index + 1);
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
  const saved = await saveFrom(hosts, http, buildBody(legs), 0);
  if (!saved.success || saved.code === null) {
    return saved;
  }
  const verified = await verify(http, saved.code, legs, hosts, saved.host);
  return { ...saved, verified };
}

function sameBet(event: z.infer<typeof loadedSchema>, leg: BetwinnerLeg): boolean {
  const param = NO_LINE_TYPES.has(leg.type) ? 0 : leg.param;
  return event.Type === leg.type && Math.abs((event.Param ?? 0) - param) < 0.001;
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
  const events = parsed.data.Value?.Events ?? [];
  if (events.length === 0 || events.length !== legs.length) {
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
  legs: ReadonlyArray<BetwinnerLeg>,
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
  legs: ReadonlyArray<BetwinnerLeg>,
  index: number,
): Promise<boolean | null> {
  const host = hosts[index];
  if (host === undefined) {
    return null;
  }
  const result = await verifyOn(http, host, code, legs);
  return result ?? verifyFrom(http, hosts, code, legs, index + 1);
}
