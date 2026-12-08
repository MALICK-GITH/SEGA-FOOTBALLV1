import { useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import type { ReactElement } from "react";
import type { Game } from "../lib/feed.functions";
import { feedQuery } from "../lib/queries";
import { TelegramBanner } from "../components/telegram-banner";
import { VideoPromo } from "../components/video-promo";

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
  loader: ({ context }) => context.queryClient.ensureQueryData(feedQuery),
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
    return <div className="size-10 shrink-0 rounded-full bg-muted" aria-hidden />;
  }
  return (
    <img src={src} alt={alt} width={40} height={40} className="size-10 shrink-0 object-contain" />
  );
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
  return (
    <li className="rounded-xl border bg-card p-4">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        className="block w-full text-left"
      >
        <div className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
          {game.leagueLogo !== null && (
            <img
              src={game.leagueLogo}
              alt=""
              width={20}
              height={20}
              className="size-5 object-contain"
            />
          )}
          <span className="min-w-0 truncate">{game.league}</span>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <Logo src={game.homeLogo} alt={game.home} />
            <span className="truncate font-semibold">{game.home}</span>
          </div>
          <span className="text-sm font-bold tabular-nums text-muted-foreground">
            {game.score ?? "vs"}
          </span>
          <div className="flex min-w-0 items-center justify-end gap-2">
            <span className="truncate text-right font-semibold">{game.away}</span>
            <Logo src={game.awayLogo} alt={game.away} />
          </div>
        </div>
        {game.status !== "" && <p className="mt-3 text-xs text-primary">{game.status}</p>}
        {game.odds !== null && (
          <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
            {[
              { label: "1", value: game.odds.home },
              { label: "X", value: game.odds.draw },
              { label: "2", value: game.odds.away },
            ].map(({ label, value }) => (
              <div key={label} className="rounded-md bg-muted px-2 py-1.5">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="font-semibold tabular-nums">{value ?? "—"}</dd>
              </div>
            ))}
          </dl>
        )}
        <p className="mt-3 text-center text-xs font-medium text-primary">
          {open ? "Masquer les paris ▲" : `Voir tous les paris (${String(game.markets.length)}) ▼`}
        </p>
      </button>
      {open && <Markets game={game} />}
      <Link
        to="/match/$id"
        params={{ id: String(game.id) }}
        className="mt-3 block rounded-md bg-primary px-4 py-2 text-center text-sm font-semibold text-primary-foreground"
      >
        Prédiction
      </Link>
    </li>
  );
}

function Index(): ReactElement {
  const { data } = useSuspenseQuery(feedQuery);

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 py-8">
      <h1 className="sr-only">Foot TV</h1>
      <Link
        to="/coupon"
        className="mb-4 block rounded-xl border-2 border-primary bg-card px-4 py-3 text-center text-sm font-semibold text-primary"
      >
        🎟️ Créer un coupon combiné
      </Link>
      <VideoPromo />
      <TelegramBanner />
      {data.error !== null && <p className="mt-4 text-destructive">{data.error}</p>}
      {data.games.length === 0 ? (
        <p className="rounded-xl border p-6 text-center">
          Aucun match SEGA en cours pour le moment.
        </p>
      ) : (
        <ul className="grid gap-3">
          {data.games.map((g) => (
            <GameCard key={g.id} game={g} />
          ))}
        </ul>
      )}
    </main>
  );
}
