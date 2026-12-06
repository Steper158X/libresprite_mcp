/**
 * End-to-end check against a real LibreSprite (not part of `npm test`).
 *
 *   node scripts/live-smoke.ts "C:/Program Files/LibreSprite/libresprite.exe"
 *
 * Starts the MCP server in live mode on a private port, launches a separate
 * LibreSprite running the bridge script, drives the tools and checks results,
 * then closes that LibreSprite.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { readAse } from "../src/doc/ase.ts";
import { toHex } from "../src/doc/color.ts";
import { loadConfig, renderScript } from "../src/install.ts";

const exe = process.argv[2] ?? "C:/Program Files/LibreSprite/libresprite.exe";
const dir = mkdtempSync(join(tmpdir(), "ls-mcp-live-"));
const home = join(dir, "home");
const port = 17788;
const env = {
  ...(process.env as Record<string, string>),
  LIBRESPRITE_MODE: "live",
  LIBRESPRITE_MCP_PORT: String(port),
  LIBRESPRITE_MCP_HOME: home,
  LIBRESPRITE_MCP_WORKDIR: join(dir, "work"),
  LIBRESPRITE_MCP_NO_AUTO_INSTALL: "1",
};
process.env.LIBRESPRITE_MCP_HOME = home;
process.env.LIBRESPRITE_MCP_PORT = String(port);
const cfg = loadConfig();
const script = join(dir, "bridge.js");
writeFileSync(script, renderScript(cfg));

const client = new Client({ name: "live-smoke", version: "1" });
await client.connect(new StdioClientTransport({ command: process.execPath, args: ["src/index.ts"], env, stderr: "inherit" }));

const app = spawn(exe, ["--script", script.replace(/\\/g, "/")], { stdio: "ignore", detached: false });

async function call(name: string, args: Record<string, unknown> = {}) {
  const t = Date.now();
  const r = (await client.callTool({ name, arguments: args })) as {
    isError?: boolean;
    content: Array<{ type: string; text?: string }>;
  };
  const text = r.content.find((c) => c.type === "text")?.text ?? "";
  console.log(`${r.isError ? "✗" : "✓"} ${name} (${Date.now() - t} ms)${r.isError ? ` ${text}` : ""}`);
  if (r.isError) throw new Error(`${name}: ${text}`);
  return JSON.parse(text);
}

try {
  const status = await call("get_status");
  assert.equal(status.mode, "live");
  assert.equal(status.libresprite.connected, true);

  const ase = join(dir, "live.ase");
  const created = await call("create_canvas", { width: 32, height: 32, path: ase, background: "#203040" });
  assert.equal(created.size, "32x32");

  await call("add_layer", { name: "Body" });
  let info = await call("get_sprite_info");
  assert.deepEqual(
    info.layers.map((l: { name: string }) => l.name),
    ["Background", "Body"],
  );
  assert.equal(info.activeLayer, "Body");

  const ell = await call("draw_ellipse", { x: 8, y: 8, width: 16, height: 16, color: "#f4b41b", filled: true });
  assert.ok(ell.changedPixels > 150);
  await call("outline", { color: "#1a1c2c" });
  await call("draw_rows", { x: 12, y: 13, rows: ["k...k"], legend: { k: "#1a1c2c" } });
  const rows = await call("read_rows", { region: { x: 12, y: 13, width: 5, height: 1 }, layer: "Body" });
  assert.equal(rows.legend[rows.rows[0][0]], "#1a1c2c");

  // Background must be untouched by drawing on Body.
  const bg = await call("read_rows", { region: { x: 0, y: 0, width: 2, height: 1 }, layer: "Background" });
  assert.equal(bg.legend[bg.rows[0][0]], "#203040");

  await call("add_frame", {});
  info = await call("get_sprite_info");
  assert.equal(info.frames, 2);
  await call("move_pixels", { dx: 0, dy: -2, layer: "Body" });

  // Frame 1 must not have moved (no linked cels).
  const f1 = await call("read_rows", { region: { x: 12, y: 13, width: 1, height: 1 }, layer: "Body", frame: 1 });
  assert.equal(f1.legend[f1.rows[0][0]], "#1a1c2c");

  await call("undo");
  await call("undo", { redo: true });

  await call("set_frame_duration", { ms: 180 });
  info = await call("get_sprite_info");
  assert.deepEqual(info.frameDurationsMs, [180, 180]);
  assert.deepEqual(
    info.layers.map((l: { name: string }) => l.name),
    ["Background", "Body"],
  );

  await call("add_layer", { name: "Hat", above: "Background" });
  await call("draw_rectangle", { x: 10, y: 4, width: 12, height: 4, color: "#b13e53", filled: true, layer: "Hat" });
  await call("set_layer", { layer: "Hat", visible: false });
  await call("set_layer", { layer: "Hat", visible: true, name: "Cap" });
  await call("set_palette", { colors: ["#1a1c2c", "#f4b41b", "#b13e53", "#203040"] });
  const pal = await call("get_palette");
  assert.equal(pal.size, 4);

  const saved = await call("save_sprite", { path: ase });
  const doc = readAse(readFileSync(saved.saved));
  assert.equal(doc.frameCount, 2);
  assert.deepEqual(doc.frames, [180, 180]);
  const bodyIndex = doc.layers.findIndex((l) => l.name === "Body");
  assert.equal(toHex(doc.layerRaster(bodyIndex, 1).get(12, 11)), "#1a1c2c");

  mkdirSync(join(dir, "out"), { recursive: true });
  await call("export_gif", { path: join(dir, "out", "live.gif"), scale: 4 });
  await call("export_png", { path: join(dir, "out", "live.png"), scale: 4, frame: 2 });
  await call("delete_frame", { frame: 2 });
  await call("delete_layer", { layer: "Cap" });
  info = await call("get_sprite_info");
  assert.equal(info.frames, 1);
  console.log(`\nAll live checks passed. Output in ${dir}`);
} finally {
  await client.close();
  app.kill();
}
