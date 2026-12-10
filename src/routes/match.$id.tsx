import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import type { ErrorComponentProps } from "@tanstack/react-router";
import type { ReactElement, ReactNode } from "react";
import type { Game } from "../lib/feed.functions";
import type { Prediction } from "../lib/prediction.functions";
import { firstHalfScores } from "../lib/half-time";
import { pickLabel } from "../lib/match-text";
import { feedQuery, loadFeed, loadPrediction, predictionQuery } from "../lib/queries";
import { siteOrigin } from "../lib/site.functions";

function findGame(games: Array<Game>, id: string): Game | undefined {
  return games.find((g) => String(g.id) === id);
}

export const Route = createFileRoute("/match/$id")({
  loader: async ({ context, params }) => {
    const feed = await loadFeed(context.queryClient);
    const game = findGame(feed.games, params.id);
    if (game === undefined) {
      throw notFound();
    }
    const prediction = await loadPrediction(context.queryClient, game);
    const origin = await siteOrigin();
    return { game, prediction, origin };
  },
  head: ({ loaderData, params }) => {
    const game = loaderData?.game;
    if (game === undefined) {
      return { meta: [{ title: "Pronostic — Foot TV" }] };
    }
    const model = loaderData?.prediction.data?.prediction ?? null;
    const confidence = model === null ? null : Math.round(model.confidence * 100);
    const pick = model === null ? null : pickLabel(model.pick, game.home, game.away);
    const description =
      model === null || confidence === null
        ? `${game.home} - ${game.away} : cotes, forme et marchés SEGA Football.`
        : `${pick} · confiance ${String(confidence)} % · ${game.league}. Pronostic du modèle Foot TV.`;
    const page = `${loaderData?.origin ?? ""}/match/${params.id}`;
    const image = `${loaderData?.origin ?? ""}/api/og/${params.id}`;
    return {
      meta: [
        { title: `${game.home} - ${game.away} · Pronostic Foot TV` },
        { name: "description", content: description },
        { name: "robots", content: "noindex" },
        { property: "og:title", content: `${game.home} - ${game.away}` },
        { property: "og:description", content: description },
        { property: "og:type", content: "article" },
        { property: "og:url", content: page },
        { property: "og:locale", content: "fr_FR" },
        { property: "og:image", content: image },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:image:alt", content: `${game.home} - ${game.away}` },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:image", content: image },
      ],
      links: [{ rel: "canonical", href: page }],
    };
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

function day(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

function oddNumber(odd: string | null): number | null {
  if (odd === null) {
    return null;
  }
  const value = Number(odd);
  return Number.isFinite(value) ? value : null;
}

// The model's chance against the bookmaker's odd: above 1 the bet is worth it.
function edgePct(p: number, oddValue: number | null): string | null {
  if (oddValue === null || oddValue <= 0) {
    return null;
  }
  const edge = Math.round((p * oddValue - 1) * 100);
  return `${edge >= 0 ? "+" : ""}${String(edge)} %`;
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

function OddsLine({ oddValue, p }: { oddValue: number | null; p: number }): ReactElement | null {
  const edge = edgePct(p, oddValue);
  if (oddValue === null || edge === null) {
    return null;
  }
  return (
    <p className="mt-0.5 flex justify-between gap-2 text-[11px] text-muted-foreground">
      <span>Cote {oddValue}</span>
      <span className={p * oddValue > 1 ? "font-semibold text-primary" : ""}>Valeur {edge}</span>
    </p>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }): ReactElement {
  return (
    <section className="rounded-xl border bg-card p-4">
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

const HANDICAP_LINES = [-1.5, -0.5, 0.5, 1.5];
const TEAM_TOTAL_LINES = new Set([0.5, 1.5, 2.5]);

function PredictionView({ game, p }: { game: Game; p: Prediction }): ReactElement {
  const pr = p.prediction;
  const markets = pr.markets;
  const doubleChance = markets?.doubleChance ?? {
    homeOrDraw: pr.probabilities.home + pr.probabilities.draw,
    homeOrAway: pr.probabilities.home + pr.probabilities.away,
    drawOrAway: pr.probabilities.draw + pr.probabilities.away,
  };
  const cells = pr.scoreDistribution ?? [];
  const maxCell = cells.reduce((max, cell) => Math.max(max, cell.p), 0);
  const grid = cells.filter((cell) => cell.home <= 5 && cell.away <= 5);
  const handicaps = markets?.handicaps;
  const totals = markets?.teamTotals;
  const teamRows =
    totals === undefined
      ? []
      : [
          ...totals.home.map((row) => ({ team: game.home, row })),
          ...totals.away.map((row) => ({ team: game.away, row })),
        ].filter((entry) => TEAM_TOTAL_LINES.has(entry.row.line));
  return (
    <div className="grid gap-3">
      <section className="rounded-xl border-2 border-primary bg-card p-5 text-center">
        <p className="text-xs text-muted-foreground">Pronostic du modèle</p>
        <p className="mt-1 text-2xl font-bold">{pickLabel(pr.pick, game.home, game.away)}</p>
        <p className="mt-1 text-sm text-primary">Confiance {pct(pr.confidence)}</p>
        <p className="mt-2 text-xs text-muted-foreground">
          Score le plus probable : {pr.topScores[0]?.score.replace(":", " - ") ?? "—"} · buts
          attendus {pr.expectedGoals.home.toFixed(2)} - {pr.expectedGoals.away.toFixed(2)}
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
          <div>
            <Bar label={`1 — ${game.home}`} value={pr.probabilities.home} />
            <OddsLine oddValue={oddNumber(game.odds?.home ?? null)} p={pr.probabilities.home} />
          </div>
          <div>
            <Bar label="X — Nul" value={pr.probabilities.draw} />
            <OddsLine oddValue={oddNumber(game.odds?.draw ?? null)} p={pr.probabilities.draw} />
          </div>
          <div>
            <Bar label={`2 — ${game.away}`} value={pr.probabilities.away} />
            <OddsLine oddValue={oddNumber(game.odds?.away ?? null)} p={pr.probabilities.away} />
          </div>
        </div>
        <p className="mt-3 text-[11px] text-muted-foreground">Double chance</p>
        <ul className="mt-1 grid grid-cols-3 gap-2 text-center text-[11px]">
          {[
            { label: "1X", value: doubleChance.homeOrDraw },
            { label: "12", value: doubleChance.homeOrAway },
            { label: "X2", value: doubleChance.drawOrAway },
          ].map((entry) => (
            <li key={entry.label} className="rounded-md bg-muted px-1 py-1.5">
              <span className="block font-semibold tabular-nums">{pct(entry.value)}</span>
              <span className="text-muted-foreground">{entry.label}</span>
            </li>
          ))}
        </ul>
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
      {teamRows.length > 0 && (
        <Card title="Total de buts par équipe">
          <table className="w-full text-left text-xs">
            <thead className="text-muted-foreground">
              <tr className="border-b">
                <th className="py-1.5 font-medium">Équipe</th>
                <th className="py-1.5 font-medium">Ligne</th>
                <th className="py-1.5 text-right font-medium">Plus</th>
                <th className="py-1.5 text-right font-medium">Moins</th>
              </tr>
            </thead>
            <tbody>
              {teamRows.map((entry) => (
                <tr key={`${entry.team}-${String(entry.row.line)}`} className="border-b">
                  <td className="max-w-24 truncate py-1.5">{entry.team}</td>
                  <td className="py-1.5 tabular-nums">{entry.row.line}</td>
                  <td className="py-1.5 text-right tabular-nums">{pct(entry.row.over)}</td>
                  <td className="py-1.5 text-right tabular-nums">{pct(entry.row.under)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {handicaps !== undefined && (
        <Card title="Handicaps">
          <table className="w-full text-left text-xs">
            <thead className="text-muted-foreground">
              <tr className="border-b">
                <th className="py-1.5 font-medium">Ligne</th>
                <th className="py-1.5 text-right font-medium">
                  <span className="block max-w-24 truncate">{game.home}</span>
                  <span className="block">gagne</span>
                </th>
                <th className="py-1.5 text-right font-medium">
                  <span className="block max-w-24 truncate">{game.away}</span>
                  <span className="block">gagne</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {HANDICAP_LINES.map((line) => {
                const home = handicaps.home.find((row) => Math.abs(row.line - line) < 0.001);
                const away = handicaps.away.find((row) => Math.abs(row.line - line) < 0.001);
                return (
                  <tr key={line} className="border-b">
                    <td className="py-1.5 tabular-nums">{line > 0 ? `+${String(line)}` : line}</td>
                    <td className="py-1.5 text-right tabular-nums">
                      {home === undefined ? "—" : pct(home.win)}
                    </td>
                    <td className="py-1.5 text-right tabular-nums">
                      {away === undefined ? "—" : pct(away.win)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-muted-foreground">
            Chance de gagner le pari handicap appliqué à chaque équipe.
          </p>
        </Card>
      )}
      <Card title="Les deux équipes marquent">
        <div className="grid gap-3">
          <Bar label="Oui" value={pr.bothTeamsScore} />
          <Bar label="Non" value={1 - pr.bothTeamsScore} />
        </div>
      </Card>
      {markets !== undefined && (
        <Card title="Pair / impair">
          <div className="grid gap-3">
            <Bar label="Pair" value={markets.parity.even} />
            <Bar label="Impair" value={markets.parity.odd} />
          </div>
        </Card>
      )}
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
      {grid.length > 0 && (
        <Card title="Distribution des scores">
          <ul className="grid grid-cols-6 gap-1 text-center text-[11px]">
            {grid.map((cell) => (
              <li
                key={`${String(cell.home)}-${String(cell.away)}`}
                className="relative overflow-hidden rounded-md border px-1 py-1.5"
              >
                <span
                  aria-hidden
                  className="absolute inset-0 bg-primary"
                  style={{ opacity: maxCell === 0 ? 0 : 0.06 + 0.7 * (cell.p / maxCell) }}
                />
                <span className="relative block font-mono font-semibold">
                  {cell.home}-{cell.away}
                </span>
                <span className="relative block text-muted-foreground">{pct(cell.p)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-muted-foreground">
            Buts {game.home} - {game.away}, domicile en premier.
          </p>
        </Card>
      )}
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
      <Card title="Le modèle">
        <dl className="grid gap-1 text-xs">
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">Ligue</dt>
            <dd className="truncate text-right">{p.model.league}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">Matchs appris</dt>
            <dd className="tabular-nums">{p.model.matches.toLocaleString("fr-FR")}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">Période</dt>
            <dd className="tabular-nums">
              {day(p.model.from)} → {day(p.model.to)}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">Moyenne de buts</dt>
            <dd className="tabular-nums">{p.model.avgGoals.toFixed(2)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">Backtest</dt>
            <dd className="tabular-nums">
              {pct(p.model.backtest.accuracy)} sur {p.model.backtest.tested.toLocaleString("fr-FR")}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-muted-foreground">Hasard · log loss</dt>
            <dd className="tabular-nums">
              {pct(p.model.backtest.baseline)} · {p.model.backtest.logloss.toFixed(3)}
            </dd>
          </div>
        </dl>
        <p className="mt-2 text-[11px] text-muted-foreground">
          Couverts : {p.model.marketCoverage.supported.join(", ")}.
        </p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          {p.model.marketCoverage.availability}
        </p>
      </Card>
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
