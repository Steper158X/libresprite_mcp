import { deflateSync, inflateSync } from "node:zlib";
import { getA, getB, getG, getR, rgba, type Rgba } from "./color.ts";
import { SpriteDoc, type Cel, type FrameTag, type Layer } from "./document.ts";
import { Raster } from "./raster.ts";

/**
 * Reader/writer for the Aseprite/LibreSprite .ase format.
 * The writer always produces 32-bit RGBA sprites. With `fullCels` every image
 * layer gets a canvas-sized cel in every frame, which LibreSprite needs to
 * draw anywhere on the layer from a script.
 */

class Writer {
  private parts: Buffer[] = [];
  length = 0;
  push(b: Buffer): void {
    this.parts.push(b);
    this.length += b.length;
  }
  u8(v: number): void {
    const b = Buffer.alloc(1);
    b.writeUInt8(v & 255);
    this.push(b);
  }
  u16(v: number): void {
    const b = Buffer.alloc(2);
    b.writeUInt16LE(v & 0xffff);
    this.push(b);
  }
  i16(v: number): void {
    const b = Buffer.alloc(2);
    b.writeInt16LE(v);
    this.push(b);
  }
  u32(v: number): void {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(v >>> 0);
    this.push(b);
  }
  zeros(n: number): void {
    this.push(Buffer.alloc(n));
  }
  str(s: string): void {
    const b = Buffer.from(s, "utf8");
    this.u16(b.length);
    this.push(b);
  }
  bytes(): Buffer {
    return Buffer.concat(this.parts);
  }
}

function chunk(type: number, body: Writer): Buffer {
  const head = Buffer.alloc(6);
  head.writeUInt32LE(body.length + 6, 0);
  head.writeUInt16LE(type, 4);
  return Buffer.concat([head, body.bytes()]);
}

export function writeAse(doc: SpriteDoc, opts: { fullCels?: boolean } = {}): Buffer {
  const fullCels = opts.fullCels ?? true;
  const frames: Buffer[] = [];
  const palette = doc.palette.length ? doc.palette.slice(0, 65535) : [rgba(0, 0, 0)];

  for (let f = 0; f < doc.frameCount; f++) {
    const chunks: Buffer[] = [];
    if (f === 0) {
      if (palette.length <= 256) {
        const old = new Writer();
        old.u16(1);
        old.u8(0);
        old.u8(palette.length === 256 ? 0 : palette.length);
        for (const c of palette) {
          old.u8(getR(c));
          old.u8(getG(c));
          old.u8(getB(c));
        }
        chunks.push(chunk(0x0004, old));
      }
      const pal = new Writer();
      pal.u32(palette.length);
      pal.u32(0);
      pal.u32(palette.length - 1);
      pal.zeros(8);
      for (const c of palette) {
        pal.u16(0);
        pal.u8(getR(c));
        pal.u8(getG(c));
        pal.u8(getB(c));
        pal.u8(getA(c));
      }
      chunks.push(chunk(0x2019, pal));

      for (const layer of doc.layers) {
        const w = new Writer();
        let flags = 2; // editable
        if (layer.visible) flags |= 1;
        if (layer.background) flags |= 8;
        w.u16(flags);
        w.u16(layer.type);
        w.u16(layer.level);
        w.u16(0);
        w.u16(0);
        w.u16(0); // blend mode normal
        w.u8(layer.opacity);
        w.zeros(3);
        w.str(layer.name);
        chunks.push(chunk(0x2004, w));
      }

      if (doc.tags.length) {
        const w = new Writer();
        w.u16(doc.tags.length);
        w.zeros(8);
        for (const tag of doc.tags) {
          w.u16(tag.from);
          w.u16(tag.to);
          w.u8(tag.direction);
          w.zeros(8);
          w.u8(getR(tag.color));
          w.u8(getG(tag.color));
          w.u8(getB(tag.color));
          w.u8(0);
          w.str(tag.name);
        }
        chunks.push(chunk(0x2018, w));
      }
    }

    doc.layers.forEach((layer, li) => {
      if (layer.type !== 0) return;
      let cel = layer.cels.get(f);
      if (fullCels) {
        const img = doc.layerRaster(li, f);
        cel = { x: 0, y: 0, opacity: cel?.opacity ?? 255, image: img };
      }
      if (!cel) return;
      const w = new Writer();
      w.u16(li);
      w.i16(cel.x);
      w.i16(cel.y);
      w.u8(cel.opacity);
      w.u16(2); // compressed image
      w.zeros(7);
      w.u16(cel.image.width);
      w.u16(cel.image.height);
      w.push(deflateSync(Buffer.from(cel.image.data.buffer, cel.image.data.byteOffset, cel.image.data.length)));
      chunks.push(chunk(0x2005, w));
    });

    const body = Buffer.concat(chunks);
    const head = Buffer.alloc(16);
    head.writeUInt32LE(16 + body.length, 0);
    head.writeUInt16LE(0xf1fa, 4);
    head.writeUInt16LE(Math.min(chunks.length, 0xffff), 6);
    head.writeUInt16LE(Math.max(1, Math.min(65535, Math.round(doc.frames[f] ?? 100))), 8);
    head.writeUInt32LE(chunks.length, 12);
    frames.push(head, body);
  }

  const framesBuf = Buffer.concat(frames);
  const header = Buffer.alloc(128);
  header.writeUInt32LE(128 + framesBuf.length, 0);
  header.writeUInt16LE(0xa5e0, 4);
  header.writeUInt16LE(doc.frameCount, 6);
  header.writeUInt16LE(doc.width, 8);
  header.writeUInt16LE(doc.height, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(1, 14); // layer opacity is valid
  header.writeUInt16LE(Math.round(doc.frames[0] ?? 100), 18);
  header.writeUInt8(0, 28); // transparent index
  header.writeUInt16LE(palette.length > 256 ? 0 : palette.length % 256, 32);
  header.writeUInt8(1, 34);
  header.writeUInt8(1, 35);
  header.writeUInt16LE(16, 40);
  header.writeUInt16LE(16, 42);
  return Buffer.concat([header, framesBuf]);
}

export function readAse(file: Uint8Array): SpriteDoc {
  const buf = Buffer.from(file.buffer, file.byteOffset, file.length);
  if (buf.length < 128 || buf.readUInt16LE(4) !== 0xa5e0) throw new Error("Not an .ase/.aseprite file");
  const frameCount = buf.readUInt16LE(6);
  const width = buf.readUInt16LE(8);
  const height = buf.readUInt16LE(10);
  const depth = buf.readUInt16LE(12);
  const headerFlags = buf.readUInt32LE(14);
  const transparentIndex = buf.readUInt8(28);
  const doc = new SpriteDoc(width, height);
  doc.frames = [];
  const palette: Rgba[] = [];
  let pos = 128;

  const toRaster = (w: number, h: number, pixels: Buffer): Raster => {
    const out = new Raster(w, h);
    for (let i = 0; i < w * h; i++) {
      if (depth === 32) {
        out.px[i] = rgba(pixels[i * 4]!, pixels[i * 4 + 1]!, pixels[i * 4 + 2]!, pixels[i * 4 + 3]!);
      } else if (depth === 16) {
        const v = pixels[i * 2]!;
        out.px[i] = rgba(v, v, v, pixels[i * 2 + 1]!);
      } else {
        const idx = pixels[i]!;
        out.px[i] = idx === transparentIndex ? 0 : (palette[idx] ?? rgba(0, 0, 0));
      }
    }
    return out;
  };

  const pendingCels: Array<{ frame: number; layer: number; x: number; y: number; opacity: number; w: number; h: number; data: Buffer } | { frame: number; layer: number; link: number }> = [];

  for (let f = 0; f < frameCount; f++) {
    const frameStart = pos;
    const frameSize = buf.readUInt32LE(pos);
    const oldChunks = buf.readUInt16LE(pos + 6);
    const duration = buf.readUInt16LE(pos + 8);
    const newChunks = buf.readUInt32LE(pos + 12);
    const chunkCount = newChunks || oldChunks;
    doc.frames.push(duration || 100);
    pos += 16;
    for (let c = 0; c < chunkCount; c++) {
      const size = buf.readUInt32LE(pos);
      const type = buf.readUInt16LE(pos + 4);
      const d = buf.subarray(pos + 6, pos + size);
      pos += size;
      if (type === 0x2004) {
        const flags = d.readUInt16LE(0);
        const layerType = d.readUInt16LE(2);
        const level = d.readUInt16LE(4);
        const opacity = headerFlags & 1 ? d.readUInt8(12) : 255;
        const nameLen = d.readUInt16LE(16);
        const name = d.toString("utf8", 18, 18 + nameLen);
        const layer: Layer = {
          name,
          visible: (flags & 1) !== 0,
          opacity,
          type: layerType === 1 ? 1 : 0,
          level,
          background: (flags & 8) !== 0,
          cels: new Map(),
        };
        // Tilemap layers (type 2) are kept as image layers without tiles.
        doc.layers.push(layer);
      } else if (type === 0x2005) {
        const layer = d.readUInt16LE(0);
        const x = d.readInt16LE(2);
        const y = d.readInt16LE(4);
        const opacity = d.readUInt8(6);
        const celType = d.readUInt16LE(7);
        if (celType === 1) {
          pendingCels.push({ frame: f, layer, link: d.readUInt16LE(16) });
        } else if (celType === 0 || celType === 2) {
          const w = d.readUInt16LE(16);
          const h = d.readUInt16LE(18);
          const raw = d.subarray(20);
          const data = celType === 2 ? inflateSync(raw) : Buffer.from(raw);
          pendingCels.push({ frame: f, layer, x, y, opacity, w, h, data });
        }
      } else if (type === 0x2019) {
        const size = d.readUInt32LE(0);
        const first = d.readUInt32LE(4);
        const last = d.readUInt32LE(8);
        let p = 20;
        palette.length = Math.max(palette.length, size);
        for (let i = first; i <= last; i++) {
          const entryFlags = d.readUInt16LE(p);
          palette[i] = rgba(d[p + 2]!, d[p + 3]!, d[p + 4]!, d[p + 5]!);
          p += 6;
          if (entryFlags & 1) p += 2 + d.readUInt16LE(p);
        }
      } else if ((type === 0x0004 || type === 0x0011) && palette.length === 0) {
        const packets = d.readUInt16LE(0);
        let p = 2;
        let index = 0;
        for (let k = 0; k < packets; k++) {
          index += d[p]!;
          let count = d[p + 1]!;
          if (count === 0) count = 256;
          p += 2;
          for (let i = 0; i < count; i++) {
            const scale = type === 0x0011 ? 4 : 1;
            palette[index++] = rgba(
              Math.min(255, d[p]! * scale),
              Math.min(255, d[p + 1]! * scale),
              Math.min(255, d[p + 2]! * scale),
            );
            p += 3;
          }
        }
      } else if (type === 0x2018) {
        const count = d.readUInt16LE(0);
        let p = 10;
        const tags: FrameTag[] = [];
        for (let i = 0; i < count; i++) {
          const from = d.readUInt16LE(p);
          const to = d.readUInt16LE(p + 2);
          const direction = d.readUInt8(p + 4);
          const color = rgba(d[p + 13]!, d[p + 14]!, d[p + 15]!);
          const nameLen = d.readUInt16LE(p + 17);
          const name = d.toString("utf8", p + 19, p + 19 + nameLen);
          p += 19 + nameLen;
          tags.push({ name, from, to, direction: (direction <= 2 ? direction : 0) as 0 | 1 | 2, color });
        }
        doc.tags = tags;
      }
    }
    pos = frameStart + frameSize;
  }

  doc.palette = palette.map((c) => c ?? rgba(0, 0, 0));
  for (const cel of pendingCels) {
    const layer = doc.layers[cel.layer];
    if (!layer || layer.type !== 0) continue;
    if ("link" in cel) {
      const src = layer.cels.get(cel.link);
      if (src) layer.cels.set(cel.frame, { ...src, image: src.image.clone() });
    } else {
      const image: Cel = { x: cel.x, y: cel.y, opacity: cel.opacity, image: toRaster(cel.w, cel.h, cel.data) };
      layer.cels.set(cel.frame, image);
    }
  }
  if (doc.frames.length === 0) doc.frames = [100];
  return doc;
}
