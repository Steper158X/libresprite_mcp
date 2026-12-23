import { getA, getB, getG, getR, rgba, type Rgba } from "./color.ts";
import type { Raster } from "./raster.ts";

/** GIF delays are centiseconds. Keep the encoder's two-tick minimum. */
export function gifDelayMs(ms: number): number {
  return Math.max(2, Math.round(ms / 10)) * 10;
}

/**
 * Animated GIF encoder. Pixels with alpha < 128 become transparent. When the
 * frames use more than 255 colours they are reduced with a median cut.
 */
export function encodeGif(frames: Raster[], delaysMs: number[], opts: { loop?: number } = {}): Buffer {
  if (frames.length === 0) throw new Error("No frames to encode");
  const width = frames[0]!.width;
  const height = frames[0]!.height;

  const opaqueColor = (c: Rgba) => rgba(getR(c), getG(c), getB(c));
  const counts = new Map<Rgba, number>();
  let hasTransparent = false;
  for (const f of frames) {
    for (let i = 0; i < f.px.length; i++) {
      const c = f.px[i]!;
      if (getA(c) < 128) {
        hasTransparent = true;
        continue;
      }
      const k = opaqueColor(c);
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }
  const maxColors = hasTransparent ? 255 : 256;
  let palette = [...counts.keys()];
  if (palette.length > maxColors) palette = medianCut(counts, maxColors);
  const offset = hasTransparent ? 1 : 0;
  const tableColors = palette.length + offset;
  let bits = 1;
  while (1 << bits < tableColors) bits++;
  const tableSize = 1 << bits;

  const lookup = new Map<Rgba, number>();
  const indexOf = (c: Rgba): number => {
    if (getA(c) < 128) return 0;
    const k = opaqueColor(c);
    let idx = lookup.get(k);
    if (idx === undefined) {
      let best = 0;
      let bestD = Infinity;
      palette.forEach((p, i) => {
        const d = (getR(p) - getR(k)) ** 2 + (getG(p) - getG(k)) ** 2 + (getB(p) - getB(k)) ** 2;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      });
      idx = best + offset;
      lookup.set(k, idx);
    }
    return idx;
  };

  const parts: Buffer[] = [];
  const header = Buffer.alloc(13);
  header.write("GIF89a", 0, "latin1");
  header.writeUInt16LE(width, 6);
  header.writeUInt16LE(height, 8);
  header[10] = 0x80 | 0x70 | (bits - 1);
  header[11] = 0;
  header[12] = 0;
  parts.push(header);
  const table = Buffer.alloc(tableSize * 3);
  palette.forEach((c, i) => {
    table[(i + offset) * 3] = getR(c);
    table[(i + offset) * 3 + 1] = getG(c);
    table[(i + offset) * 3 + 2] = getB(c);
  });
  parts.push(table);
  if (frames.length > 1) {
    const loop = Buffer.alloc(19);
    loop.write("\x21\xff\x0bNETSCAPE2.0\x03\x01", 0, "latin1");
    loop.writeUInt16LE(opts.loop ?? 0, 16);
    loop[18] = 0;
    parts.push(loop);
  }

  frames.forEach((frame, fi) => {
    const gce = Buffer.alloc(8);
    gce[0] = 0x21;
    gce[1] = 0xf9;
    gce[2] = 4;
    gce[3] = (hasTransparent ? 2 << 2 : 1 << 2) | (hasTransparent ? 1 : 0);
    gce.writeUInt16LE(gifDelayMs(delaysMs[fi] ?? 100) / 10, 4);
    gce[6] = 0;
    gce[7] = 0;
    parts.push(gce);
    const desc = Buffer.alloc(10);
    desc[0] = 0x2c;
    desc.writeUInt16LE(0, 1);
    desc.writeUInt16LE(0, 3);
    desc.writeUInt16LE(width, 5);
    desc.writeUInt16LE(height, 7);
    desc[9] = 0;
    parts.push(desc);
    const indices = new Uint8Array(width * height);
    for (let i = 0; i < indices.length; i++) indices[i] = indexOf(frame.px[i]!);
    const minCode = Math.max(2, bits);
    parts.push(Buffer.from([minCode]));
    parts.push(subBlocks(lzw(indices, minCode)));
  });
  parts.push(Buffer.from([0x3b]));
  return Buffer.concat(parts);
}

function subBlocks(data: Uint8Array): Buffer {
  const out: number[] = [];
  for (let i = 0; i < data.length; i += 255) {
    const n = Math.min(255, data.length - i);
    out.push(n);
    for (let k = 0; k < n; k++) out.push(data[i + k]!);
  }
  out.push(0);
  return Buffer.from(out);
}

function lzw(indices: Uint8Array, minCode: number): Uint8Array {
  const clear = 1 << minCode;
  const eoi = clear + 1;
  const out: number[] = [];
  let cur = 0;
  let curBits = 0;
  let codeSize = minCode + 1;
  const emit = (code: number) => {
    cur |= code << curBits;
    curBits += codeSize;
    while (curBits >= 8) {
      out.push(cur & 255);
      cur >>>= 8;
      curBits -= 8;
    }
  };
  let dict = new Map<number, number>();
  let next = eoi + 1;
  emit(clear);
  let prefix = indices[0] ?? 0;
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i]!;
    const key = prefix * 4096 + k;
    const found = dict.get(key);
    if (found !== undefined) {
      prefix = found;
      continue;
    }
    emit(prefix);
    if (next < 4096) {
      dict.set(key, next++);
      if (next > 1 << codeSize && codeSize < 12) codeSize++;
    } else {
      emit(clear);
      dict = new Map();
      next = eoi + 1;
      codeSize = minCode + 1;
    }
    prefix = k;
  }
  emit(prefix);
  // Reading the final prefix can grow the decoder's dictionary by one entry.
  if (next === (1 << codeSize) && codeSize < 12) codeSize++;
  emit(eoi);
  if (curBits > 0) out.push(cur & 255);
  return Uint8Array.from(out);
}

function medianCut(counts: Map<Rgba, number>, maxColors: number): Rgba[] {
  type Box = Array<[Rgba, number]>;
  let boxes: Box[] = [[...counts.entries()]];
  while (boxes.length < maxColors) {
    let bi = -1;
    let bestRange = -1;
    let channel = 0;
    boxes.forEach((box, i) => {
      if (box.length < 2) return;
      for (const [ch, get] of [[0, getR], [1, getG], [2, getB]] as const) {
        let lo = 255;
        let hi = 0;
        for (const [c] of box) {
          const v = get(c);
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
        if (hi - lo > bestRange) {
          bestRange = hi - lo;
          bi = i;
          channel = ch;
        }
      }
    });
    if (bi < 0) break;
    const get = [getR, getG, getB][channel]!;
    const box = boxes[bi]!.sort((a, b) => get(a[0]) - get(b[0]));
    const mid = box.length >> 1;
    boxes = [...boxes.slice(0, bi), box.slice(0, mid), box.slice(mid), ...boxes.slice(bi + 1)];
  }
  return boxes.map((box) => {
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (const [c, w] of box) {
      r += getR(c) * w;
      g += getG(c) * w;
      b += getB(c) * w;
      n += w;
    }
    return rgba(Math.round(r / n), Math.round(g / n), Math.round(b / n));
  });
}
