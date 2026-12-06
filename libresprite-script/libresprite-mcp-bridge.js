/// listen Paint
// LibreSprite MCP bridge (installed by `libresprite-mcp install-script`).
//
// The "/// listen Paint" line above makes LibreSprite load this script on
// its own as soon as the window first paints, so the bridge starts with the
// app. You can also start (or restart) it from Scripts > libresprite-mcp-bridge.
//
// It long-polls the libresprite-mcp server over HTTP, runs the commands it
// receives against the active sprite and posts the results back.

var PORT = __PORT__;
var TOKEN = "__TOKEN__";
var BRIDGE_VERSION = "1";
var DOMAIN = "libresprite_mcp";
var URL = "http://127.0.0.1:" + PORT + "/bridge?token=" + TOKEN;

// LibreSprite may evaluate this file more than once (for example when a
// fetch event names the file with a different path spelling). A loop that is
// still running keeps going; a new evaluation only takes over a dead one.
var state = globalThis.__libresprite_mcp || (globalThis.__libresprite_mcp = { gen: 0, beat: 0 });
var takeOver = Date.now() - state.beat > 3000;
var myGen = takeOver ? ++state.gen : -1;

var HEX = [];
for (var i = 0; i < 256; i++) HEX.push((i < 16 ? "0" : "") + i.toString(16));

function alive() {
  return state.gen === myGen;
}

// ---------------------------------------------------------------- helpers

function sprite() {
  var s = app.activeSprite;
  if (!s) throw new Error("No sprite is open in LibreSprite");
  return s;
}

// Context flags can be stale right after a document opens; a no-op command
// refreshes them, after which the real command is retried once.
function run(name, params) {
  var c = app.command;
  var f = c[name];
  if (typeof f !== "function") throw new Error("Unknown LibreSprite command " + name);
  var r = params ? f.call(c, params) : f.call(c);
  if (!r) {
    c.Cancel({ type: "noop" });
    r = params ? f.call(c, params) : f.call(c);
  }
  if (!r) throw new Error("LibreSprite command " + name + " is not available right now");
}

function frameCount() {
  var cur = app.activeFrameNumber;
  run("GotoLastFrame");
  var n = app.activeFrameNumber + 1;
  if (cur !== n - 1) run("GotoFrame", { frame: String(cur + 1) });
  return n;
}

function selectFrame(f) {
  if (f === undefined || f === null) return;
  if (app.activeFrameNumber !== f) run("GotoFrame", { frame: String(f + 1) });
  if (app.activeFrameNumber !== f) throw new Error("Frame " + (f + 1) + " does not exist");
}

function selectLayer(index) {
  if (index === undefined || index === null) return;
  var s = sprite();
  if (index < 0 || index >= s.layerCount) throw new Error("Layer index " + index + " does not exist");
  var guard = s.layerCount * 2 + 2;
  while (app.activeLayerNumber !== index && guard-- > 0) {
    run(app.activeLayerNumber < index ? "GotoNextLayer" : "GotoPreviousLayer");
  }
  if (app.activeLayerNumber !== index) throw new Error("Could not select layer " + index);
}

function getLayer(index) {
  var s = sprite();
  var layer = s.layer(index);
  if (!layer) throw new Error("Layer index " + index + " does not exist");
  return layer;
}

function getCel(layerIndex, frame) {
  var layer = getLayer(layerIndex);
  if (!layer.isImage) throw new Error("Layer \"" + layer.name + "\" is not an image layer");
  return layer.cel(frame);
}

function ensureRgb() {
  var s = sprite();
  if (s.colorMode !== ColorMode.RGB) {
    run("ChangePixelFormat", { format: "rgb" });
    return true;
  }
  return false;
}

function toHex(bytes) {
  var parts = [];
  var row = "";
  for (var i = 0; i < bytes.length; i++) {
    row += HEX[bytes[i]];
    if ((i & 4095) === 4095) {
      parts.push(row);
      row = "";
    }
  }
  parts.push(row);
  return parts.join("");
}

function hexNibble(c) {
  return c <= 57 ? c - 48 : (c | 32) - 87;
}

function fromHex(str) {
  var out = new Uint8Array(str.length >> 1);
  for (var i = 0, j = 0; j < out.length; i += 2, j++) {
    out[j] = (hexNibble(str.charCodeAt(i)) << 4) | hexNibble(str.charCodeAt(i + 1));
  }
  return out;
}

function info() {
  var s = sprite();
  var layers = [];
  for (var i = 0; i < s.layerCount; i++) {
    var l = s.layer(i);
    layers.push({
      index: i,
      name: l.name,
      visible: l.isVisible,
      isImage: l.isImage,
      isBackground: l.isBackground,
      celCount: l.celCount
    });
  }
  return {
    width: s.width,
    height: s.height,
    colorMode: s.colorMode === ColorMode.RGB ? "rgb" : s.colorMode === ColorMode.INDEXED ? "indexed" : "grayscale",
    filename: s.filename,
    layers: layers,
    frameCount: frameCount(),
    activeLayer: app.activeLayerNumber,
    activeFrame: app.activeFrameNumber
  };
}

// Clear every cel of a layer, or every layer's cel in one frame.
function clearCels(layerIndex, frame) {
  var s = sprite();
  var n = frameCount();
  for (var li = 0; li < s.layerCount; li++) {
    if (layerIndex !== null && li !== layerIndex) continue;
    var l = s.layer(li);
    if (!l.isImage) continue;
    for (var f = 0; f < n; f++) {
      if (frame !== null && f !== frame) continue;
      var cel = l.cel(f);
      if (cel) cel.image.clear(0);
    }
  }
}

// ---------------------------------------------------------------- methods

var methods = {
  ping: function () {
    return { pong: true, version: app.version, hasSprite: !!app.activeSprite };
  },

  info: function () {
    return info();
  },

  open: function (p) {
    var doc = app.open(p.path);
    if (!doc && !app.activeSprite) throw new Error("Could not open " + p.path);
    var converted = ensureRgb();
    var result = info();
    result.converted = converted;
    return result;
  },

  close: function () {
    var doc = app.activeDocument;
    if (doc) doc.close();
    return { closed: !!doc, hasSprite: !!app.activeSprite };
  },

  saveCopy: function (p) {
    sprite().saveAs(p.path, true);
    return { path: p.path };
  },

  saveAs: function (p) {
    sprite().saveAs(p.path, false);
    return { path: p.path };
  },

  toRgb: function () {
    return { converted: ensureRgb() };
  },

  select: function (p) {
    selectLayer(p.layer);
    selectFrame(p.frame);
    return { activeLayer: app.activeLayerNumber, activeFrame: app.activeFrameNumber };
  },

  readLayer: function (p) {
    var cel = getCel(p.layer, p.frame);
    if (!cel) return { empty: true };
    var img = cel.image;
    if (img.format !== ColorMode.RGB) throw new Error("Sprite is not RGB");
    return { x: cel.x, y: cel.y, w: img.width, h: img.height, hex: toHex(img.getImageData()) };
  },

  // data = [x, y, color, x, y, color, ...] in sprite coordinates.
  writePixels: function (p) {
    var cel = getCel(p.layer, p.frame);
    if (!cel) throw new Error("NO_CEL");
    var img = cel.image;
    var ox = cel.x;
    var oy = cel.y;
    var w = img.width;
    var h = img.height;
    var d = p.data;
    var missed = 0;
    for (var i = 0; i < d.length; i += 3) {
      var x = d[i] - ox;
      var y = d[i + 1] - oy;
      if (x < 0 || y < 0 || x >= w || y >= h) {
        missed++;
        continue;
      }
      img.putPixel(x, y, d[i + 2]);
    }
    return { written: d.length / 3 - missed, missed: missed };
  },

  // Whole canvas-sized layer image as hex RGBA.
  writeImage: function (p) {
    var cel = getCel(p.layer, p.frame);
    if (!cel) throw new Error("NO_CEL");
    var img = cel.image;
    var bytes = fromHex(p.hex);
    if (cel.x === 0 && cel.y === 0 && img.width === p.w && img.height === p.h) {
      img.putImageData(bytes);
      return { mode: "image" };
    }
    var missed = 0;
    for (var y = 0; y < p.h; y++) {
      for (var x = 0; x < p.w; x++) {
        var ix = x - cel.x;
        var iy = y - cel.y;
        var o = (y * p.w + x) * 4;
        var c = (bytes[o] | (bytes[o + 1] << 8) | (bytes[o + 2] << 16) | (bytes[o + 3] << 24)) >>> 0;
        if (ix < 0 || iy < 0 || ix >= img.width || iy >= img.height) {
          if (bytes[o + 3]) missed++;
          continue;
        }
        img.putPixel(ix, iy, c);
      }
    }
    return { mode: "pixels", missed: missed };
  },

  // New empty layer above `above` (or the top). Built by duplicating a layer
  // that has a cel in every frame and clearing it, because a plain NewLayer
  // has no cels and scripts cannot create cels.
  newLayer: function (p) {
    var s = sprite();
    var n = frameCount();
    var source = -1;
    for (var i = s.layerCount - 1; i >= 0; i--) {
      var l = s.layer(i);
      if (!l.isImage || l.isBackground) continue;
      var full = true;
      for (var f = 0; f < n && full; f++) {
        var cel = l.cel(f);
        if (!cel || cel.x !== 0 || cel.y !== 0 || cel.image.width !== s.width || cel.image.height !== s.height) full = false;
      }
      if (full) {
        source = i;
        if (p.above === undefined || p.above === null || i <= p.above) break;
      }
    }
    if (source < 0) throw new Error("NEEDS_REBUILD");
    selectLayer(source);
    var before = s.layerCount;
    run("DuplicateLayer");
    if (s.layerCount !== before + 1) throw new Error("NEEDS_REBUILD");
    var index = app.activeLayerNumber;
    var layer = s.layer(index);
    layer.name = p.name;
    if (!layer.isVisible) layer.isVisible = true;
    clearCels(index, null);
    return { index: index };
  },

  deleteLayer: function (p) {
    var s = sprite();
    if (s.layerCount <= 1) throw new Error("Cannot delete the only layer");
    selectLayer(p.layer);
    run("RemoveLayer");
    return { layerCount: s.layerCount };
  },

  setLayer: function (p) {
    var layer = getLayer(p.layer);
    if (p.name !== undefined && p.name !== null) layer.name = p.name;
    if (p.visible !== undefined && p.visible !== null) layer.isVisible = !!p.visible;
    return { name: layer.name, visible: layer.isVisible };
  },

  // Insert a frame after `after` (0-based). copy=false leaves it empty.
  newFrame: function (p) {
    var n = frameCount();
    var after = p.after === undefined || p.after === null ? n - 1 : p.after;
    selectFrame(after);
    run("NewFrame", { content: "current" });
    var index = app.activeFrameNumber;
    if (!p.copy) clearCels(null, index);
    return { index: index, frameCount: n + 1 };
  },

  deleteFrame: function (p) {
    var n = frameCount();
    if (n <= 1) throw new Error("Cannot delete the only frame");
    selectFrame(p.frame);
    run("RemoveFrame");
    return { frameCount: n - 1 };
  },

  getPalette: function () {
    var pal = sprite().palette;
    var out = [];
    for (var i = 0; i < pal.length; i++) out.push(pal.get(i) >>> 0);
    return { colors: out };
  },

  setPalette: function (p) {
    var pal = sprite().palette;
    pal.length = p.colors.length;
    for (var i = 0; i < p.colors.length; i++) pal.set(i, p.colors[i]);
    return { size: p.colors.length };
  },

  exec: function (p) {
    var fn = new Function("app", "sprite", p.code);
    var r = fn(app, app.activeSprite);
    return r === undefined ? null : r;
  }
};

var MUTATING = { writePixels: 1, writeImage: 1, newLayer: 1, deleteLayer: 1, setLayer: 1, newFrame: 1, deleteFrame: 1, setPalette: 1, exec: 1, toRgb: 1 };

// ---------------------------------------------------------------- polling

var pendingResults = [];
var seq = 0;
var failures = 0;

function execute(cmds) {
  var redraw = false;
  for (var i = 0; i < cmds.length; i++) {
    var cmd = cmds[i];
    var handler = methods[cmd.method];
    try {
      if (!handler) throw new Error("Unknown bridge method " + cmd.method);
      var result = handler(cmd.params || {});
      pendingResults.push({ id: cmd.id, ok: true, result: result === undefined ? null : result });
    } catch (e) {
      pendingResults.push({ id: cmd.id, ok: false, error: String((e && e.message) || e) });
    }
    if (MUTATING[cmd.method]) redraw = true;
  }
  if (redraw) app.redraw();
}

function poll() {
  if (!alive()) return;
  state.beat = Date.now();
  var key = "poll" + (seq++ % 4);
  var body = JSON.stringify({
    hello: { app: "LibreSprite", version: app.version, bridge: BRIDGE_VERSION, platform: app.platform },
    results: pendingResults
  });
  var sending = pendingResults;
  pendingResults = [];
  storage.unload(key + "_status", DOMAIN);
  storage.fetch(URL, key, DOMAIN, "POST", body, "Content-Type", "application/json");
  wait(key, sending);
}

function wait(key, sending) {
  if (!alive()) return;
  state.beat = Date.now();
  var status = storage.get(key + "_status", DOMAIN);
  if (status === null || status === undefined) {
    setTimeout(function () { wait(key, sending); }, 4);
    return;
  }
  var text = storage.get(key, DOMAIN);
  storage.unload(key, DOMAIN);
  storage.unload(key + "_status", DOMAIN);
  if (status !== 200) {
    // Server not running (yet) or rejected us: keep the results, back off.
    pendingResults = sending.concat(pendingResults);
    failures++;
    if (status === 401 && failures === 1) console.log("[libresprite-mcp] Bridge token rejected. Re-run: libresprite-mcp install-script");
    setTimeout(poll, Math.min(3000, 250 * failures));
    return;
  }
  failures = 0;
  var msg;
  try {
    msg = JSON.parse(String(text));
  } catch (e) {
    msg = { cmds: [] };
  }
  if (msg.cmds && msg.cmds.length) execute(msg.cmds);
  setTimeout(poll, 0);
}

if (takeOver) poll();
