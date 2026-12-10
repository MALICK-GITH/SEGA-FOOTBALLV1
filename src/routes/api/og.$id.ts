import { createFileRoute } from "@tanstack/react-router";
import { loadGames } from "../../lib/feed.functions";
import { matchOgPng } from "../../lib/match-og";
import { pickLabel } from "../../lib/match-text";
import { loadPrediction } from "../../lib/prediction.functions";
import { predictionInput } from "../../lib/queries";

// The share image for one match: drawn here, cached at the edge, and pointed at by the match page's
// og:image so a link pasted in Telegram gets a real card instead of a bare title.
export const Route = createFileRoute("/api/og/$id")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const feed = await loadGames();
        const game = feed.games.find((g) => String(g.id) === params.id);
        if (game === undefined) {
          return new Response("Match introuvable", { status: 404 });
        }
        const answer = await loadPrediction(predictionInput(game));
        const model = answer.data === null ? null : answer.data.prediction;
        const png = await matchOgPng({
          home: game.home,
          away: game.away,
          league: game.league === "" ? null : game.league,
          score: game.score,
          pick: model === null ? null : pickLabel(model.pick, game.home, game.away),
          confidence: model === null ? null : model.confidence,
        });
        return new Response(png, {
          headers: {
            "Content-Type": "image/png",
            "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
          },
        });
      },
    },
  },
});
