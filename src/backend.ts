import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { readAse, writeAse } from "./doc/ase.ts";
import { type Rgba } from "./doc/color.ts";
import { SpriteDoc } from "./doc/document.ts";
import { decodePng, encodePng } from "./doc/png.ts";
import { Raster } from "./doc/raster.ts";

export type BackendKind = "live" | "offline";

export interface LayerInfo {
  index: number;
  name: string;
  visible: boolean;
  isImage: boolean;
}

/** All indices are 0-based here; tools convert frames to 1-based. */
export interface SpriteInfo {
  width: number;
  height: number;
  colorMode: string;
  filename: string | null;
  layers: LayerInfo[];
  frameCount: number;
  activeLayer: number;
  activeFrame: number;
  frameDurations?: number[];
}

export interface LayerUpdate {
  name?: string;
  visible?: boolean;
  opacity?: number;
}

export interface Backend {
  readonly kind: BackendKind;
  hasSprite(): Promise<boolean>;
  info(): Promise<SpriteInfo>;
  create(width: number, height: number, background: Rgba | undefined, path: string | undefined): Promise<SpriteInfo>;
  open(path: string): Promise<SpriteInfo>;
  readLayer(layer: number, frame: number): Promise<Raster>;
  /** Write a canvas-sized raster; `before` (when known) lets the backend send only the changes. */
  writeLayer(layer: number, frame: number, before: Raster | null, after: Raster): Promise<void>;
  composite(frame: number): Promise<Raster>;
  addLayer(name: string, above: number | undefined): Promise<number>;
  deleteLayer(layer: number): Promise<void>;
  updateLayer(layer: number, update: LayerUpdate): Promise<void>;
  addFrame(after: number, copy: boolean): Promise<number>;
  deleteFrame(frame: number): Promise<void>;
  setFrameDurations(frames: number[], ms: number): Promise<void>;
  select(layer: number | undefined, frame: number | undefined): Promise<void>;
  getPalette(): Promise<Rgba[]>;
  setPalette(colors: Rgba[]): Promise<void>;
  /** A full copy of the sprite (layers, frames, durations). */
  snapshot(): Promise<SpriteDoc>;
  /** Save as .ase (all layers/frames) or .png (flattened first frame). Returns the absolute path. */
  save(path: string | undefined): Promise<string>;
}

export function getWorkdir(): string {
  const dir = process.env.LIBRESPRITE_MCP_WORKDIR?.trim() || join(tmpdir(), "libresprite-mcp");
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** Save a document to disk by extension. */
export function writeDocFile(doc: SpriteDoc, path: string, frame = 0): string {
  const abs = resolve(path);
  mkdirSync(dirname(abs), { recursive: true });
  const ext = extname(abs).toLowerCase();
  if (ext === ".ase" || ext === ".aseprite") writeFileSync(abs, writeAse(doc));
  else if (ext === ".png") writeFileSync(abs, encodePng(doc.composite(frame)));
  else throw new Error(`Unsupported file type "${ext}" (use .ase, .aseprite or .png; GIF/sheets have export tools)`);
  return abs;
}

export function readDocFile(path: string): SpriteDoc {
  const abs = resolve(path);
  if (!existsSync(abs)) throw new Error(`File not found: ${abs}`);
  const bytes = readFileSync(abs);
  const ext = extname(abs).toLowerCase();
  let doc: SpriteDoc;
  if (ext === ".png") {
    const img = decodePng(bytes);
    doc = SpriteDoc.blank(img.width, img.height);
    doc.layers[0]!.cels.get(0)!.image = img;
  } else if (ext === ".ase" || ext === ".aseprite") {
    doc = readAse(bytes);
  } else {
    throw new Error(`Unsupported file type "${ext}" (open .ase, .aseprite or .png)`);
  }
  doc.path = abs;
  return doc;
}

// ---------------------------------------------------------------------------
// Offline backend: the sprite lives in this process and is saved to a file.
// ---------------------------------------------------------------------------

export class OfflineBackend implements Backend {
  readonly kind = "offline" as const;
  doc: SpriteDoc | null = null;
  activeLayer = 0;
  activeFrame = 0;
  /** Write the file after every change when the sprite has a path. */
  autosave = true;
  private untitled = 1;

  private need(): SpriteDoc {
    if (!this.doc) throw new Error("No sprite yet. Call create_canvas (or open_sprite) first.");
    return this.doc;
  }

  private changed(): void {
    const doc = this.need();
    if (this.autosave && doc.path) writeDocFile(doc, doc.path, this.activeFrame);
  }

  async hasSprite(): Promise<boolean> {
    return this.doc !== null;
  }

  async info(): Promise<SpriteInfo> {
    const doc = this.need();
    return {
      width: doc.width,
      height: doc.height,
      colorMode: "rgb",
      filename: doc.path,
      layers: doc.layers.map((l, index) => ({ index, name: l.name, visible: l.visible, isImage: l.type === 0 })),
      frameCount: doc.frameCount,
      activeLayer: Math.min(this.activeLayer, doc.layers.length - 1),
      activeFrame: Math.min(this.activeFrame, doc.frameCount - 1),
      frameDurations: [...doc.frames],
    };
  }

  async create(width: number, height: number, background: Rgba | undefined, path: string | undefined): Promise<SpriteInfo> {
    const doc = SpriteDoc.blank(width, height, background);
    doc.path = resolve(path ?? join(getWorkdir(), `untitled-${Date.now()}-${this.untitled++}.ase`));
    this.doc = doc;
    this.activeLayer = 0;
    this.activeFrame = 0;
    this.changed();
    return this.info();
  }

  async open(path: string): Promise<SpriteInfo> {
    this.doc = readDocFile(path);
    this.activeLayer = this.doc.layers.length - 1;
    this.activeFrame = 0;
    return this.info();
  }

  /** Adopt an existing document (used when moving a sprite between backends). */
  adopt(doc: SpriteDoc): void {
    this.doc = doc;
    this.activeLayer = doc.layers.length - 1;
    this.activeFrame = 0;
  }

  async readLayer(layer: number, frame: number): Promise<Raster> {
    return this.need().layerRaster(layer, frame);
  }

  async writeLayer(layer: number, frame: number, _before: Raster | null, after: Raster): Promise<void> {
    this.need().setLayerRaster(layer, frame, after);
    this.changed();
  }

  async composite(frame: number): Promise<Raster> {
    return this.need().composite(frame);
  }

  async addLayer(name: string, above: number | undefined): Promise<number> {
    const doc = this.need();
    const index = above === undefined ? doc.layers.length : above + 1;
    doc.addLayer(name, index);
    this.activeLayer = index;
    this.changed();
    return index;
  }

  async deleteLayer(layer: number): Promise<void> {
    const doc = this.need();
    if (doc.layers.length <= 1) throw new Error("Cannot delete the only layer");
    doc.layers.splice(layer, 1);
    this.activeLayer = Math.min(this.activeLayer, doc.layers.length - 1);
    this.changed();
  }

  async updateLayer(layer: number, update: LayerUpdate): Promise<void> {
    const l = this.need().layers[layer];
    if (!l) throw new Error(`Layer ${layer} does not exist`);
    if (update.name !== undefined) l.name = update.name;
    if (update.visible !== undefined) l.visible = update.visible;
    if (update.opacity !== undefined) l.opacity = update.opacity;
    this.changed();
  }

  async addFrame(after: number, copy: boolean): Promise<number> {
    const doc = this.need();
    doc.addFrame(after + 1, copy ? after : undefined, doc.frames[after]);
    this.activeFrame = after + 1;
    this.changed();
    return after + 1;
  }

  async deleteFrame(frame: number): Promise<void> {
    const doc = this.need();
    doc.removeFrame(frame);
    this.activeFrame = Math.min(this.activeFrame, doc.frameCount - 1);
    this.changed();
  }

  async setFrameDurations(frames: number[], ms: number): Promise<void> {
    const doc = this.need();
    for (const f of frames) doc.frames[f] = ms;
    this.changed();
  }

  async select(layer: number | undefined, frame: number | undefined): Promise<void> {
    if (layer !== undefined) this.activeLayer = layer;
    if (frame !== undefined) this.activeFrame = frame;
  }

  async getPalette(): Promise<Rgba[]> {
    return [...this.need().palette];
  }

  async setPalette(colors: Rgba[]): Promise<void> {
    this.need().palette = [...colors];
    this.changed();
  }

  async snapshot(): Promise<SpriteDoc> {
    return readAse(writeAse(this.need(), { fullCels: false }));
  }

  async save(path: string | undefined): Promise<string> {
    const doc = this.need();
    const target = path ?? doc.path;
    if (!target) throw new Error("No file path: pass `path`");
    const abs = writeDocFile(doc, target, this.activeFrame);
    if (/\.(ase|aseprite)$/i.test(abs)) doc.path = abs;
    return abs;
  }
}
