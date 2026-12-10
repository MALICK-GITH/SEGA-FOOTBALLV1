import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";

const iconSchema = z.object({
  src: z.string(),
  sizes: z.string(),
  type: z.string(),
  purpose: z.string().optional(),
});

const manifestSchema = z.object({
  name: z.string(),
  short_name: z.string(),
  lang: z.string(),
  start_url: z.string(),
  scope: z.string(),
  display: z.string(),
  theme_color: z.string(),
  icons: z.array(iconSchema).min(1),
  shortcuts: z.array(z.object({ url: z.string() })).optional(),
});

const root = process.cwd();

function read(path: string): Buffer {
  return readFileSync(join(root, path));
}

// Parsing through the schema is the check: a manifest with a missing field fails here.
function manifest() {
  return manifestSchema.parse(JSON.parse(read("public/manifest.webmanifest").toString("utf8")));
}

function pngSize(bytes: Buffer) {
  expect(bytes.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe("PWA", () => {
  it("declares an installable, French, standalone app", () => {
    const file = manifest();
    expect(file.name).toContain("Foot TV");
    expect(file.lang).toBe("fr");
    expect(file.start_url).toBe("/");
    expect(file.scope).toBe("/");
    expect(file.display).toBe("standalone");
    expect(file.theme_color).toBe("#070b08");
    expect(file.shortcuts?.map((shortcut) => shortcut.url)).toEqual(["/coupon"]);
  });

  it("ships every declared icon at its declared size", () => {
    for (const icon of manifest().icons) {
      expect(icon.src.startsWith("/")).toBe(true);
      expect(icon.type).toBe("image/png");
      const size = pngSize(read(`public${icon.src}`));
      expect(`${String(size.width)}x${String(size.height)}`).toBe(icon.sizes);
    }
    expect(manifest().icons.some((icon) => icon.purpose === "maskable")).toBe(true);
  });

  it("keeps a service worker that answers a lost navigation with the offline screen", () => {
    const sw = read("public/sw.js").toString("utf8");
    expect(sw).toContain('const OFFLINE = "/offline"');
    expect(sw).toContain('addEventListener("fetch"');
    expect(sw).toContain('request.mode === "navigate"');
    expect(sw).toMatch(/caches\s*\.match\(OFFLINE\)/u);
  });
});
