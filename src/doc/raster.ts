import { blendOver, getA, sameColor, TRANSPARENT, type Rgba } from "./color.ts";

/** An RGBA image. `px` views the same memory as packed Rgba values (little endian). */
export class Raster {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
  readonly px: Uint32Array;

  constructor(width: number, height: number, data?: Uint8Array) {
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 0 || height < 0) {
      throw new Error(`Invalid raster size ${width}x${height}`);
    }
    this.width = width;
    this.height = height;
    const bytes = width * height * 4;
    if (data) {
      if (data.length !== bytes) throw new Error(`Raster data is ${data.length} bytes, expected ${bytes}`);
      // Copy into a fresh, 4-byte aligned buffer.
      this.data = new Uint8Array(bytes);
      this.data.set(data);
    } else {
      this.data = new Uint8Array(bytes);
    }
    this.px = new Uint32Array(this.data.buffer, this.data.byteOffset, width * height);
  }

  clone(): Raster {
    return new Raster(this.width, this.height, this.data);
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  get(x: number, y: number): Rgba {
    if (!this.inBounds(x, y)) return TRANSPARENT;
    return this.px[y * this.width + x]!;
  }

  set(x: number, y: number, c: Rgba): void {
    if (!this.inBounds(x, y)) return;
    this.px[y * this.width + x] = c >>> 0;
  }

  fill(c: Rgba): void {
    this.px.fill(c >>> 0);
  }

  /** Copy a region into a new raster (out of bounds reads are transparent). */
  crop(x: number, y: number, w: number, h: number): Raster {
    const out = new Raster(w, h);
    for (let yy = 0; yy < h; yy++) {
      for (let xx = 0; xx < w; xx++) out.px[yy * w + xx] = this.get(x + xx, y + yy);
    }
    return out;
  }

  /** Draw `src` at (dx, dy). `blend` composites source-over; otherwise pixels are replaced. */
  draw(src: Raster, dx: number, dy: number, opts: { blend?: boolean; opacity?: number } = {}): void {
    const opacity = opts.opacity ?? 255;
    for (let y = 0; y < src.height; y++) {
      const ty = y + dy;
      if (ty < 0 || ty >= this.height) continue;
      for (let x = 0; x < src.width; x++) {
        const tx = x + dx;
        if (tx < 0 || tx >= this.width) continue;
        const s = src.px[y * src.width + x]!;
        const i = ty * this.width + tx;
        this.px[i] = opts.blend ? blendOver(this.px[i]!, s, opacity) : s;
      }
    }
  }

  /** Nearest-neighbour upscale. */
  scale(factor: number): Raster {
    if (factor === 1) return this.clone();
    const out = new Raster(this.width * factor, this.height * factor);
    for (let y = 0; y < out.height; y++) {
      const sy = Math.floor(y / factor);
      for (let x = 0; x < out.width; x++) {
        out.px[y * out.width + x] = this.px[sy * this.width + Math.floor(x / factor)]!;
      }
    }
    return out;
  }

  /** Bounding box of non-transparent pixels, or null when empty. */
  bounds(): { x: number; y: number; width: number; height: number } | null {
    let minX = this.width;
    let minY = this.height;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (getA(this.px[y * this.width + x]!) === 0) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (maxX < 0) return null;
    return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
  }

  isEmpty(): boolean {
    for (let i = 0; i < this.px.length; i++) if (getA(this.px[i]!) !== 0) return false;
    return true;
  }
}

/** A sparse pixel change: [x, y, color]. */
export type PixelPatch = Array<[number, number, Rgba]>;

/** Pixels that differ between two same-size rasters. */
export function diffRasters(before: Raster, after: Raster): PixelPatch {
  const out: PixelPatch = [];
  const w = after.width;
  for (let i = 0; i < after.px.length; i++) {
    const a = after.px[i]!;
    if (before.px[i] !== a) out.push([i % w, Math.floor(i / w), a]);
  }
  return out;
}

export function applyPatch(target: Raster, patch: PixelPatch): void {
  for (const [x, y, c] of patch) target.set(x, y, c);
}

// ---------------------------------------------------------------------------
// Shape rasterisation. Every function returns the list of points to paint so
// that callers can clip, preview or count them before touching an image.
// ---------------------------------------------------------------------------

export type Point = [number, number];

export function linePoints(x0: number, y0: number, x1: number, y1: number): Point[] {
  const pts: Point[] = [];
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    pts.push([x, y]);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
  return pts;
}

/** Square brush of size n centred on each point (n=1 is a single pixel). */
export function stamp(points: Point[], size: number): Point[] {
  if (size <= 1) return dedupe(points);
  const seen = new Set<string>();
  const out: Point[] = [];
  const lo = -Math.floor((size - 1) / 2);
  for (const [px, py] of points) {
    for (let oy = lo; oy < lo + size; oy++) {
      for (let ox = lo; ox < lo + size; ox++) {
        const key = `${px + ox},${py + oy}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push([px + ox, py + oy]);
      }
    }
  }
  return out;
}

export function rectPoints(x: number, y: number, w: number, h: number, filled: boolean): Point[] {
  const pts: Point[] = [];
  if (w <= 0 || h <= 0) return pts;
  for (let yy = y; yy < y + h; yy++) {
    for (let xx = x; xx < x + w; xx++) {
      if (filled || yy === y || yy === y + h - 1 || xx === x || xx === x + w - 1) pts.push([xx, yy]);
    }
  }
  return pts;
}

/**
 * Ellipse inscribed in the box (x, y, w, h). Uses a per-row span test so the
 * outline is symmetric and has clean pixel-art steps.
 */
export function ellipsePoints(x: number, y: number, w: number, h: number, filled: boolean): Point[] {
  if (w <= 0 || h <= 0) return [];
  const rx = w / 2;
  const ry = h / 2;
  const cx = x + rx;
  const cy = y + ry;
  const inside = (px: number, py: number) => {
    const nx = (px + 0.5 - cx) / rx;
    const ny = (py + 0.5 - cy) / ry;
    return nx * nx + ny * ny <= 1.0 + 1e-9;
  };
  // Small shapes look better with a slightly fatter test.
  const inside2 = (px: number, py: number) => {
    const nx = (px + 0.5 - cx) / (rx + 0.25);
    const ny = (py + 0.5 - cy) / (ry + 0.25);
    return nx * nx + ny * ny <= 1.0;
  };
  const test = w <= 6 || h <= 6 ? inside2 : inside;
  const pts: Point[] = [];
  for (let py = y; py < y + h; py++) {
    for (let px = x; px < x + w; px++) {
      if (!test(px, py)) continue;
      if (filled) {
        pts.push([px, py]);
        continue;
      }
      // Edge pixel: a 4-neighbour falls outside.
      if (!test(px - 1, py) || !test(px + 1, py) || !test(px, py - 1) || !test(px, py + 1)) {
        pts.push([px, py]);
      }
    }
  }
  return pts;
}

export function polygonPoints(vertices: Point[], filled: boolean): Point[] {
  if (vertices.length === 0) return [];
  const outline: Point[] = [];
  for (let i = 0; i < vertices.length; i++) {
    const [ax, ay] = vertices[i]!;
    const [bx, by] = vertices[(i + 1) % vertices.length]!;
    outline.push(...linePoints(ax, ay, bx, by));
  }
  if (!filled || vertices.length < 3) return dedupe(outline);
  const ys = vertices.map((v) => v[1]);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const fill: Point[] = [];
  for (let y = minY; y <= maxY; y++) {
    const sy = y + 0.5;
    const xs: number[] = [];
    for (let i = 0; i < vertices.length; i++) {
      const [ax, ay] = vertices[i]!;
      const [bx, by] = vertices[(i + 1) % vertices.length]!;
      if ((ay <= sy && by > sy) || (by <= sy && ay > sy)) {
        xs.push(ax + 0.5 + ((sy - (ay + 0.5)) * (bx - ax)) / (by - ay));
      }
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      for (let x = Math.ceil(xs[i]! - 0.5); x <= Math.floor(xs[i + 1]! - 0.5); x++) fill.push([x, y]);
    }
  }
  return dedupe([...outline, ...fill]);
}

function dedupe(points: Point[]): Point[] {
  const seen = new Set<string>();
  const out: Point[] = [];
  for (const p of points) {
    const key = `${p[0]},${p[1]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

export function paint(target: Raster, points: Point[], color: Rgba, blend = false): void {
  for (const [x, y] of points) {
    if (!target.inBounds(x, y)) continue;
    const i = y * target.width + x;
    target.px[i] = blend ? blendOver(target.px[i]!, color) : color >>> 0;
  }
}

/** Flood fill (4-connected) or global replace of the colour at (x, y). */
export function floodFillPoints(
  src: Raster,
  x: number,
  y: number,
  opts: { contiguous?: boolean; tolerance?: number } = {},
): Point[] {
  if (!src.inBounds(x, y)) return [];
  const target = src.get(x, y);
  const tol = opts.tolerance ?? 0;
  const matches = (c: Rgba) => {
    if (tol <= 0) return sameColor(c, target);
    const d =
      Math.abs((c & 255) - (target & 255)) +
      Math.abs(((c >>> 8) & 255) - ((target >>> 8) & 255)) +
      Math.abs(((c >>> 16) & 255) - ((target >>> 16) & 255)) +
      Math.abs(((c >>> 24) & 255) - ((target >>> 24) & 255));
    return d <= tol * 4;
  };
  const pts: Point[] = [];
  if (opts.contiguous === false) {
    for (let yy = 0; yy < src.height; yy++) {
      for (let xx = 0; xx < src.width; xx++) if (matches(src.px[yy * src.width + xx]!)) pts.push([xx, yy]);
    }
    return pts;
  }
  const visited = new Uint8Array(src.width * src.height);
  const stack: number[] = [y * src.width + x];
  while (stack.length) {
    const i = stack.pop()!;
    if (visited[i]) continue;
    visited[i] = 1;
    if (!matches(src.px[i]!)) continue;
    const px = i % src.width;
    const py = (i - px) / src.width;
    pts.push([px, py]);
    if (px > 0) stack.push(i - 1);
    if (px < src.width - 1) stack.push(i + 1);
    if (py > 0) stack.push(i - src.width);
    if (py < src.height - 1) stack.push(i + src.width);
  }
  return pts;
}

/** Transparent pixels that touch an opaque one (4- or 8-connected). */
export function outlinePoints(src: Raster, opts: { diagonal?: boolean; region?: Rect } = {}): Point[] {
  const r = opts.region ?? { x: 0, y: 0, width: src.width, height: src.height };
  const opaque = (x: number, y: number) => src.inBounds(x, y) && getA(src.get(x, y)) > 0;
  const inRegion = (x: number, y: number) => x >= r.x && y >= r.y && x < r.x + r.width && y < r.y + r.height;
  const pts: Point[] = [];
  for (let y = r.y - 1; y <= r.y + r.height; y++) {
    for (let x = r.x - 1; x <= r.x + r.width; x++) {
      if (!src.inBounds(x, y) || opaque(x, y)) continue;
      const near = (nx: number, ny: number) => inRegion(nx, ny) && opaque(nx, ny);
      let hit = near(x - 1, y) || near(x + 1, y) || near(x, y - 1) || near(x, y + 1);
      if (!hit && opts.diagonal) {
        hit = near(x - 1, y - 1) || near(x + 1, y - 1) || near(x - 1, y + 1) || near(x + 1, y + 1);
      }
      if (hit) pts.push([x, y]);
    }
  }
  return pts;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function flipRaster(src: Raster, horizontal: boolean, region?: Rect): Raster {
  const r = region ?? { x: 0, y: 0, width: src.width, height: src.height };
  const out = src.clone();
  for (let y = 0; y < r.height; y++) {
    for (let x = 0; x < r.width; x++) {
      const sx = horizontal ? r.x + r.width - 1 - x : r.x + x;
      const sy = horizontal ? r.y + y : r.y + r.height - 1 - y;
      out.set(r.x + x, r.y + y, src.get(sx, sy));
    }
  }
  return out;
}

/** Move a region by (dx, dy); the vacated area becomes transparent. */
export function moveRegion(src: Raster, region: Rect, dx: number, dy: number, wrap = false): Raster {
  const piece = src.crop(region.x, region.y, region.width, region.height);
  const out = src.clone();
  for (let y = region.y; y < region.y + region.height; y++) {
    for (let x = region.x; x < region.x + region.width; x++) out.set(x, y, TRANSPARENT);
  }
  if (!wrap) {
    out.draw(piece, region.x + dx, region.y + dy);
    return out;
  }
  for (let y = 0; y < piece.height; y++) {
    for (let x = 0; x < piece.width; x++) {
      const tx = region.x + ((((x + dx) % region.width) + region.width) % region.width);
      const ty = region.y + ((((y + dy) % region.height) + region.height) % region.height);
      out.set(tx, ty, piece.get(x, y));
    }
  }
  return out;
}
