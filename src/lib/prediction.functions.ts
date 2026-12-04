import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const API = "https://sega-match-oracle.lovable.app/api/public/predict";

const predictionSchema = z.object({
  model: z.object({
    matches: z.number(),
    backtest: z.object({ accuracy: z.number() }).optional(),
  }),
  prediction: z.object({
    expectedGoals: z.object({ home: z.number(), away: z.number() }),
    probabilities: z.object({ home: z.number(), draw: z.number(), away: z.number() }),
    pick: z.string(),
    confidence: z.number(),
    overUnder: z.array(z.object({ line: z.number(), over: z.number(), under: z.number() })),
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
  }),
});

export type Prediction = z.infer<typeof predictionSchema>;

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

export const getPrediction = createServerFn({ method: "GET" })
  .validator(inputSchema)
  .handler(async ({ data }): Promise<PredictionResult> => {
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
  });
