import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getWorkdir } from "../backend.ts";
import { fail, ok, resolveFrame, summary, type Router } from "../context.ts";
import { writeAse } from "../doc/ase.ts";
import { parseColor } from "../doc/color.ts";
import { encodeGif, gifDelayMs } from "../doc/gif.ts";
import { encodePng } from "../doc/png.ts";
import { Raster } from "../doc/raster.ts";

const colorArg = z.string().describe('Hex color "#RRGGBB" / "#RRGGBBAA", or "transparent"');

export function registerSpriteTools(server: McpServer, router: Router): void {
  server.registerTool(
    "get_status",
    {
      description:
        "Where tools draw right now: 'live' = inside the running LibreSprite (you see every change on its canvas), " +
        "'offline' = an in-memory sprite saved to an .ase file (LibreSprite closed). Also returns the live preview URL.",
      inputSchema: {},
    },
    async () => {
      try {
        const { backend, note } = await router.backend();
        const hasSprite = await backend.hasSprite().catch(() => false);
        return ok(
          {
            mode: backend.kind,
            modeSetting: router.mode,
            libresprite: router.bridge.isConnected
              ? { connected: true, ...router.bridge.hello }
              : { connected: false },
            hasSprite,
            sprite: hasSprite ? summary(await backend.info()) : null,
            previewUrl: router.bridge.portConflict ? null : router.bridge.previewUrl(),
          },
          note,
        );
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "create_canvas",
    {
      description:
        "Create a new sprite (RGB) and make it the active one. Live mode opens it as a new tab in LibreSprite. " +
        "Offline mode keeps it in memory and writes it to `path` (an .ase file) after every change.",
      inputSchema: {
        width: z.number().int().min(1).max(4096),
        height: z.number().int().min(1).max(4096),
        background: colorArg.optional().describe("Fill color for the first layer (default: transparent)"),
        path: z.string().optional().describe("Where to keep the .ase file (default: a temp file)"),
      },
    },
    async ({ width, height, background, path }) => {
      try {
        const { backend, note } = await router.backend();
        const bg = background ? parseColor(background) : undefined;
        const info = await backend.create(width, height, bg && bg !== 0 ? bg : undefined, path);
        router.clearHistory();
        void router.publishPreview(backend, 0, "create_canvas");
        return ok({ mode: backend.kind, ...summary(info) }, note);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "open_sprite",
    {
      description: "Open an .ase/.aseprite/.png file and make it the active sprite. Indexed sprites are converted to RGB.",
      inputSchema: { path: z.string() },
    },
    async ({ path }) => {
      try {
        const { backend, note } = await router.backend();
        const info = await backend.open(resolve(path));
        router.clearHistory();
        void router.publishPreview(backend, info.activeFrame, "open_sprite");
        return ok({ mode: backend.kind, ...summary(info) }, note);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "get_sprite_info",
    {
      description: "Size, layers (bottom to top), frames with durations, the active layer/frame and the file of the active sprite.",
      inputSchema: {},
    },
    async () => {
      try {
        const { backend, note } = await router.backend();
        const info = await backend.info();
        let durations = info.frameDurations;
        if (!durations) durations = (await backend.snapshot()).frames;
        return ok(
          {
            mode: backend.kind,
            ...summary(info),
            layers: info.layers.map((l) => ({ name: l.name, visible: l.visible, group: !l.isImage })),
            frameDurationsMs: durations,
          },
          note,
        );
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "save_sprite",
    {
      description:
        "Save the active sprite. .ase/.aseprite keeps layers and frames; .png saves the active frame flattened. " +
        "Without `path` it saves to the sprite's current file.",
      inputSchema: { path: z.string().optional() },
    },
    async ({ path }) => {
      try {
        const { backend, note } = await router.backend();
        const saved = await backend.save(path ? resolve(path) : undefined);
        return ok({ mode: backend.kind, saved }, note);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "export_png",
    {
      description: "Export one frame as a PNG, optionally scaled up (nearest neighbour) for sharing.",
      inputSchema: {
        path: z.string(),
        frame: z.number().int().min(1).optional().describe("1-based frame (default: active frame)"),
        scale: z.number().int().min(1).max(32).optional(),
        background: colorArg.optional().describe("Flatten onto this color instead of keeping transparency"),
      },
    },
    async ({ path, frame, scale, background }) => {
      try {
        const { backend, note } = await router.backend();
        const info = await backend.info();
        const f = resolveFrame(info, frame);
        const doc = await backend.snapshot();
        const img = flatten(doc.composite(f), background).scale(scale ?? 1);
        const abs = writeOut(path, encodePng(img));
        return ok({ mode: backend.kind, saved: abs, size: `${img.width}x${img.height}`, frame: f + 1 }, note);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "export_gif",
    {
      description: "Export the animation (all frames, or a range) as an animated GIF using each frame's duration.",
      inputSchema: {
        path: z.string(),
        scale: z.number().int().min(1).max(32).optional(),
        fromFrame: z.number().int().min(1).optional(),
        toFrame: z.number().int().min(1).optional(),
        background: colorArg.optional().describe("Flatten onto this color (default: transparent GIF)"),
      },
    },
    async ({ path, scale, fromFrame, toFrame, background }) => {
      try {
        const { backend, note } = await router.backend();
        const doc = await backend.snapshot();
        const from = (fromFrame ?? 1) - 1;
        const to = Math.min(doc.frameCount, toFrame ?? doc.frameCount) - 1;
        if (from > to) throw new Error("fromFrame is after toFrame");
        const frames: Raster[] = [];
        const delays: number[] = [];
        for (let f = from; f <= to; f++) {
          frames.push(flatten(doc.composite(f), background).scale(scale ?? 1));
          delays.push(gifDelayMs(doc.frames[f] ?? 100));
        }
        const abs = writeOut(path, encodeGif(frames, delays));
        return ok({ mode: backend.kind, saved: abs, frames: frames.length, durationsMs: delays }, note);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "export_spritesheet",
    {
      description: "Export all frames side by side (or in a grid) as one PNG sprite sheet.",
      inputSchema: {
        path: z.string(),
        columns: z.number().int().min(1).optional().describe("Frames per row (default: all in one row)"),
        scale: z.number().int().min(1).max(32).optional(),
      },
    },
    async ({ path, columns, scale }) => {
      try {
        const { backend, note } = await router.backend();
        const doc = await backend.snapshot();
        const cols = Math.min(columns ?? doc.frameCount, doc.frameCount);
        const rows = Math.ceil(doc.frameCount / cols);
        const sheet = new Raster(doc.width * cols, doc.height * rows);
        for (let f = 0; f < doc.frameCount; f++) {
          sheet.draw(doc.composite(f), (f % cols) * doc.width, Math.floor(f / cols) * doc.height);
        }
        const img = sheet.scale(scale ?? 1);
        const abs = writeOut(path, encodePng(img));
        return ok({ mode: backend.kind, saved: abs, size: `${img.width}x${img.height}`, columns: cols, rows }, note);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "open_in_libresprite",
    {
      description:
        "Move the offline sprite into the running LibreSprite (saves it as .ase and opens it there). " +
        "Use after LibreSprite connects while you were working offline.",
      inputSchema: { path: z.string().optional().describe(".ase path to save to first (default: the sprite's file)") },
    },
    async ({ path }) => {
      try {
        const doc = router.offline.doc;
        if (!doc) throw new Error("There is no offline sprite");
        if (!router.bridge.isConnected) throw new Error("LibreSprite is not connected");
        let target = path ? resolve(path) : doc.path;
        if (!target || !/\.(ase|aseprite)$/i.test(target)) {
          target = join(getWorkdir(), `offline-${Date.now()}.ase`);
        }
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, writeAse(doc));
        const info = await router.live.open(target);
        router.offline.doc = null;
        router.clearHistory();
        void router.publishPreview(router.live, info.activeFrame, "open_in_libresprite");
        return ok({ mode: "live", opened: target, ...summary(info) });
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "undo",
    {
      description:
        "Undo the last pixel change made by these tools (drawing, fills, erases). Layer/frame structure changes cannot be undone. " +
        "LibreSprite's own Ctrl+Z does not see script edits, so use this tool instead.",
      inputSchema: { redo: z.boolean().optional().describe("Redo instead of undo") },
    },
    async ({ redo }) => {
      try {
        const r = await router.undo(Boolean(redo));
        if (!r) return ok({ done: false, message: redo ? "Nothing to redo" : "Nothing to undo" });
        const { backend } = await router.backend();
        void router.publishPreview(backend, r.frame, redo ? "redo" : "undo");
        return ok({ done: true, [redo ? "redone" : "undone"]: r.label, frame: r.frame + 1 });
      } catch (err) {
        return fail(err);
      }
    },
  );

  if (process.env.LIBRESPRITE_MCP_ALLOW_SCRIPT === "1") {
    server.registerTool(
      "run_script",
      {
        description:
          "Run JavaScript inside LibreSprite (live mode only). The body receives `app` and `sprite` and may `return` a JSON value. " +
          "Last resort: prefer the drawing tools.",
        inputSchema: { code: z.string() },
      },
      async ({ code }) => {
        try {
          if (!router.bridge.isConnected) throw new Error("LibreSprite is not connected");
          const result = await router.bridge.call("exec", { code });
          return ok({ mode: "live", result });
        } catch (err) {
          return fail(err);
        }
      },
    );
  }
}

function flatten(img: Raster, background: string | undefined): Raster {
  if (!background) return img;
  const out = new Raster(img.width, img.height);
  out.fill(parseColor(background));
  out.draw(img, 0, 0, { blend: true });
  return out;
}

function writeOut(path: string, bytes: Buffer): string {
  const abs = resolve(path);
  const ext = extname(abs).toLowerCase();
  if (!ext) throw new Error("Give the output path a file extension");
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, bytes);
  return abs;
}

