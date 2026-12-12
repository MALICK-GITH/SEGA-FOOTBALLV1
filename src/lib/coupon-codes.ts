import { z } from "zod";

import type { CreateResult as ColdbetResult, Leg } from "./coldbet-coupon";
import type { SaveResult as BetwinnerResult } from "./betwinner-coupon";
import type { OneXResult } from "./onexbet-coupon";
import type { SaveResult as ParipesaResult } from "./paripesa-coupon";
import type { SaveResult as WinWinResult } from "./winwin-coupon";

export type BookmakerKey = "onex" | "coldbet" | "winwin" | "paripesa" | "betwinner";

export const BOOKMAKER_KEYS: ReadonlyArray<BookmakerKey> = [
  "onex",
  "coldbet",
  "winwin",
  "paripesa",
  "betwinner",
];

export const BOOKMAKER_LABELS = {
  onex: "1xBet",
  coldbet: "Coldbet",
  winwin: "WinWin",
  paripesa: "Paripesa",
  betwinner: "Betwinner",
} satisfies Record<BookmakerKey, string>;

const storedKeys = z.array(z.unknown());

// The choice is stored as a JSON array; anything unreadable falls back to every bookmaker.
export function bookmakersFrom(raw: string | null): Array<BookmakerKey> {
  if (raw === null) {
    return [...BOOKMAKER_KEYS];
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return [...BOOKMAKER_KEYS];
  }
  const parsed = storedKeys.safeParse(json);
  if (!parsed.success || parsed.data.length === 0) {
    return [...BOOKMAKER_KEYS];
  }
  return BOOKMAKER_KEYS.filter((key) => parsed.data.includes(key));
}

export interface CodeRow {
  key: BookmakerKey;
  label: string;
  code: string | null;
  // true only when the bookmaker let the code be read back; null when it is not checked at all.
  verified: boolean | null;
  detail: string;
  warnings: Array<string>;
  error: string | null;
}

// The five server functions answer in their own shapes; this is the one shape the page shows.
export interface CodeResults {
  onex: OneXResult | null;
  coldbet: ColdbetResult | null;
  winwin: WinWinResult | null;
  paripesa: ParipesaResult | null;
  betwinner: BetwinnerResult | null;
}

// Errors raised outside a bookmaker result (network, thrown handler) are added by the caller.
export type CodeErrors = Partial<Record<BookmakerKey, string>>;

function row(key: BookmakerKey, label: string): CodeRow {
  return { key, label, code: null, verified: null, detail: "", warnings: [], error: null };
}

const UNVERIFIED = "Non vérifié : ne pas l'utiliser tel quel";
const NO_CHECK = "Code créé · vérification non disponible";
const MISMATCH = "Code créé mais introuvable à la relecture";

export function codeRows(results: CodeResults, errors: CodeErrors = {}): Array<CodeRow> {
  const onex = row("onex", "1xBet");
  if (results.onex !== null) {
    onex.code = results.onex.code;
    onex.error = results.onex.error;
    onex.verified = results.onex.verified;
    if (results.onex.code !== null) {
      onex.detail =
        results.onex.verified === true
          ? "✓ Vérifié chez 1xBet"
          : results.onex.verified === false
            ? MISMATCH
            : NO_CHECK;
    }
  }

  const coldbet = row("coldbet", "Coldbet");
  if (results.coldbet !== null) {
    coldbet.code = results.coldbet.code;
    coldbet.error = results.coldbet.error;
    coldbet.verified = results.coldbet.verified;
    coldbet.warnings = results.coldbet.warnings;
    if (results.coldbet.code !== null) {
      coldbet.detail = results.coldbet.verified ? "✓ Vérifié chez Coldbet" : UNVERIFIED;
    }
  }

  const winwin = row("winwin", "WinWin");
  if (results.winwin !== null) {
    winwin.code = results.winwin.code;
    winwin.error = results.winwin.error;
    winwin.verified = results.winwin.verified;
    if (results.winwin.code !== null) {
      winwin.detail =
        results.winwin.verified === true
          ? "✓ Vérifié chez WinWin"
          : results.winwin.verified === false
            ? MISMATCH
            : NO_CHECK;
    }
  }

  const paripesa = row("paripesa", "Paripesa");
  if (results.paripesa !== null) {
    paripesa.code = results.paripesa.code;
    paripesa.error = results.paripesa.error;
    paripesa.verified = results.paripesa.verified;
    if (results.paripesa.code !== null) {
      const found = results.paripesa.found ?? 0;
      paripesa.detail = results.paripesa.verified
        ? `✓ Vérifié chez Paripesa (${String(found)}/${String(results.paripesa.expected)} matchs)`
        : UNVERIFIED;
    }
  }

  const betwinner = row("betwinner", "Betwinner");
  if (results.betwinner !== null) {
    betwinner.code = results.betwinner.code;
    betwinner.error = results.betwinner.error;
    betwinner.verified = results.betwinner.verified;
    if (results.betwinner.code !== null) {
      betwinner.detail =
        results.betwinner.verified === true
          ? "✓ Vérifié chez Betwinner"
          : results.betwinner.verified === false
            ? MISMATCH
            : NO_CHECK;
    }
  }

  const rows = [onex, coldbet, winwin, paripesa, betwinner];
  for (const line of rows) {
    line.error ??= errors[line.key] ?? null;
  }
  return rows;
}

export function codesSummary(rows: Array<CodeRow>): string {
  const ready = rows.filter((r) => r.code !== null).length;
  if (ready === 0) {
    return "Aucun code pour le moment.";
  }
  const checkable = rows.filter((r) => r.verified !== null).length;
  const verified = rows.filter((r) => r.verified === true).length;
  if (checkable === 0) {
    return `${String(ready)}/${String(rows.length)} codes prêts`;
  }
  return `${String(ready)}/${String(rows.length)} codes prêts · ${String(verified)}/${String(checkable)} vérifiés`;
}

// A code belongs to one set of legs; changing the coupon must clear what is on screen.
export function legsKey(legs: Array<Leg>): string {
  return legs.map((l) => `${String(l.gameId)}:${String(l.type)}:${String(l.param)}`).join("|");
}
