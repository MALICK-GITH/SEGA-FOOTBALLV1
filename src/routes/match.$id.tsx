import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import type { ErrorComponentProps } from "@tanstack/react-router";
import type { ReactElement } from "react";
import type { Game } from "../lib/feed.functions";
import type { Prediction } from "../lib/prediction.functions";
import { firstHalfScores } from "../lib/half-time";
import { feedQuery, predictionQuery } from "../lib/queries";

function findGame(games: Array<Game>, id: string): Game | undefined {
  return games.find((g) => String(g.id) === id);
}

export const Route = createFileRoute("/match/$id")({
  head: () => ({
    meta: [{ title: "Pronostic — Foot TV" }, { name: "robots", content: "noindex" }],
  }),
  loader: async ({ context, params }) => {
    const feed = await context.queryClient.ensureQueryData(feedQuery);
    const game = findGame(feed.games, params.id);
    if (game === undefined) {
      throw notFound();
    }
    await context.queryClient.ensureQueryData(predictionQuery(game));
  },
  component: MatchPage,
  errorComponent: MatchError,
  notFoundComponent: () => (
    <main className="mx-auto max-w-3xl p-8 text-center">
      <p>Ce match n'est plus en cours.</p>
      <Link to="/" className="mt-4 inline-block text-primary">
        ← Retour aux matchs
      </Link>
    </main>
  ),
});

function MatchError({ reset }: ErrorComponentProps): ReactElement {
  const router = useRouter();
  return (
    <main className="mx-auto max-w-3xl p-8 text-center">
      <p>Impossible de charger le pronostic.</p>
      <button
        type="button"
        onClick={() => {
          void router.invalidate().then(reset);
        }}
        className="mt-4 rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground"
      >
        Réessayer
      </button>
    </main>
  );
}

function pct(p: number): string {
  return `${String(Math.round(p * 100))} %`;
}

function pickLabel(pick: string, game: Game): string {
  if (pick === "1") {
    return `Victoire ${game.home}`;
  }
  if (pick === "2") {
    return `Victoire ${game.away}`;
  }
  return "Match nul";
}

function Bar({ label, value }: { label: string; value: number }): ReactElement {
  return (
    <div>
      <div className="mb-1 flex justify-between gap-2 text-xs">
        <span className="min-w-0 truncate">{label}</span>
        <span className="font-semibold tabular-nums">{pct(value)}</span>
      </div>
      <div className="h-2 rounded-full bg-muted">
        <div
          className="h-2 rounded-full bg-primary"
          style={{ width: pct(value).replace(" ", "") }}
        />
      </div>
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactElement }): ReactElement {
  return (
    <section className="rounded-xl border bg-card p-4">
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function PredictionView({ game, p }: { game: Game; p: Prediction }): ReactElement {
  const pr = p.prediction;
  return (
    <div className="grid gap-3">
      <section className="rounded-xl border-2 border-primary bg-card p-5 text-center">
        <p className="text-xs text-muted-foreground">Pronostic du modèle</p>
        <p className="mt-1 text-2xl font-bold">{pickLabel(pr.pick, game)}</p>
        <p className="mt-1 text-sm text-primary">Confiance {pct(pr.confidence)}</p>
        <p className="mt-2 text-xs text-muted-foreground">
          Score le plus probable : {pr.topScores[0]?.score.replace(":", " - ") ?? "—"}
        </p>
      </section>
      <Card title="IA — Scores exacts probables à la mi-temps">
        <ul className="grid grid-cols-2 gap-2 text-center">
          {firstHalfScores(pr).map((s) => (
            <li key={s.score} className="rounded-md bg-muted p-3">
              <span className="block text-xl font-bold tabular-nums">
                {s.score.replace(":", " - ")}
              </span>
              <span className="text-xs text-muted-foreground">{pct(s.p)}</span>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Probabilités 1 · X · 2">
        <div className="grid gap-3">
          <Bar label={`1 — ${game.home}`} value={pr.probabilities.home} />
          <Bar label="X — Nul" value={pr.probabilities.draw} />
          <Bar label={`2 — ${game.away}`} value={pr.probabilities.away} />
        </div>
      </Card>
      <Card title="Buts attendus">
        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-md bg-muted p-2">
            <p className="truncate text-xs text-muted-foreground">{game.home}</p>
            <p className="font-bold tabular-nums">{pr.expectedGoals.home.toFixed(2)}</p>
          </div>
          <div className="rounded-md bg-muted p-2">
            <p className="truncate text-xs text-muted-foreground">{game.away}</p>
            <p className="font-bold tabular-nums">{pr.expectedGoals.away.toFixed(2)}</p>
          </div>
        </div>
      </Card>
      <Card title="Total de buts">
        <ul className="grid gap-2 text-xs">
          {pr.overUnder.map((o) => (
            <li key={o.line} className="grid grid-cols-3 gap-2 rounded-md bg-muted px-2 py-1.5">
              <span className="font-semibold">{o.line}</span>
              <span>Plus : {pct(o.over)}</span>
              <span>Moins : {pct(o.under)}</span>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Les deux équipes marquent">
        <div className="grid gap-3">
          <Bar label="Oui" value={pr.bothTeamsScore} />
          <Bar label="Non" value={1 - pr.bothTeamsScore} />
        </div>
      </Card>
      <Card title="Scores exacts les plus probables">
        <ul className="grid grid-cols-5 gap-2 text-center text-xs">
          {pr.topScores.map((s) => (
            <li key={s.score} className="rounded-md bg-muted px-1 py-1.5">
              <span className="block font-semibold">{s.score.replace(":", "-")}</span>
              <span className="text-muted-foreground">{pct(s.p)}</span>
            </li>
          ))}
        </ul>
      </Card>
      {pr.h2h !== undefined && (
        <Card title={`Confrontations passées (${String(pr.h2h.played)})`}>
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-md bg-muted p-2">
              <p className="truncate text-muted-foreground">{game.home}</p>
              <p className="font-bold">{pr.h2h.homeWins}</p>
            </div>
            <div className="rounded-md bg-muted p-2">
              <p className="text-muted-foreground">Nuls</p>
              <p className="font-bold">{pr.h2h.draws}</p>
            </div>
            <div className="rounded-md bg-muted p-2">
              <p className="truncate text-muted-foreground">{game.away}</p>
              <p className="font-bold">{pr.h2h.awayWins}</p>
            </div>
          </div>
        </Card>
      )}
      {pr.form !== undefined && (
        <Card title="Forme récente (10 derniers)">
          <div className="grid gap-1 text-xs">
            <p className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
              <span className="truncate">{game.home}</span>
              <span className="font-mono tracking-widest">{pr.form.home}</span>
            </p>
            <p className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
              <span className="truncate">{game.away}</span>
              <span className="font-mono tracking-widest">{pr.form.away}</span>
            </p>
          </div>
        </Card>
      )}
      <p className="text-center text-xs text-muted-foreground">
        Modèle basé sur {p.model.matches.toLocaleString("fr-FR")} matchs
        {p.model.backtest === undefined ? "" : ` · précision ${pct(p.model.backtest.accuracy)}`}
      </p>
    </div>
  );
}

function MatchPage(): ReactElement {
  const { id } = Route.useParams();
  const { data: feed } = useSuspenseQuery(feedQuery);
  const game = findGame(feed.games, id);
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 py-6">
      <Link to="/" className="text-sm text-primary">
        ← Retour aux matchs
      </Link>
      {game === undefined ? (
        <p className="mt-6 text-center">Ce match n'est plus en cours.</p>
      ) : (
        <MatchBody game={game} />
      )}
    </main>
  );
}

function MatchBody({ game }: { game: Game }): ReactElement {
  const { data } = useSuspenseQuery(predictionQuery(game));
  return (
    <>
      <header className="my-4 rounded-xl border bg-card p-4 text-center">
        <p className="truncate text-xs text-muted-foreground">{game.league}</p>
        <h1 className="mt-1 text-lg font-bold">
          {game.home} {game.score ?? "vs"} {game.away}
        </h1>
        {game.status !== "" && <p className="mt-1 text-xs text-primary">{game.status}</p>}
      </header>
      {data.data === null ? (
        <p className="rounded-xl border p-6 text-center">{data.error}</p>
      ) : (
        <PredictionView game={game} p={data.data} />
      )}
    </>
  );
}
