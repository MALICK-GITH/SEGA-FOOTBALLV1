import { describe, expect, it } from "vitest";

import { OG_HEIGHT, OG_WIDTH, foldText, matchOgPng } from "@/lib/match-og";

function header(png: Uint8Array) {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

const base = {
  home: "Côte d'Ivoire",
  away: "Corée du Sud",
  league: "Soccer League",
  score: null,
  pick: "Victoire Côte d'Ivoire",
  confidence: 0.48,
};

describe("matchOgPng", () => {
  it("draws a 1200x630 PNG with the PNG signature", async () => {
    const png = await matchOgPng(base);
    expect(Array.from(png.subarray(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(header(png)).toEqual({ width: OG_WIDTH, height: OG_HEIGHT });
    expect(png.length).toBeGreaterThan(1000);
  });

  it("draws a different card when the score appears", async () => {
    const plain = await matchOgPng(base);
    const live = await matchOgPng({ ...base, score: "2 - 1" });
    expect(plain.length === live.length && plain.every((b, i) => b === live[i])).toBe(false);
  });

  it("folds accents and lowercase to the bitmap alphabet", () => {
    expect(foldText("Côte d'Ivoire")).toBe("COTE D'IVOIRE");
    expect(foldText("Corée du Sud")).toBe("COREE DU SUD");
    expect(foldText("Español")).toBe("ESPANOL");
  });
});
