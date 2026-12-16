import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import type { ReactElement } from "react";
import { ChannelPromo } from "../components/channel-promo";
import type { Game } from "../lib/feed.functions";
import { feedQuery, loadFeed } from "../lib/queries";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Foot TV — Jeux SEGA en direct" },
      { name: "description", content: "Matchs SEGA Football en direct avec logos et scores." },
      { property: "og:title", content: "Foot TV — Jeux SEGA en direct" },
      {
        property: "og:description",
        content: "Matchs SEGA Football en direct avec logos et scores.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => loadFeed(context.queryClient),
  component: Index,
  errorComponent: FeedError,
  notFoundComponent: () => <p className="p-8 text-center">Introuvable.</p>,
});

function FeedError({ reset }: ErrorComponentProps): ReactElement {
  const router = useRouter();
  const retry = (): void => {
    void router.invalidate().then(reset);
  };
  useEffect(() => {
    const t = setTimeout(() => {
      void router.invalidate().then(reset);
    }, 5000);
    return (): void => {
      clearTimeout(t);
    };
  }, [router, reset]);
  return (
    <div className="p-8 text-center">
      <p>Chargement des matchs en cours, nouvel essai dans quelques secondes…</p>
      <button
        type="button"
        onClick={retry}
        className="mt-4 rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground"
      >
        Réessayer
      </button>
    </div>
  );
}

function Logo({ src, alt }: { src: string | null; alt: string }): ReactElement {
  if (src === null) {
    return <span className="block size-10 shrink-0 rounded-full bg-muted" aria-hidden />;
  }
  return (
    <img
      src={src}
      alt={alt}
      width={40}
      height={40}
      className="block size-10 shrink-0 object-contain drop-shadow-sm"
    />
  );
}

function startTime(start: number | null): string {
  if (start === null) {
    return "à venir";
  }
  // The feed sends seconds; a millisecond value would land in the year 50000.
  const date = new Date(start > 1e12 ? start : start * 1000);
  return new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(date);
}

function Markets({ game }: { game: Game }): ReactElement {
  if (game.markets.length === 0) {
    return <p className="mt-3 text-xs text-muted-foreground">Aucun autre pari disponible.</p>;
  }
  return (
    <div className="mt-4 grid gap-4 border-t pt-4">
      {game.markets.map((m) => (
        <section key={m.name}>
          <h3 className="mb-2 text-xs font-semibold">{m.name}</h3>
          <ul className="grid grid-cols-3 gap-2 text-center text-xs">
            {m.outcomes.map((o, i) => (
              <li
                key={`${o.label}-${String(i)}`}
                className={`rounded-md bg-muted px-2 py-1.5 ${o.blocked ? "opacity-40" : ""}`}
              >
                <span className="block text-muted-foreground">{o.label}</span>
                <span className="font-semibold tabular-nums">{o.blocked ? "🔒" : o.odd}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function GameCard({ game }: { game: Game }): ReactElement {
  const [open, setOpen] = useState(false);
  const live = game.score !== null;
  return (
    <li
      className={`relative overflow-hidden rounded-2xl border bg-card transition-colors duration-200 ${
        live ? "border-primary/40" : "hover:border-primary/30"
      }`}
    >
      {live && <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-primary" />}
      <div className="p-4">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
            {game.leagueLogo !== null && (
              <img
                src={game.leagueLogo}
                alt=""
                width={18}
                height={18}
                className="size-[18px] shrink-0 object-contain"
              />
            )}
            <span className="truncate">{game.league}</span>
          </span>
          <span
            className={
              live
                ? "flex shrink-0 items-center gap-1 font-mono uppercase tracking-wider text-hack"
                : "shrink-0 font-mono text-muted-foreground"
            }
          >
            {live && <span className="size-1.5 animate-pulse rounded-full bg-hack" />}
            {live ? game.status || "en direct" : startTime(game.start)}
          </span>
        </div>
        {/* The toggle is a button, so everything inside it stays phrasing content (spans only). */}
        <button
          type="button"
          onClick={() => {
            setOpen((v) => !v);
          }}
          aria-expanded={open}
          className="mt-3 block w-full text-left"
        >
          <span className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
            <span className="flex min-w-0 items-center gap-2">
              <Logo src={game.homeLogo} alt={game.home} />
              <span className="truncate text-sm font-semibold">{game.home}</span>
            </span>
            <span
              className={`rounded-xl px-3 py-1.5 font-mono text-base font-bold tabular-nums ${
                live ? "bg-terminal text-background" : "bg-muted text-muted-foreground"
              }`}
            >
              {game.score ?? "vs"}
            </span>
            <span className="flex min-w-0 items-center justify-end gap-2">
              <span className="truncate text-right text-sm font-semibold">{game.away}</span>
              <Logo src={game.awayLogo} alt={game.away} />
            </span>
          </span>
          {game.odds !== null && (
            <span className="mt-3 grid grid-cols-3 overflow-hidden rounded-lg border text-center text-xs">
              {[
                { label: "1", value: game.odds.home },
                { label: "X", value: game.odds.draw },
                { label: "2", value: game.odds.away },
              ].map(({ label, value }) => (
                <span key={label} className="border-r px-2 py-1.5 last:border-r-0 hover:bg-muted/60">
                  <span className="block text-muted-foreground">{label}</span>
                  <span className="block font-semibold tabular-nums">{value ?? "—"}</span>
                </span>
              ))}
            </span>
          )}
          <span className="mt-3 block text-center text-[11px] font-medium text-primary">
            {open ? "Masquer les paris ▲" : `${String(game.markets.length)} paris disponibles ▼`}
          </span>
        </button>
        {open && (
          <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 motion-safe:duration-200">
            <Markets game={game} />
          </div>
        )}
        <Link
          to="/match/$id"
          params={{ id: String(game.id) }}
          className="mt-3 flex items-center justify-center gap-1.5 rounded-lg border border-primary/30 bg-primary/5 px-4 py-2 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-primary-foreground"
        >
          Pronostic IA
          <span aria-hidden>→</span>
        </Link>
      </div>
    </li>
  );
}

type Filter = "all" | "live" | "upcoming";

function Index(): ReactElement {
  const { data } = useSuspenseQuery(feedQuery);
  const [filter, setFilter] = useState<Filter>("all");
  const live = data.games.filter((g) => g.score !== null);
  const upcoming = data.games.filter((g) => g.score === null);
  const shown = filter === "live" ? live : filter === "upcoming" ? upcoming : data.games;
  const tabs: Array<{ key: Filter; label: string; count: number }> = [
    { key: "all", label: "Tous", count: data.games.length },
    { key: "live", label: "En direct", count: live.length },
    { key: "upcoming", label: "À venir", count: upcoming.length },
  ];

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 py-6">
      <section className="relative overflow-hidden rounded-2xl border bg-terminal p-5 text-background">
        <span
          aria-hidden
          className="absolute -right-10 -top-12 size-44 rounded-full bg-primary/30 blur-3xl"
        />
        <span
          aria-hidden
          className="absolute -bottom-16 -left-10 size-40 rounded-full bg-hack/20 blur-3xl"
        />
        <p className="relative font-mono text-[10px] uppercase tracking-[0.28em] text-hack">
          &gt; sega_live
        </p>
        <h1 className="relative mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">
          Matchs SEGA en direct
        </h1>
        <p className="relative mt-1 text-xs text-background/70">
          {String(live.length)} en direct · {String(data.games.length)} matchs · rafraîchi toutes
          les 30 s
        </p>
        <Link
          to="/coupon"
          className="relative mt-4 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition-transform duration-150 active:scale-[0.98]"
        >
          🎟️ Créer un coupon combiné
          <span aria-hidden>→</span>
        </Link>
      </section>

      {data.error !== null && <p className="mt-4 text-sm text-destructive">{data.error}</p>}

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section aria-label="Matchs">
          <div className="flex flex-wrap gap-2 text-xs">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                aria-pressed={filter === tab.key}
                onClick={() => {
                  setFilter(tab.key);
                }}
                className={`rounded-full border px-3 py-1 font-medium transition-all duration-150 active:scale-95 ${
                  filter === tab.key
                    ? "bg-terminal text-background"
                    : "text-muted-foreground hover:border-primary/40 hover:text-foreground"
                }`}
              >
                {tab.label}
                <span
                  className={`ml-1.5 font-mono text-[10px] ${
                    filter === tab.key ? "text-hack" : "text-muted-foreground"
                  }`}
                >
                  {String(tab.count)}
                </span>
              </button>
            ))}
          </div>

          {shown.length === 0 ? (
            <p className="mt-4 rounded-2xl border bg-card p-6 text-center text-sm motion-safe:animate-in motion-safe:fade-in">
              {data.games.length === 0
                ? "Aucun match SEGA en cours pour le moment."
                : "Aucun match dans ce filtre."}
            </p>
          ) : (
            <ul className="mt-3 grid gap-3">
              {shown.map((g) => (
                <GameCard key={g.id} game={g} />
              ))}
            </ul>
          )}
        </section>

        <aside className="grid content-start gap-3">
          <ChannelPromo />
          <div className="rounded-2xl border bg-card p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-hack">&gt; outils</p>
            <div className="mt-2 grid gap-2 text-xs">
              <Link
                to="/coupon"
                className="rounded-md border border-input px-3 py-2 font-medium transition-colors hover:border-primary/40 hover:text-primary"
              >
                🎟️ Coupon automatique
              </Link>
              <Link
                to="/coupon"
                hash="winwin"
                className="rounded-md border border-input px-3 py-2 font-medium transition-colors hover:border-primary/40 hover:text-primary"
              >
                🔎 Charger un coupon WinWin
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
}
