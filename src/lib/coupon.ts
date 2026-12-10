import type { Game, Market, Outcome } from "./feed.functions";
import { encodeScore } from "./coldbet-coupon";
import type { Leg } from "./coldbet-coupon";
import type { Prediction } from "./prediction.functions";

type Model = Prediction["prediction"];

export interface Selection {
  gameId: number;
  groupId: number;
  outcomeKey: string;
}

export interface Pick {
  selection: Selection;
  match: string;
  market: string;
  label: string;
  odd: number;
  probability: number | null;
}

export interface Combined {
  odd: number;
  probability: number | null;
}

// Chance given by the model for one outcome of a market, or null when the model does not cover it.
export function modelProbability(groupId: number, outcome: Outcome, model: Model): number | null {
  const p = model.probabilities;
  if (groupId === 1 || groupId === 8) {
    const byType = new Map<number, number>([
      [1, p.home],
      [2, p.draw],
      [3, p.away],
      [4, p.home + p.draw],
      [5, p.home + p.away],
      [6, p.draw + p.away],
    ]);
    return byType.get(outcome.type) ?? null;
  }
  if (groupId === 2) {
    const markets = model.markets;
    if (markets === undefined) {
      return null;
    }
    if (outcome.type === 7) {
      return lineAt(markets.handicaps.home, outcome.line)?.win ?? null;
    }
    return outcome.type === 8 ? (lineAt(markets.handicaps.away, outcome.line)?.win ?? null) : null;
  }
  if (groupId === 14) {
    const parity = model.markets?.parity;
    if (parity === undefined) {
      return null;
    }
    if (outcome.type === 182) {
      return parity.even;
    }
    return outcome.type === 183 ? parity.odd : null;
  }
  if (groupId === 15 || groupId === 62) {
    const markets = model.markets;
    if (markets === undefined) {
      return null;
    }
    const rows = groupId === 15 ? markets.teamTotals.home : markets.teamTotals.away;
    const row = lineAt(rows, outcome.line);
    if (row === undefined) {
      return null;
    }
    const over = groupId === 15 ? 11 : 13;
    const under = groupId === 15 ? 12 : 14;
    if (outcome.type === over) {
      return row.over;
    }
    return outcome.type === under ? row.under : null;
  }
  if (groupId === 19) {
    if (outcome.type === 180) {
      return model.bothTeamsScore;
    }
    return outcome.type === 181 ? 1 - model.bothTeamsScore : null;
  }
  if (groupId === 17) {
    const line = model.overUnder.find((o) => o.line === outcome.line);
    if (line === undefined) {
      return null;
    }
    if (outcome.type === 9) {
      return line.over;
    }
    return outcome.type === 10 ? line.under : null;
  }
  if (groupId === 136 && outcome.exact !== null) {
    // The full score grid beats topScores, which only keeps the five most likely scores.
    const parts = outcome.exact.split(":");
    const home = Number(parts[0]);
    const away = Number(parts[1]);
    const cells = model.scoreDistribution;
    if (cells !== undefined && Number.isFinite(home) && Number.isFinite(away)) {
      const cell = cells.find((c) => c.home === home && c.away === away);
      if (cell !== undefined) {
        return cell.p;
      }
    }
    return model.topScores.find((s) => s.score === outcome.exact)?.p ?? null;
  }
  return null;
}

function lineAt<T extends { line: number }>(rows: Array<T>, line: number | null): T | undefined {
  if (line === null) {
    return undefined;
  }
  return rows.find((row) => Math.abs(row.line - line) < 0.001);
}

// Total odd is the product of the odds; the model's chance is the product of the chances.
export function combine(picks: Array<Pick>): Combined {
  let odd = 1;
  let probability: number | null = 1;
  for (const pick of picks) {
    odd *= pick.odd;
    probability =
      probability === null || pick.probability === null ? null : probability * pick.probability;
  }
  return { odd, probability };
}

// A pick is worth it when the model's chance times the odd is above 1.
export function isValue(odd: number, probability: number | null): boolean {
  return probability !== null && probability * odd > 1;
}

function findOutcome(game: Game, s: Selection): { market: Market; outcome: Outcome } | null {
  const market = game.markets.find((m) => m.groupId === s.groupId);
  const outcome = market?.outcomes.find((o) => o.key === s.outcomeKey);
  if (market === undefined || outcome === undefined) {
    return null;
  }
  return { market, outcome };
}

// Rebuilds a pick from the latest feed so odds stay current; null when the bet is gone or suspended.
export function toPick(game: Game, s: Selection, model: Model | null): Pick | null {
  const found = findOutcome(game, s);
  if (found === null || found.outcome.blocked) {
    return null;
  }
  return {
    selection: s,
    match: `${game.home} - ${game.away}`,
    market: found.market.name,
    label: found.outcome.label,
    odd: Number(found.outcome.odd),
    probability: model === null ? null : modelProbability(s.groupId, found.outcome, model),
  };
}

// Exact score goes out encoded as home + away / 1000 (2:1 -> 2.001); every other market keeps its line,
// and 0 when it has none. Sending 0 on an exact score buys 0-0 instead.
export function legParam(outcome: Outcome): number {
  if (outcome.exact === null) {
    return outcome.line ?? 0;
  }
  const parts = outcome.exact.split(":");
  const home = Number(parts[0]);
  const away = Number(parts[1]);
  if (!Number.isFinite(home) || !Number.isFinite(away)) {
    return outcome.line ?? 0;
  }
  return encodeScore(home, away);
}

// A coupon pick as a Coldbet leg: SEGA matches are virtual; the feed's parameter carries the line or the
// exact score, encoded for the bookmaker.
export function coldbetLeg(game: Game, s: Selection): Leg | null {
  const found = findOutcome(game, s);
  if (found === null || found.outcome.blocked) {
    return null;
  }
  return {
    gameId: game.id,
    type: found.outcome.type,
    param: legParam(found.outcome),
    storedOdd: Number(found.outcome.odd),
    sport: "virtual",
    live: game.score !== null,
  };
}

export const MIN_ODD = 1.2;

// The model's choice for one match: the open outcome it rates most likely, among odds of at least MIN_ODD.
export function bestSelection(
  game: Game,
  model: Model,
  groups: ReadonlySet<number> | null = null,
): Selection | null {
  return bestWithChance(game, model, groups)?.s ?? null;
}

function bestWithChance(
  game: Game,
  model: Model,
  groups: ReadonlySet<number> | null,
): { s: Selection; p: number } | null {
  let best: { s: Selection; p: number } | null = null;
  for (const market of game.markets) {
    if (groups !== null && !groups.has(market.groupId)) {
      continue;
    }
    for (const outcome of market.outcomes) {
      const p = modelProbability(market.groupId, outcome, model);
      if (outcome.blocked || p === null || Number(outcome.odd) < MIN_ODD) {
        continue;
      }
      if (best === null || p > best.p) {
        best = { s: { gameId: game.id, groupId: market.groupId, outcomeKey: outcome.key }, p };
      }
    }
  }
  return best;
}

// When the model has no answer for a match, keep it in the coupon with the shortest open odd:
// the slip must still list the requested matches, and its chance is simply shown as unknown.
function fallbackSelection(game: Game, groups: ReadonlySet<number> | null): Selection | null {
  let best: { s: Selection; odd: number } | null = null;
  for (const market of game.markets) {
    if (groups !== null && !groups.has(market.groupId)) {
      continue;
    }
    for (const outcome of market.outcomes) {
      const odd = Number(outcome.odd);
      if (outcome.blocked || !Number.isFinite(odd) || odd < MIN_ODD) {
        continue;
      }
      if (best === null || odd < best.odd) {
        best = { s: { gameId: game.id, groupId: market.groupId, outcomeKey: outcome.key }, odd };
      }
    }
  }
  return best?.s ?? null;
}

// What the user asked for, as one key: the count they picked and the markets they ticked. The feed
// can shrink or grow underneath a frozen coupon without making the settings look changed.
export function settingsKey(count: number, groups: ReadonlySet<number>): string {
  return `${String(count)}|${[...groups].toSorted((a, b) => a - b).join(",")}`;
}

// A frozen coupon keeps only the legs it can still honour: the game is in the feed, the market is
// not unticked, and the bet is still offered. The rest goes, in the order the user had it.
export function pruneSelections(
  selections: ReadonlyArray<Selection>,
  games: ReadonlyArray<Game>,
  groups: ReadonlySet<number> | null,
): Array<Selection> {
  return selections.filter((s) => {
    const game = games.find((g) => g.id === s.gameId);
    if (game === undefined || (groups !== null && !groups.has(s.groupId))) {
      return false;
    }
    const found = findOutcome(game, s);
    return found !== null && !found.outcome.blocked;
  });
}

// Complements a coupon the user edited: the model's next best matches, never a game already in it,
// up to `count` matches in total.
export function extendCoupon(
  games: Array<Game>,
  models: ReadonlyMap<number, Model | null>,
  count: number,
  groups: ReadonlySet<number> | null,
  keep: ReadonlyArray<Selection>,
): Array<Selection> {
  const used = new Set(keep.map((s) => s.gameId));
  const ranked = modelCoupon(games, models, games.length, groups).filter(
    (s) => !used.has(s.gameId),
  );
  return [...keep, ...ranked.slice(0, Math.max(0, count - keep.length))];
}

// The model's coupon: the best pick of each match (only in the chosen markets), keeping the `count` most likely matches.
export function modelCoupon(
  games: Array<Game>,
  models: ReadonlyMap<number, Model | null>,
  count: number,
  groups: ReadonlySet<number> | null,
): Array<Selection> {
  const found: Array<{ s: Selection; p: number }> = [];
  const fallback: Array<Selection> = [];
  for (const g of games) {
    const model = models.get(g.id) ?? null;
    const best = model === null ? null : bestWithChance(g, model, groups);
    if (best !== null) {
      found.push(best);
      continue;
    }
    const plain = fallbackSelection(g, groups);
    if (plain !== null) {
      fallback.push(plain);
    }
  }
  found.sort((a, b) => b.p - a.p);
  const chosen = found.slice(0, Math.max(0, count)).map((f) => f.s);
  return [...chosen, ...fallback.slice(0, Math.max(0, count - chosen.length))];
}
