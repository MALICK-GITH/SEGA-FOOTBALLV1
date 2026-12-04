import type { Prediction } from "./prediction.functions";

// Share of a match's goals usually scored before half-time in football.
export const FIRST_HALF_SHARE = 0.45;
// How much recent form (W/D/L) can move a team's scoring rate, at most.
const FORM_WEIGHT = 0.15;

export interface HalfTimeScore {
  score: string;
  p: number;
}

function poisson(k: number, lambda: number): number {
  let f = 1;
  for (let i = 2; i <= k; i += 1) {
    f *= i;
  }
  return (Math.exp(-lambda) * lambda ** k) / f;
}

// Points per game of a form string like "WDLWW", scaled to -1..1 around 0.
export function formFactor(form: string | undefined): number {
  if (form === undefined || form.length === 0) {
    return 0;
  }
  let pts = 0;
  for (const c of form) {
    if (c === "W") {
      pts += 3;
    } else if (c === "D") {
      pts += 1;
    }
  }
  return pts / form.length / 1.5 - 1;
}

// Two most likely first-half exact scores, from expected goals adjusted by recent form.
export function firstHalfScores(model: Prediction["prediction"], count = 2): Array<HalfTimeScore> {
  const home =
    model.expectedGoals.home * FIRST_HALF_SHARE * (1 + FORM_WEIGHT * formFactor(model.form?.home));
  const away =
    model.expectedGoals.away * FIRST_HALF_SHARE * (1 + FORM_WEIGHT * formFactor(model.form?.away));
  const all: Array<HalfTimeScore> = [];
  for (let h = 0; h <= 5; h += 1) {
    for (let a = 0; a <= 5; a += 1) {
      all.push({ score: `${String(h)}:${String(a)}`, p: poisson(h, home) * poisson(a, away) });
    }
  }
  return all.toSorted((x, y) => y.p - x.p).slice(0, count);
}
