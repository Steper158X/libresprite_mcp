# Install libresprite-mcp (instructions for an AI assistant)

> **For people:** paste this into your AI assistant (Claude Code, Cursor, Codex, …):
>
> ```text
> Install LibreSprite MCP for me by following
> https://raw.githubusercontent.com/Steper158X/libresprite_mcp/main/AI_INSTALL.md
> ```
>
> ภาษาไทย: คัดลอกข้อความในกรอบด้านบนไปวางให้ AI ได้เลย AI จะติดตั้งให้ทีละขั้นและบอกเมื่อเสร็จ

---

You are installing **libresprite-mcp**, an MCP server that lets AI assistants draw pixel art in
[LibreSprite](https://libresprite.github.io/). It draws live in the open LibreSprite window, or into
`.ase` / `.png` / `.gif` files when LibreSprite is closed. Follow the steps in order. Run commands
yourself when you have a shell; otherwise give the user each command and ask for its output.
Speak to the user in the language they used with you.

## 1. Check Node.js

```bash
node --version
```

Need **v22.18.0 or newer**. If Node is missing or older, stop and tell the user to install the
current LTS from https://nodejs.org/ (on Windows: `winget install OpenJS.NodeJS.LTS`), then open a
new terminal and start again from this step. Do not try other workarounds.

## 2. Check LibreSprite (optional)

LibreSprite **1.3** is needed only for live drawing. Without it the server still works and saves files.

- Windows: `C:\Program Files\LibreSprite\libresprite.exe`, or ask the user.
- macOS: `/Applications/LibreSprite.app`.
- Linux: `which libresprite`, or a Flatpak / AppImage.

If it is not installed, tell the user it is optional and continue. Download page:
https://github.com/LibreSprite/LibreSprite/releases

## 3. Run setup

```bash
npx -y libresprite-mcp@latest setup
```

If npm answers `404 Not Found` or the registry cannot be reached, install straight from GitHub
instead (takes a minute longer because it builds), and use this form in the later steps too:

```bash
npx -y github:Steper158X/libresprite_mcp setup
```

This one command:

1. Writes the bridge script into LibreSprite's `scripts` folder.
2. Keeps a copy of the server in `~/.libresprite-mcp/app/`.
3. Registers the server with **Claude Code**, **Claude Desktop** and **Cursor** if they are
   installed. Other entries in their config files are kept, and a `.bak` backup is written first.

Read the `MCP clients:` lines it prints:

| Line | Meaning | What to do |
| --- | --- | --- |
| `✔ <client> registered` | Done for that client. | Nothing. |
| `· <client> not-found` | That client is not installed. | Nothing, unless the user uses it (see step 4). |
| `✘ <client> failed` | Could not edit that client's config. | Read the message; usually the config file is not valid JSON. Show the user, then use step 4 for that client. |

If LibreSprite keeps its settings somewhere unusual, add `--dir "<LibreSprite user folder>"`
(the folder that holds `libresprite.ini`).

## 4. Only if the user's client was not registered

If the user's MCP client is not one of the three above, or setup could not register it, run:

```bash
npx -y libresprite-mcp@latest setup --no-register
```

It prints a `node …/index.js` command and a JSON block with absolute paths for this machine. Add
that JSON as a server named `libresprite` to the client's MCP config, merging with what is
already there. Do not remove other servers. Typical files:

| Client | Config |
| --- | --- |
| VS Code (Copilot) | `.vscode/mcp.json` or user settings (key `servers` instead of `mcpServers`) |
| Windsurf | `~/.codeium/windsurf/mcp_config.json` |
| Codex CLI | `~/.codex/config.toml`: `[mcp_servers.libresprite]` with `command` and `args` |
| Others | the client's MCP docs; the JSON shape above works for most |

## 5. Tell the user to restart two things

1. **Their MCP client** (quit fully and reopen), so it loads the new server.
2. **LibreSprite**, once (only if it is installed). After that the bridge starts with LibreSprite
   automatically; there is nothing to click.

## 6. Verify

After the restart, the assistant in that client should have tools such as `get_status`,
`create_canvas` and `draw_rows`. Ask it to call `get_status`:

- `"mode": "live"`: LibreSprite is connected; drawings appear in its window.
- `"mode": "offline"`: works, but saves to files only. If LibreSprite *is* open, restart it once,
  or run **Scripts → libresprite-mcp-bridge** inside LibreSprite.

A good first test: *"Draw a 16×16 red heart with a dark outline and export it as heart.png"*.

If you cannot restart the client yourself, give the user steps 5 and 6 and finish.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `npx` not found | Node.js is not on PATH; reopen the terminal after installing Node. |
| Tools do not appear in the client | The client was not fully restarted, or the server was registered with another client. Re-run setup and check its output. |
| `Port 7787 is already in use` | Another MCP client is running this server too. Close it, or set `LIBRESPRITE_MCP_PORT` to another port in one client's server `env`, then run `setup` again with the same variable set. |
| LibreSprite shows a token error | Run `setup` again and restart LibreSprite. |

## Update or uninstall

- Update: run `npx -y libresprite-mcp@latest setup` again.
- Uninstall: `npx -y libresprite-mcp@latest uninstall`. This removes the server from the three
  clients, the bridge script, and `~/.libresprite-mcp/app/`.

Full documentation: https://github.com/Steper158X/libresprite_mcp
