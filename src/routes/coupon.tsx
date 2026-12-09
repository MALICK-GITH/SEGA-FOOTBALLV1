import { useMutation, useSuspenseQueries, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import type { ReactElement } from "react";
import { CouponCodes } from "../components/coupon-codes";
import { Switch } from "../components/ui/switch";
import { TelegramBanner } from "../components/telegram-banner";
import { VideoPromo } from "../components/video-promo";
import type { Leg } from "../lib/coldbet-coupon";
import { loadWinWinCoupon } from "../lib/winwin.functions";
import { coldbetLeg, combine, isValue, modelCoupon, toPick } from "../lib/coupon";
import type { Pick, Selection } from "../lib/coupon";
import { legsKey } from "../lib/coupon-codes";
import { IMAGE_FILE, couponPng, downloadBlob } from "../lib/coupon-image";
import type { Prediction } from "../lib/prediction.functions";
import { feedQuery, predictionQuery } from "../lib/queries";

type Model = Prediction["prediction"];

export const Route = createFileRoute("/coupon")({
  head: () => ({
    meta: [
      { title: "Coupon combiné — Foot TV" },
      {
        name: "description",
        content:
          "Combinez plusieurs matchs SEGA Football et voyez la chance du modèle pour chaque pari.",
      },
      { property: "og:title", content: "Coupon combiné — Foot TV" },
      {
        property: "og:description",
        content:
          "Combinez plusieurs matchs SEGA Football et voyez la chance du modèle pour chaque pari.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: async ({ context }) => {
    const feed = await context.queryClient.ensureQueryData(feedQuery);
    await Promise.all(
      feed.games.map((g) => context.queryClient.ensureQueryData(predictionQuery(g))),
    );
  },
  component: CouponPage,
  errorComponent: CouponError,
  notFoundComponent: () => <p className="p-8 text-center">Introuvable.</p>,
});

function CouponError({ reset }: ErrorComponentProps): ReactElement {
  const router = useRouter();
  return (
    <main className="mx-auto max-w-3xl p-8 text-center">
      <p>Impossible de charger le coupon.</p>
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

function WinWinLoad(): ReactElement {
  const load = useServerFn(loadWinWinCoupon);
  const mutation = useMutation({ mutationFn: load });
  const [code, setCode] = useState("");
  const result = mutation.data;
  const usable = code.trim().length > 0;
  return (
    <section className="mt-4 rounded-2xl border bg-card p-4">
      <h2 className="text-sm font-bold">Charger un coupon WinWin</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Un code de 5 caractères partagé depuis l&apos;onglet Enregistrer / Charger de WinWin.
      </p>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (usable) {
            mutation.mutate({ data: { code } });
          }
        }}
      >
        <input
          value={code}
          maxLength={8}
          aria-label="Code coupon WinWin"
          placeholder="626ZF"
          onChange={(event) => {
            setCode(event.target.value.toUpperCase());
          }}
          className="min-w-0 flex-1 rounded-md border bg-background px-2 py-1 font-mono text-sm tracking-widest uppercase"
        />
        <button
          type="submit"
          disabled={mutation.isPending || !usable}
          className="rounded-md border border-input px-4 py-1 text-sm font-semibold disabled:opacity-50"
        >
          {mutation.isPending ? "Chargement…" : "Charger"}
        </button>
      </form>
      {mutation.isError && (
        <p className="mt-2 text-xs text-destructive">Impossible de joindre WinWin. Réessayez.</p>
      )}
      {result !== undefined && result.error !== null && (
        <p className="mt-2 text-xs text-destructive">{result.error}</p>
      )}
      {result !== undefined && result.success && (
        <ul className="mt-3 grid gap-2 text-xs">
          {result.events.map((event) => (
            <li key={event.gameId} className="border-b pb-2">
              <p className="font-medium">
                {event.home} - {event.away}
              </p>
              <p className="text-muted-foreground">{event.league}</p>
              <p className="flex justify-between gap-2">
                <span>
                  {event.group} · {event.market}
                </span>
                <span className="font-semibold tabular-nums">{event.odd}</span>
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function pct(p: number): string {
  return `${String(Math.round(p * 100))} %`;
}

function CouponImage({ picks, odd }: { picks: Array<Pick>; odd: number }): ReactElement {
  const [failed, setFailed] = useState(false);
  const download = async (): Promise<void> => {
    const date = new Intl.DateTimeFormat("fr-FR", {
      dateStyle: "long",
      timeStyle: "short",
    }).format(new Date());
    const blob = await couponPng(picks, odd, date);
    if (blob === null) {
      setFailed(true);
    } else {
      downloadBlob(blob, IMAGE_FILE);
    }
  };
  return (
    <div className="mt-3 border-t pt-3">
      <button
        type="button"
        onClick={() => {
          setFailed(false);
          void download();
        }}
        className="w-full rounded-md border border-input bg-background px-4 py-2 text-sm font-semibold text-foreground"
      >
        Télécharger en image
      </button>
      {failed && (
        <p className="mt-2 text-xs text-destructive">
          Impossible de créer l&apos;image. Réessayez.
        </p>
      )}
    </div>
  );
}

function Slip({ picks, legs }: { picks: Array<Pick>; legs: Array<Leg> }): ReactElement {
  const total = combine(picks);
  const covered = picks.filter((p) => p.probability !== null).length;
  const edge =
    total.probability === null ? null : Math.round((total.probability * total.odd - 1) * 100);
  const value = isValue(total.odd, total.probability);
  return (
    <section
      aria-label="Coupon de paris"
      className="mt-4 rounded-2xl border bg-card p-4 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-bold">Coupon de paris</h2>
        <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
          {String(picks.length)} sélection{picks.length > 1 ? "s" : ""}
        </span>
      </div>
      {/* Keyed by the legs so a new coupon fades in instead of mutating in place. */}
      <div
        key={legsKey(legs)}
        className="motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300"
      >
        <table className="mt-3 w-full text-left text-xs">
          <thead className="text-muted-foreground">
            <tr className="border-b">
              <th className="py-2 font-medium">Match</th>
              <th className="py-2 font-medium">Pari</th>
              <th className="hidden py-2 text-right font-medium sm:table-cell">Chance</th>
              <th className="py-2 text-right font-medium">Cote</th>
            </tr>
          </thead>
          <tbody>
            {picks.map((p) => (
              <tr key={p.selection.gameId} className="border-b align-top">
                <td className="py-2 pr-2 font-medium">{p.match}</td>
                <td className="py-2 pr-2">
                  <span className="block text-muted-foreground">{p.market}</span>
                  {p.label}
                </td>
                <td className="hidden py-2 text-right tabular-nums text-muted-foreground sm:table-cell">
                  {p.probability === null ? "—" : pct(p.probability)}
                </td>
                <td className="py-2 text-right font-semibold tabular-nums">{p.odd}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2} className="pt-2 font-semibold">
                Total
              </td>
              <td className="hidden pt-2 text-right tabular-nums text-muted-foreground sm:table-cell">
                {total.probability === null ? "—" : pct(total.probability)}
              </td>
              <td className="pt-2 text-right font-bold tabular-nums">{total.odd.toFixed(2)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {edge !== null && (
        <p
          className={`mt-2 text-xs font-semibold ${value ? "text-primary" : "text-muted-foreground"}`}
        >
          {value
            ? `Valeur +${String(edge)} % : la chance du modèle dépasse la cote.`
            : `Pas de valeur (${String(edge)} %) : la chance du modèle reste sous la cote.`}
        </p>
      )}
      {total.probability === null && picks.length > 0 && (
        <p className="mt-2 text-[11px] text-muted-foreground">
          {String(covered)}/{String(picks.length)} paris couverts par le modèle, donc pas de chance
          combinée pour ce coupon.
        </p>
      )}
      <CouponCodes legs={legs} />
      <CouponImage picks={picks} odd={total.odd} />
    </section>
  );
}

function CouponPage(): ReactElement {
  const { data: feed } = useSuspenseQuery(feedQuery);
  const predictions = useSuspenseQueries({ queries: feed.games.map((g) => predictionQuery(g)) });
  const [auto, setAuto] = useState(true);
  const [selections, setSelections] = useState<Map<number, Selection>>(new Map());
  const [manualSettings, setManualSettings] = useState("");

  const models = new Map<number, Model | null>();
  feed.games.forEach((g, i) => {
    models.set(g.id, predictions[i]?.data.data?.prediction ?? null);
  });
  const model = predictions.find((p) => p.data.data !== null)?.data.data?.model ?? null;

  const [count, setCount] = useState(3);
  const [groups, setGroups] = useState<Set<number>>(new Set());
  const marketNames = new Map<number, string>();
  for (const g of feed.games) {
    for (const m of g.markets) {
      marketNames.set(m.groupId, m.name);
    }
  }
  const wanted = Math.min(count, feed.games.length);
  const markets = groups.size === 0 ? null : groups;
  // Two different settings must not both look "up to date" in manual mode.
  const settings = `${String(wanted)}|${[...groups].toSorted((a, b) => a - b).join(",")}`;
  // Auto mode follows the feed: the coupon is always the model's current one for these settings.
  const automatic = modelCoupon(feed.games, models, wanted, markets);
  const current: Array<Selection> = auto
    ? automatic
    : [...selections.values()].filter((s) => {
        // A game that left the feed, or a market the user unticked, cannot stay in a frozen coupon.
        const game = feed.games.find((g) => g.id === s.gameId);
        return game !== undefined && (markets === null || markets.has(s.groupId));
      });
  const stale = !auto && manualSettings !== settings;
  const generate = (): void => {
    setSelections(new Map(automatic.map((s) => [s.gameId, s])));
    setManualSettings(settings);
  };
  const setAutoMode = (checked: boolean): void => {
    setAuto(checked);
    // Turning auto off keeps the coupon on screen instead of clearing it.
    if (!checked) {
      generate();
    }
  };
  const toggleGroup = (id: number): void => {
    setGroups((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const picks: Array<Pick> = [];
  const legs: Array<Leg> = [];
  for (const s of current) {
    const game = feed.games.find((g) => g.id === s.gameId);
    const pick = game === undefined ? null : toPick(game, s, models.get(game.id) ?? null);
    if (pick !== null) {
      picks.push(pick);
    }
    const leg = game === undefined ? null : coldbetLeg(game, s);
    if (leg !== null) {
      legs.push(leg);
    }
  }

  return (
    <main className="mx-auto min-h-screen max-w-3xl px-4 pt-6">
      <section className="rounded-2xl border bg-card p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold">Coupon automatique</h2>
          {auto && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 font-mono text-[10px] uppercase tracking-widest text-hack">
              <span className="size-1.5 animate-pulse rounded-full bg-hack" />
              auto
            </span>
          )}
        </div>
        {model !== null && (
          <p className="mt-2 text-[11px] text-muted-foreground">
            {model.league} · {model.matches.toLocaleString("fr-FR")} matchs · précision{" "}
            {pct(model.backtest.accuracy)}
          </p>
        )}
        <label className="mt-3 flex items-center gap-2 text-xs">
          Mode auto
          <Switch checked={auto} onCheckedChange={setAutoMode} />
        </label>
        <label className="mt-3 flex items-center gap-2 text-xs">
          Nombre de matchs
          <select
            value={wanted}
            disabled={feed.games.length === 0}
            onChange={(e) => {
              setCount(Number(e.target.value));
            }}
            className="rounded-md border bg-background px-2 py-1 transition-colors disabled:opacity-50"
          >
            {feed.games.map((g, i) => (
              <option key={g.id} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </select>
        </label>
        <p className="mt-3 text-xs">Marchés voulus {groups.size === 0 ? "(tous)" : ""}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {[...marketNames].map(([id, name]) => (
            <button
              key={id}
              type="button"
              aria-pressed={groups.has(id)}
              onClick={() => {
                toggleGroup(id);
              }}
              className={`rounded-full border px-3 py-1 text-xs transition-all duration-150 active:scale-95 ${
                groups.has(id)
                  ? "bg-primary text-primary-foreground"
                  : "hover:border-primary/50 hover:text-foreground"
              }`}
            >
              {name}
            </button>
          ))}
        </div>
      </section>
      {feed.games.length === 0 && (
        <p className="mt-4 rounded-2xl border bg-card p-6 text-center text-sm motion-safe:animate-in motion-safe:fade-in">
          Aucun match SEGA en cours pour le moment.
        </p>
      )}
      {auto && feed.games.length > 0 && (
        <p className="mt-4 text-center text-xs text-muted-foreground motion-safe:animate-in motion-safe:fade-in">
          Le coupon se met à jour seul quand les réglages ou les matchs changent.
        </p>
      )}
      {!auto && feed.games.length > 0 && (
        <>
          <button
            type="button"
            onClick={generate}
            className="mt-4 w-full rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition-transform duration-150 active:scale-[0.99]"
          >
            Générer un coupon de paris
          </button>
          {stale && (
            <p className="mt-2 text-center text-xs font-medium text-primary motion-safe:animate-in motion-safe:fade-in">
              Réglages modifiés : générez pour appliquer.
            </p>
          )}
        </>
      )}
      <div aria-live="polite">{picks.length > 0 && <Slip picks={picks} legs={legs} />}</div>
      <WinWinLoad />
      <VideoPromo />
      <TelegramBanner compact />
    </main>
  );
}
