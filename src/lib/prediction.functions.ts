import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const API = "https://sega-match-oracle.lovable.app/api/public/predict";

// One (line, over, under) row, used for match totals and team totals alike.
const totalLine = z.object({ line: z.number(), over: z.number(), under: z.number() });

const handicapLine = z.object({
  line: z.number(),
  win: z.number(),
  push: z.number(),
  lose: z.number(),
});

const predictionSchema = z.object({
  model: z.object({
    league: z.string(),
    matches: z.number(),
    from: z.string(),
    to: z.string(),
    avgGoals: z.number(),
    backtest: z.object({
      tested: z.number(),
      accuracy: z.number(),
      logloss: z.number(),
      baseline: z.number(),
    }),
    marketCoverage: z.object({
      scope: z.string(),
      sportId: z.number(),
      supported: z.array(z.string()),
      notSupported: z.array(z.string()),
      availability: z.string(),
    }),
  }),
  prediction: z.object({
    home: z.string(),
    away: z.string(),
    expectedGoals: z.object({ home: z.number(), away: z.number() }),
    probabilities: z.object({ home: z.number(), draw: z.number(), away: z.number() }),
    pick: z.string(),
    confidence: z.number(),
    overUnder: z.array(totalLine),
    bothTeamsScore: z.number(),
    topScores: z.array(z.object({ score: z.string(), p: z.number() })),
    h2h: z
      .object({
        played: z.number(),
        homeWins: z.number(),
        draws: z.number(),
        awayWins: z.number(),
      })
      .optional(),
    form: z.object({ home: z.string(), away: z.string() }).optional(),
    // Everything below is on the API but was not read before; all of it is optional so an
    // older or partial answer still renders the cards that only need the top-level fields.
    markets: z
      .object({
        doubleChance: z.object({
          homeOrDraw: z.number(),
          homeOrAway: z.number(),
          drawOrAway: z.number(),
        }),
        teamTotals: z.object({ home: z.array(totalLine), away: z.array(totalLine) }),
        parity: z.object({ even: z.number(), odd: z.number() }),
        handicaps: z.object({ home: z.array(handicapLine), away: z.array(handicapLine) }),
      })
      .optional(),
    scoreDistribution: z
      .array(z.object({ home: z.number(), away: z.number(), p: z.number() }))
      .optional(),
  }),
  // The API signs its answer; the field is kept so the schema does not drop it silently.
  signature: z.string().optional(),
});

export type Prediction = z.infer<typeof predictionSchema>;
export type PredictionModel = Prediction["prediction"];
export type Markets = NonNullable<PredictionModel["markets"]>;
export type ScoreCell = NonNullable<PredictionModel["scoreDistribution"]>[number];

export interface PredictionResult {
  data: Prediction | null;
  error: string | null;
}

const inputSchema = z.object({
  home: z.string().min(1).max(80),
  away: z.string().min(1).max(80),
  score: z
    .string()
    .regex(/^\d{1,2}:\d{1,2}$/u)
    .optional(),
  remaining: z.number().min(0).max(1).optional(),
});

export type PredictionInput = z.infer<typeof inputSchema>;

// The network call behind the server function, exported so server code (the share image) can ask
// the model without going through HTTP.
export async function loadPrediction(data: PredictionInput): Promise<PredictionResult> {
  const url = new URL(API);
  url.searchParams.set("home", data.home);
  url.searchParams.set("away", data.away);
  if (data.score !== undefined) {
    url.searchParams.set("score", data.score);
  }
  if (data.remaining !== undefined) {
    url.searchParams.set("remaining", data.remaining.toFixed(2));
  }
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) {
      return { data: null, error: "Pronostic indisponible pour ce match." };
    }
    const parsed = predictionSchema.safeParse(await res.json());
    if (!parsed.success) {
      return { data: null, error: "Pronostic indisponible pour ce match." };
    }
    return { data: parsed.data, error: null };
  } catch {
    return { data: null, error: "Pronostic indisponible pour le moment." };
  }
}

export const getPrediction = createServerFn({ method: "GET" })
  .validator(inputSchema)
  .handler(({ data }): Promise<PredictionResult> => loadPrediction(data));
