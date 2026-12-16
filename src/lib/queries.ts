import { queryOptions } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { getFeed } from "./feed.functions";
import type { FeedResult, Game } from "./feed.functions";
import { getPrediction } from "./prediction.functions";
import type { PredictionInput, PredictionResult } from "./prediction.functions";

/** How long a feed answer counts as fresh; the pages refetch on the same beat. */
export const FEED_STALE_MS = 30_000;

export const feedQuery = queryOptions<FeedResult>({
  queryKey: ["feed"],
  queryFn: () => getFeed(),
  // Fresh for one beat: a page seeded by the server renders its own data on hydration instead of
  // refetching into a different score, then follows the same beat as the refetch interval.
  staleTime: FEED_STALE_MS,
  refetchInterval: FEED_STALE_MS,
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
    // The key already carries the score and the minute, so the same key means the same question:
    // keep the answer for one beat instead of asking again the moment the page hydrates.
    staleTime: FEED_STALE_MS,
  });

export function predictionQuery(game: Game): ReturnType<typeof predictionOptions> {
  const input = predictionInput(game);
  return predictionOptions(
    ["prediction", game.id, input.score ?? "", input.remaining ?? -1],
    input,
  );
}

// What the route loaders ask for: cached data while it is fresh, a fetch once it is not. The key
// carries the score and the minute, so a fresh answer is the answer to the same question, and the
// client hydrates on the server's numbers instead of asking again with a slightly different feed.
export function loadFeed(queryClient: QueryClient): Promise<FeedResult> {
  return queryClient.ensureQueryData({ ...feedQuery, staleTime: FEED_STALE_MS });
}

export function loadPrediction(queryClient: QueryClient, game: Game): Promise<PredictionResult> {
  return queryClient.ensureQueryData(predictionQuery(game));
}
