import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { OfflineBackend, type Backend, type BackendKind, type SpriteInfo } from "./backend.ts";
import type { Bridge } from "./bridge.ts";
import { encodePng } from "./doc/png.ts";
import { diffRasters, type Raster } from "./doc/raster.ts";
import type { LiveBackend } from "./live.ts";

export type Mode = "auto" | "live" | "offline";

export function configuredMode(value = process.env.LIBRESPRITE_MODE): Mode {
  const v = value?.trim().toLowerCase();
  return v === "live" || v === "offline" ? v : "auto";
}

interface HistoryEntry {
  kind: BackendKind;
  layer: number;
  frame: number;
  before: Raster;
  after: Raster;
  label: string;
}

/** Chooses where a tool call goes: the running LibreSprite, or the offline sprite. */
export class Router {
  readonly bridge: Bridge;
  readonly live: LiveBackend;
  readonly offline: OfflineBackend;
  readonly mode: Mode;
  private applyingHistory = false;
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];

  constructor(bridge: Bridge, live: LiveBackend, offline: OfflineBackend, mode = configuredMode()) {
    this.bridge = bridge;
    this.live = live;
    this.offline = offline;
    this.mode = mode;
  }

  async backend(): Promise<{ backend: Backend; note: string | null }> {
    if (this.mode === "offline") return { backend: this.offline, note: null };
    if (this.bridge.portConflict) {
      if (this.mode === "live") throw new Error(this.bridge.portConflict);
      return { backend: this.offline, note: this.bridge.portConflict };
    }
    if (!this.bridge.isConnected && (this.mode === "live" || this.bridge.everConnected)) {
      // LibreSprite was here before: give its bridge a moment to come back.
      await this.bridge.waitForConnection(this.mode === "live" ? 6000 : 2500);
    }
    if (this.bridge.isConnected) {
      let note: string | null = null;
      if (this.offline.doc) {
        note =
          `LibreSprite is connected, so tools now draw in the app. The offline sprite ` +
          `(${this.offline.doc.path ?? "unsaved"}) is still in memory: call open_in_libresprite to move it into the app.`;
      }
      return { backend: this.live, note };
    }
    if (this.mode === "live") {
      throw new Error(
        "LibreSprite is not connected. Start LibreSprite (the bridge script loads by itself) " +
          "or run Scripts > libresprite-mcp-bridge. Run `libresprite-mcp install-script` if the script is missing.",
      );
    }
    const note = this.bridge.everConnected
      ? "LibreSprite disconnected; working on the offline sprite instead."
      : null;
    return { backend: this.offline, note };
  }

  // ------------------------------------------------------------- history

  record(entry: HistoryEntry): void {
    this.undoStack.push(entry);
    if (this.undoStack.length > 50) this.undoStack.shift();
    this.redoStack = [];
  }

  clearHistory(): void {
    this.undoStack = [];
    this.redoStack = [];
  }

  async undo(redo: boolean): Promise<{ label: string; layer: number; frame: number } | null> {
    const from = redo ? this.redoStack : this.undoStack;
    const to = redo ? this.undoStack : this.redoStack;
    if (this.applyingHistory) throw new Error("An undo or redo is already in progress");
    const entry = from.at(-1);
    if (!entry) return null;
    this.applyingHistory = true;
    try {
      const { backend } = await this.backend();
      if (backend.kind !== entry.kind) {
        throw new Error(`That change was made in ${entry.kind} mode; the active backend is ${backend.kind}.`);
      }
      const current = await backend.readLayer(entry.layer, entry.frame);
      const target = redo ? entry.after : entry.before;
      // Only revert pixels the change touched, so later manual edits elsewhere survive.
      const restored = current.clone();
      for (const [x, y] of diffRasters(entry.before, entry.after)) restored.set(x, y, target.get(x, y));
      await backend.writeLayer(entry.layer, entry.frame, current, restored);
      if (from.at(-1) === entry) {
        from.pop();
        to.push(entry);
      }
      return { label: entry.label, layer: entry.layer, frame: entry.frame };
    } finally {
      this.applyingHistory = false;
    }
  }

  // ------------------------------------------------------------- preview

  async publishPreview(backend: Backend, frame: number, tool: string): Promise<void> {
    if (!this.bridge.hasViewers) return;
    try {
      const info = await backend.info();
      const img = await backend.composite(frame);
      this.bridge.publishFrame(encodePng(img), {
        mode: backend.kind,
        tool,
        width: img.width,
        height: img.height,
        frame: frame + 1,
        frames: info.frameCount,
        ts: Date.now(),
      });
    } catch {
      // Preview is best effort.
    }
  }
}

// ---------------------------------------------------------------- helpers

export function resolveLayer(info: SpriteInfo, name: string | undefined, opts: { image?: boolean } = {}): number {
  let index: number;
  if (name === undefined || name === "") {
    index = info.activeLayer;
  } else {
    let found = info.layers.find((l) => l.name === name);
    found ??= info.layers.find((l) => l.name.toLowerCase() === name.toLowerCase());
    if (!found) {
      const names = info.layers.map((l) => `"${l.name}"`).join(", ");
      throw new Error(`No layer named "${name}". Layers (bottom to top): ${names}`);
    }
    index = found.index;
  }
  const layer = info.layers[index];
  if (!layer) throw new Error("The sprite has no layers");
  if ((opts.image ?? true) && !layer.isImage) throw new Error(`Layer "${layer.name}" is a group, not an image layer`);
  return index;
}

/** 1-based frame from a tool -> 0-based index. */
export function resolveFrame(info: SpriteInfo, frame: number | undefined): number {
  if (frame === undefined) return info.activeFrame;
  if (frame < 1 || frame > info.frameCount) {
    throw new Error(`Frame ${frame} does not exist (the sprite has ${info.frameCount} frame(s), numbered from 1)`);
  }
  return frame - 1;
}

export function ok(data: Record<string, unknown>, note?: string | null): CallToolResult {
  const payload = note ? { ...data, note } : data;
  return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }] };
}

export function fail(err: unknown): CallToolResult {
  return { isError: true, content: [{ type: "text", text: err instanceof Error ? err.message : String(err) }] };
}

export function summary(info: SpriteInfo): Record<string, unknown> {
  return {
    size: `${info.width}x${info.height}`,
    file: info.filename,
    layers: info.layers.map((l) => (l.visible ? l.name : `${l.name} (hidden)`)),
    activeLayer: info.layers[info.activeLayer]?.name ?? null,
    frames: info.frameCount,
    activeFrame: info.activeFrame + 1,
  };
}

/**
 * Read a layer, let `edit` change a copy, write back only what changed and
 * record it for undo. Returns the number of changed pixels.
 */
export async function editLayer(
  router: Router,
  args: { layer?: string; frame?: number },
  label: string,
  edit: (img: Raster, info: SpriteInfo) => void,
): Promise<CallToolResult> {
  try {
    const { backend, note } = await router.backend();
    const info = await backend.info();
    const layer = resolveLayer(info, args.layer);
    const frame = resolveFrame(info, args.frame);
    const before = await backend.readLayer(layer, frame);
    const after = before.clone();
    edit(after, info);
    const changed = diffRasters(before, after).length;
    if (changed > 0) {
      await backend.writeLayer(layer, frame, before, after);
      router.record({ kind: backend.kind, layer, frame, before, after, label });
      void router.publishPreview(backend, frame, label);
    }
    return ok(
      {
        mode: backend.kind,
        layer: info.layers[layer]!.name,
        frame: frame + 1,
        changedPixels: changed,
      },
      note,
    );
  } catch (err) {
    return fail(err);
  }
}
