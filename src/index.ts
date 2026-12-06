import { existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { applyClients, CLIENT_IDS, type ClientResult, parseClients, resolveLaunch, SERVER_NAME } from "./clients.ts";
import { configPath, installScript, libreSpriteUserDir, loadConfig, SCRIPT_NAME } from "./install.ts";
import { startServer, VERSION } from "./server.ts";

const HELP = `libresprite-mcp ${VERSION}

Usage:
  libresprite-mcp                 Start the MCP server (stdio). This is what MCP clients run.
  libresprite-mcp setup           Install the LibreSprite bridge script and register the server
                                  with every MCP client found (${CLIENT_IDS.join(", ")}).
      --client <list>               only these clients, comma separated (default: all)
      --no-register                 only install the script and print the config to paste
      --dir <LibreSprite user dir>  (default: ${libreSpriteUserDir()})
  libresprite-mcp uninstall       Unregister from the clients and remove the bridge script.
      --client <list>, --dir <dir>  as above
  libresprite-mcp install-script  Only copy the bridge script into LibreSprite's scripts folder.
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

const out = (s: string) => process.stdout.write(s);

const MARK: Record<ClientResult["status"], string> = {
  registered: "✔",
  removed: "✔",
  absent: "·",
  "not-found": "·",
  failed: "✘",
};

function printClients(results: ClientResult[]): void {
  for (const r of results) out(`  ${MARK[r.status]} ${r.client.padEnd(15)} ${r.status}: ${r.detail}\n`);
}

function setup(args: string[]): void {
  const cfg = loadConfig();
  const userDir = argValue(args, "--dir") ?? libreSpriteUserDir();
  const clients = parseClients(argValue(args, "--client"));
  const { launch, copiedTo } = resolveLaunch();

  out(`libresprite-mcp ${VERSION} setup\n\n`);
  const r = installScript(cfg, userDir);
  out(`Bridge script ${r.status}: ${r.path}\nConfig: ${configPath()} (port ${cfg.port})\n`);
  if (copiedTo) out(`Server copied to: ${copiedTo}\n`);

  if (args.includes("--no-register")) {
    const cmd = [launch.command, ...launch.args].map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ");
    out(
      `\nAdd this server to your MCP client:\n\n  Claude Code:   claude mcp add --scope user ${SERVER_NAME} -- ${cmd}\n\n` +
        `  JSON config (Claude Desktop, Cursor, ...):\n` +
        JSON.stringify({ mcpServers: { [SERVER_NAME]: launch } }, null, 2)
          .split("\n")
          .map((l) => `  ${l}`)
          .join("\n") +
        "\n",
    );
  } else {
    out(`\nMCP clients:\n`);
    const results = applyClients(clients, launch);
    printClients(results);
    if (!results.some((x) => x.status === "registered")) {
      out(`\nNo MCP client was registered. Run again with --no-register to print the config to paste.\n`);
    } else {
      out(`\nRestart the MCP client(s) above so they load the server.\n`);
    }
  }
  out(`Then close and reopen LibreSprite once; the bridge starts with it from now on.\n`);
}

function uninstall(args: string[]): void {
  const userDir = argValue(args, "--dir") ?? libreSpriteUserDir();
  out(`MCP clients:\n`);
  printClients(applyClients(parseClients(argValue(args, "--client")), null));
  const script = join(userDir, "scripts", SCRIPT_NAME);
  if (existsSync(script)) {
    rmSync(script);
    out(`Removed bridge script: ${script}\n`);
  }
  const app = join(dirname(configPath()), "app");
  if (existsSync(app)) {
    rmSync(app, { recursive: true, force: true });
    out(`Removed server copy: ${app}\n`);
  }
  out(`Kept ${configPath()} (delete it by hand if you like).\n`);
}

async function main(): Promise<void> {
  const [cmd, ...args] = process.argv.slice(2);
  if (cmd === "--help" || cmd === "-h" || cmd === "help") return void out(HELP);
  if (cmd === "--version" || cmd === "-v") return void out(`${VERSION}\n`);
  if (cmd === "setup") return setup(args);
  if (cmd === "uninstall") return uninstall(args);
  if (cmd === "install-script") {
    const cfg = loadConfig();
    const r = installScript(cfg, argValue(args, "--dir") ?? libreSpriteUserDir());
    out(`Bridge script ${r.status}: ${r.path}\nConfig: ${configPath()} (port ${cfg.port})\n`);
    out("Restart LibreSprite (or run Scripts > libresprite-mcp-bridge) so the bridge connects.\n");
    return;
  }
  if (cmd && cmd !== "serve") {
    process.stderr.write(`Unknown command "${cmd}"\n\n${HELP}`);
    process.exit(2);
  }
  await startServer();
}

main().catch((err) => {
  const serving = !process.argv[2] || process.argv[2] === "serve";
  console.error("[libresprite-mcp]", serving ? err : err instanceof Error ? err.message : err);
  process.exit(1);
});
