import { queryOptions } from "@tanstack/react-query";
import { getFeed } from "./feed.functions";
import type { FeedResult, Game } from "./feed.functions";
import { getPrediction } from "./prediction.functions";
import type { PredictionInput, PredictionResult } from "./prediction.functions";

export const feedQuery = queryOptions<FeedResult>({
  queryKey: ["feed"],
  queryFn: () => getFeed(),
  refetchInterval: 30_000,
  retry: 3,
});

export function predictionInput(game: Game): PredictionInput {
  if (game.score === null) {
    return { home: game.home, away: game.away };
  }
  const score = game.score.replace(" - ", ":");
  const minute = /(\d+)'/u.exec(game.status)?.[1];
  if (minute === undefined) {
    return { home: game.home, away: game.away, score };
  }
  const remaining = Math.min(1, Math.max(0, 1 - Number(minute) / 90));
  return { home: game.home, away: game.away, score, remaining };
}

type PredictionKey = ["prediction", number, string, number];

const predictionOptions = (queryKey: PredictionKey, input: PredictionInput) =>
  queryOptions<PredictionResult, Error, PredictionResult, PredictionKey>({
    queryKey,
    queryFn: () => getPrediction({ data: input }),
  });

export function predictionQuery(game: Game): ReturnType<typeof predictionOptions> {
  const input = predictionInput(game);
  return predictionOptions(
    ["prediction", game.id, input.score ?? "", input.remaining ?? -1],
    input,
  );
}
