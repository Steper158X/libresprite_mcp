import { rgba, type Rgba } from "./color.ts";
import { Raster } from "./raster.ts";

export interface Cel {
  x: number;
  y: number;
  opacity: number;
  image: Raster;
}

export interface Layer {
  name: string;
  visible: boolean;
  opacity: number;
  /** 0 = image layer, 1 = group. Only image layers hold cels. */
  type: 0 | 1;
  /** Group nesting depth (as in the .ase file). */
  level: number;
  background: boolean;
  /** Frame index (0-based) to cel. */
  cels: Map<number, Cel>;
}

export interface FrameTag {
  name: string;
  from: number;
  to: number;
  direction: 0 | 1 | 2;
  color: Rgba;
}

/**
 * In-memory sprite. Layer 0 is the bottom layer, as in LibreSprite's
 * `sprite.layer(i)` and in the .ase file.
 */
export class SpriteDoc {
  width: number;
  height: number;
  layers: Layer[] = [];
  /** Duration of each frame in milliseconds. */
  frames: number[] = [100];
  tags: FrameTag[] = [];
  palette: Rgba[] = [];
  path: string | null = null;

  constructor(width: number, height: number) {
    if (width < 1 || height < 1 || width > 4096 || height > 4096) {
      throw new Error(`Canvas size must be 1-4096 px (got ${width}x${height})`);
    }
    this.width = width;
    this.height = height;
  }

  static blank(width: number, height: number, background?: Rgba): SpriteDoc {
    const doc = new SpriteDoc(width, height);
    const layer = doc.addLayer(background !== undefined ? "Background" : "Layer 1");
    if (background !== undefined) layer.cels.get(0)!.image.fill(background);
    doc.palette = defaultPalette();
    return doc;
  }

  get frameCount(): number {
    return this.frames.length;
  }

  newCel(): Cel {
    return { x: 0, y: 0, opacity: 255, image: new Raster(this.width, this.height) };
  }

  /** Add an image layer with an empty cel in every frame. */
  addLayer(name: string, index = this.layers.length): Layer {
    const layer: Layer = {
      name,
      visible: true,
      opacity: 255,
      type: 0,
      level: 0,
      background: false,
      cels: new Map(),
    };
    for (let f = 0; f < this.frames.length; f++) layer.cels.set(f, this.newCel());
    this.layers.splice(index, 0, layer);
    return layer;
  }

  /**
   * Insert a frame at `index` (0-based). With `copyFrom` the cels are
   * duplicated from that frame, otherwise the new frame is empty.
   */
  addFrame(index: number, copyFrom?: number, duration?: number): void {
    const src = copyFrom ?? -1;
    for (const layer of this.layers) {
      if (layer.type !== 0) continue;
      const shifted = new Map<number, Cel>();
      for (const [f, cel] of layer.cels) shifted.set(f >= index ? f + 1 : f, cel);
      const from = src >= 0 ? layer.cels.get(src) : undefined;
      shifted.set(
        index,
        from
          ? { x: from.x, y: from.y, opacity: from.opacity, image: from.image.clone() }
          : this.newCel(),
      );
      layer.cels = shifted;
    }
    const dur = duration ?? this.frames[src >= 0 ? src : Math.max(0, index - 1)] ?? 100;
    this.frames.splice(index, 0, dur);
    for (const tag of this.tags) {
      if (tag.from >= index) tag.from++;
      if (tag.to >= index) tag.to++;
    }
  }

  removeFrame(index: number): void {
    if (this.frames.length <= 1) throw new Error("Cannot delete the only frame");
    for (const layer of this.layers) {
      const shifted = new Map<number, Cel>();
      for (const [f, cel] of layer.cels) {
        if (f === index) continue;
        shifted.set(f > index ? f - 1 : f, cel);
      }
      layer.cels = shifted;
    }
    this.frames.splice(index, 1);
    this.tags = this.tags
      .map((t) => ({ ...t, from: t.from > index ? t.from - 1 : t.from, to: t.to >= index ? t.to - 1 : t.to }))
      .filter((t) => t.to >= t.from && t.to >= 0);
  }

  /** The layer's pixels for a frame, as a sprite-sized raster. */
  layerRaster(layerIndex: number, frame: number): Raster {
    const layer = this.layers[layerIndex];
    const out = new Raster(this.width, this.height);
    const cel = layer?.cels.get(frame);
    if (cel) out.draw(cel.image, cel.x, cel.y);
    return out;
  }

  /** Replace a layer's pixels for a frame (cel becomes full canvas size). */
  setLayerRaster(layerIndex: number, frame: number, image: Raster): void {
    const layer = this.layers[layerIndex];
    if (!layer || layer.type !== 0) throw new Error(`Layer ${layerIndex} is not an image layer`);
    const prev = layer.cels.get(frame);
    layer.cels.set(frame, { x: 0, y: 0, opacity: prev?.opacity ?? 255, image: image.clone() });
  }

  /** Whether a layer and all its parent groups are visible. */
  isEffectivelyVisible(index: number): boolean {
    let level = this.layers[index]?.level ?? 0;
    if (!this.layers[index]?.visible) return false;
    // Parents are the nearest group above (later in the list) with level - 1.
    for (let i = index + 1; i < this.layers.length && level > 0; i++) {
      const l = this.layers[i]!;
      if (l.type === 1 && l.level === level - 1) {
        if (!l.visible) return false;
        level = l.level;
      }
    }
    return true;
  }

  composite(frame: number, opts: { layers?: number[]; ignoreVisibility?: boolean } = {}): Raster {
    const out = new Raster(this.width, this.height);
    const only = opts.layers ? new Set(opts.layers) : null;
    this.layers.forEach((layer, i) => {
      if (layer.type !== 0) return;
      if (only && !only.has(i)) return;
      if (!opts.ignoreVisibility && !this.isEffectivelyVisible(i)) return;
      const cel = layer.cels.get(frame);
      if (!cel) return;
      out.draw(cel.image, cel.x, cel.y, { blend: true, opacity: Math.round((layer.opacity * cel.opacity) / 255) });
    });
    return out;
  }
}

/** A small general-purpose palette (DB16-like spread) used for new sprites. */
export function defaultPalette(): Rgba[] {
  const hex = [
    "000000", "ffffff", "222034", "45283c", "663931", "8f563b", "df7126", "d9a066",
    "eec39a", "fbf236", "99e550", "6abe30", "37946e", "4b692f", "524b24", "323c39",
    "3f3f74", "306082", "5b6ee1", "639bff", "5fcde4", "cbdbfc", "9badb7", "847e87",
    "696a6a", "595652", "76428a", "ac3232", "d95763", "d77bba", "8f974a", "8a6f30",
  ];
  return hex.map((h) =>
    rgba(Number.parseInt(h.slice(0, 2), 16), Number.parseInt(h.slice(2, 4), 16), Number.parseInt(h.slice(4, 6), 16)),
  );
}
