import { readFile } from "node:fs/promises";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { OfflineBackend } from "./backend.ts";
import { Bridge } from "./bridge.ts";
import { Router } from "./context.ts";
import { loadConfig, syncScript } from "./install.ts";
import { LiveBackend } from "./live.ts";
import { registerDrawTools } from "./tools/draw.ts";
import { registerInspectTools } from "./tools/inspect.ts";
import { registerLayerTools } from "./tools/layers.ts";
import { registerSpriteTools } from "./tools/sprite.ts";

export const VERSION = "0.1.1";

const INSTRUCTIONS = `Tools for drawing pixel art in LibreSprite.

Modes: when LibreSprite is running (its bridge script loads automatically) every tool draws live in the app and the user watches it happen. When it is closed the tools work offline on an in-memory sprite that is written to an .ase file after each change; it can later be opened in LibreSprite (open_in_libresprite once the app connects). get_status tells you which mode is active and gives a browser preview URL that updates live in both modes.

Coordinates are 0-based pixels from the top-left. Frames are numbered from 1. Layers are referenced by name and listed bottom to top.

Workflow for good pixel art:
1. Plan sizes first (16-64 px sprites; leave a 1-2 px margin). Put background, main shapes and details on separate layers.
2. Pick a small palette: one generate_color_ramp (3-4 steps) per material, 8-16 colors in total.
3. Block the silhouette with draw_ellipse / draw_rectangle / draw_polygon / fill_area, then add details with draw_rows (text rows plus a color legend, best for faces, hands and anything under ~12 px).
4. Shade from one light direction, then outline (outline tool or a dark ramp color).
5. After each pass call view_sprite (region= to zoom) and get_color_stats; fix problems before moving on. undo reverts the last tool call.
Animation: add_frame (copy=true), redraw what moves, set_frame_duration, check with view_sprite allFrames=true, export_gif.

For step-by-step animation and pixel-art production guides, see the server’s Skill resources.`;

const SKILLS = [
  { name: "libresprite-animation", title: "Animate a sprite in LibreSprite", description: "Plan poses, build frames, check timing, and export loops." },
  { name: "libresprite-pixel-studio", title: "Pixel art studio for LibreSprite MCP", description: "Plan and paint editable scenes, characters, props, icons, and UI." },
] as const;

function registerSkills(server: McpServer): void {
  for (const { name, title, description } of SKILLS) {
    const uri = `libresprite://skills/${name}`;
    const path = new URL(`../skills/${name}/SKILL.md`, import.meta.url);
    const mimeType = "text/markdown";
    server.registerResource(name, uri, { title, description, mimeType }, async () => ({
      contents: [{ uri, mimeType, text: await readFile(path, "utf8") }],
    }));
  }
}

export async function startServer(): Promise<void> {
  const cfg = loadConfig();
  const sync = syncScript(cfg);
  const bridge = new Bridge(cfg.port, cfg.token);
  await bridge.start();

  const router = new Router(bridge, new LiveBackend(bridge), new OfflineBackend());

  const server = new McpServer({ name: "libresprite-mcp", version: VERSION }, { instructions: INSTRUCTIONS });
  registerSpriteTools(server, router);
  registerLayerTools(server, router);
  registerDrawTools(server, router);
  registerInspectTools(server, router);
  registerSkills(server);

  const transport = new StdioServerTransport();
  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    try {
      await server.close();
    } catch {
      // ignore
    }
    bridge.stop();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
  transport.onclose = () => void shutdown();

  await server.connect(transport);
  const lines = [
    `[libresprite-mcp] ${VERSION} ready (mode: ${router.mode}).`,
    bridge.portConflict ? `[libresprite-mcp] ${bridge.portConflict}` : `[libresprite-mcp] Live preview: ${bridge.previewUrl()}`,
  ];
  if (sync) lines.push(`[libresprite-mcp] LibreSprite bridge script ${sync.status}: ${sync.path}`);
  console.error(lines.join("\n"));
}
