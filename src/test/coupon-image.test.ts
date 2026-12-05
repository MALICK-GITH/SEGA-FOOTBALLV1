import { describe, expect, it } from "vitest";

import { couponLayout, drawCouponImage, wrapText } from "@/lib/coupon-image";
import type { ImageBrush, ImageCanvas } from "@/lib/coupon-image";
import type { Pick } from "@/lib/coupon";

// Simulated canvas measure: every character is 10px wide, whatever the font.
function measure(text: string): number {
  return text.length * 10;
}

function pick(match: string, market: string, label: string, odd: number): Pick {
  return {
    selection: { gameId: 1, groupId: 1, outcomeKey: "1-" },
    match,
    market,
    label,
    odd,
    probability: null,
  };
}

const senegal = pick("Sénégal - Japon", "Total de buts", "Plus de 1.5", 1.296);
const cameroun = pick("Angleterre - Cameroun", "Double chance", "X2", 1.29);
const picks = [senegal, cameroun];

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface DrawnText {
  text: string;
  font: string;
  fillStyle: string | CanvasGradient | CanvasPattern;
  align: CanvasTextAlign;
}

// Simulated canvas: records every call instead of drawing.
interface Recorder {
  canvas: ImageCanvas;
  brush: ImageBrush;
  texts: Array<DrawnText>;
  rects: Array<Rect>;
}

function recorder(): Recorder {
  const texts: Array<DrawnText> = [];
  const rects: Array<Rect> = [];
  const canvas: ImageCanvas = { width: 0, height: 0 };
  const brush: ImageBrush = {
    fillStyle: "",
    font: "",
    textAlign: "left",
    textBaseline: "top",
    fillRect: (x, y, width, height) => {
      rects.push({ x, y, width, height });
    },
    fillText: (text) => {
      texts.push({ text, font: brush.font, fillStyle: brush.fillStyle, align: brush.textAlign });
    },
  };
  return { canvas, brush, texts, rects };
}

describe("wrapText", () => {
  it("cuts a text into lines short enough for the width", () => {
    expect(wrapText("aa bb cc dd", "font", 50, measure)).toEqual(["aa bb", "cc dd"]);
  });
  it("keeps a word too long whole, on a line of its own", () => {
    expect(wrapText("aaaaaaaa bb", "font", 50, measure)).toEqual(["aaaaaaaa", "bb"]);
  });
  it("gives no line for an empty text", () => {
    expect(wrapText("", "font", 50, measure)).toEqual([]);
  });
});

describe("couponLayout", () => {
  it("puts every pick, the total odd and the date on the picture", () => {
    const texts = couponLayout(picks, 2.96, "5 décembre 2026", measure).texts.map((t) => t.text);
    for (const expected of [
      "Sénégal - Japon",
      "1.296",
      "Total de buts · Plus de 1.5",
      "Angleterre - Cameroun",
      "1.29",
      "Double chance · X2",
      "Cote totale",
      "2.96",
      "5 décembre 2026",
    ]) {
      expect(texts).toContain(expected);
    }
  });

  it("keeps every line inside the picture", () => {
    const layout = couponLayout(picks, 2.96, "5 décembre 2026", measure);
    expect(layout.width).toBe(1080);
    for (const t of layout.texts) {
      expect(t.x).toBeGreaterThanOrEqual(0);
      expect(t.y).toBeGreaterThanOrEqual(0);
      expect(t.y + t.style.lineHeight).toBeLessThanOrEqual(layout.height);
    }
  });

  it("grows taller with more picks", () => {
    const one = couponLayout([senegal], 1, "", measure).height;
    const two = couponLayout(picks, 2, "", measure).height;
    expect(two).toBeGreaterThan(one);
  });

  it("wraps a long match name in the room left beside its odd", () => {
    const name =
      "Alpha - Beta - Gamma - Delta - Epsilon - Zeta - Eta - Theta - Iota - Kappa - Lambda - Mu - Nu - Xi - Omicron - Pi";
    const layout = couponLayout([pick(name, "1X2", "1", 2)], 2, "", measure);
    const odd = layout.texts.find((t) => t.text === "2");
    const lines = layout.texts.filter((t) => t.style === odd?.style && t.align === "left");
    expect(lines.length).toBeGreaterThan(1);
    // 1080px, less the padding, the gap and a one-digit odd: 92 characters of 10px.
    for (const line of lines) {
      expect(line.text.length).toBeLessThanOrEqual(92);
    }
    expect(lines.map((t) => t.text).join(" ")).toBe(name);
    // The odd sits at the right edge, on the first line of the match.
    expect(odd).toMatchObject({ x: 1024, y: lines[0]?.y, align: "right" });
  });
});

describe("drawCouponImage", () => {
  it("sizes the canvas to the layout, paints it and draws every text", () => {
    const layout = couponLayout(picks, 2.96, "5 décembre 2026", measure);
    const { canvas, brush, texts, rects } = recorder();
    drawCouponImage(canvas, brush, layout);
    expect(canvas).toEqual({ width: layout.width, height: layout.height });
    expect(rects[0]).toEqual({ x: 0, y: 0, width: layout.width, height: layout.height });
    expect(texts.map((t) => t.text)).toEqual(layout.texts.map((t) => t.text));
  });

  it("draws each text in its own font, color and alignment", () => {
    const layout = couponLayout(picks, 2.96, "5 décembre 2026", measure);
    const { canvas, brush, texts } = recorder();
    drawCouponImage(canvas, brush, layout);
    expect(texts).toHaveLength(layout.texts.length);
    for (const [i, drawn] of texts.entries()) {
      const t = layout.texts[i];
      expect(t).toBeDefined();
      expect(drawn).toMatchObject({
        text: t?.text,
        font: t?.style.font,
        fillStyle: t?.color,
        align: t?.align,
      });
    }
  });
});
