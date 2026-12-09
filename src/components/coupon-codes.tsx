import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import type { ReactElement } from "react";
import type { Leg } from "../lib/coldbet-coupon";
import { createColdbetCode } from "../lib/coldbet.functions";
import type { BookmakerKey, CodeErrors, CodeRow } from "../lib/coupon-codes";
import { codeRows, codesSummary, legsKey } from "../lib/coupon-codes";
import { save1xBetCode } from "../lib/onexbet.functions";
import { saveParipesaCode } from "../lib/paripesa.functions";
import { saveWinWinCode } from "../lib/winwin.functions";

const SLOW_MS = 10_000;

export function CouponCodes({ legs }: { legs: Array<Leg> }): ReactElement {
  const saveOneX = useServerFn(save1xBetCode);
  const saveColdbet = useServerFn(createColdbetCode);
  const saveWinWin = useServerFn(saveWinWinCode);
  const saveParipesa = useServerFn(saveParipesaCode);
  const onex = useMutation({ mutationFn: saveOneX });
  const coldbet = useMutation({ mutationFn: saveColdbet });
  const winwin = useMutation({ mutationFn: saveWinWin });
  const paripesa = useMutation({ mutationFn: saveParipesa });
  const [forKey, setForKey] = useState("");
  const [copied, setCopied] = useState<BookmakerKey | null>(null);
  const [copyFailed, setCopyFailed] = useState<BookmakerKey | null>(null);
  const [slow, setSlow] = useState(false);

  const key = legsKey(legs);
  const fresh = forKey === key;
  const pending = onex.isPending || coldbet.isPending || winwin.isPending || paripesa.isPending;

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

  const oneXLegs = legs.map((l) => ({
    gameId: l.gameId,
    type: l.type,
    param: l.param,
    odd: l.storedOdd,
    live: l.live,
    virtual: l.sport === "virtual",
  }));
  const coldbetLegs = legs.map((l) => ({
    gameId: l.gameId,
    type: l.type,
    param: l.param,
    storedOdd: l.storedOdd,
    sport: l.sport,
    live: l.live,
  }));

  const runOne = async (bookmaker: BookmakerKey): Promise<void> => {
    switch (bookmaker) {
      case "onex":
        await onex.mutateAsync({ data: { legs: oneXLegs } });
        return;
      case "coldbet":
        await coldbet.mutateAsync({ data: { legs: coldbetLegs } });
        return;
      case "winwin":
        await winwin.mutateAsync({ data: { legs: oneXLegs } });
        return;
      case "paripesa":
        await paripesa.mutateAsync({ data: { legs: oneXLegs } });
    }
  };

  const resetOne = (bookmaker: BookmakerKey): void => {
    switch (bookmaker) {
      case "onex":
        onex.reset();
        return;
      case "coldbet":
        coldbet.reset();
        return;
      case "winwin":
        winwin.reset();
        return;
      case "paripesa":
        paripesa.reset();
    }
  };

  const resetAll = (): void => {
    onex.reset();
    coldbet.reset();
    winwin.reset();
    paripesa.reset();
  };

  const createAll = async (): Promise<void> => {
    resetAll();
    setForKey(key);
    setCopied(null);
    setCopyFailed(null);
    setSlow(false);
    await Promise.allSettled([
      runOne("onex"),
      runOne("coldbet"),
      runOne("winwin"),
      runOne("paripesa"),
    ]);
  };

  const retry = (bookmaker: BookmakerKey): void => {
    resetOne(bookmaker);
    setForKey(key);
    setCopied(null);
    setCopyFailed(null);
    setSlow(false);
    void runOne(bookmaker).catch(() => null);
  };

  const errors: CodeErrors = {};
  if (onex.isError) {
    errors.onex = "Impossible de joindre 1xBet. Réessayez.";
  }
  if (coldbet.isError) {
    errors.coldbet = "Impossible de joindre Coldbet. Réessayez.";
  }
  if (winwin.isError) {
    errors.winwin = "Impossible de joindre WinWin. Réessayez.";
  }
  if (paripesa.isError) {
    errors.paripesa = "Impossible de joindre Paripesa. Réessayez.";
  }

  const rows = codeRows(
    {
      onex: fresh ? (onex.data ?? null) : null,
      coldbet: fresh ? (coldbet.data ?? null) : null,
      winwin: fresh ? (winwin.data ?? null) : null,
      paripesa: fresh ? (paripesa.data ?? null) : null,
    },
    fresh ? errors : {},
  );
  const running: Record<BookmakerKey, boolean> = {
    onex: fresh && onex.isPending,
    coldbet: fresh && coldbet.isPending,
    winwin: fresh && winwin.isPending,
    paripesa: fresh && paripesa.isPending,
  };

  const status = (line: CodeRow): ReactElement => {
    if (running[line.key]) {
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

  const copy = (code: string, bookmaker: BookmakerKey): void => {
    navigator.clipboard
      .writeText(code)
      .then(() => {
        setCopied(bookmaker);
        setCopyFailed(null);
        return null;
      })
      .catch(() => {
        setCopied(null);
        setCopyFailed(bookmaker);
      });
  };

  return (
    <div className="mt-3 border-t pt-3">
      <button
        type="button"
        disabled={pending || legs.length === 0}
        onClick={() => {
          void createAll();
        }}
        className="w-full rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        {pending ? "Création des codes…" : "Créer les 4 codes"}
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
                  className="select-all font-mono text-2xl font-bold tracking-widest motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95"
                  data-testid={`code-${line.key}`}
                >
                  {line.code}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    copy(line.code ?? "", line.key);
                  }}
                  className="rounded-md border border-input px-3 py-1 font-mono text-[11px]"
                >
                  {copied === line.key ? "Copié ✓" : "Copier"}
                </button>
              </div>
            )}
            {copyFailed === line.key && (
              <p className="mt-1 text-[11px] text-destructive">
                Copie impossible : sélectionnez le code à la main.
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
            {!running[line.key] && line.error !== null && (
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
