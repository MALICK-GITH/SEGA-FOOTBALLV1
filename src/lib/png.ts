// Minimal PNG writer: RGBA pixels in, PNG bytes out. No dependency, and it runs wherever
// CompressionStream exists (Node 18+, Workers, browsers), because deflate is the only compression
// step and "deflate" already emits the zlib stream a PNG expects.

type Bytes = Uint8Array<ArrayBuffer>;

export interface RgbaImage {
  width: number;
  height: number;
  /** Row-major RGBA, four bytes per pixel. */
  pixels: Bytes;
}

const SIGNATURE = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

function buildCrcTable(): Uint32Array {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) === 1 ? 3_988_292_384 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = buildCrcTable();

export function crc32(bytes: Bytes): number {
  let c = 4_294_967_295;
  for (const byte of bytes) {
    c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8);
  }
  return (c ^ 4_294_967_295) >>> 0;
}

function concat(parts: ReadonlyArray<Bytes>): Bytes {
  const size = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

function chunk(type: string, data: Bytes): Bytes {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i += 1) {
    out[4 + i] = type.codePointAt(i) ?? 0;
  }
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function header(width: number, height: number): Bytes {
  const out = new Uint8Array(13);
  const view = new DataView(out.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  // Bits per channel, truecolour with alpha, deflate, adaptive filtering, no interlace.
  out[8] = 8;
  out[9] = 6;
  out[10] = 0;
  out[11] = 0;
  out[12] = 0;
  return out;
}

async function deflate(data: Bytes): Promise<Bytes> {
  const stream = new CompressionStream("deflate");
  const writer = stream.writable.getWriter();
  const read = new Response(stream.readable).arrayBuffer();
  await writer.write(data);
  await writer.close();
  return new Uint8Array(await read);
}

export async function encodePng(image: RgbaImage): Promise<Bytes> {
  if (
    image.width <= 0 ||
    image.height <= 0 ||
    image.pixels.length !== image.width * image.height * 4
  ) {
    throw new Error("PNG: dimensions and pixel buffer do not agree.");
  }
  const stride = image.width * 4;
  const raw = new Uint8Array(image.height * (stride + 1));
  for (let y = 0; y < image.height; y += 1) {
    const row = y * (stride + 1);
    // Filter type none, then the row itself.
    raw[row] = 0;
    raw.set(image.pixels.subarray(y * stride, (y + 1) * stride), row + 1);
  }
  const idat = await deflate(raw);
  return concat([
    SIGNATURE,
    chunk("IHDR", header(image.width, image.height)),
    chunk("IDAT", idat),
    chunk("IEND", new Uint8Array(0)),
  ]);
}
