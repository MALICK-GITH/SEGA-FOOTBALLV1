import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import type { ReactElement } from "react";
import type { Leg } from "../lib/coldbet-coupon";
import { saveBetwinnerCode } from "../lib/betwinner.functions";
import { createColdbetCode } from "../lib/coldbet.functions";
import type { BookmakerKey, CodeErrors, CodeRow } from "../lib/coupon-codes";
import {
  BOOKMAKER_KEYS,
  BOOKMAKER_LABELS,
  bookmakersFrom,
  codeRows,
  codesSummary,
  legsKey,
} from "../lib/coupon-codes";
import { save1xBetCode } from "../lib/onexbet.functions";
import { saveParipesaCode } from "../lib/paripesa.functions";
import { saveWinWinCode } from "../lib/winwin.functions";

const SLOW_MS = 10_000;

interface Runner {
  run: (legs: Array<Leg>) => Promise<void>;
  reset: () => void;
  pending: () => boolean;
  failed: () => boolean;
}

// One logged leg, in the shape the four standard bookmaker server functions validate.
function standardLegs(legs: Array<Leg>) {
  return legs.map((l) => ({
    gameId: l.gameId,
    type: l.type,
    param: l.param,
    odd: l.storedOdd,
    live: l.live,
    virtual: l.sport === "virtual",
  }));
}

// Coldbet keeps the sport and calls the odd `storedOdd`.
function coldbetLegs(legs: Array<Leg>) {
  return legs.map((l) => ({
    gameId: l.gameId,
    type: l.type,
    param: l.param,
    storedOdd: l.storedOdd,
    sport: l.sport,
    live: l.live,
  }));
}

export function CouponCodes({ legs }: { legs: Array<Leg> }): ReactElement {
  const saveOneX = useServerFn(save1xBetCode);
  const saveColdbet = useServerFn(createColdbetCode);
  const saveWinWin = useServerFn(saveWinWinCode);
  const saveParipesa = useServerFn(saveParipesaCode);
  const saveBetwinner = useServerFn(saveBetwinnerCode);
  const onex = useMutation({ mutationFn: saveOneX });
  const coldbet = useMutation({ mutationFn: saveColdbet });
  const winwin = useMutation({ mutationFn: saveWinWin });
  const paripesa = useMutation({ mutationFn: saveParipesa });
  const betwinner = useMutation({ mutationFn: saveBetwinner });
  const [forKey, setForKey] = useState("");
  const [copied, setCopied] = useState<BookmakerKey | null>(null);
  const [copyFailed, setCopyFailed] = useState<BookmakerKey | null>(null);
  const [clipboardReady, setClipboardReady] = useState(true);
  const [slow, setSlow] = useState(false);
  const [enabled, setEnabled] = useState<Array<BookmakerKey>>([...BOOKMAKER_KEYS]);

  useEffect(() => {
    const clipboard: Clipboard | undefined = navigator.clipboard;
    setClipboardReady(clipboard !== undefined);
    try {
      setEnabled(bookmakersFrom(localStorage.getItem("foot-tv.bookmakers")));
    } catch {
      setEnabled([...BOOKMAKER_KEYS]);
    }
  }, []);

  const toggleBookmaker = (key: BookmakerKey): void => {
    const next = enabled.includes(key)
      ? enabled.filter((bookmaker) => bookmaker !== key)
      : [...enabled, key];
    setEnabled(next);
    try {
      localStorage.setItem("foot-tv.bookmakers", JSON.stringify(next));
    } catch {
      // Storage unavailable: the choice still holds for this page.
    }
  };

  const key = legsKey(legs);
  const fresh = forKey === key;
  const pending =
    onex.isPending || coldbet.isPending || winwin.isPending || paripesa.isPending || betwinner.isPending;

  useEffect(() => {
    const timer = setTimeout(() => {
      if (pending) {
        setSlow(true);
      }
    }, SLOW_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [pending]);

  // One runner per bookmaker: the lambdas above the JSX know each mutation's own input type, and
  // the rest of the component drives them by key without a switch.
  const runners: Record<BookmakerKey, Runner> = {
    onex: {
      run: async (current) => {
        await onex.mutateAsync({ data: { legs: standardLegs(current) } });
      },
      reset: () => {
        onex.reset();
      },
      pending: () => onex.isPending,
      failed: () => onex.isError,
    },
    coldbet: {
      run: async (current) => {
        await coldbet.mutateAsync({ data: { legs: coldbetLegs(current) } });
      },
      reset: () => {
        coldbet.reset();
      },
      pending: () => coldbet.isPending,
      failed: () => coldbet.isError,
    },
    winwin: {
      run: async (current) => {
        await winwin.mutateAsync({ data: { legs: standardLegs(current) } });
      },
      reset: () => {
        winwin.reset();
      },
      pending: () => winwin.isPending,
      failed: () => winwin.isError,
    },
    paripesa: {
      run: async (current) => {
        await paripesa.mutateAsync({ data: { legs: standardLegs(current) } });
      },
      reset: () => {
        paripesa.reset();
      },
      pending: () => paripesa.isPending,
      failed: () => paripesa.isError,
    },
    betwinner: {
      run: async (current) => {
        await betwinner.mutateAsync({ data: { legs: standardLegs(current) } });
      },
      reset: () => {
        betwinner.reset();
      },
      pending: () => betwinner.isPending,
      failed: () => betwinner.isError,
    },
  };

  const runOne = (bookmaker: BookmakerKey): Promise<void> => runners[bookmaker].run(legs);

  const resetAll = (): void => {
    for (const bookmaker of BOOKMAKER_KEYS) {
      runners[bookmaker].reset();
    }
  };

  const createAll = async (): Promise<void> => {
    resetAll();
    setForKey(key);
    setCopied(null);
    setCopyFailed(null);
    setSlow(false);
    await Promise.allSettled(enabled.map((bookmaker) => runOne(bookmaker)));
  };

  const retry = (bookmaker: BookmakerKey): void => {
    runners[bookmaker].reset();
    setForKey(key);
    setCopied(null);
    setCopyFailed(null);
    setSlow(false);
    void runOne(bookmaker).catch(() => null);
  };

  const errors: CodeErrors = {};
  for (const bookmaker of BOOKMAKER_KEYS) {
    if (runners[bookmaker].failed()) {
      errors[bookmaker] = `Impossible de joindre ${BOOKMAKER_LABELS[bookmaker]}. Réessayez.`;
    }
  }

  const rows = codeRows(
    {
      onex: fresh ? (onex.data ?? null) : null,
      coldbet: fresh ? (coldbet.data ?? null) : null,
      winwin: fresh ? (winwin.data ?? null) : null,
      paripesa: fresh ? (paripesa.data ?? null) : null,
      betwinner: fresh ? (betwinner.data ?? null) : null,
    },
    fresh ? errors : {},
  ).filter((line) => enabled.includes(line.key));
  const isRunning = (bookmaker: BookmakerKey): boolean =>
    fresh && runners[bookmaker].pending();

  const status = (line: CodeRow): ReactElement => {
    if (isRunning(line.key)) {
      return (
        <p className="text-[11px] text-muted-foreground">
          {slow ? "toujours en cours…" : "en cours…"}
        </p>
      );
    }
    if (line.code !== null) {
      return (
        <p
          className={`text-[11px] ${line.verified === false ? "text-destructive" : "text-muted-foreground"}`}
        >
          {line.detail}
        </p>
      );
    }
    return <p className="text-[11px] text-muted-foreground">en attente</p>;
  };

  // Over plain http (a phone on the LAN) navigator.clipboard does not exist at all, so calling it
  // threw inside the click handler and the button looked dead. The fallback selects the code so the
  // system copy bubble has something to take.
  const selectCode = (bookmaker: BookmakerKey): void => {
    const target = document.querySelector(`[data-code="${bookmaker}"]`);
    if (target !== null) {
      const range = document.createRange();
      range.selectNodeContents(target);
      const selection = window.getSelection();
      if (selection !== null) {
        selection.removeAllRanges();
        selection.addRange(range);
      }
    }
    setCopied(null);
    setCopyFailed(bookmaker);
  };

  const copy = async (code: string | null, bookmaker: BookmakerKey): Promise<void> => {
    if (code === null) {
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      setCopied(bookmaker);
      setCopyFailed(null);
    } catch {
      selectCode(bookmaker);
    }
  };

  const copyLabel = (line: CodeRow): string => {
    if (copied === line.key) {
      return "Copié ✓";
    }
    return clipboardReady ? "Copier" : "Sélectionner";
  };

  const createLabel =
    enabled.length === 0
      ? "Choisir un bookmaker"
      : enabled.length === BOOKMAKER_KEYS.length
        ? "Créer les 5 codes"
        : enabled.length === 1
          ? "Créer le code"
          : `Créer les ${String(enabled.length)} codes`;

  return (
    <div className="mt-3 border-t pt-3">
      <details className="mb-2">
        <summary className="flex cursor-pointer items-center justify-between text-xs font-semibold">
          <span>Bookmakers</span>
          <span className="font-mono text-[11px] text-muted-foreground">
            {String(enabled.length)}/{String(BOOKMAKER_KEYS.length)} ▾
          </span>
        </summary>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          {BOOKMAKER_KEYS.map((bookmaker) => (
            <label key={bookmaker} className="flex items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                checked={enabled.includes(bookmaker)}
                onChange={() => {
                  toggleBookmaker(bookmaker);
                }}
              />
              {BOOKMAKER_LABELS[bookmaker]}
            </label>
          ))}
        </div>
      </details>
      <button
        type="button"
        disabled={pending || legs.length === 0 || enabled.length === 0}
        onClick={() => {
          void createAll();
        }}
        className="w-full rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {pending ? "Création des codes…" : createLabel}
      </button>
      <p className="mt-1 text-center text-[11px] text-muted-foreground">
        Chaque bookmaker répond de son côté ; les lignes se remplissent au fur et à mesure.
      </p>
      <ul aria-live="polite" className="mt-3 grid gap-2">
        {rows.map((line) => (
          <li key={line.key} className="rounded-xl border p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-semibold">{line.label}</p>
              {status(line)}
            </div>
            {line.code !== null && (
              <div className="mt-1 flex items-center justify-between gap-2">
                <p
                  data-code={line.key}
                  data-testid={`code-${line.key}`}
                  className={`select-all font-mono text-2xl font-bold tracking-widest motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 ${
                    copyFailed === line.key ? "rounded-md ring-2 ring-primary/50" : ""
                  }`}
                >
                  {line.code}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    void copy(line.code, line.key);
                  }}
                  aria-label={`${copyLabel(line)} — code ${line.label}`}
                  className="shrink-0 rounded-md border border-input px-3 py-1 font-mono text-[11px]"
                >
                  {copyLabel(line)}
                </button>
              </div>
            )}
            {copyFailed === line.key && (
              <p className="mt-1 text-[11px] text-destructive">
                Copie automatique indisponible ici : le code est sélectionné, copiez-le avec Ctrl+C
                (ou « Copier » sur mobile).
              </p>
            )}
            {line.error !== null && <p className="mt-1 text-xs text-destructive">{line.error}</p>}
            {line.warnings.length > 0 && (
              <ul className="mt-1 grid gap-1 text-[11px] text-muted-foreground">
                {line.warnings.map((w) => (
                  <li key={w}>⚠ {w}</li>
                ))}
              </ul>
            )}
            {!isRunning(line.key) && line.error !== null && (
              <button
                type="button"
                onClick={() => {
                  retry(line.key);
                }}
                className="mt-2 rounded-md border border-input px-2 py-1 text-[11px]"
              >
                Réessayer
              </button>
            )}
          </li>
        ))}
      </ul>
      {legs.length > 0 && (
        <p className="mt-2 text-center text-[11px] text-muted-foreground">{codesSummary(rows)}</p>
      )}
    </div>
  );
}
