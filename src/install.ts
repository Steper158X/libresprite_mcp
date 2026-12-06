import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_PORT = 7787;
export const SCRIPT_NAME = "libresprite-mcp-bridge.js";

export interface Config {
  port: number;
  token: string;
}

export function configPath(): string {
  return join(process.env.LIBRESPRITE_MCP_HOME?.trim() || join(homedir(), ".libresprite-mcp"), "config.json");
}

/** Port and bridge token shared by the server and the installed LibreSprite script. */
export function loadConfig(): Config {
  const path = configPath();
  let cfg: Partial<Config> = {};
  if (existsSync(path)) {
    try {
      cfg = JSON.parse(readFileSync(path, "utf8"));
    } catch {
      cfg = {};
    }
  }
  let changed = false;
  if (!cfg.token || !/^[a-f0-9]{32}$/.test(cfg.token)) {
    cfg.token = randomBytes(16).toString("hex");
    changed = true;
  }
  if (!cfg.port) {
    cfg.port = DEFAULT_PORT;
    changed = true;
  }
  if (changed) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(cfg, null, 2));
  }
  const envPort = process.env.LIBRESPRITE_MCP_PORT?.trim();
  if (envPort) {
    const p = Number.parseInt(envPort, 10);
    if (!Number.isInteger(p) || p < 1 || p > 65535) throw new Error(`Invalid LIBRESPRITE_MCP_PORT "${envPort}"`);
    cfg.port = p;
  }
  return cfg as Config;
}

/** LibreSprite's per-user data folder (holds libresprite.ini and scripts/). */
export function libreSpriteUserDir(): string {
  if (process.env.LIBRESPRITE_USER_DIR?.trim()) return process.env.LIBRESPRITE_USER_DIR.trim();
  if (process.platform === "win32") {
    return join(process.env.APPDATA || join(homedir(), "AppData", "Roaming"), "LibreSprite");
  }
  if (process.platform === "darwin") return join(homedir(), "Library", "Application Support", "LibreSprite");
  const xdg = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  const candidates = [join(xdg, "libresprite"), join(xdg, "LibreSprite"), join(homedir(), ".libresprite")];
  return candidates.find((c) => existsSync(c)) ?? candidates[0]!;
}

function templatePath(): string {
  return fileURLToPath(new URL(`../libresprite-script/${SCRIPT_NAME}`, import.meta.url));
}

export function renderScript(cfg: Config): string {
  return readFileSync(templatePath(), "utf8")
    .replace("__PORT__", String(cfg.port))
    .replace("__TOKEN__", cfg.token);
}

export interface InstallResult {
  path: string;
  status: "installed" | "updated" | "unchanged";
}

/** Write the bridge script into LibreSprite's scripts folder. */
export function installScript(cfg: Config, userDir = libreSpriteUserDir()): InstallResult {
  const dir = join(userDir, "scripts");
  mkdirSync(dir, { recursive: true });
  const path = join(dir, SCRIPT_NAME);
  const content = renderScript(cfg);
  if (existsSync(path)) {
    if (readFileSync(path, "utf8") === content) return { path, status: "unchanged" };
    writeFileSync(path, content);
    return { path, status: "updated" };
  }
  writeFileSync(path, content);
  return { path, status: "installed" };
}

/**
 * Keep the installed script in sync with this server's port and token.
 * Only touches LibreSprite's folder when LibreSprite has been run before.
 */
export function syncScript(cfg: Config): InstallResult | null {
  if (process.env.LIBRESPRITE_MCP_NO_AUTO_INSTALL === "1") return null;
  const userDir = libreSpriteUserDir();
  if (!existsSync(userDir)) return null;
  try {
    return installScript(cfg, userDir);
  } catch {
    return null;
  }
}
