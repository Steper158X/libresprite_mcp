import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { editLayer, fail, type Router } from "../context.ts";
import { parseColor, sameColor, TRANSPARENT } from "../doc/color.ts";
import {
  ellipsePoints,
  flipRaster,
  floodFillPoints,
  linePoints,
  moveRegion,
  outlinePoints,
  paint,
  polygonPoints,
  rectPoints,
  stamp,
  type Point,
} from "../doc/raster.ts";

const color = z.string().describe('Hex color "#RRGGBB" / "#RRGGBBAA", or "transparent" to erase');
const target = {
  layer: z.string().optional().describe("Layer name (default: active layer)"),
  frame: z.number().int().min(1).optional().describe("1-based frame (default: active frame)"),
};
const blend = z
  .boolean()
  .optional()
  .describe("Blend semi-transparent colors over existing pixels (default: replace pixels)");
const int = () => z.number().int();

export function registerDrawTools(server: McpServer, router: Router): void {
  server.registerTool(
    "draw_pixels",
    {
      description: "Set individual pixels. Coordinates are 0-based from the top-left corner.",
      inputSchema: {
        pixels: z
          .array(z.object({ x: int(), y: int(), color }))
          .min(1)
          .max(100_000),
        blend,
        ...target,
      },
    },
    async ({ pixels, blend: b, ...t }) =>
      editLayer(router, t, "draw_pixels", (img) => {
        for (const p of pixels) paint(img, [[p.x, p.y]], parseColor(p.color), b);
      }),
  );

  server.registerTool(
    "draw_rows",
    {
      description:
        "Paint pixel art as text rows, like ASCII art. Each character is one pixel and maps to a color through `legend`; " +
        "'.' (or `skip`) leaves the pixel untouched. Best tool for faces, hands, small details and whole small sprites.",
      inputSchema: {
        x: int().describe("Left edge of row 0's first character"),
        y: int().describe("Top edge"),
        rows: z.array(z.string()).min(1).max(1024),
        legend: z.record(z.string(), color).describe('e.g. {"k": "#1a1c2c", "s": "#f4b41b", "_": "transparent"}'),
        skip: z.string().length(1).optional().describe("Character that leaves pixels untouched (default '.')"),
        ...target,
      },
    },
    async ({ x, y, rows, legend, skip, ...t }) => {
      try {
        const skipChar = skip ?? ".";
        const map = new Map<string, number>();
        for (const [k, v] of Object.entries(legend)) {
          if ([...k].length !== 1) throw new Error(`Legend keys must be single characters (got "${k}")`);
          map.set(k, parseColor(v));
        }
        for (const row of rows) {
          for (const ch of row) {
            if (ch !== skipChar && ch !== " " && !map.has(ch)) throw new Error(`Character "${ch}" is not in the legend`);
          }
        }
        return editLayer(router, t, "draw_rows", (img) => {
          rows.forEach((row, ry) => {
            [...row].forEach((ch, rx) => {
              if (ch === skipChar || ch === " ") return;
              img.set(x + rx, y + ry, map.get(ch)!);
            });
          });
        });
      } catch (err) {
        return fail(err);
      }
    },
  );

  server.registerTool(
    "draw_line",
    {
      description: "Draw a pixel-perfect line (Bresenham). `size` > 1 uses a square brush.",
      inputSchema: {
        x1: int(),
        y1: int(),
        x2: int(),
        y2: int(),
        color,
        size: z.number().int().min(1).max(64).optional(),
        blend,
        ...target,
      },
    },
    async ({ x1, y1, x2, y2, color: c, size, blend: b, ...t }) =>
      editLayer(router, t, "draw_line", (img) => {
        paint(img, stamp(linePoints(x1, y1, x2, y2), size ?? 1), parseColor(c), b);
      }),
  );

  server.registerTool(
    "draw_path",
    {
      description: "Draw connected line segments through a list of points (open polyline).",
      inputSchema: {
        points: z.array(z.tuple([int(), int()])).min(2).max(10_000),
        color,
        size: z.number().int().min(1).max(64).optional(),
        blend,
        ...target,
      },
    },
    async ({ points, color: c, size, blend: b, ...t }) =>
      editLayer(router, t, "draw_path", (img) => {
        const pts: Point[] = [];
        for (let i = 0; i + 1 < points.length; i++) {
          const [ax, ay] = points[i]!;
          const [bx, by] = points[i + 1]!;
          pts.push(...linePoints(ax, ay, bx, by));
        }
        paint(img, stamp(pts, size ?? 1), parseColor(c), b);
      }),
  );

  server.registerTool(
    "draw_rectangle",
    {
      description: "Draw a rectangle outline or a filled rectangle. (x, y) is the top-left corner.",
      inputSchema: {
        x: int(),
        y: int(),
        width: z.number().int().min(1),
        height: z.number().int().min(1),
        color,
        filled: z.boolean().optional(),
        blend,
        ...target,
      },
    },
    async ({ x, y, width, height, color: c, filled, blend: b, ...t }) =>
      editLayer(router, t, "draw_rectangle", (img) => {
        paint(img, rectPoints(x, y, width, height, Boolean(filled)), parseColor(c), b);
      }),
  );

  server.registerTool(
    "draw_ellipse",
    {
      description: "Draw an ellipse (or circle) inscribed in the box x, y, width, height. Outline or filled.",
      inputSchema: {
        x: int(),
        y: int(),
        width: z.number().int().min(1),
        height: z.number().int().min(1),
        color,
        filled: z.boolean().optional(),
        blend,
        ...target,
      },
    },
    async ({ x, y, width, height, color: c, filled, blend: b, ...t }) =>
      editLayer(router, t, "draw_ellipse", (img) => {
        paint(img, ellipsePoints(x, y, width, height, Boolean(filled)), parseColor(c), b);
      }),
  );

  server.registerTool(
    "draw_polygon",
    {
      description: "Draw a closed polygon through the given vertices, outline or filled.",
      inputSchema: {
        points: z.array(z.tuple([int(), int()])).min(2).max(1000),
        color,
        filled: z.boolean().optional(),
        blend,
        ...target,
      },
    },
    async ({ points, color: c, filled, blend: b, ...t }) =>
      editLayer(router, t, "draw_polygon", (img) => {
        paint(img, polygonPoints(points as Point[], Boolean(filled)), parseColor(c), b);
      }),
  );

  server.registerTool(
    "fill_area",
    {
      description:
        "Paint bucket on the layer: fill the region connected to (x, y) that has the same color. " +
        "contiguous=false replaces that color everywhere on the layer.",
      inputSchema: {
        x: int(),
        y: int(),
        color,
        tolerance: z.number().int().min(0).max(255).optional().describe("Per-channel color tolerance (default 0)"),
        contiguous: z.boolean().optional(),
        ...target,
      },
    },
    async ({ x, y, color: c, tolerance, contiguous, ...t }) =>
      editLayer(router, t, "fill_area", (img) => {
        if (!img.inBounds(x, y)) throw new Error(`(${x}, ${y}) is outside the ${img.width}x${img.height} canvas`);
        paint(img, floodFillPoints(img, x, y, { tolerance, contiguous }), parseColor(c));
      }),
  );

  server.registerTool(
    "erase_region",
    {
      description: "Make a rectangle transparent, or clear the whole layer when no rectangle is given.",
      inputSchema: {
        x: int().optional(),
        y: int().optional(),
        width: z.number().int().min(1).optional(),
        height: z.number().int().min(1).optional(),
        ...target,
      },
    },
    async ({ x, y, width, height, ...t }) =>
      editLayer(router, t, "erase_region", (img) => {
        if (x === undefined || y === undefined || width === undefined || height === undefined) {
          img.fill(TRANSPARENT);
          return;
        }
        paint(img, rectPoints(x, y, width, height, true), TRANSPARENT);
      }),
  );

  server.registerTool(
    "replace_color",
    {
      description: "Replace one color with another on a layer (exact match, or within a tolerance).",
      inputSchema: {
        from: color,
        to: color,
        tolerance: z.number().int().min(0).max(255).optional(),
        ...target,
      },
    },
    async ({ from, to, tolerance, ...t }) =>
      editLayer(router, t, "replace_color", (img) => {
        const src = parseColor(from);
        const dst = parseColor(to);
        const tol = tolerance ?? 0;
        for (let i = 0; i < img.px.length; i++) {
          const c = img.px[i]!;
          const match =
            tol === 0
              ? sameColor(c, src)
              : Math.abs((c & 255) - (src & 255)) <= tol &&
                Math.abs(((c >>> 8) & 255) - ((src >>> 8) & 255)) <= tol &&
                Math.abs(((c >>> 16) & 255) - ((src >>> 16) & 255)) <= tol &&
                Math.abs((c >>> 24) - (src >>> 24)) <= tol;
          if (match) img.px[i] = dst;
        }
      }),
  );

  server.registerTool(
    "outline",
    {
      description:
        "Add a 1 px outline around everything drawn on the layer (outside the shape, on transparent pixels). " +
        "Optionally limit it to a region.",
      inputSchema: {
        color,
        diagonal: z.boolean().optional().describe("Also outline diagonal neighbours (thicker corners)"),
        region: z
          .object({ x: int(), y: int(), width: z.number().int().min(1), height: z.number().int().min(1) })
          .optional(),
        ...target,
      },
    },
    async ({ color: c, diagonal, region, ...t }) =>
      editLayer(router, t, "outline", (img) => {
        paint(img, outlinePoints(img, { diagonal, region }), parseColor(c));
      }),
  );

  server.registerTool(
    "flip",
    {
      description: "Mirror the layer (or a region of it) horizontally or vertically.",
      inputSchema: {
        direction: z.enum(["horizontal", "vertical"]),
        region: z
          .object({ x: int(), y: int(), width: z.number().int().min(1), height: z.number().int().min(1) })
          .optional(),
        ...target,
      },
    },
    async ({ direction, region, ...t }) =>
      editLayer(router, t, "flip", (img) => {
        const out = flipRaster(img, direction === "horizontal", region);
        img.px.set(out.px);
      }),
  );

  server.registerTool(
    "move_pixels",
    {
      description:
        "Shift the layer's pixels (or a region) by dx, dy. The vacated area becomes transparent; wrap=true wraps around instead.",
      inputSchema: {
        dx: int(),
        dy: int(),
        region: z
          .object({ x: int(), y: int(), width: z.number().int().min(1), height: z.number().int().min(1) })
          .optional(),
        wrap: z.boolean().optional(),
        ...target,
      },
    },
    async ({ dx, dy, region, wrap, ...t }) =>
      editLayer(router, t, "move_pixels", (img) => {
        const r = region ?? { x: 0, y: 0, width: img.width, height: img.height };
        img.px.set(moveRegion(img, r, dx, dy, Boolean(wrap)).px);
      }),
  );
}
