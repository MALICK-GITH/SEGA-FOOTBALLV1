import { describe, expect, it } from "vitest";

import {
  bestSelection,
  coldbetLeg,
  combine,
  extendCoupon,
  isValue,
  modelCoupon,
  modelProbability,
  pruneSelections,
  settingsKey,
} from "@/lib/coupon";
import type { Pick } from "@/lib/coupon";
import type { Game, Outcome } from "@/lib/feed.functions";
import type { Prediction } from "@/lib/prediction.functions";

const model: Prediction["prediction"] = {
  home: "Guinée",
  away: "Corée",
  expectedGoals: { home: 1.4, away: 0.3 },
  probabilities: { home: 0.6, draw: 0.3, away: 0.1 },
  pick: "1",
  confidence: 0.6,
  overUnder: [{ line: 1.5, over: 0.55, under: 0.45 }],
  bothTeamsScore: 0.2,
  topScores: [{ score: "1:0", p: 0.25 }],
  markets: {
    doubleChance: { homeOrDraw: 0.9, homeOrAway: 0.7, drawOrAway: 0.4 },
    teamTotals: {
      home: [{ line: 0.5, over: 0.5, under: 0.5 }],
      away: [{ line: 0.5, over: 0.3, under: 0.7 }],
    },
    parity: { even: 0.55, odd: 0.45 },
    handicaps: {
      home: [{ line: -0.5, win: 0.55, push: 0, lose: 0.45 }],
      away: [{ line: 0.5, win: 0.3, push: 0, lose: 0.7 }],
    },
  },
  scoreDistribution: [{ home: 2, away: 1, p: 0.12 }],
};

function outcome(type: number, odd: string, extra: Partial<Outcome> = {}): Outcome {
  return {
    key: `${String(type)}-`,
    type,
    line: null,
    exact: null,
    label: "",
    odd,
    blocked: false,
    ...extra,
  };
}

function pick(odd: number, probability: number | null): Pick {
  return {
    selection: { gameId: 1, groupId: 1, outcomeKey: "1-" },
    match: "",
    market: "",
    label: "",
    odd,
    probability,
  };
}

describe("modelProbability", () => {
  it("reads 1X2 and double chance from the model", () => {
    expect(modelProbability(1, outcome(2, "3"), model)).toBe(0.3);
    expect(modelProbability(8, outcome(4, "1.2"), model)).toBeCloseTo(0.9);
  });
  it("reads totals by line, both teams score and exact score", () => {
    expect(modelProbability(17, outcome(10, "2", { line: 1.5 }), model)).toBe(0.45);
    expect(modelProbability(17, outcome(9, "2", { line: 3.5 }), model)).toBeNull();
    expect(modelProbability(19, outcome(181, "1.3"), model)).toBeCloseTo(0.8);
    expect(modelProbability(136, outcome(731, "4", { exact: "1:0" }), model)).toBe(0.25);
  });
  it("reads handicaps for both teams by line", () => {
    expect(modelProbability(2, outcome(7, "2", { line: -0.5 }), model)).toBe(0.55);
    expect(modelProbability(2, outcome(8, "2", { line: 0.5 }), model)).toBe(0.3);
    expect(modelProbability(2, outcome(7, "2", { line: 2.5 }), model)).toBeNull();
  });
  it("reads team totals, parity and the full score grid", () => {
    expect(modelProbability(15, outcome(11, "2", { line: 0.5 }), model)).toBe(0.5);
    expect(modelProbability(62, outcome(14, "2", { line: 0.5 }), model)).toBe(0.7);
    expect(modelProbability(14, outcome(182, "2"), model)).toBe(0.55);
    expect(modelProbability(14, outcome(183, "2"), model)).toBe(0.45);
    expect(modelProbability(136, outcome(731, "4", { exact: "2:1" }), model)).toBe(0.12);
  });
  it("returns null when the model has no markets at all", () => {
    const bare: Prediction["prediction"] = { ...model, markets: undefined };
    expect(modelProbability(2, outcome(7, "2", { line: -0.5 }), bare)).toBeNull();
    expect(modelProbability(14, outcome(182, "2"), bare)).toBeNull();
    expect(modelProbability(15, outcome(11, "2", { line: 0.5 }), bare)).toBeNull();
  });
});

describe("combine", () => {
  it("multiplies odds and chances", () => {
    const c = combine([pick(2, 0.5), pick(1.5, 0.6)]);
    expect(c.odd).toBeCloseTo(3);
    expect(c.probability).toBeCloseTo(0.3);
  });
  it("has no chance when one pick is not covered by the model", () => {
    expect(combine([pick(2, 0.5), pick(1.5, null)]).probability).toBeNull();
  });
});

describe("isValue", () => {
  it("is true only when chance times odd is above 1", () => {
    expect(isValue(2.2, 0.5)).toBe(true);
    expect(isValue(1.8, 0.5)).toBe(false);
  });
});

describe("coldbetLeg", () => {
  const game: Game = {
    id: 7,
    league: "",
    leagueLogo: null,
    home: "A",
    away: "B",
    homeLogo: null,
    awayLogo: null,
    status: "",
    score: null,
    start: null,
    odds: null,
    markets: [
      { groupId: 136, name: "Score exact", outcomes: [outcome(731, "8.5", { exact: "2:1" })] },
      { groupId: 19, name: "BTTS", outcomes: [outcome(180, "1.9")] },
    ],
  };

  it("sends an exact score encoded, not 0 which would buy 0-0", () => {
    const leg = coldbetLeg(game, { gameId: 7, groupId: 136, outcomeKey: "731-" });
    expect(leg?.param).toBeCloseTo(2.001);
    const btts = coldbetLeg(game, { gameId: 7, groupId: 19, outcomeKey: "180-" });
    expect(btts).toMatchObject({ type: 180, param: 0, sport: "virtual" });
  });
});

describe("bestSelection", () => {
  const game: Game = {
    id: 7,
    league: "",
    leagueLogo: null,
    home: "A",
    away: "B",
    homeLogo: null,
    awayLogo: null,
    status: "",
    score: null,
    start: null,
    odds: null,
    markets: [
      { groupId: 1, name: "1X2", outcomes: [outcome(1, "1.6"), outcome(2, "3")] },
      {
        groupId: 8,
        name: "DC",
        outcomes: [outcome(4, "1.1"), outcome(5, "1.25", { blocked: true })],
      },
      { groupId: 19, name: "BTTS", outcomes: [outcome(181, "1.3")] },
    ],
  };

  it("picks the most likely open outcome with odd of at least 1.2", () => {
    expect(bestSelection(game, model)).toEqual({ gameId: 7, groupId: 19, outcomeKey: "181-" });
  });
  it("keeps only the chosen markets", () => {
    expect(bestSelection(game, model, new Set([1]))).toEqual({
      gameId: 7,
      groupId: 1,
      outcomeKey: "1-",
    });
  });
  it("keeps the wanted number of matches, most likely first", () => {
    const other: Game = {
      ...game,
      id: 8,
      markets: [{ groupId: 1, name: "1X2", outcomes: [outcome(2, "3")] }],
    };
    const models = new Map([
      [7, model],
      [8, model],
    ]);
    expect(modelCoupon([other, game], models, 1, null)).toEqual([
      { gameId: 7, groupId: 19, outcomeKey: "181-" },
    ]);
    expect(modelCoupon([other, game], models, 5, null)).toHaveLength(2);
  });
  it("keeps a match the model cannot price, with its shortest open odd", () => {
    expect(modelCoupon([game], new Map(), 1, null)).toEqual([
      { gameId: 7, groupId: 19, outcomeKey: "181-" },
    ]);
  });
  it("still fills the count when one prediction failed", () => {
    const other: Game = {
      ...game,
      id: 8,
      markets: [{ groupId: 1, name: "1X2", outcomes: [outcome(2, "3")] }],
    };
    const models = new Map<number, Prediction["prediction"] | null>([
      [7, model],
      [8, null],
    ]);
    expect(modelCoupon([game, other], models, 2, null)).toHaveLength(2);
  });
});

describe("coupon state", () => {
  function one(id: number, odd: string, blocked = false): Game {
    return {
      id,
      league: "",
      leagueLogo: null,
      home: `H${String(id)}`,
      away: `A${String(id)}`,
      homeLogo: null,
      awayLogo: null,
      status: "",
      score: null,
      start: null,
      odds: null,
      markets: [{ groupId: 1, name: "1X2", outcomes: [outcome(1, odd, { blocked })] }],
    };
  }

  it("keys the settings on what the user asked, not on the feed size", () => {
    expect(settingsKey(3, new Set([19, 1]))).toBe(settingsKey(3, new Set([1, 19])));
    expect(settingsKey(4, new Set([1]))).not.toBe(settingsKey(3, new Set([1])));
    expect(settingsKey(3, new Set())).not.toBe(settingsKey(3, new Set([1])));
  });

  it("prunes a frozen coupon of the legs it can no longer honour", () => {
    const legs = [
      { gameId: 1, groupId: 1, outcomeKey: "1-" },
      { gameId: 2, groupId: 1, outcomeKey: "1-" },
      { gameId: 9, groupId: 1, outcomeKey: "1-" },
      { gameId: 3, groupId: 1, outcomeKey: "1-" },
    ];
    expect(
      pruneSelections(legs, [one(1, "1.6"), one(2, "1.9"), one(3, "1.5", true)], null),
    ).toEqual([legs[0], legs[1]]);
  });

  it("drops a market the user unticked", () => {
    const s = { gameId: 1, groupId: 19, outcomeKey: "180-" };
    const g: Game = {
      ...one(1, "1.8"),
      markets: [{ groupId: 19, name: "BTTS", outcomes: [outcome(180, "1.8")] }],
    };
    expect(pruneSelections([s], [g], new Set([1]))).toEqual([]);
    expect(pruneSelections([s], [g], new Set([19]))).toEqual([s]);
  });

  it("complements an edited coupon with other matches, never the ones kept", () => {
    const models = new Map<number, Prediction["prediction"] | null>([
      [1, model],
      [2, model],
    ]);
    const kept = [{ gameId: 2, groupId: 1, outcomeKey: "1-" }];
    const filled = extendCoupon([one(1, "1.6"), one(2, "1.9")], models, 2, null, kept);
    expect(filled).toHaveLength(2);
    expect(filled[0]).toEqual(kept[0]);
    expect(new Set(filled.map((s) => s.gameId)).size).toBe(2);
    expect(filled[1]?.gameId).toBe(1);
    expect(extendCoupon([one(1, "1.6"), one(2, "1.9")], models, 1, null, kept)).toEqual(kept);
  });
});
