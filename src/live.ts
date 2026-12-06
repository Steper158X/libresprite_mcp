import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  getWorkdir,
  writeDocFile,
  type Backend,
  type LayerUpdate,
  type SpriteInfo,
} from "./backend.ts";
import type { Bridge } from "./bridge.ts";
import { readAse, writeAse } from "./doc/ase.ts";
import { type Rgba } from "./doc/color.ts";
import { SpriteDoc } from "./doc/document.ts";
import { diffRasters, Raster } from "./doc/raster.ts";

interface RawInfo {
  width: number;
  height: number;
  colorMode: string;
  filename: string;
  layers: Array<{ index: number; name: string; visible: boolean; isImage: boolean; isBackground: boolean; celCount: number }>;
  frameCount: number;
  activeLayer: number;
  activeFrame: number;
  converted?: boolean;
}

function toHex(data: Uint8Array): string {
  return Buffer.from(data.buffer, data.byteOffset, data.length).toString("hex");
}

function normPath(p: string): string {
  return resolve(p).replace(/\\/g, "/").toLowerCase();
}

/**
 * Draws inside the running LibreSprite through the bridge script.
 *
 * Pixel edits go straight into the open cel images, so they show up on the
 * canvas as they happen. A few things LibreSprite 1.3 scripts cannot do
 * (create a sprite, set frame durations, give a layer a missing cel) are done
 * by writing an .ase file and reopening it in the app.
 */
export class LiveBackend implements Backend {
  readonly kind = "live" as const;
  private readonly bridge: Bridge;
  /** Reopened temp files -> the file the user actually works on. */
  private aliases = new Map<string, string>();
  private seq = 1;

  constructor(bridge: Bridge) {
    this.bridge = bridge;
  }

  private call<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    return this.bridge.call<T>(method, params);
  }

  private tempPath(ext = ".ase"): string {
    return join(getWorkdir(), `live-${process.pid}-${Date.now()}-${this.seq++}${ext}`);
  }

  private shape(raw: RawInfo, durations?: number[]): SpriteInfo {
    const real = raw.filename ? (this.aliases.get(normPath(raw.filename)) ?? raw.filename) : null;
    return {
      width: raw.width,
      height: raw.height,
      colorMode: raw.colorMode,
      filename: real,
      layers: raw.layers.map((l) => ({ index: l.index, name: l.name, visible: l.visible, isImage: l.isImage })),
      frameCount: raw.frameCount,
      activeLayer: raw.activeLayer,
      activeFrame: raw.activeFrame,
      ...(durations ? { frameDurations: durations } : {}),
    };
  }

  async hasSprite(): Promise<boolean> {
    const r = await this.call<{ hasSprite: boolean }>("ping");
    return r.hasSprite;
  }

  async info(): Promise<SpriteInfo> {
    const raw = await this.call<RawInfo>("info");
    this.dimsCache = { width: raw.width, height: raw.height, at: Date.now() };
    return this.shape(raw);
  }

  /** Open a document file in the app, converting it to RGB if needed. */
  private async openFile(path: string, alias?: string): Promise<SpriteInfo> {
    const abs = resolve(path);
    if (alias) this.aliases.set(normPath(abs), alias);
    const raw = await this.call<RawInfo>("open", { path: abs.replace(/\\/g, "/") });
    return this.shape(raw);
  }

  async create(width: number, height: number, background: Rgba | undefined, path: string | undefined): Promise<SpriteInfo> {
    const doc = SpriteDoc.blank(width, height, background);
    const target = path ? resolve(path) : this.tempPath();
    if (!/\.(ase|aseprite)$/i.test(target)) throw new Error("create_canvas path must end in .ase or .aseprite");
    writeFileSync(target, writeAse(doc));
    return this.openFile(target);
  }

  async open(path: string): Promise<SpriteInfo> {
    const abs = resolve(path);
    if (!existsSync(abs)) throw new Error(`File not found: ${abs}`);
    return this.openFile(abs);
  }

  async readLayer(layer: number, frame: number): Promise<Raster> {
    const r = await this.call<{ empty?: boolean; x: number; y: number; w: number; h: number; hex: string }>("readLayer", {
      layer,
      frame,
    });
    const info = await this.dims();
    const out = new Raster(info.width, info.height);
    if (r.empty) return out;
    const cel = new Raster(r.w, r.h, Buffer.from(r.hex, "hex"));
    out.draw(cel, r.x, r.y);
    return out;
  }

  private dimsCache: { width: number; height: number; at: number } | null = null;
  private async dims(): Promise<{ width: number; height: number }> {
    if (this.dimsCache && Date.now() - this.dimsCache.at < 250) return this.dimsCache;
    const r = await this.call<RawInfo>("info");
    this.dimsCache = { width: r.width, height: r.height, at: Date.now() };
    return this.dimsCache;
  }

  async writeLayer(layer: number, frame: number, before: Raster | null, after: Raster): Promise<void> {
    try {
      if (before) {
        const patch = diffRasters(before, after);
        if (patch.length === 0) return;
        if (patch.length < (after.width * after.height) / 4) {
          const data: number[] = [];
          for (const [x, y, c] of patch) data.push(x, y, c);
          const r = await this.call<{ missed: number }>("writePixels", { layer, frame, data });
          if (r.missed > 0) throw new Error("NO_CEL");
          return;
        }
      }
      const r = await this.call<{ missed?: number }>("writeImage", {
        layer,
        frame,
        w: after.width,
        h: after.height,
        hex: toHex(after.data),
      });
      if (r.missed) throw new Error("NO_CEL");
    } catch (err) {
      if (!String(err).includes("NO_CEL")) throw err;
      // The cel is missing or smaller than the canvas: rebuild the document.
      await this.rebuild((doc) => doc.setLayerRaster(layer, frame, after));
    }
  }

  async composite(frame: number): Promise<Raster> {
    const info = await this.call<RawInfo>("info");
    const out = new Raster(info.width, info.height);
    for (const l of info.layers) {
      if (!l.isImage || !l.visible) continue;
      out.draw(await this.readLayer(l.index, frame), 0, 0, { blend: true });
    }
    return out;
  }

  async addLayer(name: string, above: number | undefined): Promise<number> {
    try {
      const r = await this.call<{ index: number }>("newLayer", { name, above: above ?? null });
      return r.index;
    } catch (err) {
      if (!String(err).includes("NEEDS_REBUILD")) throw err;
      let index = 0;
      await this.rebuild((doc) => {
        index = above === undefined ? doc.layers.length : above + 1;
        doc.addLayer(name, index);
      });
      await this.call("select", { layer: index });
      return index;
    }
  }

  async deleteLayer(layer: number): Promise<void> {
    await this.call("deleteLayer", { layer });
  }

  async updateLayer(layer: number, update: LayerUpdate): Promise<void> {
    if (update.opacity !== undefined) {
      // Layer opacity is not scriptable in LibreSprite 1.3.
      await this.rebuild((doc) => {
        const l = doc.layers[layer];
        if (!l) throw new Error(`Layer ${layer} does not exist`);
        l.opacity = update.opacity!;
        if (update.name !== undefined) l.name = update.name;
        if (update.visible !== undefined) l.visible = update.visible;
      });
      return;
    }
    await this.call("setLayer", { layer, name: update.name ?? null, visible: update.visible ?? null });
  }

  async addFrame(after: number, copy: boolean): Promise<number> {
    const r = await this.call<{ index: number }>("newFrame", { after, copy });
    return r.index;
  }

  async deleteFrame(frame: number): Promise<void> {
    await this.call("deleteFrame", { frame });
  }

  async setFrameDurations(frames: number[], ms: number): Promise<void> {
    await this.rebuild((doc) => {
      for (const f of frames) doc.frames[f] = ms;
    });
  }

  async select(layer: number | undefined, frame: number | undefined): Promise<void> {
    await this.call("select", { layer: layer ?? null, frame: frame ?? null });
  }

  async getPalette(): Promise<Rgba[]> {
    const r = await this.call<{ colors: number[] }>("getPalette");
    return r.colors.map((c) => c >>> 0);
  }

  async setPalette(colors: Rgba[]): Promise<void> {
    await this.call("setPalette", { colors });
  }

  async snapshot(): Promise<SpriteDoc> {
    const tmp = this.tempPath();
    try {
      await this.call("saveCopy", { path: tmp.replace(/\\/g, "/") });
      const doc = readAse(readFileSync(tmp));
      const info = await this.call<RawInfo>("info");
      doc.path = info.filename ? (this.aliases.get(normPath(info.filename)) ?? info.filename) : null;
      return doc;
    } finally {
      rmSync(tmp, { force: true });
    }
  }

  /**
   * Apply a change LibreSprite scripts cannot make: copy the sprite out as
   * .ase, edit it here, then replace the open document with the result.
   * Undo history in the app is lost for that document.
   */
  async rebuild(mutate: (doc: SpriteDoc) => void): Promise<void> {
    const before = await this.call<RawInfo>("info");
    const doc = await this.snapshot();
    mutate(doc);
    const realName = before.filename ? (this.aliases.get(normPath(before.filename)) ?? before.filename) : undefined;
    const tmp = this.tempPath();
    writeFileSync(tmp, writeAse(doc));
    await this.call("close");
    await this.openFile(tmp, realName);
    await this.call("select", {
      layer: Math.min(before.activeLayer, doc.layers.length - 1),
      frame: Math.min(before.activeFrame, doc.frameCount - 1),
    });
  }

  async save(path: string | undefined): Promise<string> {
    const info = await this.info();
    const target = path ? resolve(path) : info.filename;
    if (!target) throw new Error("This sprite has never been saved: pass `path`");
    if (/\.(ase|aseprite)$/i.test(target)) {
      // Write our own .ase from a snapshot: it never opens a dialog in the app.
      const doc = await this.snapshot();
      writeDocFile(doc, target);
      // Report the saved file as this document's file from now on. (Ctrl+S in the
      // app still writes to the app's own filename.)
      const current = await this.call<RawInfo>("info");
      if (current.filename) this.aliases.set(normPath(current.filename), target);
      return target;
    }
    const doc = await this.snapshot();
    return writeDocFile(doc, target, info.activeFrame);
  }
}
