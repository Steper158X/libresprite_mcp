/**
 * Draws the README demo images with the MCP tools themselves.
 *
 *   node scripts/make-demos.ts            (offline mode, writes docs/*.gif|png)
 *   LIBRESPRITE_MODE=live node scripts/make-demos.ts   (draws in a running LibreSprite)
 *
 * Everything below is an MCP tool call, the same calls an AI client makes.
 */
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const out = resolve(process.env.DEMO_OUT ?? "docs");
mkdirSync(join(out, "steps"), { recursive: true });
const work = mkdtempSync(join(tmpdir(), "ls-mcp-demo-"));

const client = new Client({ name: "make-demos", version: "1" });
await client.connect(
  new StdioClientTransport({
    command: process.execPath,
    args: ["src/index.ts"],
    env: {
      ...(process.env as Record<string, string>),
      LIBRESPRITE_MODE: process.env.LIBRESPRITE_MODE ?? "offline",
      LIBRESPRITE_MCP_WORKDIR: work,
      LIBRESPRITE_MCP_NO_AUTO_INSTALL: "1",
      ...(process.env.LIBRESPRITE_MODE === "live" ? {} : { LIBRESPRITE_MCP_PORT: "17795" }),
    },
    stderr: "ignore",
  }),
);

let calls = 0;
async function call(name: string, args: Record<string, unknown> = {}) {
  calls++;
  const r = (await client.callTool({ name, arguments: args })) as {
    isError?: boolean;
    content: Array<{ type: string; text?: string }>;
  };
  const text = r.content.find((c) => c.type === "text")?.text ?? "{}";
  if (r.isError) throw new Error(`${name}: ${text}`);
  return JSON.parse(text);
}

// Deterministic pseudo random numbers so the demos are reproducible.
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

type Px = { x: number; y: number; color: string };

// ===========================================================================
// 1. Campfire night scene, 64x64, 6 frames
// ===========================================================================
async function campfire() {
  const W = 64;
  const FRAMES = 6;
  await call("create_canvas", { width: W, height: W, path: join(work, "campfire.ase") });
  await call("set_layer", { layer: "Layer 1", name: "Sky" });

  // --- Sky: color bands with a checker dither between them
  const bands: Array<[number, string]> = [
    [0, "#0a0c24"],
    [9, "#10163a"],
    [18, "#1a1f4f"],
    [26, "#2a2963"],
    [33, "#3d3170"],
    [39, "#583a78"],
  ];
  for (let i = 0; i < bands.length; i++) {
    const [y, color] = bands[i]!;
    const end = i + 1 < bands.length ? bands[i + 1]![0] : W;
    await call("draw_rectangle", { x: 0, y, width: W, height: end - y, color, filled: true });
  }
  const dither: Px[] = [];
  for (let i = 1; i < bands.length; i++) {
    const [y, color] = bands[i]!;
    const [, prev] = bands[i - 1]!;
    for (let x = 0; x < W; x++) {
      if (x % 2 === 0) dither.push({ x, y: y - 1, color });
      if (x % 2 === 1) dither.push({ x, y, color: prev });
    }
  }
  await call("draw_pixels", { pixels: dither });

  // --- Moon with a soft halo
  await call("draw_ellipse", { x: 40, y: 3, width: 17, height: 17, color: "#ffffff12", filled: true, blend: true });
  await call("draw_ellipse", { x: 42, y: 5, width: 13, height: 13, color: "#ffffff10", filled: true, blend: true });
  await call("add_layer", { name: "Moon" });
  await call("draw_ellipse", { x: 44, y: 7, width: 9, height: 9, color: "#cbbd8f", filled: true });
  await call("draw_ellipse", { x: 44, y: 7, width: 8, height: 8, color: "#f3ebcb", filled: true });
  await call("draw_rows", {
    x: 46,
    y: 9,
    rows: ["a...", "aa..", "....", "...a"],
    legend: { a: "#ddd0a4" },
  });

  // --- Stars (redrawn per frame for twinkling, see below)
  await call("add_layer", { name: "Stars" });
  const rand = rng(7);
  const stars: Array<{ x: number; y: number; phase: number; big: boolean }> = [];
  while (stars.length < 26) {
    const x = Math.floor(rand() * W);
    const y = Math.floor(rand() * 34);
    if (x > 37 && y < 22) continue; // keep clear of the moon
    stars.push({ x, y, phase: Math.floor(rand() * FRAMES), big: stars.length % 7 === 0 });
  }
  const drawStars = async (f: number) => {
    const px: Px[] = [];
    for (const s of stars) {
      const lit = (f + s.phase) % FRAMES;
      if (s.big) {
        const bright = lit < 2;
        px.push({ x: s.x, y: s.y, color: bright ? "#ffffff" : "#d8dcff" });
        if (bright) {
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            px.push({ x: s.x + dx!, y: s.y + dy!, color: "#8c93d8" });
          }
        }
      } else {
        px.push({ x: s.x, y: s.y, color: lit === 0 ? "#ffffff" : lit < 3 ? "#a9aee8" : "#6d6fb4" });
      }
    }
    await call("draw_pixels", { pixels: px, layer: "Stars", frame: f + 1 });
  };
  await drawStars(0);
  await call("export_png", { path: join(out, "steps", "campfire-1-sky.png"), scale: 3 });

  // --- Hills and pine trees
  await call("add_layer", { name: "Hills" });
  await call("draw_polygon", {
    points: [[0, 43], [7, 39], [15, 41], [25, 35], [35, 40], [45, 34], [55, 39], [63, 36], [63, 63], [0, 63]],
    color: "#2b2453",
    filled: true,
  });
  await call("draw_polygon", {
    points: [[0, 49], [9, 46], [21, 48], [33, 45], [47, 48], [63, 45], [63, 63], [0, 63]],
    color: "#1a1638",
    filled: true,
  });
  const pine = (cx: number, base: number, h: number): Array<[number, number][]> => {
    const tiers: Array<[number, number][]> = [];
    const n = 3;
    for (let i = 0; i < n; i++) {
      const top = base - h + Math.round((i * h) / (n + 0.5));
      const bottom = top + Math.round(h / 2.2);
      const half = 2 + i * 1.3;
      tiers.push([[cx, top], [Math.round(cx + half), bottom], [Math.round(cx - half), bottom]]);
    }
    return tiers;
  };
  for (const [cx, base, h] of [[4, 49, 13], [11, 48, 10], [17, 50, 8], [50, 49, 11], [57, 47, 14], [62, 48, 9]] as const) {
    for (const tier of pine(cx, base, h)) {
      await call("draw_polygon", { points: tier, color: "#0f0c24", filled: true });
    }
    await call("draw_line", { x1: cx, y1: base, x2: cx, y2: base + 2, color: "#0f0c24" });
  }
  await call("export_png", { path: join(out, "steps", "campfire-2-hills.png"), scale: 3 });

  // --- Ground, lit patch, logs and ember bed
  await call("add_layer", { name: "Ground" });
  await call("draw_rectangle", { x: 0, y: 53, width: W, height: 11, color: "#151129", filled: true });
  await call("draw_line", { x1: 0, y1: 53, x2: 63, y2: 53, color: "#211b3b" });
  await call("draw_ellipse", { x: 14, y: 52, width: 37, height: 10, color: "#2b1f37", filled: true });
  await call("draw_ellipse", { x: 20, y: 54, width: 25, height: 7, color: "#3d2838", filled: true });
  const grass = rng(3);
  const tufts: Px[] = [];
  for (let i = 0; i < 14; i++) {
    const x = Math.floor(grass() * W);
    if (x > 18 && x < 46) continue;
    tufts.push({ x, y: 52, color: "#2c2650" }, { x: x + 1, y: 51, color: "#2c2650" });
  }
  await call("draw_pixels", { pixels: tufts });
  await call("draw_line", { x1: 24, y1: 58, x2: 40, y2: 54, color: "#4a2c1d", size: 2 });
  await call("draw_line", { x1: 24, y1: 54, x2: 40, y2: 58, color: "#6b4126", size: 2 });
  await call("draw_line", { x1: 25, y1: 54, x2: 39, y2: 57, color: "#8a5a34" });
  await call("draw_ellipse", { x: 27, y: 55, width: 11, height: 3, color: "#a8321f", filled: true });
  await call("draw_pixels", {
    pixels: [
      { x: 29, y: 56, color: "#ffb347" },
      { x: 33, y: 55, color: "#ffd166" },
      { x: 35, y: 56, color: "#ff8c3a" },
    ],
  });
  await call("export_png", { path: join(out, "steps", "campfire-3-ground.png"), scale: 3 });

  // --- Glow and fire layers
  await call("add_layer", { name: "Glow" });
  await call("add_layer", { name: "Fire" });

  // Frames 2..6 start as copies of frame 1; the animated layers are redrawn.
  for (let f = 1; f < FRAMES; f++) await call("add_frame", { copy: true });

  const flame = (f: number): Px[] => {
    const px: Px[] = [];
    const H = 14 + [0, 2, 1, 3, 0, 2][f]!;
    const cx = 32;
    const base = 55;
    for (let r = 0; r < H; r++) {
      const t = r / H;
      const hw = 5.6 * Math.pow(1 - t, 0.85) * (0.8 + 0.2 * Math.min(1, t * 6));
      const off = Math.sin(f * 1.05 + r * 0.5) * t * 2.4;
      for (let x = Math.floor(-hw - 3); x <= Math.ceil(hw + 3); x++) {
        const d = Math.abs(x - off) / Math.max(hw, 0.6);
        if (d > 1) continue;
        let color = "#d23f2b";
        if (d < 0.3 && t < 0.5) color = "#fff4c4";
        else if (d < 0.62 && t < 0.78) color = "#ffd23f";
        else if (d < 0.88 || t < 0.4) color = "#f7862a";
        px.push({ x: cx + x, y: base - r, color });
      }
    }
    // Loose tongues of flame near the tip
    const tip = base - H;
    const lick = [[-2, 0], [2, -2], [-1, -3], [1, -1], [-3, -1], [2, 0]][f]!;
    px.push({ x: cx + lick[0]!, y: tip + lick[1]!, color: "#f7862a" });
    px.push({ x: cx + lick[0]!, y: tip + lick[1]! - 1, color: "#d23f2b" });
    // Sparks rising
    for (let i = 0; i < 4; i++) {
      const phase = (f + i * 2) % FRAMES;
      const y = tip - 2 - phase * 3;
      const x = cx + Math.round(Math.sin(i * 2.1 + phase * 0.9) * (2 + phase));
      px.push({ x, y, color: phase < 3 ? "#ffd23f" : "#ff7b39" });
    }
    return px;
  };

  for (let f = 0; f < FRAMES; f++) {
    const frame = f + 1;
    const g = f % 2;
    await call("draw_ellipse", {
      x: 12 - g, y: 42 - g, width: 41 + 2 * g, height: 22 + 2 * g,
      color: "#ff8a3018", filled: true, blend: true, layer: "Glow", frame,
    });
    await call("draw_ellipse", {
      x: 19 - g, y: 46 - g, width: 27 + 2 * g, height: 14 + 2 * g,
      color: "#ff9a3c22", filled: true, blend: true, layer: "Glow", frame,
    });
    await call("draw_pixels", { pixels: flame(f), layer: "Fire", frame });
    if (f > 0) {
      await call("erase_region", { layer: "Stars", frame });
      await drawStars(f);
    }
  }
  await call("set_frame_duration", { ms: 110 });
  await call("export_png", { path: join(out, "steps", "campfire-4-fire.png"), scale: 3, frame: 1 });
  await call("export_gif", { path: join(out, "demo-campfire.gif"), scale: 6 });
  await call("save_sprite", { path: join(out, "demo-campfire.ase") });
}

// ===========================================================================
// 2. Bouncing slime, 32x32, 8 frames (squash and stretch)
// ===========================================================================
async function slime() {
  await call("create_canvas", { width: 32, height: 32, background: "#1d1b33", path: join(work, "slime.ase") });
  await call("set_layer", { layer: "Background", name: "Backdrop" });
  await call("draw_rectangle", { x: 0, y: 27, width: 32, height: 5, color: "#2a2747", filled: true });
  await call("draw_line", { x1: 0, y1: 27, x2: 31, y2: 27, color: "#3b3762" });
  await call("draw_pixels", {
    pixels: [3, 9, 15, 22, 28].map((x) => ({ x, y: 29 + (x % 3), color: "#232041" })),
  });
  const ramp: string[] = (await call("generate_color_ramp", { base: "#3dbf86", steps: 5 })).darkToLight;
  const [dark, shade, base, light, bright] = ramp as [string, string, string, string, string];
  await call("set_palette", { colors: ["#1d1b33", "#2a2747", "#3b3762", "#14102a", ...ramp, "#ffffff"] });

  // [width, height, bottom y, eyes open]
  const poses: Array<[number, number, number, boolean]> = [
    [20, 13, 27, true],
    [25, 10, 27, true],
    [15, 18, 26, true],
    [16, 17, 19, true],
    [17, 15, 15, true],
    [15, 17, 20, true],
    [26, 9, 27, false],
    [21, 12, 27, true],
  ];
  // Copy the backdrop into every frame, then add the animated layers on top.
  for (let f = 1; f < poses.length; f++) await call("add_frame", { copy: true });
  await call("add_layer", { name: "Shadow" });
  await call("add_layer", { name: "Slime" });

  for (let f = 0; f < poses.length; f++) {
    const frame = f + 1;
    const [w, h, bottom, open] = poses[f]!;
    const x = 16 - Math.floor(w / 2);
    const y = bottom - h + 1;
    // Ground shadow shrinks as the slime rises
    const lift = 27 - bottom;
    const sw = Math.max(8, w - lift);
    await call("draw_ellipse", {
      x: 16 - Math.floor(sw / 2), y: 27, width: sw, height: 3,
      color: "#0c0a1ca0", filled: true, layer: "Shadow", frame,
    });
    // Body: dark base, lighter body offset up-left leaves a shaded rim (light from top-left)
    await call("draw_ellipse", { x, y, width: w, height: h, color: shade, filled: true, layer: "Slime", frame });
    await call("draw_ellipse", { x, y, width: w - 2, height: h - 2, color: base, filled: true, layer: "Slime", frame });
    await call("draw_ellipse", {
      x: x + 2, y: y + 1, width: Math.round(w * 0.45), height: Math.max(3, Math.round(h * 0.38)),
      color: light, filled: true, layer: "Slime", frame,
    });
    await call("draw_pixels", {
      pixels: [
        { x: x + 4, y: y + 2, color: bright },
        { x: x + 5, y: y + 2, color: "#ffffff" },
        { x: x + 4, y: y + 3, color: "#ffffff" },
      ],
      layer: "Slime", frame,
    });
    await call("outline", { color: dark, layer: "Slime", frame });
    // Face
    const ey = y + Math.round(h * 0.45);
    const ex = 16 - Math.max(3, Math.round(w / 6));
    const gap = 2 * (16 - ex);
    const eye = open ? ["k", "k"] : ["k"];
    await call("draw_rows", { x: ex, y: ey, rows: eye, legend: { k: "#14102a" }, layer: "Slime", frame });
    await call("draw_rows", { x: ex + gap - 1, y: ey, rows: eye, legend: { k: "#14102a" }, layer: "Slime", frame });
    await call("draw_rows", {
      x: 15, y: ey + 2, rows: open ? ["m.m", ".m."] : ["mmm"],
      legend: { m: "#14102a" }, layer: "Slime", frame,
    });
    await call("draw_pixels", {
      pixels: [
        { x: ex - 1, y: ey + 2, color: "#ff7fa8a0" },
        { x: ex + gap, y: ey + 2, color: "#ff7fa8a0" },
      ],
      blend: true, layer: "Slime", frame,
    });
  }
  await call("set_frame_duration", { ms: 90 });
  await call("set_frame_duration", { ms: 160, frames: [1, 8] });
  await call("export_gif", { path: join(out, "demo-slime.gif"), scale: 8 });
  await call("export_spritesheet", { path: join(out, "demo-slime-sheet.png"), scale: 4 });
  await call("save_sprite", { path: join(out, "demo-slime.ase") });
}

const t0 = Date.now();
await campfire();
await slime();
console.log(`Done: ${calls} MCP tool calls in ${((Date.now() - t0) / 1000).toFixed(1)} s. Output in ${out}`);
await client.close();
