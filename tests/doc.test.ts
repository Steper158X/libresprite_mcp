import assert from "node:assert/strict";
import { test } from "node:test";
import { readAse, writeAse } from "../src/doc/ase.ts";
import { blendOver, colorRamp, parseColor, rgba, toHex } from "../src/doc/color.ts";
import { SpriteDoc } from "../src/doc/document.ts";
import { encodeGif } from "../src/doc/gif.ts";
import { decodePng, encodePng } from "../src/doc/png.ts";
import {
  ellipsePoints,
  floodFillPoints,
  linePoints,
  outlinePoints,
  paint,
  polygonPoints,
  Raster,
} from "../src/doc/raster.ts";

test("colors parse and print", () => {
  assert.equal(toHex(parseColor("#ff8000")), "#ff8000");
  assert.equal(toHex(parseColor("#f80")), "#ff8800");
  assert.equal(toHex(parseColor("#11223344")), "#11223344");
  assert.equal(parseColor("transparent"), 0);
  assert.throws(() => parseColor("red"));
  // LibreSprite packing: r | g<<8 | b<<16 | a<<24
  assert.equal(parseColor("#ff0000"), 0xff0000ff);
});

test("blendOver mixes half-transparent colors", () => {
  const out = blendOver(rgba(0, 0, 255), rgba(255, 0, 0, 128));
  assert.equal(toHex(out), "#80007f");
});

test("color ramp goes from dark to light", () => {
  const ramp = colorRamp(parseColor("#3f7fbf"), 4);
  assert.equal(ramp.length, 4);
  const lum = (c: number) => (c & 255) + ((c >>> 8) & 255) + ((c >>> 16) & 255);
  for (let i = 1; i < ramp.length; i++) assert.ok(lum(ramp[i]!) > lum(ramp[i - 1]!));
});

test("PNG round trip keeps every pixel", () => {
  const img = new Raster(5, 3);
  img.set(0, 0, parseColor("#ff0000"));
  img.set(4, 2, parseColor("#00ff0080"));
  const back = decodePng(encodePng(img));
  assert.deepEqual([...back.data], [...img.data]);
});

test("ASE round trip keeps layers, frames, durations, tags and palette", () => {
  const doc = SpriteDoc.blank(8, 6, parseColor("#202020"));
  doc.addLayer("Ink");
  doc.layers[1]!.cels.get(0)!.image.set(3, 2, parseColor("#ff0000"));
  doc.layers[1]!.opacity = 128;
  doc.layers[1]!.visible = false;
  doc.addFrame(1, 0, 250);
  doc.layers[1]!.cels.get(1)!.image.set(4, 2, parseColor("#00ff00"));
  doc.tags.push({ name: "walk", from: 0, to: 1, direction: 0, color: rgba(0, 0, 0) });

  const back = readAse(writeAse(doc));
  assert.equal(back.width, 8);
  assert.equal(back.height, 6);
  assert.deepEqual(back.frames, [100, 250]);
  assert.deepEqual(
    back.layers.map((l) => [l.name, l.visible, l.opacity]),
    [
      ["Background", true, 255],
      ["Ink", false, 128],
    ],
  );
  assert.equal(toHex(back.layerRaster(1, 0).get(3, 2)), "#ff0000");
  assert.equal(toHex(back.layerRaster(1, 1).get(4, 2)), "#00ff00");
  assert.equal(toHex(back.layerRaster(0, 1).get(0, 0)), "#202020");
  assert.equal(back.tags[0]?.name, "walk");
  assert.equal(back.palette.length, doc.palette.length);
});

test("frames insert and delete keep cels aligned", () => {
  const doc = SpriteDoc.blank(4, 4);
  doc.layers[0]!.cels.get(0)!.image.set(0, 0, parseColor("#ff0000"));
  doc.addFrame(1, 0);
  doc.addFrame(1); // empty frame between
  assert.equal(doc.frameCount, 3);
  assert.equal(doc.layerRaster(0, 1).isEmpty(), true);
  assert.equal(toHex(doc.layerRaster(0, 2).get(0, 0)), "#ff0000");
  doc.removeFrame(1);
  assert.equal(toHex(doc.layerRaster(0, 1).get(0, 0)), "#ff0000");
});

test("GIF encoder writes a valid header and trailer", () => {
  const a = new Raster(4, 4);
  a.fill(parseColor("#ff0000"));
  const b = new Raster(4, 4);
  b.set(1, 1, parseColor("#0000ff"));
  const gif = encodeGif([a, b], [100, 200]);
  assert.equal(gif.subarray(0, 6).toString("latin1"), "GIF89a");
  assert.equal(gif[gif.length - 1], 0x3b);
  assert.ok(gif.includes(Buffer.from("NETSCAPE2.0", "latin1")));
});

test("GIF encoder handles more than 256 colors", () => {
  const img = new Raster(32, 32);
  for (let i = 0; i < img.px.length; i++) img.px[i] = rgba(i & 255, (i >> 2) & 255, (i * 7) & 255);
  const gif = encodeGif([img], [100]);
  assert.equal(gif[gif.length - 1], 0x3b);
});

test("line, ellipse and polygon rasterise cleanly", () => {
  assert.deepEqual(linePoints(0, 0, 3, 0), [
    [0, 0],
    [1, 0],
    [2, 0],
    [3, 0],
  ]);
  assert.equal(linePoints(0, 0, 4, 4).length, 5);
  const circle = ellipsePoints(0, 0, 8, 8, false);
  const xs = circle.map((p) => p[0]);
  assert.equal(Math.min(...xs), 0);
  assert.equal(Math.max(...xs), 7);
  // symmetric
  const key = new Set(circle.map(([x, y]) => `${x},${y}`));
  for (const [x, y] of circle) assert.ok(key.has(`${7 - x},${y}`), `mirror of ${x},${y}`);
  const tri = polygonPoints(
    [
      [0, 0],
      [6, 0],
      [0, 6],
    ],
    true,
  );
  assert.ok(tri.some(([x, y]) => x === 1 && y === 1));
  assert.ok(!tri.some(([x, y]) => x === 5 && y === 5));
});

test("flood fill stays inside a closed outline", () => {
  const img = new Raster(10, 10);
  paint(img, ellipsePoints(1, 1, 8, 8, false), parseColor("#000000"));
  const inside = floodFillPoints(img, 5, 5);
  assert.ok(inside.length > 10);
  assert.ok(!inside.some(([x, y]) => x === 0 && y === 0));
  const outside = floodFillPoints(img, 0, 0);
  assert.ok(!outside.some(([x, y]) => x === 5 && y === 5));
});

test("outline wraps a shape with transparent neighbours only", () => {
  const img = new Raster(5, 5);
  img.set(2, 2, parseColor("#ff0000"));
  const pts = outlinePoints(img);
  assert.equal(pts.length, 4);
  assert.equal(outlinePoints(img, { diagonal: true }).length, 8);
});
