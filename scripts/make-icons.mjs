// Builds the PWA icons without a dependency: the same tiny PNG writer as the app, driven by
// node:zlib. Run with `node scripts/make-icons.mjs` after changing the mark.

import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

/** @typedef {readonly [number, number, number]} Color */

/** @type {Color} */
const BG = [11, 15, 12];
/** @type {Color} */
const GREEN = [46, 230, 107];

/** @type {Uint32Array} */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) === 1 ? 3_988_292_384 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

/**
 * @param {Uint8Array} bytes Bytes to checksum.
 * @returns {number} The CRC-32 of those bytes.
 */
function crc32(bytes) {
  let c = 4_294_967_295;
  for (const byte of bytes) {
    c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  }
  return (c ^ 4_294_967_295) >>> 0;
}

/**
 * @param {string} type Four-letter chunk name.
 * @param {Uint8Array} data Chunk payload.
 * @returns {Buffer} The complete chunk, length and CRC included.
 */
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "latin1");
  Buffer.from(data.buffer, data.byteOffset, data.length).copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/**
 * @param {number} size Width and height in pixels.
 * @param {Uint8Array} pixels Filtered rows, four bytes per pixel.
 * @returns {Buffer} The PNG file.
 */
function png(size, pixels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  // Bits per channel, truecolour with alpha, deflate, adaptive filtering, no interlace.
  header[8] = 8;
  header[9] = 6;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(pixels)),
    chunk("IEND", new Uint8Array(0)),
  ]);
}

/**
 * @param {number} value Raw coverage.
 * @returns {number} The same value clamped to 0..1.
 */
const clamp01 = (value) => Math.max(0, Math.min(1, value));

/**
 * A ring with a dot in the middle: the mark, antialiased by coverage.
 *
 * @param {number} size Width and height in pixels.
 * @param {number} radius Outer radius of the ring.
 * @param {number} thickness Width of the ring itself.
 * @returns {Buffer} The encoded icon.
 */
function draw(size, radius, thickness) {
  const pixels = new Uint8Array((size * 4 + 1) * size);
  const centre = size / 2;
  const outer = radius;
  const inner = radius - thickness;
  const dot = radius * 0.28;
  for (let y = 0; y < size; y += 1) {
    const row = y * (size * 4 + 1);
    for (let x = 0; x < size; x += 1) {
      const distance = Math.hypot(x + 0.5 - centre, y + 0.5 - centre);
      const cover = Math.max(
        Math.min(clamp01(outer - distance + 0.5), clamp01(distance - inner + 0.5)),
        clamp01(dot - distance + 0.5),
      );
      const o = row + 1 + x * 4;
      pixels[o] = Math.round(BG[0] + (GREEN[0] - BG[0]) * cover);
      pixels[o + 1] = Math.round(BG[1] + (GREEN[1] - BG[1]) * cover);
      pixels[o + 2] = Math.round(BG[2] + (GREEN[2] - BG[2]) * cover);
      pixels[o + 3] = 255;
    }
  }
  return png(size, pixels);
}

mkdirSync("public/icons", { recursive: true });
writeFileSync("public/icons/icon-180.png", draw(180, 66, 19));
writeFileSync("public/icons/icon-192.png", draw(192, 70, 20));
writeFileSync("public/icons/icon-512.png", draw(512, 188, 54));
writeFileSync("public/icons/icon-maskable-512.png", draw(512, 148, 42));
