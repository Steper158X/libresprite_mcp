import assert from "node:assert/strict";
import { test } from "node:test";
import { OfflineBackend } from "../src/backend.ts";
import { Bridge } from "../src/bridge.ts";
import { Router } from "../src/context.ts";
import { readAse, writeAse } from "../src/doc/ase.ts";
import { getA, rgba } from "../src/doc/color.ts";
import { SpriteDoc } from "../src/doc/document.ts";
import { encodeGif, gifDelayMs } from "../src/doc/gif.ts";
import { decodePng, encodePng } from "../src/doc/png.ts";
import { linePoints, paint, Raster, stamp } from "../src/doc/raster.ts";
import { LiveBackend } from "../src/live.ts";

test("a translucent path blends only once at joints and retraced pixels", () => {
  const path = [...linePoints(0, 0, 2, 0), ...linePoints(2, 0, 2, 2), ...linePoints(2, 2, 2, 0)];
  for (const size of [1, 2, 3]) {
    const image = new Raster(5, 5);
    paint(image, stamp(path, size), rgba(255, 0, 0, 128), true);
    assert.equal(getA(image.get(2, 0)), 128);
    for (const pixel of image.px) assert.ok(getA(pixel) === 0 || getA(pixel) === 128);
  }
});

test("failed live undo and redo can be retried after reconnection", async () => {
  const bridge = new Bridge(0, "test");
  const live = new LiveBackend(bridge);
  const router = new Router(bridge, live, new OfflineBackend(), "live");
  const before = new Raster(1, 1);
  const after = before.clone();
  after.set(0, 0, rgba(20, 30, 40));
  let current = after;
  live.readLayer = async () => current;
  live.writeLayer = async (_, __, ___, image) => { current = image; };
  router.record({ kind: "live", label: "path", layer: 0, frame: 0, before, after });
  for (const redo of [false, true]) {
    router.backend = async () => { throw new Error("disconnected"); };
    await assert.rejects(router.undo(redo), /disconnected/);
    router.backend = async () => ({ backend: live, note: null });
    assert.equal((await router.undo(redo))?.label, "path");
    assert.deepEqual(current.data, (redo ? after : before).data);
  }
});

test("live preview, ASE and PNG agree on combined layer and cel opacity", async () => {
  const doc = SpriteDoc.blank(2, 1, rgba(50, 100, 150));
  doc.layers[0]!.opacity = 100;
  doc.layers[0]!.cels.get(0)!.opacity = 128;
  const live = new LiveBackend(new Bridge(0, "test"));
  live.snapshot = async () => readAse(writeAse(doc));
  const preview = await live.composite(0);
  assert.equal(getA(preview.get(0, 0)), 50);
  assert.deepEqual(preview.data, doc.composite(0).data);
  assert.deepEqual(decodePng(encodePng(preview)).data, preview.data);
});

test("GIF end code fits when the last pixel raises LZW width from 4 to 5 bits", () => {
  const image = new Raster(16, 1);
  const indices = [0, 1, 2, 3, 0, 2, 3, 0, 1, 2, 0, 1, 2, 3, 0, 2];
  image.px.set(indices.map((i) => rgba(i * 60, 0, 0)));
  const gif = encodeGif([image], [100]);
  // Header, four palette entries, graphics control extension and image descriptor.
  const offset = 13 + 4 * 3 + 8 + 10;
  assert.equal(gif[offset], 2);
  // The end code (5) starts at bit 44 and needs bit 48 in a seventh byte.
  assert.equal(gif[offset + 1], 7);
  assert.equal((gif.readUInt16LE(offset + 2 + 5) >> 4) & 31, 5);
});

test("reported GIF durations match encoded graphics control delays", () => {
  const image = new Raster(1, 1);
  for (const [ms, expected] of [[10, 20], [35, 40], [100, 100]]) {
    const bytes = encodeGif([image], [ms]);
    const offset = bytes.indexOf(Buffer.from([0x21, 0xf9, 4]));
    assert.ok(offset >= 0);
    assert.equal(gifDelayMs(ms), expected);
    assert.equal(bytes.readUInt16LE(offset + 4) * 10, expected);
  }
});
