import { useMutation, useSuspenseQueries, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import type { ReactElement } from "react";
import { Switch } from "../components/ui/switch";
import { TelegramBanner } from "../components/telegram-banner";
import type { Leg } from "../lib/coldbet-coupon";
import { createColdbetCode } from "../lib/coldbet.functions";
import { save1xBetCode } from "../lib/onexbet.functions";
import { saveParipesaCode } from "../lib/paripesa.functions";
import { loadWinWinCoupon, saveWinWinCode } from "../lib/winwin.functions";
import { coldbetLeg, combine, modelCoupon, toPick } from "../lib/coupon";
import type { Pick, Selection } from "../lib/coupon";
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

function legsKey(legs: Array<Leg>): string {
  return legs.map((l) => `${String(l.gameId)}:${String(l.type)}:${String(l.param)}`).join("|");
}

function ColdbetCode({ legs }: { legs: Array<Leg> }): ReactElement {
  const create = useServerFn(createColdbetCode);
  const mutation = useMutation({ mutationFn: create });
  const [forKey, setForKey] = useState("");
  const key = legsKey(legs);
  const result = forKey === key ? mutation.data : undefined;
  return (
    <div className="mt-3 border-t pt-3">
      <button
        type="button"
        disabled={mutation.isPending || legs.length === 0}
        onClick={() => {
          setForKey(key);
          mutation.mutate({ data: { legs } });
        }}
        className="w-full rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {mutation.isPending ? "Création du code…" : "Créer le code Coldbet"}
      </button>
      {mutation.isError && forKey === key && (
        <p className="mt-2 text-xs text-destructive">Impossible de joindre Coldbet. Réessayez.</p>
      )}
      {result !== undefined && result.error !== null && (
        <p className="mt-2 text-xs text-destructive">{result.error}</p>
      )}
      {result !== undefined && result.code !== null && (
        <div className="mt-2 rounded-2xl bg-terminal p-4 text-center text-background">
          <p className="font-mono text-xs text-hack">&gt; code_coupon_coldbet</p>
          <p className="text-3xl font-bold tracking-widest text-hack" data-testid="coldbet-code">
            {result.code}
          </p>
          <p className={`text-xs ${result.verified ? "text-primary" : "text-destructive"}`}>
            {result.verified
              ? "✓ Vérifié chez Coldbet"
              : "Non vérifié : ne pas l'utiliser tel quel"}
          </p>
        </div>
      )}
      {result !== undefined && result.warnings.length > 0 && (
        <ul className="mt-2 grid gap-1 text-[11px] text-muted-foreground">
          {result.warnings.map((w) => (
            <li key={w}>⚠ {w}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function OneXBetCode({ legs }: { legs: Array<Leg> }): ReactElement {
  const save = useServerFn(save1xBetCode);
  const mutation = useMutation({ mutationFn: save });
  const [forKey, setForKey] = useState("");
  const [copied, setCopied] = useState(false);
  const key = legsKey(legs);
  const result = forKey === key ? mutation.data : undefined;
  const oneLegs = legs.map((l) => ({
    gameId: l.gameId,
    type: l.type,
    param: l.param,
    odd: l.storedOdd,
    live: l.live,
    virtual: l.sport === "virtual",
  }));
  return (
    <div className="mt-3 border-t pt-3">
      <button
        type="button"
        disabled={mutation.isPending || legs.length === 0}
        onClick={() => {
          setForKey(key);
          setCopied(false);
          mutation.mutate({ data: { legs: oneLegs } });
        }}
        className="w-full rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {mutation.isPending ? "Création du code…" : "Créer le code 1xBet"}
      </button>
      {mutation.isError && forKey === key && (
        <p className="mt-2 text-xs text-destructive">Impossible de joindre 1xBet. Réessayez.</p>
      )}
      {result !== undefined && result.error !== null && (
        <p className="mt-2 text-xs text-destructive">Code 1xBet non créé : {result.error}</p>
      )}
      {result !== undefined && result.code !== null && (
        <div className="mt-2 rounded-2xl bg-terminal p-4 text-center text-background">
          <p className="font-mono text-xs text-hack">&gt; code_coupon_1xbet</p>
          <p className="text-3xl font-bold tracking-widest text-hack" data-testid="onexbet-code">
            {result.code}
          </p>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(result.code ?? "").then(() => {
                setCopied(true);
                return null;
              });
            }}
            className="mt-2 rounded-md border border-hack px-3 py-1 font-mono text-xs text-hack"
          >
            {copied ? "Copié ✓" : "Copier le code"}
          </button>
        </div>
      )}
    </div>
  );
}

function WinWinCode({ legs }: { legs: Array<Leg> }): ReactElement {
  const save = useServerFn(saveWinWinCode);
  const mutation = useMutation({ mutationFn: save });
  const [forKey, setForKey] = useState("");
  const [copied, setCopied] = useState(false);
  const key = legsKey(legs);
  const result = forKey === key ? mutation.data : undefined;
  const winLegs = legs.map((l) => ({
    gameId: l.gameId,
    type: l.type,
    param: l.param,
    odd: l.storedOdd,
    live: l.live,
    virtual: l.sport === "virtual",
  }));
  return (
    <div className="mt-3 border-t pt-3">
      <button
        type="button"
        disabled={mutation.isPending || legs.length === 0}
        onClick={() => {
          setForKey(key);
          setCopied(false);
          mutation.mutate({ data: { legs: winLegs } });
        }}
        className="w-full rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {mutation.isPending ? "Création du code…" : "Créer le code WinWin"}
      </button>
      {mutation.isError && forKey === key && (
        <p className="mt-2 text-xs text-destructive">Impossible de joindre WinWin. Réessayez.</p>
      )}
      {result !== undefined && result.error !== null && (
        <p className="mt-2 text-xs text-destructive">Code WinWin non créé : {result.error}</p>
      )}
      {result !== undefined && result.code !== null && (
        <div className="mt-2 rounded-2xl bg-terminal p-4 text-center text-background">
          <p className="font-mono text-xs text-hack">&gt; code_coupon_winwin</p>
          <p className="text-3xl font-bold tracking-widest text-hack" data-testid="winwin-code">
            {result.code}
          </p>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(result.code ?? "").then(() => {
                setCopied(true);
                return null;
              });
            }}
            className="mt-2 rounded-md border border-hack px-3 py-1 font-mono text-xs text-hack"
          >
            {copied ? "Copié ✓" : "Copier le code"}
          </button>
        </div>
      )}
    </div>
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

function ParipesaCode({ legs }: { legs: Array<Leg> }): ReactElement {
  const save = useServerFn(saveParipesaCode);
  const mutation = useMutation({ mutationFn: save });
  const [forKey, setForKey] = useState("");
  const [copied, setCopied] = useState(false);
  const key = legsKey(legs);
  const result = forKey === key ? mutation.data : undefined;
  const pariLegs = legs.map((l) => ({
    gameId: l.gameId,
    type: l.type,
    param: l.param,
    odd: l.storedOdd,
    live: l.live,
    virtual: l.sport === "virtual",
  }));
  return (
    <div className="mt-3 border-t pt-3">
      <button
        type="button"
        disabled={mutation.isPending || legs.length === 0}
        onClick={() => {
          setForKey(key);
          setCopied(false);
          mutation.mutate({ data: { legs: pariLegs } });
        }}
        className="w-full rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {mutation.isPending ? "Création du code…" : "Créer le code Paripesa"}
      </button>
      {mutation.isError && forKey === key && (
        <p className="mt-2 text-xs text-destructive">Impossible de joindre Paripesa. Réessayez.</p>
      )}
      {result !== undefined && result.error !== null && (
        <p className="mt-2 text-xs text-destructive">{result.error}</p>
      )}
      {result !== undefined && result.code !== null && (
        <div className="mt-2 rounded-2xl bg-terminal p-4 text-center text-background">
          <p className="font-mono text-xs text-hack">&gt; code_coupon_paripesa</p>
          <p className="text-3xl font-bold tracking-widest text-hack" data-testid="paripesa-code">
            {result.code}
          </p>
          <p className={`text-xs ${result.verified ? "text-primary" : "text-destructive"}`}>
            {result.verified
              ? `✓ Vérifié chez Paripesa (${String(result.found ?? 0)}/${String(result.expected)} matchs)`
              : "Non vérifié : ne pas l'utiliser tel quel"}
          </p>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(result.code ?? "").then(() => {
                setCopied(true);
                return null;
              });
            }}
            className="mt-2 rounded-md border border-hack px-3 py-1 font-mono text-xs text-hack"
          >
            {copied ? "Copié ✓" : "Copier le code"}
          </button>
        </div>
      )}
    </div>
  );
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
  return (
    <section aria-label="Coupon de paris" className="mt-4 rounded-2xl border bg-card p-4">
      <h2 className="text-sm font-bold">Coupon de paris</h2>
      <table className="mt-3 w-full text-left text-xs">
        <thead className="text-muted-foreground">
          <tr className="border-b">
            <th className="py-2 font-medium">Match</th>
            <th className="py-2 font-medium">Pari</th>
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
              <td className="py-2 text-right font-semibold tabular-nums">{p.odd}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={2} className="pt-2 font-semibold">
              Cote totale
            </td>
            <td className="pt-2 text-right font-bold tabular-nums">{total.odd.toFixed(2)}</td>
          </tr>
        </tfoot>
      </table>
      <OneXBetCode legs={legs} />
      <ColdbetCode legs={legs} />
      <WinWinCode legs={legs} />
      <ParipesaCode legs={legs} />
      <CouponImage picks={picks} odd={total.odd} />
    </section>
  );
}

function CouponPage(): ReactElement {
  const { data: feed } = useSuspenseQuery(feedQuery);
  const predictions = useSuspenseQueries({ queries: feed.games.map((g) => predictionQuery(g)) });
  const [auto, setAuto] = useState(true);
  const [selections, setSelections] = useState<Map<number, Selection>>(new Map());

  const models = new Map<number, Model | null>();
  feed.games.forEach((g, i) => {
    models.set(g.id, predictions[i]?.data.data?.prediction ?? null);
  });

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
  // Auto mode follows the feed: the coupon is always the model's current one for these settings.
  const automatic = modelCoupon(feed.games, models, wanted, markets);
  const current: Array<Selection> = auto ? automatic : [...selections.values()];
  const generate = (): void => {
    setSelections(new Map(automatic.map((s) => [s.gameId, s])));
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
        <h2 className="text-sm font-semibold">Coupon automatique</h2>
        <label className="mt-3 flex items-center gap-2 text-xs">
          Mode auto
          <Switch checked={auto} onCheckedChange={setAutoMode} />
        </label>
        <label className="mt-3 flex items-center gap-2 text-xs">
          Nombre de matchs
          <select
            value={wanted}
            onChange={(e) => {
              setCount(Number(e.target.value));
            }}
            className="rounded-md border bg-background px-2 py-1"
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
              className={`rounded-full border px-3 py-1 text-xs ${groups.has(id) ? "bg-primary text-primary-foreground" : ""}`}
            >
              {name}
            </button>
          ))}
        </div>
      </section>
      {feed.games.length === 0 && (
        <p className="mt-4 rounded-2xl border bg-card p-6 text-center text-sm">
          Aucun match SEGA en cours pour le moment.
        </p>
      )}
      {auto && feed.games.length > 0 && (
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Le coupon se met à jour seul quand les réglages ou les matchs changent.
        </p>
      )}
      {!auto && feed.games.length > 0 && (
        <button
          type="button"
          onClick={generate}
          className="mt-4 w-full rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground"
        >
          Générer un coupon de paris
        </button>
      )}
      {picks.length > 0 && <Slip picks={picks} legs={legs} />}
      <WinWinLoad />
      <TelegramBanner compact />
    </main>
  );
}
