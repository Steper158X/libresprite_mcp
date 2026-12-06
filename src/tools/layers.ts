import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { fail, ok, resolveFrame, resolveLayer, summary, type Router } from "../context.ts";
import { diffRasters } from "../doc/raster.ts";

export function registerLayerTools(server: McpServer, router: Router): void {
  server.registerTool(
    "add_layer",
    {
      description:
        "Add an empty layer and make it active. Layers are listed bottom to top; the new one goes on top, " +
        "or right above `above`. Draw separate parts (background, body, details) on separate layers.",
      inputSchema: {
        name: z.string().min(1),
        above: z.string().optional().describe("Put the new layer above this layer (default: on top)"),
      },
    },
    async ({ name, above }) => {
      try {
        const { backend, note } = await router.backend();
        const info = await backend.info();
        if (info.layers.some((l) => l.name === name)) throw new Error(`A layer named "${name}" already exists`);
        const aboveIndex = above !== undefined ? resolveLayer(info, above, { image: false }) : undefined;
        const index = await backend.addLayer(name, aboveIndex);
        await backend.select(index, undefined);
        return ok({ mode: backend.kind, added: name, ...summary(await backend.info()) }, note);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "delete_layer",
    {
      description: "Delete a layer and all its pixels in every frame.",
      inputSchema: { layer: z.string() },
    },
    async ({ layer }) => {
      try {
        const { backend, note } = await router.backend();
        const info = await backend.info();
        const index = resolveLayer(info, layer, { image: false });
        await backend.deleteLayer(index);
        router.clearHistory();
        void router.publishPreview(backend, info.activeFrame, "delete_layer");
        return ok({ mode: backend.kind, deleted: layer, ...summary(await backend.info()) }, note);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "set_layer",
    {
      description: "Rename a layer, show/hide it, or change its opacity (0-255).",
      inputSchema: {
        layer: z.string(),
        name: z.string().min(1).optional(),
        visible: z.boolean().optional(),
        opacity: z.number().int().min(0).max(255).optional(),
      },
    },
    async ({ layer, name, visible, opacity }) => {
      try {
        const { backend, note } = await router.backend();
        const info = await backend.info();
        const index = resolveLayer(info, layer, { image: false });
        await backend.updateLayer(index, { name, visible, opacity });
        void router.publishPreview(backend, info.activeFrame, "set_layer");
        return ok({ mode: backend.kind, ...summary(await backend.info()) }, note);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "select",
    {
      description: "Make a layer and/or frame the active one (the default target of drawing tools).",
      inputSchema: {
        layer: z.string().optional(),
        frame: z.number().int().min(1).optional(),
      },
    },
    async ({ layer, frame }) => {
      try {
        const { backend, note } = await router.backend();
        const info = await backend.info();
        const li = layer !== undefined ? resolveLayer(info, layer, { image: false }) : undefined;
        const fi = frame !== undefined ? resolveFrame(info, frame) : undefined;
        await backend.select(li, fi);
        return ok({ mode: backend.kind, ...summary(await backend.info()) }, note);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "add_frame",
    {
      description:
        "Insert a new animation frame after `after` (default: after the last frame) and make it active. " +
        "copy=true (default) duplicates that frame's pixels so you can redraw only what moves.",
      inputSchema: {
        after: z.number().int().min(1).optional().describe("1-based frame to insert after"),
        copy: z.boolean().optional(),
      },
    },
    async ({ after, copy }) => {
      try {
        const { backend, note } = await router.backend();
        const info = await backend.info();
        const a = after !== undefined ? resolveFrame(info, after) : info.frameCount - 1;
        const index = await backend.addFrame(a, copy ?? true);
        router.clearHistory();
        void router.publishPreview(backend, index, "add_frame");
        return ok({ mode: backend.kind, newFrame: index + 1, ...summary(await backend.info()) }, note);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "delete_frame",
    {
      description: "Delete an animation frame (1-based).",
      inputSchema: { frame: z.number().int().min(1) },
    },
    async ({ frame }) => {
      try {
        const { backend, note } = await router.backend();
        const info = await backend.info();
        await backend.deleteFrame(resolveFrame(info, frame));
        router.clearHistory();
        return ok({ mode: backend.kind, ...summary(await backend.info()) }, note);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "set_frame_duration",
    {
      description:
        "Set how long frames show, in milliseconds (100 ms = 10 fps). Without `frames` it sets every frame. " +
        "In live mode this reloads the document in LibreSprite (its undo history is reset).",
      inputSchema: {
        ms: z.number().int().min(1).max(65535),
        frames: z.array(z.number().int().min(1)).optional().describe("1-based frames (default: all)"),
      },
    },
    async ({ ms, frames }) => {
      try {
        const { backend, note } = await router.backend();
        const info = await backend.info();
        const list = frames ? frames.map((f) => resolveFrame(info, f)) : [...Array(info.frameCount).keys()];
        await backend.setFrameDurations(list, ms);
        router.clearHistory();
        return ok({ mode: backend.kind, frames: list.map((f) => f + 1), ms }, note);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "copy_frame_pixels",
    {
      description:
        "Copy one layer's pixels (or every layer's) from one frame to another, replacing what was there. " +
        "Handy for animation: copy the previous pose, then redraw only the moving part.",
      inputSchema: {
        from: z.number().int().min(1),
        to: z.number().int().min(1),
        layer: z.string().optional().describe("Only this layer (default: all image layers)"),
      },
    },
    async ({ from, to, layer }) => {
      try {
        const { backend, note } = await router.backend();
        const info = await backend.info();
        const f = resolveFrame(info, from);
        const t = resolveFrame(info, to);
        const layers =
          layer !== undefined ? [resolveLayer(info, layer)] : info.layers.filter((l) => l.isImage).map((l) => l.index);
        let changed = 0;
        for (const li of layers) {
          const src = await backend.readLayer(li, f);
          const before = await backend.readLayer(li, t);
          const n = diffRasters(before, src).length;
          if (n === 0) continue;
          await backend.writeLayer(li, t, before, src);
          router.record({ kind: backend.kind, layer: li, frame: t, before, after: src, label: "copy_frame_pixels" });
          changed += n;
        }
        void router.publishPreview(backend, t, "copy_frame_pixels");
        return ok({ mode: backend.kind, from, to, layers: layers.map((i) => info.layers[i]!.name), changedPixels: changed }, note);
      } catch (err) {
        return fail(err);
      }
    },
  );
}
