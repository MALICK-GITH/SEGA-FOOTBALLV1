import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import type { ErrorComponentProps } from "@tanstack/react-router";
import type { ReactElement, ReactNode } from "react";
import type { Game } from "../lib/feed.functions";
import type { Markets, Prediction, PredictionModel } from "../lib/prediction.functions";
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
    <main className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center px-4 text-center">
      <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
        match terminé
      </p>
      <h1 className="mt-3 text-xl font-bold tracking-tight">Ce match n&apos;est plus en cours.</h1>
      <Link
        to="/"
        className="mt-6 inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition-colors hover:bg-muted"
      >
        <span aria-hidden>←</span> Retour aux matchs
      </Link>
    </main>
  ),
});

function MatchError({ reset }: ErrorComponentProps): ReactElement {
  const router = useRouter();
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center px-4 text-center">
      <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
        erreur
      </p>
      <h1 className="mt-3 text-xl font-bold tracking-tight">
        Impossible de charger le pronostic.
      </h1>
      <button
        type="button"
        onClick={() => {
          void router.invalidate().then(reset);
        }}
        className="mt-6 rounded-full bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
      >
        Réessayer
      </button>
    </main>
  );
}

function pct(p: number): string {
  return `${String(Math.round(p * 100))} %`;
}

function width(p: number): string {
  return `${String(Math.round(p * 100))}%`;
}

function day(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

function startTime(start: number | null): string {
  if (start === null) {
    return "à venir";
  }
  const date = new Date(start > 1e12 ? start : start * 1000);
  return new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(date);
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

function Kicker({ children }: { children: ReactNode }): ReactElement {
  return (
    <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
      {children}
    </p>
  );
}

function Section({
  index,
  title,
  note,
  children,
}: {
  index: string;
  title: string;
  note?: string;
  children: ReactNode;
}): ReactElement {
  return (
    <section className="rounded-2xl border bg-card p-4 sm:p-5">
      <header className="mb-4 flex items-baseline gap-3 border-b pb-2.5">
        <span className="font-mono text-[10px] font-bold tracking-[0.2em] text-primary">{index}</span>
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em]">{title}</h2>
      </header>
      {children}
      {note !== undefined && (
        <p className="mt-3 text-[10px] leading-relaxed text-muted-foreground">{note}</p>
      )}
    </section>
  );
}

function Meter({
  label,
  value,
  odd,
}: {
  label: string;
  value: number;
  odd: number | null;
}): ReactElement {
  const edge = edgePct(value, odd);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 truncate text-xs font-medium">{label}</span>
        <span className="font-mono text-sm font-semibold tabular-nums">{pct(value)}</span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-linear-to-r from-primary/70 to-primary"
          style={{ width: width(value) }}
        />
      </div>
      {odd !== null && edge !== null && (
        <p className="mt-1 flex items-baseline justify-between text-[10px] text-muted-foreground">
          <span>
            Cote <span className="font-mono">{odd.toFixed(2)}</span>
          </span>
          <span className={value * odd > 1 ? "font-semibold text-hack" : ""}>Valeur {edge}</span>
        </p>
      )}
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }): ReactElement {
  return (
    <div className="rounded-xl border bg-muted/40 px-2 py-2 text-center">
      <p className="truncate text-[9px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 font-mono text-sm font-semibold tabular-nums">{value}</p>
    </div>
  );
}

const HEAD_ROW = "border-b border-border/70 text-[9px] font-semibold uppercase tracking-[0.14em]";
const CELL_ROW = "border-b border-border/40 last:border-b-0";

function Crest({ src, alt }: { src: string | null; alt: string }): ReactElement {
  if (src === null) {
    return <div className="size-12 shrink-0 rounded-2xl bg-muted sm:size-14" aria-hidden />;
  }
  return (
    <img
      src={src}
      alt={alt}
      width={56}
      height={56}
      className="size-12 shrink-0 object-contain drop-shadow-sm sm:size-14"
    />
  );
}

function Team({
  name,
  logo,
  side,
}: {
  name: string;
  logo: string | null;
  side: "home" | "away";
}): ReactElement {
  const layout =
    side === "home"
      ? "sm:flex-row sm:justify-end sm:text-right"
      : "sm:flex-row-reverse sm:justify-start sm:text-left";
  const label = side === "home" ? "sm:text-right" : "sm:text-left";
  return (
    <div className={`flex min-w-0 flex-col items-center gap-2.5 sm:gap-3 ${layout}`}>
      <Crest src={logo} alt={name} />
      <p className={`text-center text-sm font-semibold leading-tight tracking-tight ${label}`}>
        {name}
      </p>
    </div>
  );
}

function Scoreboard({ game }: { game: Game }): ReactElement {
  const live = game.score !== null;
  return (
    <section className="mt-4 overflow-hidden rounded-3xl border bg-card motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300">
      <span
        aria-hidden
        className="block h-px w-full bg-linear-to-r from-transparent via-primary/60 to-transparent"
      />
      <div className="flex items-center justify-between gap-3 px-5 py-3">
        <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
          {game.leagueLogo !== null && (
            <img
              src={game.leagueLogo}
              alt=""
              width={16}
              height={16}
              className="size-4 shrink-0 object-contain"
            />
          )}
          <span className="truncate text-[10px] font-semibold uppercase tracking-[0.16em]">
            {game.league}
          </span>
        </span>
        <span
          suppressHydrationWarning
          className={
            live
              ? "flex shrink-0 items-center gap-1.5 rounded-full bg-hack/10 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-hack"
              : "shrink-0 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground"
          }
        >
          {live && <span className="size-1.5 animate-pulse rounded-full bg-hack" aria-hidden />}
          {live ? game.status || "en direct" : startTime(game.start)}
        </span>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 px-5 pb-7 pt-3 sm:gap-6 sm:px-8">
        <Team name={game.home} logo={game.homeLogo} side="home" />
        <div className="text-center">
          <p
            className={
              live
                ? "rounded-2xl bg-terminal px-3.5 py-2 font-mono text-2xl font-bold tabular-nums text-background sm:text-3xl"
                : "font-mono text-xl font-bold uppercase tracking-[0.2em] text-muted-foreground sm:text-2xl"
            }
          >
            {game.score ?? "vs"}
          </p>
          <p className="mt-2 text-[9px] uppercase tracking-[0.24em] text-muted-foreground">
            {live ? "en cours" : "coup d'envoi"}
          </p>
        </div>
        <Team name={game.away} logo={game.awayLogo} side="away" />
      </div>
      {game.odds !== null && (
        <dl className="grid grid-cols-3 border-t">
          {[
            { label: "1", value: game.odds.home },
            { label: "X", value: game.odds.draw },
            { label: "2", value: game.odds.away },
          ].map(({ label, value }) => (
            <div
              key={label}
              className="border-r border-border/60 px-2 py-2.5 text-center last:border-r-0"
            >
              <dt className="font-mono text-[9px] uppercase tracking-[0.2em] text-muted-foreground">
                {label}
              </dt>
              <dd className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                {value ?? "—"}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

function Verdict({ game, pr }: { game: Game; pr: PredictionModel }): ReactElement {
  const topScore = pr.topScores[0]?.score.replace(":", " - ") ?? "—";
  const total = pr.expectedGoals.home + pr.expectedGoals.away;
  return (
    <section className="mt-4 overflow-hidden rounded-3xl bg-terminal text-background motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-300">
      <div className="grid gap-6 p-5 sm:grid-cols-[minmax(0,1fr)_10rem] sm:items-end sm:p-7">
        <div className="min-w-0">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.3em] text-hack">
            Verdict du modèle
          </p>
          <h2 className="mt-3 text-2xl font-extrabold leading-[1.1] tracking-tight sm:text-4xl">
            {pickLabel(pr.pick, game.home, game.away)}
          </h2>
          <p className="mt-3 text-[11px] leading-relaxed text-background/60">
            Score le plus probable <span className="font-mono text-background">{topScore}</span>
            <span className="mx-2 text-background/25" aria-hidden>
              /
            </span>
            Buts attendus{" "}
            <span className="font-mono text-background">
              {pr.expectedGoals.home.toFixed(2)} — {pr.expectedGoals.away.toFixed(2)}
            </span>
          </p>
        </div>
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-background/50">
              Confiance
            </span>
            <span className="font-mono text-lg font-bold tabular-nums text-hack">
              {pct(pr.confidence)}
            </span>
          </div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-white/15">
            <div
              className="h-full rounded-full bg-hack"
              style={{ width: width(pr.confidence) }}
            />
          </div>
        </div>
      </div>
      <dl className="grid grid-cols-3 divide-x divide-white/10 border-t border-white/10 text-center">
        {[
          { label: `Buts ${game.home}`, value: pr.expectedGoals.home.toFixed(2) },
          { label: `Buts ${game.away}`, value: pr.expectedGoals.away.toFixed(2) },
          { label: "Total attendu", value: total.toFixed(2) },
        ].map((entry) => (
          <div key={entry.label} className="min-w-0 px-2 py-3">
            <dt className="truncate text-[9px] uppercase tracking-[0.16em] text-background/45">
              {entry.label}
            </dt>
            <dd className="mt-1 font-mono text-sm font-semibold tabular-nums">{entry.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const HANDICAP_LINES = [-1.5, -0.5, 0.5, 1.5];
const TEAM_TOTAL_LINES = new Set([0.5, 1.5, 2.5]);

function teamTotalRows(
  team: string,
  lines: ReadonlyArray<{ line: number; over: number; under: number }>,
): Array<{ team: string; line: number; over: number; under: number }> {
  return lines.flatMap((row) =>
    TEAM_TOTAL_LINES.has(row.line)
      ? [{ team, line: row.line, over: row.over, under: row.under }]
      : [],
  );
}

function formChips(form: string): Array<ReactElement> {
  return Array.from(form).map((letter, index) => {
    const win = letter === "W" || letter === "V";
    const loss = letter === "L";
    const label = win ? "V" : loss ? "D" : "N";
    const tone = win
      ? "bg-hack/15 text-hack"
      : loss
        ? "bg-destructive/10 text-destructive"
        : "bg-muted text-muted-foreground";
    return (
      <span
        key={`${String(index)}-${letter}`}
        className={`inline-flex size-5 items-center justify-center rounded font-mono text-[10px] font-semibold ${tone}`}
      >
        {label}
      </span>
    );
  });
}

function Probabilities({
  game,
  pr,
  doubleChance,
}: {
  game: Game;
  pr: PredictionModel;
  doubleChance: { homeOrDraw: number; homeOrAway: number; drawOrAway: number };
}): ReactElement {
  return (
    <Section index="01" title="Probabilités 1 · X · 2">
      <div className="grid gap-4">
        <Meter
          label={`1 — ${game.home}`}
          value={pr.probabilities.home}
          odd={oddNumber(game.odds?.home ?? null)}
        />
        <Meter
          label="X — Nul"
          value={pr.probabilities.draw}
          odd={oddNumber(game.odds?.draw ?? null)}
        />
        <Meter
          label={`2 — ${game.away}`}
          value={pr.probabilities.away}
          odd={oddNumber(game.odds?.away ?? null)}
        />
      </div>
      <p className="mt-4 text-[9px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        Double chance
      </p>
      <ul className="mt-2 grid grid-cols-3 gap-2">
        {[
          { label: "1X", value: doubleChance.homeOrDraw },
          { label: "12", value: doubleChance.homeOrAway },
          { label: "X2", value: doubleChance.drawOrAway },
        ].map((entry) => (
          <li key={entry.label}>
            <Tile label={entry.label} value={pct(entry.value)} />
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Goals({
  pr,
  parity,
}: {
  pr: PredictionModel;
  parity: { even: number; odd: number } | null;
}): ReactElement {
  return (
    <Section index="02" title="Buts">
      <ul className="grid gap-1.5">
        {pr.overUnder.map((o) => (
          <li key={o.line} className="rounded-xl bg-muted/40 px-3 py-2">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-mono text-xs font-semibold tabular-nums">
                {o.line.toFixed(1)}
              </span>
              <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                plus <span className="font-semibold text-foreground">{pct(o.over)}</span> · moins{" "}
                {pct(1 - o.over)}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-border">
              <div className="h-full rounded-full bg-primary" style={{ width: width(o.over) }} />
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Meter label="Les deux marquent — oui" value={pr.bothTeamsScore} odd={null} />
        <Meter label="Les deux marquent — non" value={1 - pr.bothTeamsScore} odd={null} />
      </div>
      {parity !== null && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Meter label="Pair" value={parity.even} odd={null} />
          <Meter label="Impair" value={parity.odd} odd={null} />
        </div>
      )}
      <p className="mt-3 text-[10px] text-muted-foreground">
        Taux « plus » du modèle pour chaque ligne de total de buts du match.
      </p>
    </Section>
  );
}

function TeamTotals({
  game,
  rows,
}: {
  game: Game;
  rows: Array<{ team: string; line: number; over: number; under: number }>;
}): ReactElement | null {
  if (rows.length === 0) {
    return null;
  }
  const groups = [game.home, game.away].map((team) => ({
    team,
    lines: rows.filter((row) => row.team === team),
  }));
  return (
    <Section index="03" title="Totaux par équipe">
      <table className="w-full text-left text-xs">
        <thead className="text-muted-foreground">
          <tr className={HEAD_ROW}>
            <th className="pb-2 font-semibold">Équipe</th>
            <th className="pb-2 font-semibold">Ligne</th>
            <th className="pb-2 text-right font-semibold">Plus</th>
            <th className="pb-2 text-right font-semibold">Moins</th>
          </tr>
        </thead>
        <tbody>
          {groups.map((group) =>
            group.lines.map((row, index) => (
              <tr key={`${group.team}-${String(row.line)}`} className={CELL_ROW}>
                {index === 0 && (
                  <td
                    rowSpan={group.lines.length}
                    className="border-r border-border/40 pr-2 align-middle text-xs font-medium"
                  >
                    <span className="block max-w-28 truncate">{group.team}</span>
                  </td>
                )}
                <td className="px-2 py-2 font-mono tabular-nums">{row.line.toFixed(1)}</td>
                <td className="py-2 text-right font-mono tabular-nums">{pct(row.over)}</td>
                <td className="py-2 text-right font-mono tabular-nums text-muted-foreground">
                  {pct(row.under)}
                </td>
              </tr>
            )),
          )}
        </tbody>
      </table>
      <p className="mt-3 text-[10px] text-muted-foreground">
        Buts marqués par {game.home} et par {game.away}, séparément.
      </p>
    </Section>
  );
}

function Handicaps({
  game,
  handicaps,
}: {
  game: Game;
  handicaps: Markets["handicaps"] | undefined;
}): ReactElement | null {
  if (handicaps === undefined) {
    return null;
  }
  return (
    <Section index="04" title="Handicaps">
      <table className="w-full text-left text-xs">
        <thead className="text-muted-foreground">
          <tr className={HEAD_ROW}>
            <th className="pb-2 font-semibold">Ligne</th>
            <th className="max-w-28 truncate pb-2 text-right font-semibold">{game.home}</th>
            <th className="max-w-28 truncate pb-2 text-right font-semibold">{game.away}</th>
          </tr>
        </thead>
        <tbody>
          {HANDICAP_LINES.map((line) => {
            const home = handicaps.home.find((row) => Math.abs(row.line - line) < 0.001);
            const away = handicaps.away.find((row) => Math.abs(row.line - line) < 0.001);
            return (
              <tr key={line} className={CELL_ROW}>
                <td className="py-2 font-mono tabular-nums">
                  {line > 0 ? `+${String(line)}` : String(line)}
                </td>
                <td className="py-2 text-right font-mono tabular-nums">
                  {home === undefined ? "—" : pct(home.win)}
                </td>
                <td className="py-2 text-right font-mono tabular-nums">
                  {away === undefined ? "—" : pct(away.win)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-3 text-[10px] text-muted-foreground">
        Chance de gagner le pari, handicap appliqué à chaque équipe.
      </p>
    </Section>
  );
}

function ExactScores({ pr }: { pr: PredictionModel }): ReactElement {
  const cells = pr.scoreDistribution ?? [];
  const maxCell = cells.reduce((max, cell) => Math.max(max, cell.p), 0);
  const grid = cells.filter((cell) => cell.home <= 5 && cell.away <= 5);
  return (
    <Section index="05" title="Scores exacts">
      <ul className="grid grid-cols-5 gap-1.5 text-center">
        {pr.topScores.map((s) => (
          <li key={s.score} className="rounded-xl border bg-muted/40 px-1 py-2">
            <span className="block font-mono text-xs font-semibold tabular-nums">
              {s.score.replace(":", "-")}
            </span>
            <span className="text-[10px] text-muted-foreground">{pct(s.p)}</span>
          </li>
        ))}
      </ul>
      {grid.length > 0 && (
        <>
          <p className="mt-4 text-[9px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Matrice domicile · extérieur
          </p>
          <ul className="mt-2 grid grid-cols-6 gap-1 text-center">
            {grid.map((cell) => (
              <li
                key={`${String(cell.home)}-${String(cell.away)}`}
                className="relative overflow-hidden rounded-lg border border-border/60 px-1 py-1.5"
              >
                <span
                  aria-hidden
                  className="absolute inset-0 bg-primary"
                  style={{ opacity: maxCell === 0 ? 0 : 0.04 + 0.44 * (cell.p / maxCell) }}
                />
                <span className="relative block font-mono text-[10px] font-semibold tabular-nums">
                  {cell.home}-{cell.away}
                </span>
                <span className="relative block text-[9px] text-muted-foreground">{pct(cell.p)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="mt-3 text-[10px] text-muted-foreground">
        Domicile en premier, extérieur en second. Plus la case est pleine, plus le score est
        probable.
      </p>
    </Section>
  );
}

function HalfTime({ pr }: { pr: PredictionModel }): ReactElement {
  return (
    <Section
      index="06"
      title="Mi-temps — scores exacts"
      note="Estimé à partir des buts attendus et de la forme : l'API ne fournit pas de mi-temps."
    >
      <ul className="grid grid-cols-2 gap-2 text-center">
        {firstHalfScores(pr).map((s) => (
          <li key={s.score} className="rounded-xl border bg-muted/40 py-3">
            <span className="block font-mono text-lg font-bold tabular-nums">
              {s.score.replace(":", " - ")}
            </span>
            <span className="text-[10px] text-muted-foreground">{pct(s.p)}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function FormAndHistory({
  game,
  pr,
}: {
  game: Game;
  pr: PredictionModel;
}): ReactElement {
  const h2h = pr.h2h;
  const form = pr.form;
  return (
    <Section index="07" title="Forme & confrontations">
      {form !== undefined && (
        <div className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium">{game.home}</span>
            <span className="flex gap-1">{formChips(form.home)}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium">{game.away}</span>
            <span className="flex gap-1">{formChips(form.away)}</span>
          </div>
          <p className="text-[9px] uppercase tracking-[0.16em] text-muted-foreground">
            V victoire · N nul · D défaite, 10 derniers matchs
          </p>
        </div>
      )}
      {h2h !== undefined && (
        <>
          <p className="mt-4 border-t pt-3 text-[9px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Confrontations ({String(h2h.played)})
          </p>
          <ul className="mt-2 grid grid-cols-3 gap-2">
            <li>
              <Tile label={game.home} value={String(h2h.homeWins)} />
            </li>
            <li>
              <Tile label="Nuls" value={String(h2h.draws)} />
            </li>
            <li>
              <Tile label={game.away} value={String(h2h.awayWins)} />
            </li>
          </ul>
        </>
      )}
    </Section>
  );
}

function ModelSheet({ p }: { p: Prediction }): ReactElement {
  const rows: Array<{ label: string; value: string }> = [
    { label: "Ligue", value: p.model.league },
    { label: "Matchs appris", value: p.model.matches.toLocaleString("fr-FR") },
    { label: "Période", value: `${day(p.model.from)} → ${day(p.model.to)}` },
    { label: "Moyenne de buts", value: p.model.avgGoals.toFixed(2) },
    {
      label: "Backtest",
      value: `${pct(p.model.backtest.accuracy)} sur ${p.model.backtest.tested.toLocaleString("fr-FR")}`,
    },
    {
      label: "Hasard",
      value: `${pct(p.model.backtest.baseline)} · log loss ${p.model.backtest.logloss.toFixed(3)}`,
    },
  ];
  return (
    <Section index="08" title="Le modèle" note={p.model.marketCoverage.availability}>
      <dl className="grid gap-0">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex items-baseline justify-between gap-3 border-b border-border/40 py-1.5 last:border-b-0"
          >
            <dt className="text-[11px] text-muted-foreground">{row.label}</dt>
            <dd className="min-w-0 truncate text-right font-mono text-[11px] tabular-nums">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-[10px] leading-relaxed text-muted-foreground">
        Marchés couverts : {p.model.marketCoverage.supported.join(", ")}.
      </p>
    </Section>
  );
}

function PredictionView({ game, p }: { game: Game; p: Prediction }): ReactElement {
  const pr = p.prediction;
  const markets = pr.markets;
  const doubleChance = markets?.doubleChance ?? {
    homeOrDraw: pr.probabilities.home + pr.probabilities.draw,
    homeOrAway: pr.probabilities.home + pr.probabilities.away,
    drawOrAway: pr.probabilities.draw + pr.probabilities.away,
  };
  const totals = markets?.teamTotals;
  const teamRows =
    totals === undefined
      ? []
      : [...teamTotalRows(game.home, totals.home), ...teamTotalRows(game.away, totals.away)];
  return (
    <>
      <Verdict game={game} pr={pr} />
      <div className="mt-4 grid gap-4 lg:grid-cols-2 lg:items-start">
        <div className="grid gap-4">
          <Probabilities game={game} pr={pr} doubleChance={doubleChance} />
          <Goals pr={pr} parity={markets?.parity ?? null} />
          <TeamTotals game={game} rows={teamRows} />
          <Handicaps game={game} handicaps={markets?.handicaps} />
        </div>
        <div className="grid gap-4">
          <ExactScores pr={pr} />
          <HalfTime pr={pr} />
          <FormAndHistory game={game} pr={pr} />
          <ModelSheet p={p} />
        </div>
      </div>
    </>
  );
}

function MatchPage(): ReactElement {
  const { id } = Route.useParams();
  const { data: feed } = useSuspenseQuery(feedQuery);
  const game = findGame(feed.games, id);
  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 pb-12 pt-5">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <span aria-hidden>←</span> Matchs
        </Link>
        <Kicker>Pronostic · SEGA</Kicker>
      </div>
      {game === undefined ? (
        <p className="mt-10 text-center text-sm text-muted-foreground">
          Ce match n&apos;est plus en cours.
        </p>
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
      <Scoreboard game={game} />
      {data.data === null ? (
        <p className="mt-4 rounded-2xl border bg-card p-8 text-center text-sm text-muted-foreground">
          {data.error}
        </p>
      ) : (
        <PredictionView game={game} p={data.data} />
      )}
    </>
  );
}
