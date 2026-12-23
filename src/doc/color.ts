/**
 * Colors are packed the way LibreSprite packs RGB pixels (doc::rgba):
 * r | g << 8 | b << 16 | a << 24, as an unsigned 32-bit number.
 * In memory (little endian) that is the byte order R, G, B, A.
 */
export type Rgba = number;

export const TRANSPARENT: Rgba = 0;

export function rgba(r: number, g: number, b: number, a = 255): Rgba {
  return ((r & 255) | ((g & 255) << 8) | ((b & 255) << 16) | ((a & 255) << 24)) >>> 0;
}

export const getR = (c: Rgba) => c & 255;
export const getG = (c: Rgba) => (c >>> 8) & 255;
export const getB = (c: Rgba) => (c >>> 16) & 255;
export const getA = (c: Rgba) => (c >>> 24) & 255;

const HEX_RE = /^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/** Parse #RGB, #RGBA, #RRGGBB, #RRGGBBAA or "transparent". */
export function parseColor(value: string): Rgba {
  const v = value.trim();
  if (v.toLowerCase() === "transparent" || v.toLowerCase() === "none") return TRANSPARENT;
  const m = HEX_RE.exec(v);
  if (!m) throw new Error(`Invalid color "${value}" (expected #RRGGBB, #RRGGBBAA or "transparent")`);
  let hex = m[1]!;
  if (hex.length <= 4) hex = [...hex].map((ch) => ch + ch).join("");
  const n = (i: number) => Number.parseInt(hex.slice(i, i + 2), 16);
  return rgba(n(0), n(2), n(4), hex.length === 8 ? n(6) : 255);
}

const h2 = (n: number) => n.toString(16).padStart(2, "0");

export function toHex(c: Rgba): string {
  const a = getA(c);
  const base = `#${h2(getR(c))}${h2(getG(c))}${h2(getB(c))}`;
  return a === 255 ? base : `${base}${h2(a)}`;
}

/** Fully transparent pixels compare equal regardless of their RGB. */
export function sameColor(a: Rgba, b: Rgba): boolean {
  if (getA(a) === 0 && getA(b) === 0) return true;
  return a === b;
}

/** Source-over compositing of `src` onto `dst`, with an extra opacity 0-255. */
export function blendOver(dst: Rgba, src: Rgba, opacity = 255): Rgba {
  const sa = (getA(src) * opacity) / 255;
  if (sa <= 0) return dst;
  const da = getA(dst);
  if (sa >= 255 || da === 0) {
    return rgba(getR(src), getG(src), getB(src), Math.round(sa));
  }
  const sA = sa / 255;
  const dA = da / 255;
  const oA = sA + dA * (1 - sA);
  const mix = (s: number, d: number) => Math.round((s * sA + d * dA * (1 - sA)) / oA);
  return rgba(
    mix(getR(src), getR(dst)),
    mix(getG(src), getG(dst)),
    mix(getB(src), getB(dst)),
    Math.round(oA * 255),
  );
}

export function colorDistance(a: Rgba, b: Rgba): number {
  const dr = getR(a) - getR(b);
  const dg = getG(a) - getG(b);
  const db = getB(a) - getB(b);
  const da = getA(a) - getA(b);
  return Math.sqrt(dr * dr + dg * dg + db * db + da * da);
}

// ---------- HSL helpers for ramps ----------

export function rgbToHsl(c: Rgba): [number, number, number] {
  const r = getR(c) / 255;
  const g = getG(c) / 255;
  const b = getB(c) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

export function hslToRgb(h: number, s: number, l: number, a = 255): Rgba {
  h = ((h % 360) + 360) % 360;
  s = Math.min(1, Math.max(0, s));
  l = Math.min(1, Math.max(0, l));
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  return rgba(Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255), a);
}

/**
 * A pixel-art style ramp: darker steps shift hue toward blue/purple and
 * gain saturation, lighter steps shift toward yellow and lose saturation.
 */
export function colorRamp(base: Rgba, steps: number, hueShift = 12): Rgba[] {
  const [h, s, l] = rgbToHsl(base);
  const out: Rgba[] = [];
  const mid = (steps - 1) / 2;
  for (let i = 0; i < steps; i++) {
    const t = steps === 1 ? 0 : (i - mid) / Math.max(1, mid); // -1 (dark) .. +1 (light)
    const lightness = t < 0 ? l + t * l * 0.65 : l + t * (1 - l) * 0.6;
    const towardYellow = 60;
    const towardBlue = 240;
    const shiftTarget = t < 0 ? towardBlue : towardYellow;
    const delta = ((shiftTarget - h + 540) % 360) - 180;
    const hue = h + Math.sign(delta) * Math.min(Math.abs(delta), Math.abs(t) * hueShift);
    const sat = t < 0 ? s + Math.abs(t) * 0.08 : s - t * 0.12;
    out.push(hslToRgb(hue, sat, lightness, getA(base)));
  }
  return out;
}
