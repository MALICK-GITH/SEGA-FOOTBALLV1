import { describe, expect, it } from "vitest";

import { encodePng } from "@/lib/png";

const SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

function idat(png: Uint8Array): Uint8Array {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  let offset = 8;
  while (offset < png.length) {
    const length = view.getUint32(offset);
    const type = String.fromCodePoint(...png.subarray(offset + 4, offset + 8));
    if (type === "IDAT") {
      return png.subarray(offset + 8, offset + 8 + length);
    }
    offset += 12 + length;
  }
  throw new Error("no IDAT chunk");
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new DecompressionStream("deflate");
  const writer = stream.writable.getWriter();
  const read = new Response(stream.readable).arrayBuffer();
  await writer.write(new Uint8Array(bytes));
  await writer.close();
  return new Uint8Array(await read);
}

function header(png: Uint8Array) {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

describe("encodePng", () => {
  it("writes a signature, an RGBA header and the pixels back", async () => {
    const width = 3;
    const height = 2;
    const pixels = new Uint8Array(width * height * 4);
    const red = (1 * width + 1) * 4;
    pixels.set([255, 0, 0, 255], red);
    const png = await encodePng({ width, height, pixels });

    expect(Array.from(png.subarray(0, 8))).toEqual(SIGNATURE);
    expect(header(png)).toEqual({ width, height });
    // Eight bits per channel, truecolour with alpha.
    expect(png[24]).toBe(8);
    expect(png[25]).toBe(6);

    const raw = await inflate(idat(png));
    const stride = width * 4 + 1;
    expect(raw).toHaveLength(height * stride);
    // First row starts with filter type none, then the pixels.
    expect(raw[0]).toBe(0);
    expect(Array.from(raw.subarray(stride + 1 + 4, stride + 1 + 8))).toEqual([255, 0, 0, 255]);
    expect(Array.from(raw.subarray(stride + 1, stride + 1 + 4))).toEqual([0, 0, 0, 0]);
  });

  it("refuses a pixel buffer that does not match the dimensions", async () => {
    await expect(encodePng({ width: 2, height: 2, pixels: new Uint8Array(4) })).rejects.toThrow(
      "do not agree",
    );
  });
});
