import { resolve } from "node:path";
import { configPath, installScript, libreSpriteUserDir, loadConfig } from "./install.ts";
import { startServer, VERSION } from "./server.ts";

const HELP = `libresprite-mcp ${VERSION}

Usage:
  libresprite-mcp                 Start the MCP server (stdio). This is what MCP clients run.
  libresprite-mcp install-script  Copy the bridge script into LibreSprite's scripts folder.
      --dir <LibreSprite user dir>  (default: ${libreSpriteUserDir()})
  libresprite-mcp setup           install-script, then print MCP client config.
  libresprite-mcp --version

Environment:
  LIBRESPRITE_MODE=auto|live|offline   auto (default) draws live when LibreSprite is connected, else offline
  LIBRESPRITE_MCP_PORT=7787            bridge + preview port
  LIBRESPRITE_MCP_WORKDIR=<dir>        temp files for live mode and unnamed offline sprites
  LIBRESPRITE_MCP_ALLOW_SCRIPT=1       enable the run_script tool (arbitrary JS inside LibreSprite)
  LIBRESPRITE_MCP_NO_AUTO_INSTALL=1    do not refresh the bridge script on server start
`;

function argValue(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

async function main(): Promise<void> {
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd === "--help" || cmd === "-h" || cmd === "help") {
    process.stdout.write(HELP);
    return;
  }
  if (cmd === "--version" || cmd === "-v") {
    process.stdout.write(`${VERSION}\n`);
    return;
  }
  if (cmd === "install-script" || cmd === "setup") {
    const cfg = loadConfig();
    const r = installScript(cfg, argValue(args, "--dir") ?? libreSpriteUserDir());
    process.stdout.write(`Bridge script ${r.status}: ${r.path}\nConfig: ${configPath()} (port ${cfg.port})\n`);
    process.stdout.write(
      "Restart LibreSprite (or run Scripts > libresprite-mcp-bridge) so the bridge connects.\n",
    );
    if (cmd === "setup") {
      // The entry point that is running now (dist/index.js, or src/index.ts in development).
      const self = resolve(process.argv[1] ?? "dist/index.js").replace(/\\/g, "/");
      const entry = { command: "node", args: [self] };
      process.stdout.write(
        `\nAdd this server to your MCP client:\n\n` +
          `  Claude Code:   claude mcp add libresprite -- node ${self}\n\n` +
          `  JSON config (Claude Desktop, Cursor, ...):\n` +
          JSON.stringify({ mcpServers: { libresprite: entry } }, null, 2)
            .split("\n")
            .map((l) => `  ${l}`)
            .join("\n") +
          "\n",
      );
    }
    return;
  }
  if (cmd && cmd !== "serve") {
    process.stderr.write(`Unknown command "${cmd}"\n\n${HELP}`);
    process.exit(2);
  }
  await startServer();
}

main().catch((err) => {
  console.error("[libresprite-mcp] Fatal:", err);
  process.exit(1);
});
