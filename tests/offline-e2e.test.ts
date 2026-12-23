import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { readAse } from "../src/doc/ase.ts";
import { toHex } from "../src/doc/color.ts";
import { decodePng } from "../src/doc/png.ts";

const dir = mkdtempSync(join(tmpdir(), "ls-mcp-test-"));
let client: Client;

before(async () => {
  client = new Client({ name: "test", version: "1" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [process.env.LS_MCP_ENTRY ?? "src/index.ts"],
      env: {
        ...(process.env as Record<string, string>),
        LIBRESPRITE_MODE: "offline",
        LIBRESPRITE_MCP_PORT: "17787",
        LIBRESPRITE_MCP_HOME: join(dir, "home"),
        LIBRESPRITE_MCP_WORKDIR: join(dir, "work"),
        LIBRESPRITE_MCP_NO_AUTO_INSTALL: "1",
      },
      stderr: "ignore",
    }),
  );
});

after(async () => {
  await client.close();
  rmSync(dir, { recursive: true, force: true });
});

async function call(name: string, args: Record<string, unknown> = {}) {
  const r = (await client.callTool({ name, arguments: args })) as {
    isError?: boolean;
    content: Array<{ type: string; text?: string; data?: string }>;
  };
  if (r.isError) throw new Error(`${name}: ${r.content[0]?.text}`);
  const text = r.content.find((c) => c.type === "text")?.text;
  return { json: text ? JSON.parse(text) : null, content: r.content };
}

test("lists and reads both pixel-art skills over MCP", async () => {
  const { resources } = await client.listResources();
  for (const name of ["libresprite-animation", "libresprite-pixel-studio"]) {
    const uri = `libresprite://skills/${name}`;
    const resource = resources.find((r) => r.uri === uri);
    assert.equal(resource?.name, name);
    assert.equal(resource?.mimeType, "text/markdown");
    const { contents } = await client.readResource({ uri });
    assert.equal(contents.length, 1);
    const content = contents[0];
    assert.ok(content && "text" in content);
    assert.equal(content.uri, uri);
    assert.equal(content.text, readFileSync(new URL(`../skills/${name}/SKILL.md`, import.meta.url), "utf8"));
  }
});

test("offline drawing session produces .ase, png and gif files", async () => {
  const ase = join(dir, "cat.ase");
  const status = await call("get_status");
  assert.equal(status.json.mode, "offline");

  await call("create_canvas", { width: 16, height: 16, path: ase });
  assert.ok(existsSync(ase));
  await call("add_layer", { name: "Body" });
  const filled = await call("draw_ellipse", { x: 4, y: 4, width: 8, height: 8, color: "#f4b41b", filled: true });
  assert.ok(filled.json.changedPixels > 30);
  await call("outline", { color: "#1a1c2c" });
  await call("draw_rows", { x: 6, y: 7, rows: ["k..k"], legend: { k: "#1a1c2c" } });

  const rows = await call("read_rows", { region: { x: 6, y: 7, width: 4, height: 1 }, layer: "Body" });
  assert.equal(rows.json.rows[0][0], rows.json.rows[0][3]);
  assert.equal(rows.json.legend[rows.json.rows[0][0]], "#1a1c2c");

  await call("add_frame", {});
  await call("move_pixels", { dx: 0, dy: -1, layer: "Body" });
  await call("set_frame_duration", { ms: 150 });

  const doc = readAse(readFileSync(ase));
  assert.equal(doc.frameCount, 2);
  assert.deepEqual(doc.frames, [150, 150]);
  assert.deepEqual(
    doc.layers.map((l) => l.name),
    ["Layer 1", "Body"],
  );
  assert.equal(toHex(doc.layerRaster(1, 0).get(6, 7)), "#1a1c2c");
  assert.equal(toHex(doc.layerRaster(1, 1).get(6, 6)), "#1a1c2c");

  const view = await call("view_sprite", { allFrames: true });
  assert.equal(view.content[0]?.type, "image");

  const png = join(dir, "out", "cat.png");
  await call("export_png", { path: png, scale: 4 });
  const img = decodePng(readFileSync(png));
  assert.equal(img.width, 64);

  const gif = join(dir, "cat.gif");
  await call("export_gif", { path: gif, scale: 2 });
  assert.equal(readFileSync(gif).subarray(0, 6).toString("latin1"), "GIF89a");

  const sheet = join(dir, "sheet.png");
  await call("export_spritesheet", { path: sheet });
  assert.equal(decodePng(readFileSync(sheet)).width, 32);
});

test("undo and redo restore pixels", async () => {
  await call("create_canvas", { width: 8, height: 8 });
  await call("draw_pixels", { pixels: [{ x: 1, y: 1, color: "#ff0000" }] });
  await call("fill_area", { x: 0, y: 0, color: "#0000ff" });
  let stats = await call("get_color_stats");
  assert.equal(stats.json.uniqueColors, 2);
  await call("undo");
  stats = await call("get_color_stats");
  assert.equal(stats.json.uniqueColors, 1);
  await call("undo", { redo: true });
  stats = await call("get_color_stats");
  assert.equal(stats.json.uniqueColors, 2);
});

test("helpful errors for bad layer names and frames", async () => {
  await call("create_canvas", { width: 8, height: 8 });
  await assert.rejects(call("draw_pixels", { pixels: [{ x: 0, y: 0, color: "#fff" }], layer: "Nope" }), /No layer named/);
  await assert.rejects(call("draw_pixels", { pixels: [{ x: 0, y: 0, color: "#fff" }], frame: 3 }), /does not exist/);
});
