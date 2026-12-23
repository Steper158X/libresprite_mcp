// --live inspects the open document. --create-test permits a new tab if none is open.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { decodePng } from '../src/doc/png.ts';
import { readAse } from '../src/doc/ase.ts';

const live = process.argv.includes('--live');
const entry = resolve(process.argv.find((arg, i) => i >= 2 && !arg.startsWith('--')) ?? 'dist/index.js');
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const dir = mkdtempSync(join(tmpdir(), 'libresprite-check-'));
const client = new Client({ name: 'libresprite-check', version: pkg.version });
const transport = new StdioClientTransport({
  command: process.execPath, args: [entry], stderr: 'ignore',
  env: {
    LIBRESPRITE_MCP_NO_AUTO_INSTALL: '1', LIBRESPRITE_MCP_WORKDIR: dir,
    LIBRESPRITE_MODE: live ? 'live' : 'offline',
    ...(!live && { LIBRESPRITE_MCP_HOME: dir }),
  },
});
async function call(name, args = {}) {
  const result = await client.callTool({ name, arguments: args });
  const message = result.content.find(item => item.type === 'text')?.text;
  assert.ok(!result.isError, `${name}: ${message}`);
  return JSON.parse(message);
}
try {
  await client.connect(transport);
  assert.equal(client.getServerVersion()?.version, pkg.version);
  const { tools } = await client.listTools();
  assert.equal(new Set(tools.map(t => t.name)).size, tools.length);
  for (const name of ['libresprite-animation', 'libresprite-pixel-studio']) {
    const { contents } = await client.readResource({ uri: `libresprite://skills/${name}` });
    assert.ok(contents[0].text.trim().length > 0);
  }
  const status = await call('get_status');
  if (live) {
    assert.equal(status.mode, 'live');
    console.log(`Bridge: connected=${status.libresprite.connected}, hasSprite=${status.hasSprite}`);
    assert.ok(status.libresprite.connected, 'LibreSprite bridge disconnected during get_status');
    let created = false;
    if (!status.hasSprite) {
      // get_status also returns hasSprite=false on a failed ping. Confirm before opening a tab.
      const probe = await client.callTool({ name: 'get_sprite_info', arguments: {} });
      if (probe.isError) {
        const reason = probe.content.find(item => item.type === 'text')?.text ?? 'No details';
        assert.match(reason, /No sprite is open in LibreSprite/i, `Live inspection failed: ${reason}`);
        assert.ok(process.argv.includes('--create-test'), 'Open a sprite or pass --create-test');
        // The tab outlives this check. Keep its backing file outside the scratch directory.
        const path = join(mkdtempSync(join(tmpdir(), 'libresprite-live-')), 'preview-check.ase');
        const canvas = await call('create_canvas', { width: 16, height: 16, background: '#336699', path });
        assert.equal(canvas.mode, 'live');
        assert.equal(canvas.size, '16x16');
        created = true;
        console.log('Opened preview-check.ase in a new tab. It can be closed after the test.');
      }
    }
    const view = await client.callTool({ name: 'view_sprite', arguments: { maxSize: 128 } });
    const image = view.content.find(item => item.type === 'image');
    assert.ok(image, `Live preview unavailable: ${view.content.find(item => item.type === 'text')?.text}`);
    const preview = decodePng(Buffer.from(image.data, 'base64'));
    assert.ok(preview.width > 0 && preview.height > 0);
    if (created) {
      assert.equal(preview.width, 128);
      assert.equal(preview.height, 128);
      assert.deepEqual(Array.from(preview.data.subarray(0, 4)), [51, 102, 153, 255]);
    }
    console.log(`Live PNG verified: ${preview.width}x${preview.height}`);
  } else {
    assert.equal(status.mode, 'offline');
    const ase = join(dir, 'check.ase');
    await call('create_canvas', { width: 16, height: 16, path: ase });
    const ramp = await call('generate_color_ramp', { base: '#33669980', steps: 3 });
    assert.equal(ramp.darkToLight[1], '#33669980');
    await call('draw_path', { points: [[0, 0], [2, 0], [2, 2]], color: '#33669980', blend: true });
    const pixel = () => readAse(readFileSync(ase)).composite(0).get(2, 0);
    assert.equal(pixel() >>> 24, 128);
    await call('undo');
    assert.equal(pixel(), 0);
    await call('undo', { redo: true });
    assert.equal(pixel() >>> 24, 128);
    await call('add_frame', { copy: true });
    await call('set_frame_duration', { ms: 35 });
    const gif = join(dir, 'check.gif');
    const sheet = join(dir, 'check.png');
    assert.deepEqual((await call('export_gif', { path: gif })).durationsMs, [40, 40]);
    assert.equal(readFileSync(gif).subarray(0, 6).toString(), 'GIF89a');
    await call('export_spritesheet', { path: sheet });
    const png = decodePng(readFileSync(sheet));
    assert.equal(png.width, 32);
    assert.equal(png.get(18, 0) >>> 24, 128);

    const layer = 'Ink';
    const color = '#ff3300';
    const colors = [color, '#123456', '#00ff00'];
    await call('set_palette', { colors });
    assert.deepEqual((await call('get_palette')).colors, colors);
    await call('add_layer', { name: layer });
    await call('set_layer', { layer, visible: true, opacity: 255 });
    await call('select', { layer, frame: 1 });
    await call('draw_pixels', { pixels: [{ x: 0, y: 0, color }] });
    await call('draw_rows', { x: 1, y: 0, rows: ['x.x'], legend: { x: color } });
    const read = () => call('read_rows', { layer, region: { x: 0, y: 0, width: 4, height: 1 } });
    const row = await read();
    assert.equal(row.rows[0], 'aa.a');
    assert.equal(row.legend.a, color);
    await call('draw_line', { x1: 1, y1: 1, x2: 6, y2: 1, color });
    await call('draw_rectangle', { x: 2, y: 2, width: 6, height: 6, color });
    await call('fill_area', { x: 4, y: 4, color: colors[1] });
    await call('draw_ellipse', { x: 8, y: 8, width: 6, height: 6, color });
    await call('draw_polygon', { points: [[2, 9], [5, 14], [7, 9]], color, filled: true });
    await call('replace_color', { from: color, to: colors[2] });
    assert.equal((await read()).legend.a, colors[2]);
    await call('outline', { color });
    await call('flip', { direction: 'horizontal' });
    await call('move_pixels', { dx: 1, dy: 1, wrap: true });
    await call('erase_region', { x: 0, y: 0, width: 4, height: 1 });
    assert.equal((await read()).rows[0], '....');
    assert.ok((await call('get_color_stats', { layer })).transparentPixels >= 4);
    await call('copy_frame_pixels', { from: 1, to: 2, layer });
    const view = await client.callTool({ name: 'view_sprite', arguments: { allFrames: true, maxSize: 64 } });
    assert.ok(view.content.some(item => item.type === 'image' && item.mimeType === 'image/png'));
    const target = join(dir, 'roundtrip.ase');
    await call('save_sprite', { path: target });
    await call('open_sprite', { path: target });
    const info = await call('get_sprite_info');
    assert.equal(info.layers.length, 2);
    assert.deepEqual(info.frameDurationsMs, [35, 35]);
    const doc = readAse(readFileSync(target));
    assert.deepEqual(doc.layerRaster(1, 0).data, doc.layerRaster(1, 1).data);
    const pngPath = join(dir, 'frame.png');
    await call('export_png', { path: pngPath, frame: 1 });
    assert.deepEqual(decodePng(readFileSync(pngPath)).data, doc.composite(0).data);
    await call('delete_layer', { layer });
    await call('delete_frame', { frame: 2 });
    assert.equal((await call('get_sprite_info')).layers.length, 1);
    assert.equal((await call('get_status')).libresprite.connected, false);
    const disconnected = await client.callTool({ name: 'open_in_libresprite', arguments: {} });
    assert.equal(disconnected.isError, true);
    assert.match(disconnected.content[0].text, /not connected/);
  }
  console.log(`PASS: ${status.mode}, ${tools.length} tools registered, ${entry}`);
} finally {
  try { await client.close(); } finally { rmSync(dir, { recursive: true, force: true }); }
}
