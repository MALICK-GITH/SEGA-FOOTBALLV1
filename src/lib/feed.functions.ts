import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const FEED_PATH =
  "/cyber-api/mainfeedlive/web/cyber/v3/topGames/virtual?cfView=3&count=10&fcountry=96&gr=455&lng=fr&ref=1&sport=276";
const FEED_HOSTS = ["1x-bet.com", "1xbet.com", "1xbet.ci", "1xbet.cm"];

async function fetchFrom(host: string): Promise<Array<unknown> | null> {
  try {
    const res = await fetch(`https://${host}${FEED_PATH}`, {
      headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return null;
    }
    const parsed = z.array(z.unknown()).safeParse(await res.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

// Tries each mirror in turn, so one blocked domain does not empty the page.
async function fetchFeed(index = 0): Promise<Array<unknown> | null> {
  const host = FEED_HOSTS[index];
  if (host === undefined) {
    return null;
  }
  return (await fetchFrom(host)) ?? fetchFeed(index + 1);
}
const IMAGE_BASE = "https://v3.traincdn.com/resized/size40";

const opponentSchema = z.object({
  fullName: z.string().optional(),
  opps: z.array(z.object({ image: z.string().optional() })).optional(),
});

const oddSchema = z.object({
  type: z.number(),
  cfView: z.string().optional(),
  parameter: z.number().optional(),
  blocked: z.boolean().optional(),
  eventParams: z.object({ params: z.array(z.string()) }).optional(),
});

const gameSchema = z.object({
  id: z.number(),
  liga: z.object({ name: z.string(), image: z.string().optional() }),
  opponent1: opponentSchema,
  opponent2: opponentSchema,
  nonStarted: z.boolean().optional(),
  startTs: z.number().optional(),
  scores: z
    .object({
      scoreOpp1: z.number().optional(),
      scoreOpp2: z.number().optional(),
      currentPeriodName: z.string().optional(),
      info: z.string().optional(),
      timer: z
        .object({ timeSec: z.number().optional(), timeRun: z.boolean().optional() })
        .optional(),
    })
    .optional(),
  eventGroups: z
    .array(z.object({ groupId: z.number(), events: z.array(z.array(oddSchema)) }))
    .optional(),
});

export interface Odds {
  home: string | null;
  draw: string | null;
  away: string | null;
}

export interface Outcome {
  key: string;
  type: number;
  line: number | null;
  exact: string | null;
  label: string;
  odd: string;
  blocked: boolean;
}

export interface Market {
  groupId: number;
  name: string;
  outcomes: Array<Outcome>;
}

export interface Game {
  id: number;
  league: string;
  leagueLogo: string | null;
  home: string;
  away: string;
  homeLogo: string | null;
  awayLogo: string | null;
  status: string;
  score: string | null;
  start: number | null;
  odds: Odds | null;
  markets: Array<Market>;
}

export interface FeedResult {
  games: Array<Game>;
  error: string | null;
}

function image(path: string | undefined): string | null {
  return path !== undefined && path !== "" ? `${IMAGE_BASE}${path}` : null;
}

function findOdd(odds: Array<z.infer<typeof oddSchema>>, type: number): string | null {
  return odds.find((o) => o.type === type)?.cfView ?? null;
}

function mainOdds(game: z.infer<typeof gameSchema>): Odds | null {
  const group = game.eventGroups?.find((g) => g.groupId === 1);
  if (group === undefined) {
    return null;
  }
  const all = group.events.flat();
  return { home: findOdd(all, 1), draw: findOdd(all, 2), away: findOdd(all, 3) };
}

type Odd = z.infer<typeof oddSchema>;

const MARKET_NAMES = new Map<number, string>([
  [1, "Résultat du match (1X2)"],
  [8, "Double chance"],
  [17, "Total de buts"],
  [2, "Handicap"],
  [15, "Total de buts équipe 1"],
  [62, "Total de buts équipe 2"],
  [19, "Les deux équipes marquent"],
  [14, "Total de buts pair / impair"],
  [136, "Score exact"],
]);

function param(o: Odd): string {
  return o.parameter === undefined ? "" : ` ${String(o.parameter)}`;
}

function outcomeLabel(o: Odd): string {
  switch (o.type) {
    case 1:
      return "1";
    case 2:
      return "X";
    case 3:
      return "2";
    case 4:
      return "1X";
    case 5:
      return "12";
    case 6:
      return "X2";
    case 7:
      return `1 (${String(o.parameter ?? 0)})`;
    case 8:
      return `2 (${String(o.parameter ?? 0)})`;
    case 9:
    case 11:
    case 13:
      return `Plus de${param(o)}`;
    case 10:
    case 12:
    case 14:
      return `Moins de${param(o)}`;
    case 180:
      return "Oui";
    case 181:
      return "Non";
    case 182:
      return "Pair";
    case 183:
      return "Impair";
    case 731: {
      const ps = o.eventParams?.params ?? [];
      return ps.length === 2 ? `${ps[0] ?? ""} - ${ps[1] ?? ""}` : "Score";
    }
    default:
      return String(o.type);
  }
}

function exactScore(o: Odd): string | null {
  const ps = o.eventParams?.params ?? [];
  if (o.type !== 731 || ps.length !== 2) {
    return null;
  }
  return `${ps[0] ?? ""}:${ps[1] ?? ""}`;
}

function markets(game: z.infer<typeof gameSchema>): Array<Market> {
  const list: Array<Market> = [];
  for (const g of game.eventGroups ?? []) {
    const name = MARKET_NAMES.get(g.groupId);
    if (name === undefined) {
      continue;
    }
    const outcomes = g.events
      .flat()
      .filter((o) => o.cfView !== undefined)
      .map((o) => ({
        key: `${String(o.type)}-${o.parameter === undefined ? "" : String(o.parameter)}`,
        type: o.type,
        line: o.parameter ?? null,
        exact: exactScore(o),
        label: outcomeLabel(o),
        odd: o.cfView ?? "",
        blocked: o.blocked === true,
      }));
    if (outcomes.length > 0) {
      list.push({ groupId: g.groupId, name, outcomes });
    }
  }
  return list;
}

function status(game: z.infer<typeof gameSchema>): string {
  const s = game.scores;
  const period = s?.currentPeriodName ?? "";
  if (period !== "") {
    const sec = s?.timer?.timeSec;
    return sec === undefined ? period : `${period} · ${String(Math.floor(sec / 60))}'`;
  }
  return s?.info ?? "";
}

// Plain loader shared with other server functions (the 1xBet coupon refreshes odds with it).
export async function loadGames(): Promise<FeedResult> {
  try {
    const parsed = await fetchFeed();
    if (parsed === null) {
      return { games: [], error: "Le flux est indisponible pour le moment." };
    }
    const games: Array<Game> = [];
    for (const raw of parsed) {
      const g = gameSchema.safeParse(raw);
      if (!g.success) {
        continue;
      }
      const d = g.data;
      const started = d.nonStarted !== true;
      games.push({
        id: d.id,
        league: d.liga.name,
        leagueLogo: image(d.liga.image),
        home: d.opponent1.fullName ?? "",
        away: d.opponent2.fullName ?? "",
        homeLogo: image(d.opponent1.opps?.[0]?.image),
        awayLogo: image(d.opponent2.opps?.[0]?.image),
        status: status(d),
        score: started
          ? `${String(d.scores?.scoreOpp1 ?? 0)} - ${String(d.scores?.scoreOpp2 ?? 0)}`
          : null,
        start: d.startTs ?? null,
        odds: mainOdds(d),
        markets: markets(d),
      });
    }
    return { games, error: null };
  } catch {
    return { games: [], error: "Le flux est indisponible pour le moment." };
  }
}

export const getFeed = createServerFn({ method: "GET" }).handler(loadGames);
