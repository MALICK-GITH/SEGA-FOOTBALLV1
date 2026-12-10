import { encodePng } from "./png";
import type { RgbaImage } from "./png";

// The share card drawn for /match/$id: 1200x630, the size Telegram, WhatsApp and X expect. Text is
// drawn with a built-in 5x7 bitmap font scaled up, so the image needs no canvas, no font file and
// no rendering service: it is generated on the server and cached by the CDN.

type Color = readonly [number, number, number];

export interface OgMatch {
  home: string;
  away: string;
  league: string | null;
  score: string | null;
  pick: string | null;
  confidence: number | null;
}

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

const BG: Color = [7, 11, 8];
const RULE: Color = [38, 56, 44];
const GREEN: Color = [46, 230, 107];
const WHITE: Color = [238, 246, 240];
const GRAY: Color = [138, 156, 143];

// Classic 5x7 glyphs, five bits per row, most significant bit on the left.
const GLYPH_SOURCE = {
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  D: [0x1c, 0x12, 0x11, 0x11, 0x11, 0x12, 0x1c],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
  N: [0x11, 0x11, 0x19, 0x15, 0x13, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e],
  T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x15, 0x0a],
  X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04],
  Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  "0": [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  "1": [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  "2": [0x0e, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1f],
  "3": [0x1f, 0x02, 0x04, 0x02, 0x01, 0x11, 0x0e],
  "4": [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  "5": [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  "6": [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  "7": [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  "8": [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  "9": [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  "-": [0x00, 0x00, 0x00, 0x1f, 0x00, 0x00, 0x00],
  ":": [0x00, 0x04, 0x04, 0x00, 0x04, 0x04, 0x00],
  ".": [0x00, 0x00, 0x00, 0x00, 0x00, 0x0c, 0x0c],
  ",": [0x00, 0x00, 0x00, 0x00, 0x0c, 0x04, 0x08],
  "'": [0x04, 0x04, 0x08, 0x00, 0x00, 0x00, 0x00],
  "%": [0x18, 0x19, 0x02, 0x04, 0x08, 0x13, 0x03],
  "/": [0x01, 0x02, 0x02, 0x04, 0x08, 0x08, 0x10],
  "+": [0x00, 0x04, 0x04, 0x1f, 0x04, 0x04, 0x00],
  "!": [0x04, 0x04, 0x04, 0x04, 0x04, 0x00, 0x04],
  "?": [0x0e, 0x11, 0x01, 0x02, 0x04, 0x00, 0x04],
  "(": [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ")": [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  ">": [0x08, 0x04, 0x02, 0x01, 0x02, 0x04, 0x08],
  " ": [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00],
};

const GLYPHS = new Map(Object.entries(GLYPH_SOURCE));

// Names arrive with accents from the feed; the bitmap font only knows the base letters.
export function foldText(text: string): string {
  return text
    .normalize("NFD")
    .replaceAll(/[\u0300-\u036F]/gu, "")
    .toUpperCase();
}

function fill(
  image: RgbaImage,
  x: number,
  y: number,
  width: number,
  height: number,
  color: Color,
): void {
  const left = Math.max(0, Math.round(x));
  const top = Math.max(0, Math.round(y));
  const right = Math.min(image.width, Math.round(x + width));
  const bottom = Math.min(image.height, Math.round(y + height));
  for (let py = top; py < bottom; py += 1) {
    for (let px = left; px < right; px += 1) {
      const o = (py * image.width + px) * 4;
      image.pixels[o] = color[0];
      image.pixels[o + 1] = color[1];
      image.pixels[o + 2] = color[2];
      image.pixels[o + 3] = 255;
    }
  }
}

function drawGlyph(
  image: RgbaImage,
  char: string,
  x: number,
  y: number,
  scale: number,
  color: Color,
): void {
  const rows = GLYPHS.get(char);
  if (rows === undefined) {
    return;
  }
  for (let row = 0; row < 7; row += 1) {
    const bits = rows[row] ?? 0;
    for (let col = 0; col < 5; col += 1) {
      if ((bits & (1 << (4 - col))) !== 0) {
        fill(image, x + col * scale, y + row * scale, scale, scale, color);
      }
    }
  }
}

// Width of a text in pixels at a given scale; each glyph is five units wide plus one of spacing.
export function measureText(text: string, scale: number): number {
  return text.length === 0 ? 0 : (text.length * 6 - 1) * scale;
}

function drawText(
  image: RgbaImage,
  text: string,
  x: number,
  y: number,
  scale: number,
  color: Color,
): void {
  let cursor = x;
  for (const char of text) {
    drawGlyph(image, char, cursor, y, scale, color);
    cursor += 6 * scale;
  }
}

function drawCentered(
  image: RgbaImage,
  text: string,
  y: number,
  scale: number,
  color: Color,
): void {
  const x = Math.round((image.width - measureText(text, scale)) / 2);
  drawText(image, text, x, y, scale, color);
}

// Biggest scale that keeps the line inside the card, never above `maxScale`.
function fitScale(text: string, maxWidth: number, maxScale: number): number {
  const units = text.length === 0 ? 1 : text.length * 6;
  return Math.max(1, Math.min(maxScale, Math.floor(maxWidth / units)));
}

export function matchOgPng(match: OgMatch): Promise<Uint8Array<ArrayBuffer>> {
  const image: RgbaImage = {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    pixels: new Uint8Array(OG_WIDTH * OG_HEIGHT * 4),
  };
  fill(image, 0, 0, OG_WIDTH, OG_HEIGHT, BG);
  fill(image, 0, 0, OG_WIDTH, 10, GREEN);
  fill(image, 0, OG_HEIGHT - 10, OG_WIDTH, 10, GREEN);

  drawText(image, "FOOT TV", 64, 46, 3, GREEN);
  const tag = "SEGA FOOTBALL";
  drawText(image, tag, OG_WIDTH - 64 - measureText(tag, 2), 52, 2, GRAY);
  fill(image, 64, 122, OG_WIDTH - 128, 2, RULE);

  const home = foldText(match.home);
  const away = foldText(match.away);
  drawCentered(image, home, 176, fitScale(home, 1040, 8), WHITE);
  drawCentered(image, away, 380, fitScale(away, 1040, 8), WHITE);

  if (match.score === null) {
    drawCentered(image, "VS", 292, 4, GRAY);
  } else {
    drawCentered(image, foldText(match.score), 280, 6, GREEN);
  }

  if (match.league !== null && match.league !== "") {
    const league = foldText(match.league);
    drawCentered(image, league, 482, fitScale(league, 1040, 2), GRAY);
  }

  if (match.pick !== null && match.pick !== "") {
    const confidence =
      match.confidence === null ? "" : `  ${String(Math.round(match.confidence * 100))}%`;
    const pick = foldText(match.pick) + confidence;
    drawCentered(image, pick, 534, fitScale(pick, 1040, 3), GREEN);
  } else {
    drawCentered(image, "PRONOSTIC DU MODELE", 540, 2, GRAY);
  }

  return encodePng(image);
}
