import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { fail, ok, resolveFrame, resolveLayer, type Router } from "../context.ts";
import { colorRamp, getA, parseColor, rgba, toHex, type Rgba } from "../doc/color.ts";
import { encodePng } from "../doc/png.ts";
import { Raster } from "../doc/raster.ts";

const region = z
  .object({
    x: z.number().int(),
    y: z.number().int(),
    width: z.number().int().min(1),
    height: z.number().int().min(1),
  })
  .optional()
  .describe("Only this rectangle (zoom into a detail)");

const GLYPHS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#$%&*+=?@^~!<>";

export function registerInspectTools(server: McpServer, router: Router): void {
  server.registerTool(
    "view_sprite",
    {
      description:
        "Look at the sprite: returns a scaled-up PNG of a frame (all visible layers, or one layer), " +
        "or every frame side by side with allFrames=true. Check your work with this after each pass.",
      inputSchema: {
        frame: z.number().int().min(1).optional(),
        layer: z.string().optional().describe("Show only this layer"),
        region,
        allFrames: z.boolean().optional(),
        maxSize: z.number().int().min(64).max(2048).optional().describe("Longest side of the image in px (default 512)"),
      },
    },
    async ({ frame, layer, region: r, allFrames, maxSize }) => {
      try {
        const { backend, note } = await router.backend();
        const info = await backend.info();
        const snapshot = allFrames && layer === undefined && backend.kind === "live" ? await backend.snapshot() : null;
        const render = async (f: number): Promise<Raster> => {
          const img = layer !== undefined
            ? await backend.readLayer(resolveLayer(info, layer), f)
            : snapshot?.composite(f) ?? await backend.composite(f);
          return r ? img.crop(r.x, r.y, r.width, r.height) : img;
        };
        let img: Raster;
        let label: string;
        if (allFrames) {
          const frames: Raster[] = [];
          for (let f = 0; f < info.frameCount; f++) frames.push(await render(f));
          const w = frames[0]!.width;
          const gap = 1;
          img = new Raster(frames.length * (w + gap) - gap, frames[0]!.height);
          frames.forEach((fr, i) => img.draw(fr, i * (w + gap), 0));
          label = `frames 1-${info.frameCount}, left to right`;
        } else {
          const f = resolveFrame(info, frame);
          img = await render(f);
          label = `frame ${f + 1}/${info.frameCount}`;
        }
        const longest = Math.max(img.width, img.height);
        const scale = Math.max(1, Math.floor((maxSize ?? 512) / longest));
        const shown = checkerboard(img).scale(scale);
        return {
          content: [
            { type: "image", data: encodePng(shown).toString("base64"), mimeType: "image/png" },
            {
              type: "text",
              text: JSON.stringify({
                mode: backend.kind,
                showing: `${label}${layer ? `, layer "${layer}"` : ""}${r ? `, region ${r.x},${r.y} ${r.width}x${r.height}` : ""}`,
                pixels: `${img.width}x${img.height}`,
                scale,
                ...(note ? { note } : {}),
              }),
            },
          ],
        };
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "read_rows",
    {
      description:
        "Read pixels as text rows with a color legend (the same format draw_rows takes). '.' is transparent. " +
        "Use it to check exact pixels or copy part of a drawing. Max 128x128 per call.",
      inputSchema: {
        region,
        layer: z.string().optional().describe("Read one layer (default: the composited image)"),
        frame: z.number().int().min(1).optional(),
      },
    },
    async ({ region: r, layer, frame }) => {
      try {
        const { backend, note } = await router.backend();
        const info = await backend.info();
        const f = resolveFrame(info, frame);
        let img = layer !== undefined ? await backend.readLayer(resolveLayer(info, layer), f) : await backend.composite(f);
        const rect = r ?? { x: 0, y: 0, width: img.width, height: img.height };
        if (rect.width * rect.height > 128 * 128) throw new Error("Region too large; read at most 128x128 pixels per call");
        img = img.crop(rect.x, rect.y, rect.width, rect.height);
        const legend = new Map<Rgba, string>();
        const rows: string[] = [];
        for (let y = 0; y < img.height; y++) {
          let row = "";
          for (let x = 0; x < img.width; x++) {
            const c = img.get(x, y);
            if (getA(c) === 0) {
              row += ".";
              continue;
            }
            let g = legend.get(c);
            if (!g) {
              g = GLYPHS[legend.size] ?? "?";
              legend.set(c, g);
            }
            row += g;
          }
          rows.push(row);
        }
        return ok(
          {
            mode: backend.kind,
            origin: { x: rect.x, y: rect.y },
            rows,
            legend: Object.fromEntries([...legend].map(([c, g]) => [g, toHex(c)])),
            ...(legend.size > GLYPHS.length ? { warning: "More colors than glyphs; '?' marks the rest" } : {}),
          },
          note,
        );
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "get_color_stats",
    {
      description: "Count the colors used in a frame (or one layer): catches stray colors and shows the palette in use.",
      inputSchema: {
        layer: z.string().optional(),
        frame: z.number().int().min(1).optional(),
        region,
      },
    },
    async ({ layer, frame, region: r }) => {
      try {
        const { backend, note } = await router.backend();
        const info = await backend.info();
        const f = resolveFrame(info, frame);
        let img = layer !== undefined ? await backend.readLayer(resolveLayer(info, layer), f) : await backend.composite(f);
        if (r) img = img.crop(r.x, r.y, r.width, r.height);
        const counts = new Map<Rgba, number>();
        let transparent = 0;
        for (const c of img.px) {
          if (getA(c) === 0) transparent++;
          else counts.set(c, (counts.get(c) ?? 0) + 1);
        }
        const colors = [...counts].sort((a, b) => b[1] - a[1]).map(([c, n]) => ({ color: toHex(c), pixels: n }));
        return ok(
          {
            mode: backend.kind,
            uniqueColors: colors.length,
            transparentPixels: transparent,
            bounds: img.bounds(),
            colors: colors.slice(0, 64),
          },
          note,
        );
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "get_palette",
    {
      description: "The sprite's palette (shown in LibreSprite's palette panel).",
      inputSchema: {},
    },
    async () => {
      try {
        const { backend, note } = await router.backend();
        const colors = await backend.getPalette();
        return ok({ mode: backend.kind, size: colors.length, colors: colors.map(toHex) }, note);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "set_palette",
    {
      description: "Replace the sprite's palette with these colors, so they are one click away in LibreSprite.",
      inputSchema: { colors: z.array(z.string()).min(1).max(256) },
    },
    async ({ colors }) => {
      try {
        const { backend, note } = await router.backend();
        await backend.setPalette(colors.map(parseColor));
        return ok({ mode: backend.kind, size: colors.length }, note);
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "generate_color_ramp",
    {
      description:
        "Make a shading ramp from one base color: darker steps shift toward blue, lighter steps toward yellow " +
        "(hue shifting, as pixel artists do). Plan one ramp per material.",
      inputSchema: {
        base: z.string().describe("Hex color (#RRGGBB or #RRGGBBAA). Every shade keeps the base alpha."),
        steps: z.number().int().min(2).max(9).optional().describe("Number of colors (default 4)"),
        hueShift: z.number().min(0).max(60).optional().describe("Max hue shift in degrees (default 12)"),
      },
    },
    async ({ base, steps, hueShift }) => {
      try {
        const ramp = colorRamp(parseColor(base), steps ?? 4, hueShift ?? 12);
        return ok({ darkToLight: ramp.map(toHex) });
      } catch (err) {
        return fail(err);
      }
    },
  );
}

/** Put a light checkerboard behind transparent pixels so the PNG reads clearly. */
function checkerboard(img: Raster): Raster {
  const out = new Raster(img.width, img.height);
  const a = rgba(204, 204, 204);
  const b = rgba(240, 240, 240);
  const cell = Math.max(1, Math.round(Math.max(img.width, img.height) / 32));
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      out.set(x, y, (Math.floor(x / cell) + Math.floor(y / cell)) % 2 ? a : b);
    }
  }
  out.draw(img, 0, 0, { blend: true });
  return out;
}
