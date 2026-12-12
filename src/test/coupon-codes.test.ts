import { describe, expect, it } from "vitest";

import { BOOKMAKER_KEYS, bookmakersFrom, codeRows, codesSummary, legsKey } from "@/lib/coupon-codes";
import type { CodeResults } from "@/lib/coupon-codes";
import type { Leg } from "@/lib/coldbet-coupon";

function leg(gameId: number, type: number, param: number): Leg {
  return { gameId, type, param, storedOdd: 2, sport: "virtual", live: true };
}

function empty(): CodeResults {
  return { onex: null, coldbet: null, winwin: null, paripesa: null, betwinner: null };
}

describe("codeRows", () => {
  it("maps the five bookmaker answers into one row each", () => {
    const rows = codeRows({
      onex: {
        success: true,
        code: "AAA11",
        host: "1x-bet.com",
        attempts: 1,
        verified: true,
        error: null,
      },
      coldbet: {
        success: true,
        code: "BBB22",
        host: "coldbet.com",
        verified: true,
        price_source: "live",
        warnings: [],
        error: null,
      },
      winwin: {
        success: true,
        code: "CCC33",
        host: "winwin.com",
        verified: null,
        error: null,
      },
      paripesa: {
        success: true,
        code: "DDD44",
        host: "paripesa.ci",
        verified: true,
        found: 3,
        expected: 3,
        error: null,
      },
      betwinner: {
        success: true,
        code: "EEE55",
        host: "betwinner.ci",
        verified: true,
        error: null,
      },
    });
    expect(rows.map((r) => r.label)).toEqual([
      "1xBet",
      "Coldbet",
      "WinWin",
      "Paripesa",
      "Betwinner",
    ]);
    expect(rows.map((r) => r.code)).toEqual(["AAA11", "BBB22", "CCC33", "DDD44", "EEE55"]);
    expect(rows.map((r) => r.verified)).toEqual([true, true, null, true, true]);
    expect(rows[3]?.detail).toContain("3/3");
    expect(rows[4]?.detail).toBe("✓ Vérifié chez Betwinner");
    expect(codesSummary(rows)).toBe("5/5 codes prêts · 4/4 vérifiés");
  });

  it("keeps the bookmaker error and warnings on their own row", () => {
    const rows = codeRows({
      ...empty(),
      coldbet: {
        success: false,
        code: null,
        host: "coldbet.com",
        verified: false,
        price_source: "stored",
        warnings: ["Pari 2 : cote non actualisée."],
        error: "Cote refusée.",
      },
      winwin: {
        success: false,
        code: null,
        host: null,
        verified: null,
        error: "Hôte injoignable.",
      },
    });
    expect(rows[1]?.error).toBe("Cote refusée.");
    expect(rows[1]?.warnings).toEqual(["Pari 2 : cote non actualisée."]);
    expect(rows[2]?.error).toBe("Hôte injoignable.");
    expect(rows[0]?.error).toBeNull();
    expect(codesSummary(rows)).toBe("Aucun code pour le moment.");
  });

  it("marks a partial Paripesa verification as not verified", () => {
    const rows = codeRows({
      ...empty(),
      paripesa: {
        success: true,
        code: "DDD44",
        host: "paripesa.ci",
        verified: false,
        found: 2,
        expected: 3,
        error: null,
      },
    });
    expect(rows[3]?.verified).toBe(false);
    expect(rows[3]?.detail).toBe("Non vérifié : ne pas l'utiliser tel quel");
    expect(codesSummary(rows)).toBe("1/5 codes prêts · 0/1 vérifiés");
  });

  it("adds a thrown error without hiding a bookmaker message", () => {
    const rows = codeRows(
      {
        ...empty(),
        onex: {
          success: false,
          code: null,
          host: null,
          attempts: 3,
          verified: null,
          error: "Refusé.",
        },
      },
      { onex: "Impossible de joindre 1xBet. Réessayez.", coldbet: "Réessayez." },
    );
    expect(rows[0]?.error).toBe("Refusé.");
    expect(rows[1]?.error).toBe("Réessayez.");
    expect(rows[2]?.error).toBeNull();
  });

  it("says nothing is ready when no bookmaker answered", () => {
    const rows = codeRows(empty());
    expect(rows.every((r) => r.code === null)).toBe(true);
    expect(codesSummary(rows)).toBe("Aucun code pour le moment.");
  });
});

describe("legsKey", () => {
  it("changes when a leg line changes", () => {
    const first = legsKey([leg(1, 9, 2.5), leg(2, 731, 2.001)]);
    const second = legsKey([leg(1, 9, 3.5), leg(2, 731, 2.001)]);
    expect(first).not.toBe(second);
  });

  it("is stable for the same legs", () => {
    expect(legsKey([leg(7, 180, 0)])).toBe(legsKey([leg(7, 180, 0)]));
  });
});

describe("bookmakersFrom", () => {
  it("returns every bookmaker when nothing is stored", () => {
    expect(bookmakersFrom(null)).toEqual([
      "onex",
      "coldbet",
      "winwin",
      "paripesa",
      "betwinner",
    ]);
  });

  it("keeps the stored choice in the site order", () => {
    expect(bookmakersFrom('["betwinner","onex"]')).toEqual(["onex", "betwinner"]);
  });

  it("drops an unknown key", () => {
    expect(bookmakersFrom('["onex","bwin"]')).toEqual(["onex"]);
  });

  it("falls back to every bookmaker when the value is broken or empty", () => {
    expect(bookmakersFrom("not json")).toEqual([...BOOKMAKER_KEYS]);
    expect(bookmakersFrom("[]")).toEqual([...BOOKMAKER_KEYS]);
  });
});
