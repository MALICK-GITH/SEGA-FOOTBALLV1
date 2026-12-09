import { describe, expect, it } from "vitest";
import { firstHalfScores, formFactor } from "../lib/half-time";
import type { Prediction } from "../lib/prediction.functions";

const base: Prediction["prediction"] = {
  home: "Guinée",
  away: "Corée",
  expectedGoals: { home: 0.64, away: 1.5 },
  probabilities: { home: 0.16, draw: 0.26, away: 0.58 },
  pick: "2",
  confidence: 0.58,
  overUnder: [],
  bothTeamsScore: 0.37,
  topScores: [],
};

describe("firstHalfScores", () => {
  it("returns two scores, most likely first", () => {
    const r = firstHalfScores(base);
    expect(r.map((s) => s.score)).toEqual(["0:0", "0:1"]);
    expect(r[0]?.p ?? 0).toBeGreaterThan(r[1]?.p ?? 1);
  });
  it("favours the stronger-form team", () => {
    const even = { ...base, expectedGoals: { home: 2.4, away: 2.4 } };
    const r = firstHalfScores({ ...even, form: { home: "WWWWW", away: "LLLLL" } });
    expect(r[0]?.score).toBe("1:0");
  });
  it("maps form to -1..1", () => {
    expect(formFactor("WWW")).toBe(1);
    expect(formFactor("LLL")).toBe(-1);
  });
});
