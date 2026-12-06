import { deflateSync, inflateSync } from "node:zlib";
import { Raster } from "./raster.ts";

const SIGNATURE = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]!) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "latin1");
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

export function encodePng(image: Raster): Buffer {
  const { width, height, data } = image;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 6; // RGBA
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    raw.set(data.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  return Buffer.concat([
    SIGNATURE,
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", new Uint8Array(0)),
  ]);
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

/** Decode 8-bit (and 1/2/4-bit palette/gray) non-interlaced PNGs to RGBA. */
export function decodePng(file: Uint8Array): Raster {
  const buf = Buffer.from(file.buffer, file.byteOffset, file.length);
  for (let i = 0; i < 8; i++) if (buf[i] !== SIGNATURE[i]) throw new Error("Not a PNG file");
  let pos = 8;
  let width = 0;
  let height = 0;
  let depth = 0;
  let colorType = 0;
  let interlace = 0;
  let palette: Buffer | null = null;
  let trns: Buffer | null = null;
  const idat: Buffer[] = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("latin1", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      depth = data[8]!;
      colorType = data[9]!;
      interlace = data[12]!;
    } else if (type === "PLTE") palette = data;
    else if (type === "tRNS") trns = data;
    else if (type === "IDAT") idat.push(data);
    else if (type === "IEND") break;
  }
  if (interlace) throw new Error("Interlaced PNGs are not supported");
  if (depth === 16) throw new Error("16-bit PNGs are not supported; save as 8-bit");
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[colorType as 0 | 2 | 3 | 4 | 6];
  if (!channels) throw new Error(`Unsupported PNG color type ${colorType}`);
  const bitsPerPixel = channels * depth;
  const bpp = Math.max(1, bitsPerPixel >> 3);
  const stride = Math.ceil((width * bitsPerPixel) / 8);
  const raw = inflateSync(Buffer.concat(idat));
  const rows = new Uint8Array(stride * height);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = rows.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? cur[x - bpp]! : 0;
      const b = prev[x]!;
      const c = x >= bpp ? prev[x - bpp]! : 0;
      const v = line[x]!;
      switch (filter) {
        case 0: cur[x] = v; break;
        case 1: cur[x] = (v + a) & 255; break;
        case 2: cur[x] = (v + b) & 255; break;
        case 3: cur[x] = (v + ((a + b) >> 1)) & 255; break;
        case 4: cur[x] = (v + paeth(a, b, c)) & 255; break;
        default: throw new Error(`Bad PNG filter ${filter}`);
      }
    }
    prev = cur;
  }
  const out = new Raster(width, height);
  const d = out.data;
  const sample = (row: Uint8Array, index: number): number => {
    if (depth === 8) return row[index]!;
    const bit = index * depth;
    const byte = row[bit >> 3]!;
    const shift = 8 - depth - (bit & 7);
    return (byte >> shift) & ((1 << depth) - 1);
  };
  const scaleGray = (v: number) => (depth === 8 ? v : Math.round((v * 255) / ((1 << depth) - 1)));
  for (let y = 0; y < height; y++) {
    const row = rows.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      if (colorType === 6) {
        d.set(row.subarray(x * 4, x * 4 + 4), o);
      } else if (colorType === 2) {
        d[o] = row[x * 3]!;
        d[o + 1] = row[x * 3 + 1]!;
        d[o + 2] = row[x * 3 + 2]!;
        const opaque =
          !trns ||
          trns.length < 6 ||
          trns.readUInt16BE(0) !== d[o] ||
          trns.readUInt16BE(2) !== d[o + 1] ||
          trns.readUInt16BE(4) !== d[o + 2];
        d[o + 3] = opaque ? 255 : 0;
      } else if (colorType === 3) {
        const idx = sample(row, x);
        d[o] = palette?.[idx * 3] ?? 0;
        d[o + 1] = palette?.[idx * 3 + 1] ?? 0;
        d[o + 2] = palette?.[idx * 3 + 2] ?? 0;
        d[o + 3] = trns && idx < trns.length ? trns[idx]! : 255;
      } else if (colorType === 0) {
        const raw = sample(row, x);
        const g = scaleGray(raw);
        d[o] = d[o + 1] = d[o + 2] = g;
        d[o + 3] = trns && trns.length >= 2 && trns.readUInt16BE(0) === raw ? 0 : 255;
      } else {
        d[o] = d[o + 1] = d[o + 2] = row[x * 2]!;
        d[o + 3] = row[x * 2 + 1]!;
      }
    }
  }
  return out;
}
