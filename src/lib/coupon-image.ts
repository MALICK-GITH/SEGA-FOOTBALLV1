import type { Pick } from "./coupon";

// The shareable coupon is drawn by hand on a canvas: no library, and the same picture on every device.
// Colors mirror the light theme tokens of src/styles.css.
export const IMAGE_FILE = "coupon-foot-tv.png";
export const IMAGE_WIDTH = 1080;

const PADDING = 56;
const PICK_GAP = 36;
const SECTION_GAP = 32;
const ACCENT_BAR_HEIGHT = 12;
const RULE_HEIGHT = 2;
const PAGE = "#ffffff";
const INK = "#11161f";
const MUTED = "#626975";
const ACCENT = "#007df3";
const RULE = "#dde2e6";
const HEADING_TEXT = "Coupon de paris";
const NOTE_TEXT =
  "Interdit aux moins de 18 ans. Parier comporte des risques : endettement, isolement, dépendance.";

export interface CouponTextStyle {
  font: string;
  lineHeight: number;
}

const BRAND: CouponTextStyle = { font: "800 30px Inter, sans-serif", lineHeight: 38 };
const DATE: CouponTextStyle = { font: "500 24px Inter, sans-serif", lineHeight: 28 };
const HEADING: CouponTextStyle = { font: "700 54px Inter, sans-serif", lineHeight: 66 };
const MATCH: CouponTextStyle = { font: "600 34px Inter, sans-serif", lineHeight: 46 };
const DETAIL: CouponTextStyle = { font: "400 26px Inter, sans-serif", lineHeight: 38 };
const TOTAL: CouponTextStyle = { font: "600 40px Inter, sans-serif", lineHeight: 52 };
const TOTAL_ODD: CouponTextStyle = { font: "800 60px Inter, sans-serif", lineHeight: 74 };
const NOTE: CouponTextStyle = { font: "400 22px Inter, sans-serif", lineHeight: 32 };

export interface CouponText {
  text: string;
  x: number;
  y: number;
  style: CouponTextStyle;
  color: string;
  align: CanvasTextAlign;
}

export interface CouponBar {
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
}

// What the image shows and where: bars and texts on a picture 1080px wide, as tall as the picks need.
export interface CouponLayout {
  width: number;
  height: number;
  bars: Array<CouponBar>;
  texts: Array<CouponText>;
}

// Width of a text set in a canvas font, as the canvas measures it.
export type Measure = (text: string, font: string) => number;

export interface ImageCanvas {
  width: number;
  height: number;
}

// The slice of a canvas 2D context the drawing uses, so a test can record calls instead of drawing.
export interface ImageBrush {
  fillStyle: string | CanvasGradient | CanvasPattern;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  fillRect: (x: number, y: number, width: number, height: number) => void;
  fillText: (text: string, x: number, y: number) => void;
}

// Cuts a text at word gaps into lines short enough for maxWidth; a word too long stays whole.
export function wrapText(
  text: string,
  font: string,
  maxWidth: number,
  measure: Measure,
): Array<string> {
  const lines: Array<string> = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (line === "") {
      line = word;
    } else if (measure(`${line} ${word}`, font) > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = `${line} ${word}`;
    }
  }
  if (line !== "") {
    lines.push(line);
  }
  return lines;
}

// Places the picks on the picture: brand and date, a heading, one block per pick with its odd at the
// right edge, the total odd and a note.
export function couponLayout(
  picks: Array<Pick>,
  odd: number,
  date: string,
  measure: Measure,
): CouponLayout {
  const left = PADDING;
  const right = IMAGE_WIDTH - PADDING;
  const content = right - left;
  const bars: Array<CouponBar> = [
    { x: 0, y: 0, width: IMAGE_WIDTH, height: ACCENT_BAR_HEIGHT, color: ACCENT },
  ];
  const texts: Array<CouponText> = [];
  const put = (
    text: string,
    x: number,
    y: number,
    style: CouponTextStyle,
    color: string,
    align: CanvasTextAlign = "left",
  ): void => {
    texts.push({ text, x, y, style, color, align });
  };
  // Writes wrapped lines downward from y and returns their height.
  const block = (
    text: string,
    y: number,
    style: CouponTextStyle,
    color: string,
    maxWidth: number,
  ): number => {
    const lines = wrapText(text, style.font, maxWidth, measure);
    lines.forEach((line, i) => {
      put(line, left, y + i * style.lineHeight, style, color);
    });
    return lines.length * style.lineHeight;
  };
  // Adds a divider at y and returns the room it takes with the gap that follows.
  const divider = (y: number): number => {
    bars.push({ x: left, y, width: content, height: RULE_HEIGHT, color: RULE });
    return RULE_HEIGHT + SECTION_GAP;
  };
  let y = ACCENT_BAR_HEIGHT + PADDING;

  put("Foot", left, y, BRAND, INK);
  put("TV", left + measure("Foot ", BRAND.font), y, BRAND, ACCENT);
  put(date, right, y + (BRAND.lineHeight - DATE.lineHeight) / 2, DATE, MUTED, "right");
  y += BRAND.lineHeight + 14;
  y += block(HEADING_TEXT, y, HEADING, INK, content) + 30;
  y += divider(y);

  const oddWidths = picks.map((p) => measure(String(p.odd), MATCH.font));
  const matchWidth = content - Math.max(0, ...oddWidths) - PICK_GAP;
  for (const p of picks) {
    const top = y;
    y += block(p.match, y, MATCH, INK, matchWidth);
    put(String(p.odd), right, top, MATCH, INK, "right");
    y += block(`${p.market} · ${p.label}`, y, DETAIL, MUTED, content) + PICK_GAP;
  }

  y += divider(y);
  put("Cote totale", left, y, TOTAL, INK);
  put(
    odd.toFixed(2),
    right,
    y + (TOTAL.lineHeight - TOTAL_ODD.lineHeight) / 2,
    TOTAL_ODD,
    ACCENT,
    "right",
  );
  y += TOTAL_ODD.lineHeight + 28;
  y += block(NOTE_TEXT, y, NOTE, MUTED, content);

  return { width: IMAGE_WIDTH, height: y + PADDING, bars, texts };
}

// Sizes the canvas to the layout, then paints its bars and texts.
export function drawCouponImage(
  canvas: ImageCanvas,
  brush: ImageBrush,
  layout: CouponLayout,
): void {
  canvas.width = layout.width;
  canvas.height = layout.height;
  brush.textBaseline = "top";
  brush.fillStyle = PAGE;
  brush.fillRect(0, 0, layout.width, layout.height);
  for (const bar of layout.bars) {
    brush.fillStyle = bar.color;
    brush.fillRect(bar.x, bar.y, bar.width, bar.height);
  }
  for (const text of layout.texts) {
    brush.fillStyle = text.color;
    brush.font = text.style.font;
    brush.textAlign = text.align;
    brush.fillText(text.text, text.x, text.y);
  }
}

// Encodes the coupon as a PNG; null when the browser can neither draw nor encode it.
export function couponPng(picks: Array<Pick>, odd: number, date: string): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  const brush = canvas.getContext("2d");
  if (brush === null) {
    return Promise.resolve(null);
  }
  const measure: Measure = (text, font) => {
    brush.font = font;
    return brush.measureText(text).width;
  };
  drawCouponImage(canvas, brush, couponLayout(picks, odd, date, measure));
  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/png");
  });
}

// Starts a browser download of the file under the given name.
export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
