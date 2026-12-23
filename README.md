**English** | [ภาษาไทย](https://github.com/Steper158X/libresprite_mcp/blob/main/docs/README.th.md)

# LibreSprite MCP

An [MCP](https://modelcontextprotocol.io) server that lets an AI assistant (Claude Code, Claude Desktop, Cursor, or any MCP client) draw and animate pixel art in **[LibreSprite](https://libresprite.github.io/)**.

## Let your AI assistant install it

Paste this into Claude Code, Cursor, Codex or any assistant that can run commands. It follows [AI_INSTALL.md](https://github.com/Steper158X/libresprite_mcp/blob/main/AI_INSTALL.md): checks Node.js, runs setup, handles clients that `setup` does not know, and tells you what to restart.

```text
Install LibreSprite MCP for me by following
https://raw.githubusercontent.com/Steper158X/libresprite_mcp/main/AI_INSTALL.md
```

Prefer to run the command yourself? See [Install](#install).

## Agent Skills

| Skill | Use it for |
| --- | --- |
| [LibreSprite Animation](https://github.com/Steper158X/libresprite_mcp/blob/main/skills/libresprite-animation/SKILL.md) | Key poses, timing, looping GIFs, and sprite sheets. |
| [LibreSprite Pixel Studio](https://github.com/Steper158X/libresprite_mcp/blob/main/skills/libresprite-pixel-studio/SKILL.md) | Art direction, layers, palette, lighting, and editable scenes, sprites, or UI. |

Install LibreSprite MCP first. Then give your assistant the relevant `SKILL.md`, or ask it to load the matching `libresprite://skills/` resource if your client supports MCP resources.

| Mode | When | What happens |
| --- | --- | --- |
| **Live** | LibreSprite is open | Every stroke appears on LibreSprite's canvas as the AI draws. You can watch, zoom and draw alongside it. |
| **Offline** | LibreSprite is closed | The same tools draw into a sprite held by the server, written to an `.ase` file after every change. Export to PNG, GIF or a sprite sheet, or open it in LibreSprite later. |
| **Auto** (default) | always | Live while LibreSprite is connected, offline otherwise. |

Both modes come with a **browser preview** at `http://127.0.0.1:7787/` that refreshes after every drawing call, so you can follow the work even without LibreSprite.

Tested with **LibreSprite 1.3 on Windows**. The server itself runs anywhere Node.js runs; on macOS and Linux only the LibreSprite scripts folder location differs (see [Platform notes](#platform-notes)).


## Examples

Both animations were drawn entirely with this server's tools: [`scripts/make-demos.ts`](https://github.com/Steper158X/libresprite_mcp/blob/main/scripts/make-demos.ts) makes 198 MCP tool calls, the same calls an AI client makes. Run it with `npm run demos` (offline) or `LIBRESPRITE_MODE=live npm run demos` to watch it being drawn in LibreSprite; both modes produce identical pixels.

| Campfire night (64×64, 7 layers, 6 frames) | Bouncing slime (32×32, 3 layers, 8 frames) |
| :---: | :---: |
| ![Animated campfire under a starry sky, drawn with LibreSprite MCP](https://raw.githubusercontent.com/Steper158X/libresprite_mcp/main/docs/demo-campfire.gif) | ![Bouncing green slime with squash and stretch, drawn with LibreSprite MCP](https://raw.githubusercontent.com/Steper158X/libresprite_mcp/main/docs/demo-slime.gif) |
| Flickering fire, rising sparks, twinkling stars, pulsing glow | Squash and stretch, shrinking shadow, blink on landing |

The campfire, built layer by layer:

| 1. Sky, moon, stars | 2. Hills and pines | 3. Ground, logs, embers | 4. Glow and fire |
| :---: | :---: | :---: | :---: |
| ![Step 1](https://raw.githubusercontent.com/Steper158X/libresprite_mcp/main/docs/steps/campfire-1-sky.png) | ![Step 2](https://raw.githubusercontent.com/Steper158X/libresprite_mcp/main/docs/steps/campfire-2-hills.png) | ![Step 3](https://raw.githubusercontent.com/Steper158X/libresprite_mcp/main/docs/steps/campfire-3-ground.png) | ![Step 4](https://raw.githubusercontent.com/Steper158X/libresprite_mcp/main/docs/steps/campfire-4-fire.png) |

The slime's frames as a sprite sheet (`export_spritesheet`):

![Slime sprite sheet](https://raw.githubusercontent.com/Steper158X/libresprite_mcp/main/docs/demo-slime-sheet.png)

The source sprites are in [`docs/demo-campfire.ase`](https://github.com/Steper158X/libresprite_mcp/blob/main/docs/demo-campfire.ase) and [`docs/demo-slime.ase`](https://github.com/Steper158X/libresprite_mcp/blob/main/docs/demo-slime.ase); open them in LibreSprite to see the layers.

---

## Contents

- [Let your AI assistant install it](#let-your-ai-assistant-install-it)
- [Agent Skills](#agent-skills)
- [Examples](#examples)
- [Requirements](#requirements)
- [Install](#install)
- [Connect your MCP client](#connect-your-mcp-client)
- [Start drawing](#start-drawing)
- [Tool reference](#tool-reference)
- [How it works](#how-it-works)
- [Limitations](#limitations-libresprite-13)
- [Configuration](#configuration)
- [Troubleshooting](#troubleshooting)
- [Uninstall](#uninstall)
- [Development](#development)

---

## Requirements

| Item | Notes |
| --- | --- |
| Node.js **22.18 or newer** | Runs TypeScript and the bundled server. Check with `node --version`. |
| LibreSprite **1.3** | Only needed for live mode. Its JavaScript scripting (`storage.fetch`, `setTimeout`) is what the bridge uses. |
| An MCP client | Claude Code, Claude Desktop, Cursor, … |

## Install

One command. It needs only Node.js; nothing is cloned or built by hand:

```bash
npx -y libresprite-mcp@latest setup
```

Without npm's registry, the same works straight from GitHub: `npx -y github:Steper158X/libresprite_mcp setup`.

`setup` does three things and prints what it did:

1. Writes the **bridge script** into LibreSprite's scripts folder
   (Windows: `%APPDATA%\LibreSprite\scripts\libresprite-mcp-bridge.js`). The script contains this server's port and a private token.
2. Keeps a copy of the server in `~/.libresprite-mcp/app/`, because npx's cache can be cleaned at any time.
3. **Registers the server with every MCP client it finds**: Claude Code (`claude mcp add --scope user`), Claude Desktop and Cursor. Existing entries in those configs are kept, and a `.bak` copy is saved before the first change.

```text
MCP clients:
  ✔ claude-code     registered: user scope (all projects)
  ✔ claude-desktop  registered: C:\Users\you\AppData\Roaming\Claude\claude_desktop_config.json
  · cursor          not-found: not installed
```

Then:

1. **Restart your MCP client** so it loads the server.
2. **Close and reopen LibreSprite once.** The first line of the script is `/// listen Paint`, which makes LibreSprite load it by itself as soon as the window paints. From then on the bridge starts with LibreSprite; there is nothing to click. You can also start or restart it from **Scripts → libresprite-mcp-bridge**.

To update, run the same command again. To remove everything, see [Uninstall](#uninstall).

### `setup` options

| Option | Effect |
| --- | --- |
| `--client claude-code,cursor` | Register only with these clients (`claude-code`, `claude-desktop`, `cursor`, `all`). Default `all`. |
| `--no-register` | Only install the bridge script, then print the config to paste yourself. |
| `--dir <folder>` | LibreSprite's user folder, if it is not in the default place. |

### From a clone (for development)

```bash
git clone https://github.com/Steper158X/libresprite_mcp.git
cd libresprite_mcp
npm install            # also bundles the server into dist/index.js
node dist/index.js setup
```

A clone is registered in place (`node <clone>/dist/index.js`), so a rebuild takes effect after restarting the client.

## Connect your MCP client

`setup` does this for Claude Code, Claude Desktop and Cursor. For any other client, run `setup --no-register` and paste what it prints. It looks like this:

**Claude Code**

```bash
claude mcp add --scope user libresprite -- node /absolute/path/to/dist/index.js
```

**JSON-configured clients**

```json
{
  "mcpServers": {
    "libresprite": {
      "command": "node",
      "args": ["/absolute/path/to/dist/index.js"]
    }
  }
}
```

Optional environment variables (see [Configuration](#configuration)) go in an `"env": { ... }` block next to `args`.

Restart the client after editing its config. The client starts the server; you never run it by hand.

## Start drawing

Ask in chat, for example:

> Create a 32x32 canvas and draw a smiling orange cat. Put the background, body and face on separate layers.

> Make it a 4-frame blinking animation at 120 ms per frame and export `cat.gif` scaled 8x.

> Open `C:/art/hero.ase`, add a dark outline around the "Body" layer and save it.

A good first call is `get_status`, which reports the active mode, whether LibreSprite is connected, the open sprite and the preview URL.

### Conventions

- **Coordinates** are 0-based pixels from the top-left corner.
- **Frames** are numbered from **1**.
- **Layers** are referred to by **name** and listed bottom to top. Most drawing tools take optional `layer` and `frame`; without them they use the active layer and frame.
- **Colors** are `#RRGGBB`, `#RRGGBBAA`, `#RGB` or `"transparent"` (which erases).
- Pixels are **replaced** by default. Pass `blend: true` to composite semi-transparent colors over what is there.

## Tool reference

### Sprite and files

| Tool | Parameters | What it does |
| --- | --- | --- |
| `get_status` | – | Active mode (`live`/`offline`), LibreSprite connection, open sprite summary, preview URL. |
| `create_canvas` | `width`, `height`, `background?`, `path?` | New RGB sprite (1–4096 px). Live: opens as a new tab. Offline: kept in memory and written to `path` (default: a temp `.ase`). |
| `open_sprite` | `path` | Open `.ase`, `.aseprite` or `.png`. Indexed sprites are converted to RGB. |
| `get_sprite_info` | – | Size, file, layers (name, visibility, group), frame count, frame durations, active layer and frame. |
| `save_sprite` | `path?` | `.ase`/`.aseprite` keeps layers and frames; `.png` saves the active frame flattened. Without `path`, saves to the sprite's file. |
| `open_in_libresprite` | `path?` | Move the offline sprite into a LibreSprite that has just connected. |
| `undo` | `redo?` | Undo (or redo) the last pixel change made by these tools. 50 steps. |

### Drawing

| Tool | Parameters | What it does |
| --- | --- | --- |
| `draw_pixels` | `pixels[{x,y,color}]`, `blend?` | Individual pixels (up to 100,000 per call). |
| `draw_rows` | `x`, `y`, `rows[]`, `legend{char: color}`, `skip?` | Pixel art as text: one character per pixel, mapped through the legend. `.` and space leave pixels untouched. Best for faces, hands and small details. |
| `draw_line` | `x1`, `y1`, `x2`, `y2`, `color`, `size?`, `blend?` | Pixel-perfect Bresenham line; `size` > 1 uses a square brush. |
| `draw_path` | `points[[x,y]…]`, `color`, `size?`, `blend?` | Open polyline through the points. |
| `draw_rectangle` | `x`, `y`, `width`, `height`, `color`, `filled?`, `blend?` | Outline or filled rectangle. |
| `draw_ellipse` | `x`, `y`, `width`, `height`, `color`, `filled?`, `blend?` | Ellipse/circle inscribed in the box, symmetric pixel steps. |
| `draw_polygon` | `points[[x,y]…]`, `color`, `filled?`, `blend?` | Closed polygon. |
| `fill_area` | `x`, `y`, `color`, `tolerance?`, `contiguous?` | Paint bucket. `contiguous: false` replaces the color across the whole layer. |
| `erase_region` | `x?`, `y?`, `width?`, `height?` | Clear a rectangle, or the whole layer if no rectangle is given. |
| `replace_color` | `from`, `to`, `tolerance?` | Swap one color for another on the layer. |
| `outline` | `color`, `diagonal?`, `region?` | 1 px outline around everything drawn on the layer, on the outside. |
| `flip` | `direction` (`horizontal`/`vertical`), `region?` | Mirror the layer or a region. |
| `move_pixels` | `dx`, `dy`, `region?`, `wrap?` | Shift pixels; vacated area becomes transparent, or wraps around. |

All drawing tools also accept `layer?` and `frame?`.

### Layers and frames

| Tool | Parameters | What it does |
| --- | --- | --- |
| `add_layer` | `name`, `above?` | New empty layer on top, or right above another layer. Becomes active. |
| `delete_layer` | `layer` | Remove a layer in every frame. |
| `set_layer` | `layer`, `name?`, `visible?`, `opacity?` (0–255) | Rename, show/hide, change opacity. |
| `select` | `layer?`, `frame?` | Set the active layer/frame. |
| `add_frame` | `after?`, `copy?` (default `true`) | Insert a frame; a copy of the previous one, or empty. |
| `delete_frame` | `frame` | Remove a frame. |
| `set_frame_duration` | `ms`, `frames?` | Frame duration in milliseconds (all frames by default). |
| `copy_frame_pixels` | `from`, `to`, `layer?` | Copy pixels between frames (one layer or all), replacing the target. |

### Inspecting

| Tool | Parameters | What it does |
| --- | --- | --- |
| `view_sprite` | `frame?`, `layer?`, `region?`, `allFrames?`, `maxSize?` | Returns a scaled-up PNG the AI can look at. `allFrames: true` shows every frame side by side; `region` zooms into a detail. |
| `read_rows` | `region?`, `layer?`, `frame?` | Pixels as text rows plus a color legend (the format `draw_rows` takes). Max 128×128. |
| `get_color_stats` | `layer?`, `frame?`, `region?` | Unique colors with pixel counts, transparent count, bounding box. |
| `get_palette` / `set_palette` | `colors[]` | Read or replace the sprite palette (shown in LibreSprite's palette panel). |
| `generate_color_ramp` | `base`, `steps?`, `hueShift?` | Hue-shifted shading ramp (darker → bluer, lighter → yellower). |

### Exporting

| Tool | Parameters | What it does |
| --- | --- | --- |
| `export_png` | `path`, `frame?`, `scale?`, `background?` | One frame, optionally scaled up (nearest neighbour) and flattened onto a color. |
| `export_gif` | `path`, `scale?`, `fromFrame?`, `toFrame?`, `background?` | Animated GIF using each frame's duration; loops forever. |
| `export_spritesheet` | `path`, `columns?`, `scale?` | All frames in one PNG, in a row or a grid. |

### Optional

| Tool | Enabled by | What it does |
| --- | --- | --- |
| `run_script` | `LIBRESPRITE_MCP_ALLOW_SCRIPT=1` | Runs arbitrary JavaScript inside LibreSprite (live only). Off by default because it can do anything the app can. |

## How it works

```
 AI client ──stdio──▶ libresprite-mcp (Node.js)
                        │
                        ├─ live ──HTTP long-poll──▶ bridge script inside LibreSprite
                        │                           (writes into the open sprite's cels)
                        ├─ offline ──▶ in-memory sprite ──▶ .ase file
                        └─ http://127.0.0.1:7787/ ──▶ browser preview (server-sent events)
```

**The bridge.** LibreSprite 1.3 scripts cannot open sockets, so a WebSocket bridge (like the one in Aseprite MCP) is not possible. They can make HTTP requests with `storage.fetch`. The bridge script therefore long-polls `POST /bridge` on the server: each request carries the results of the commands it just ran, each response carries the next commands. When there is nothing to do the server holds the request for up to 1.5 s, so a new command reaches LibreSprite immediately. A round trip takes about 60 ms; a typical drawing call takes 150–300 ms.

**Drawing.** All geometry (lines, ellipses, polygons, flood fill, outline, flip…) is computed in Node. For each call the server reads the target layer, applies the change to a copy, and sends only the pixels that changed (or the whole image when most of it changed). Live and offline modes therefore produce identical pixels, and every change can be undone.

**Things scripts cannot do.** LibreSprite 1.3's script API cannot create a sprite, set frame durations, set layer opacity, or create a cel on an empty layer. For those the server writes an `.ase` file and opens it in the app (for a new canvas), or copies the open sprite out as `.ase`, edits it, and reopens it.

**File formats.** The `.ase` reader/writer, PNG encoder/decoder and GIF encoder are built in; the bundled server has no runtime dependencies.

**Security.** The server listens on `127.0.0.1` only and rejects other `Host` headers. The bridge endpoint requires a random token stored in `~/.libresprite-mcp/config.json` and written into the installed script.

## Limitations (LibreSprite 1.3)

- **LibreSprite's Ctrl+Z does not undo the AI's drawing.** Scripts write into images directly, outside the app's undo history. Use the `undo` tool (50 steps, with redo). It only reverts the pixels a change touched, so your own edits elsewhere survive.
- **Some operations reopen the document**: `set_frame_duration`, `set_layer` with `opacity`, and `add_layer` when no existing layer covers the whole canvas in every frame. The tab is replaced and LibreSprite's own undo history for it is reset.
- **Unsaved live canvases live in a temp folder.** A canvas made with `create_canvas` without `path` (or a reopened document) points at a temp file. Use `save_sprite` with the path you want.
- **One server per port.** If two MCP clients start the server, the second one cannot bind port 7787 and works offline only.
- **Indexed and grayscale sprites are converted to RGB** when opened in live mode.
- **Layer order.** In live mode a new layer is placed right above the layer it is copied from; layers cannot be reordered by script.
- Group layers are kept when reading `.ase` files but cannot be drawn on.

## Configuration

Set these in the MCP client's `env` block.

| Variable | Default | Meaning |
| --- | --- | --- |
| `LIBRESPRITE_MODE` | `auto` | `auto`, `live` (fail if LibreSprite is not connected) or `offline` (never use LibreSprite). |
| `LIBRESPRITE_MCP_PORT` | `7787` | Port for the bridge and preview. The default can also be changed in `~/.libresprite-mcp/config.json`. |
| `LIBRESPRITE_MCP_WORKDIR` | `<temp>/libresprite-mcp` | Temp files for live mode and unnamed offline sprites. |
| `LIBRESPRITE_MCP_HOME` | `~/.libresprite-mcp` | Where `config.json` (port and token) is kept. |
| `LIBRESPRITE_USER_DIR` | auto | LibreSprite's user folder, if it is not detected. |
| `LIBRESPRITE_MCP_ALLOW_SCRIPT` | off | `1` enables the `run_script` tool. |
| `LIBRESPRITE_MCP_NO_AUTO_INSTALL` | off | `1` stops the server from refreshing the bridge script when it starts. |

Every time the server starts it rewrites the installed bridge script if its port or token differ, as long as the LibreSprite user folder exists. LibreSprite loads the new version the next time it starts.

### Platform notes

| OS | LibreSprite user folder (scripts go in `scripts/`) |
| --- | --- |
| Windows | `%APPDATA%\LibreSprite` |
| macOS | `~/Library/Application Support/LibreSprite` |
| Linux | `~/.config/libresprite` (also checks `~/.config/LibreSprite`, `~/.libresprite`) |

Only Windows has been tested. If your folder is elsewhere, use `install-script --dir <folder>` or set `LIBRESPRITE_USER_DIR`.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `get_status` says `offline` although LibreSprite is open | LibreSprite was started before the script was installed: restart it, or run **Scripts → libresprite-mcp-bridge**. Check the script exists in the scripts folder. |
| `Port 7787 is already in use` | Another MCP client is running the server. Close it, or give one of them a different `LIBRESPRITE_MCP_PORT` (then re-run `install-script` with that port in the environment). |
| `LibreSprite did not answer … (a dialog may be open)` | A modal dialog in LibreSprite blocks scripts. Close it and retry. |
| Bridge token rejected (LibreSprite console) | The config changed. Run `setup` again and restart LibreSprite. |
| Drawing does not show in LibreSprite's undo history | Expected; use the `undo` tool. |
| Nothing in the browser preview | The preview only updates after a drawing call while the page is open. Draw something, or check `get_status` for the URL. |

## Uninstall

```bash
npx -y libresprite-mcp@latest uninstall
```

This removes the server from Claude Code, Claude Desktop and Cursor, deletes the bridge script from LibreSprite's `scripts` folder and deletes `~/.libresprite-mcp/app/`. It keeps `~/.libresprite-mcp/config.json` (port and token) and `<temp>/libresprite-mcp/`; delete them by hand if you like.

## Development

```bash
npm install
npm run typecheck
npm test                       # unit tests + offline end-to-end through a real MCP client
npm run build                  # dist/index.js
node src/index.ts              # run from source (Node runs TypeScript directly)
node scripts/live-smoke.ts "C:/Program Files/LibreSprite/libresprite.exe"
```

`live-smoke.ts` starts the server on a private port, launches a separate LibreSprite with the bridge, drives about 30 tool calls (drawing, layers, frames, durations, undo, save, export) and checks the results.

### Project layout

```
libresprite-script/libresprite-mcp-bridge.js   script that runs inside LibreSprite
src/index.ts          CLI: serve / setup / uninstall / install-script
src/clients.ts        register with Claude Code, Claude Desktop, Cursor
src/server.ts         MCP server and instructions for the AI
src/bridge.ts         HTTP server: bridge long-poll, preview page, SSE
src/context.ts        mode routing, undo history, shared tool helpers
src/backend.ts        backend interface + offline backend
src/live.ts           live backend (LibreSprite through the bridge)
src/install.ts        config, token, script installation
src/doc/              sprite model, .ase / PNG / GIF codecs, raster algorithms
src/tools/            MCP tools (sprite, draw, layers, inspect)
tests/                node:test suites
docs/                 demo images (generated by scripts/make-demos.ts)
scripts/              build, live smoke test, demo images
```

## License

MIT
