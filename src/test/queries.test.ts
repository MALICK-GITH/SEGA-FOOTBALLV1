import { describe, expect, it } from "vitest";

import type { Game } from "@/lib/feed.functions";
import { FEED_STALE_MS, feedQuery, predictionInput, predictionQuery } from "@/lib/queries";

function game(overrides: Partial<Game> = {}): Game {
  return {
    id: 778_623_081,
    league: "Soccer League",
    leagueLogo: null,
    home: "GuinÃ©e",
    away: "CorÃ©e",
    homeLogo: null,
    awayLogo: null,
    status: "1ÃˆRE MI-TEMPS Â· 12'",
    score: "1 - 1",
    start: null,
    odds: null,
    markets: [],
    ...overrides,
  };
}

describe("predictionInput", () => {
  it("asks without a score before kick-off", () => {
    expect(predictionInput(game({ score: null }))).toEqual({ home: "GuinÃ©e", away: "CorÃ©e" });
  });
  it("carries the score in the API's notation", () => {
    expect(predictionInput(game({ status: "1ÃˆRE MI-TEMPS" }))).toEqual({
      home: "GuinÃ©e",
      away: "CorÃ©e",
      score: "1:1",
    });
  });
  it("turns the live minute into the share of the match still to play", () => {
    expect(predictionInput(game())).toEqual({
      home: "GuinÃ©e",
      away: "CorÃ©e",
      score: "1:1",
      remaining: 1 - 12 / 90,
    });
  });
  it("never asks for less than nothing or more than the whole match", () => {
    expect(predictionInput(game({ status: "2ÃˆME MI-TEMPS Â· 95'" })).remaining).toBe(0);
    expect(predictionInput(game({ status: "1ÃˆRE MI-TEMPS Â· 0'" })).remaining).toBe(1);
  });
});

describe("predictionQuery", () => {
  it("keys the answer by game, score and minute, so a new score is a new question", () => {
    expect(predictionQuery(game()).queryKey).toEqual(["prediction", 778_623_081, "1:1", 1 - 12 / 90]);
    expect(predictionQuery(game({ score: null })).queryKey).toEqual([
      "prediction",
      778_623_081,
      "",
      -1,
    ]);
    expect(predictionQuery(game({ score: "2 - 1" })).queryKey[2]).toBe("2:1");
  });
  it("keeps the answer as fresh as the feed beat, so hydration reuses it", () => {
    expect(predictionQuery(game()).staleTime).toBe(FEED_STALE_MS);
    expect(feedQuery.staleTime).toBe(FEED_STALE_MS);
    expect(feedQuery.refetchInterval).toBe(FEED_STALE_MS);
  });
});
