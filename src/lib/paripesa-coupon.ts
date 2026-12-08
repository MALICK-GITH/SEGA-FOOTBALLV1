import { z } from "zod";

// Paripesa coupon codes: isolated module, no secret. Network access goes through the injected `http`
// so tests never call the bookmaker. Paripesa runs the 1xBet engine too, with partner 188; the mirror
// answers with 301/302 to another host, and the POST has to survive the hop.

export const PARIPESA_HOSTS = ["https://paripesa.ci", "https://paripesa.com"];
export const PARIPESA_PARTNER = 188;
const SAVE_PATH = "/service-api/LiveBet/Open/SaveCoupon";
const GET_PATH = "/service-api/LiveBet/Open/GetCoupon";
const TIMEOUT_MS = 7000;
export const MAX_HOPS = 4;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json, text/plain, */*",
  "Accept-Language": "fr,fr-FR;q=0.9,en;q=0.8",
  "User-Agent":
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36",
};

export type Http = (url: string, init: RequestInit) => Promise<Response>;

export interface PariLeg {
  gameId: number;
  type: number;
  param: number;
  odd: number;
  live: boolean;
  virtual: boolean;
}

export interface PariEvent {
  GameId: number;
  Kind: 1 | 3;
  Type: number;
  Coef: number;
  Price: number;
  Param: number;
  PlayerId: 0;
  Seconds: 0;
}

export interface PariBody {
  Events: Array<PariEvent>;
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

const NO_LINE_TYPES = new Set([1, 2, 3, 4, 5, 6, 180, 181, 182, 183]);
const LINE_TYPES = new Set([7, 8, 9, 10, 11, 12, 13, 14]);
const EXACT_SCORE_TYPE = 731;
const LINE_REQUIRED_TYPES = new Set([9, 10]);

// Virtual SEGA games are in play for Paripesa, whatever the feed says: Kind 1. A real match before
// kick-off is Kind 3.
export function kindFor(leg: PariLeg): 1 | 3 {
  return leg.virtual || leg.live ? 1 : 3;
}

export function validateLegs(legs: ReadonlyArray<PariLeg>): string | null {
  if (legs.length === 0) {
    return "Le coupon est vide.";
  }
  const games = new Set<number>();
  for (const leg of legs) {
    const known =
      NO_LINE_TYPES.has(leg.type) || LINE_TYPES.has(leg.type) || leg.type === EXACT_SCORE_TYPE;
    if (!known) {
      return `Marché non pris en charge par Paripesa (type ${String(leg.type)}).`;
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

export function buildBody(legs: ReadonlyArray<PariLeg>): PariBody {
  const events = legs.map((leg): PariEvent => {
    return {
      GameId: leg.gameId,
      Kind: kindFor(leg),
      Type: leg.type,
      Coef: leg.odd,
      Price: leg.odd,
      Param: NO_LINE_TYPES.has(leg.type) ? 0 : leg.param,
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
    partner: PARIPESA_PARTNER,
  };
}

export function getCouponBody(code: string): GetCouponBody {
  return { Guid: code.trim().toUpperCase(), Lng: "fr", partner: PARIPESA_PARTNER };
}

type Posted = { kind: "json"; json: unknown } | { kind: "unreachable"; error: string };

// Redirects are followed by hand: fetch turns a 301/302 POST into a GET, and Paripesa only answers the
// POST. The body and the method are kept on every hop.
async function postAt(
  http: Http,
  url: string,
  body: PariBody | GetCouponBody,
  hop: number,
): Promise<Posted> {
  let res: Response;
  try {
    res = await http(url, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify(body),
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return {
      kind: "unreachable",
      error: "Passerelle Paripesa injoignable (délai dépassé ou réseau).",
    };
  }
  if (REDIRECTS.has(res.status)) {
    const location = res.headers.get("location");
    if (location === null || hop >= MAX_HOPS) {
      return { kind: "unreachable", error: "Redirection Paripesa en boucle." };
    }
    return postAt(http, new URL(location, url).toString(), body, hop + 1);
  }
  if (res.status !== 200) {
    return {
      kind: "unreachable",
      error: `Erreur de passerelle Paripesa (HTTP ${String(res.status)}).`,
    };
  }
  try {
    return { kind: "json", json: await res.json() };
  } catch {
    return { kind: "unreachable", error: "Réponse illisible de Paripesa." };
  }
}

function post(
  http: Http,
  host: string,
  path: string,
  body: PariBody | GetCouponBody,
): Promise<Posted> {
  return postAt(http, `${host}${path}`, body, 0);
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

const couponSchema = z.object({
  Success: z.boolean().optional(),
  Value: z.object({ Events: z.array(z.unknown()).nullish() }).nullish(),
});

async function saveOn(http: Http, host: string, body: PariBody): Promise<SaveResult | null> {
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
      verified: false,
      found: null,
      expected: body.Events.length,
      error:
        message === null || message === undefined || message === ""
          ? "Paripesa a refusé le coupon."
          : message,
    };
  }
  return {
    success: true,
    code: code.data,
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
  index: number,
): Promise<SaveResult> {
  const host = hosts[index];
  if (host === undefined) {
    return {
      success: false,
      code: null,
      host: null,
      verified: false,
      found: null,
      expected: body.Events.length,
      error: "Paripesa est injoignable pour le moment. Réessayez.",
    };
  }
  const saved = await saveOn(http, host, body);
  if (saved !== null) {
    return saved;
  }
  return saveFrom(hosts, http, body, index + 1);
}

async function checkFrom(
  hosts: ReadonlyArray<string>,
  http: Http,
  code: string,
  expected: number,
  index: number,
): Promise<CheckResult> {
  const host = hosts[index];
  if (host === undefined) {
    return {
      valid: false,
      verified: false,
      found: null,
      expected,
      reason: "Passerelle Paripesa injoignable.",
    };
  }
  const posted = await post(http, host, GET_PATH, getCouponBody(code));
  if (posted.kind === "unreachable") {
    return checkFrom(hosts, http, code, expected, index + 1);
  }
  const parsed = couponSchema.safeParse(posted.json);
  if (!parsed.success) {
    return checkFrom(hosts, http, code, expected, index + 1);
  }
  const found = parsed.data.Value?.Events?.length ?? 0;
  if (parsed.data.Success === false || found === 0) {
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
export function verifyCode(
  code: string,
  expected: number,
  http: Http,
  hosts: ReadonlyArray<string> = PARIPESA_HOSTS,
): Promise<CheckResult> {
  return checkFrom(hosts, http, code, expected, 0);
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
  const saved = await saveFrom(hosts, http, buildBody(legs), 0);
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
