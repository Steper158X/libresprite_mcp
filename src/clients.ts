// Register / unregister this server with MCP clients found on the machine.
import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { configPath, SCRIPT_NAME } from "./install.ts";

export const SERVER_NAME = "libresprite";
export const CLIENT_IDS = ["claude-code", "claude-desktop", "cursor"] as const;
export type ClientId = (typeof CLIENT_IDS)[number];

export interface Launch {
  command: string;
  args: string[];
}

export interface ClientResult {
  client: ClientId;
  status: "registered" | "removed" | "not-found" | "absent" | "failed";
  detail: string;
}

/** Where `setup` keeps its own copy of the server when it was started from a throwaway npx cache. */
function appDir(): string {
  return join(dirname(configPath()), "app");
}

/**
 * Decide what MCP clients should run. A git clone is referenced in place; an npx run lives in a
 * cache that npm may clean, so the bundle, bridge template, and skills are copied into
 * ~/.libresprite-mcp/app and that copy is registered instead.
 */
export function resolveLaunch(): { launch: Launch; copiedTo?: string } {
  const self = resolve(process.argv[1] ?? fileURLToPath(import.meta.url));
  let entry = self;
  let copiedTo: string | undefined;
  const fromNpx = /[\\/]_npx[\\/]/.test(self);
  if (fromNpx && self.endsWith(".js")) {
    const root = appDir();
    entry = join(root, "dist", "index.js");
    mkdirSync(join(root, "dist"), { recursive: true });
    mkdirSync(join(root, "libresprite-script"), { recursive: true });
    copyFileSync(self, entry);
    const template = fileURLToPath(new URL(`../libresprite-script/${SCRIPT_NAME}`, import.meta.url));
    copyFileSync(template, join(root, "libresprite-script", SCRIPT_NAME));
    cpSync(new URL("../skills/", import.meta.url), join(root, "skills"), { recursive: true });
    copiedTo = root;
  }
  return { launch: { command: process.execPath, args: [entry.replace(/\\/g, "/")] }, copiedTo };
}

// ---------------------------------------------------------------- JSON-configured clients

function claudeDesktopConfigs(): string[] {
  const dirs: string[] = [];
  if (process.platform === "win32") {
    const appData = process.env.APPDATA || join(homedir(), "AppData", "Roaming");
    dirs.push(join(appData, "Claude"));
    // Microsoft Store build: config lives in the package's virtualised AppData.
    const pkgs = join(process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "Packages");
    try {
      for (const p of readdirSync(pkgs)) {
        if (/^Claude_/i.test(p)) dirs.push(join(pkgs, p, "LocalCache", "Roaming", "Claude"));
      }
    } catch {
      // no Packages folder
    }
  } else if (process.platform === "darwin") {
    dirs.push(join(homedir(), "Library", "Application Support", "Claude"));
  } else {
    dirs.push(join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "Claude"));
  }
  return dirs.filter((d) => existsSync(d)).map((d) => join(d, "claude_desktop_config.json"));
}

function cursorConfigs(): string[] {
  const dir = join(homedir(), ".cursor");
  return existsSync(dir) ? [join(dir, "mcp.json")] : [];
}

type JsonConfig = { mcpServers?: Record<string, unknown> } & Record<string, unknown>;

function editJsonConfig(file: string, edit: (cfg: JsonConfig) => boolean): "changed" | "unchanged" {
  let cfg: JsonConfig = {};
  let raw = "";
  if (existsSync(file)) {
    raw = readFileSync(file, "utf8");
    if (raw.trim()) {
      const parsed: unknown = JSON.parse(raw); // throws on a broken file: never overwrite what we cannot read
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not a JSON object");
      cfg = parsed as JsonConfig;
    }
  }
  if (!edit(cfg)) return "unchanged";
  if (raw && !existsSync(`${file}.bak`)) writeFileSync(`${file}.bak`, raw);
  writeFileSync(file, `${JSON.stringify(cfg, null, 2)}\n`);
  return "changed";
}

function jsonClient(client: ClientId, files: string[], launch: Launch | null): ClientResult {
  if (files.length === 0) return { client, status: "not-found", detail: "not installed" };
  const done: string[] = [];
  try {
    for (const file of files) {
      editJsonConfig(file, (cfg) => {
        const servers = (cfg.mcpServers ??= {});
        if (launch) {
          servers[SERVER_NAME] = { command: launch.command, args: launch.args };
          return true;
        }
        if (!(SERVER_NAME in servers)) return false;
        delete servers[SERVER_NAME];
        return true;
      });
      done.push(file);
    }
  } catch (err) {
    return { client, status: "failed", detail: `${files[done.length]}: ${(err as Error).message}` };
  }
  return { client, status: launch ? "registered" : "removed", detail: done.join(", ") };
}

// ---------------------------------------------------------------- Claude Code (CLI)

function runClaude(args: string[]): { ok: boolean; out: string } {
  // `claude` may be a .cmd shim on Windows, which needs a shell; quote every argument.
  const quoted = args.map((a) => (/^[\w@./:=-]+$/.test(a) ? a : `"${a.replace(/"/g, '\\"')}"`));
  const r = spawnSync(`claude ${quoted.join(" ")}`, { shell: true, encoding: "utf8", timeout: 30_000 });
  return { ok: r.status === 0, out: `${r.stdout ?? ""}${r.stderr ?? ""}`.trim() };
}

function claudeCode(launch: Launch | null): ClientResult {
  const client = "claude-code";
  if (!runClaude(["--version"]).ok) return { client, status: "not-found", detail: "`claude` is not on PATH" };
  const removed = runClaude(["mcp", "remove", "--scope", "user", SERVER_NAME]).ok;
  if (!launch) {
    return removed
      ? { client, status: "removed", detail: "user scope" }
      : { client, status: "absent", detail: "was not registered" };
  }
  const add = runClaude(["mcp", "add", "--scope", "user", SERVER_NAME, "--", launch.command, ...launch.args]);
  return add.ok
    ? { client, status: "registered", detail: "user scope (all projects)" }
    : { client, status: "failed", detail: add.out.split("\n")[0] ?? "claude mcp add failed" };
}

// ----------------------------------------------------------------

/** Register (launch given) or unregister (launch null) with each requested client. */
export function applyClients(clients: readonly ClientId[], launch: Launch | null): ClientResult[] {
  return clients.map((c) => {
    if (c === "claude-code") return claudeCode(launch);
    if (c === "claude-desktop") return jsonClient(c, claudeDesktopConfigs(), launch);
    return jsonClient(c, cursorConfigs(), launch);
  });
}

export function parseClients(value: string | undefined): ClientId[] {
  if (!value || value === "all") return [...CLIENT_IDS];
  const list = value.split(",").map((s) => s.trim()).filter(Boolean);
  for (const c of list) {
    if (!(CLIENT_IDS as readonly string[]).includes(c)) {
      throw new Error(`Unknown client "${c}". Use one of: ${CLIENT_IDS.join(", ")}, all`);
    }
  }
  return list as ClientId[];
}
