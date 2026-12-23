import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { PREVIEW_HTML } from "./preview-page.ts";

/**
 * HTTP hub on 127.0.0.1:<port>.
 *
 * LibreSprite 1.3 scripts cannot open sockets, but they can make HTTP
 * requests (storage.fetch). The bridge script inside LibreSprite therefore
 * long-polls `POST /bridge`: each request carries the results of the commands
 * it just ran, and the response carries the next commands. A request with
 * nothing to do is held open for a short while so new commands reach the app
 * immediately.
 *
 * The same server hosts the live preview page (`/`) fed by server-sent events.
 */

export interface BridgeCommand {
  id: string;
  method: string;
  params: Record<string, unknown>;
}

interface Pending {
  cmd: BridgeCommand;
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
  sent: boolean;
}

export interface HelloInfo {
  app?: string;
  version?: string;
  bridge?: string;
  platform?: string;
}

const HOLD_MS = 1500;
const CONNECTED_WINDOW_MS = 4000;

export class Bridge {
  readonly port: number;
  readonly token: string;
  private server: Server | null = null;
  private queue: Pending[] = [];
  private inflight = new Map<string, Pending>();
  private held: { res: ServerResponse; timer: NodeJS.Timeout } | null = null;
  private lastSeen = 0;
  private nextId = 1;
  private sseClients = new Set<ServerResponse>();
  private lastFrame: { png: Buffer; meta: Record<string, unknown> } | null = null;
  private connectionListeners: Array<(connected: boolean) => void> = [];
  private wasConnected = false;
  hello: HelloInfo | null = null;
  portConflict: string | null = null;
  everConnected = false;

  constructor(port: number, token: string) {
    this.port = port;
    this.token = token;
  }

  start(): Promise<void> {
    return new Promise((resolve) => {
      const server = createServer((req, res) => this.handle(req, res));
      server.on("error", (err: NodeJS.ErrnoException) => {
        if (err.code === "EADDRINUSE") {
          this.portConflict =
            `Port ${this.port} is already in use (another libresprite-mcp server is probably running). ` +
            `Live drawing in LibreSprite goes to that server; this one works offline only. ` +
            `Close the other MCP client or set LIBRESPRITE_MCP_PORT.`;
        } else {
          this.portConflict = `Bridge server error: ${err.message}`;
        }
        resolve();
      });
      server.listen(this.port, "127.0.0.1", () => {
        this.server = server;
        const monitor = setInterval(() => this.checkConnection(), 1000).unref();
        server.once("close", () => clearInterval(monitor));
        resolve();
      });
    });
  }

  stop(): void {
    for (const p of [...this.queue, ...this.inflight.values()]) {
      clearTimeout(p.timer);
      p.reject(new Error("Server shutting down"));
    }
    this.queue = [];
    this.inflight.clear();
    if (this.held) {
      clearTimeout(this.held.timer);
      json(this.held.res, 200, { cmds: [] });
      this.held = null;
    }
    this.lastSeen = 0;
    this.hello = null;
    this.checkConnection();
    for (const c of this.sseClients) c.end();
    this.sseClients.clear();
    this.server?.close();
    this.server = null;
  }

  get isConnected(): boolean {
    return this.held !== null || Date.now() - this.lastSeen < CONNECTED_WINDOW_MS;
  }

  onConnectionChange(listener: (connected: boolean) => void): void {
    this.connectionListeners.push(listener);
  }

  private checkConnection(): void {
    const now = this.isConnected;
    if (now !== this.wasConnected) {
      this.wasConnected = now;
      for (const l of this.connectionListeners) l(now);
      this.broadcast("status", { connected: now, hello: this.hello });
    }
  }

  async waitForConnection(ms: number): Promise<boolean> {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (this.isConnected) return true;
      await new Promise((r) => setTimeout(r, 100));
    }
    return this.isConnected;
  }

  call<T = unknown>(method: string, params: Record<string, unknown> = {}, timeoutMs = 20_000): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const id = `c${this.nextId++}`;
      const pending: Pending = {
        cmd: { id, method, params },
        resolve: resolve as (v: unknown) => void,
        reject,
        sent: false,
        timer: setTimeout(() => {
          this.queue = this.queue.filter((p) => p !== pending);
          this.inflight.delete(id);
          reject(
            new Error(
              pending.sent
                ? `LibreSprite did not answer "${method}" within ${timeoutMs} ms (a dialog may be open in the app).`
                : `LibreSprite is not polling the bridge (command "${method}" was never picked up).`,
            ),
          );
        }, timeoutMs),
      };
      this.queue.push(pending);
      this.flushHeld();
    });
  }

  private flushHeld(): void {
    if (!this.held || this.queue.length === 0) return;
    const { res, timer } = this.held;
    clearTimeout(timer);
    this.held = null;
    this.sendCommands(res);
  }

  private sendCommands(res: ServerResponse): void {
    const batch = this.queue.splice(0, this.queue.length);
    for (const p of batch) {
      p.sent = true;
      this.inflight.set(p.cmd.id, p);
    }
    json(res, 200, { cmds: batch.map((p) => p.cmd) });
  }

  // ---------------------------------------------------------------- preview

  publishFrame(png: Buffer, meta: Record<string, unknown>): void {
    this.lastFrame = { png, meta };
    this.broadcast("frame", { ...meta, png: png.toString("base64") });
  }

  publishStatus(status: Record<string, unknown>): void {
    this.broadcast("status", status);
  }

  get hasViewers(): boolean {
    return this.sseClients.size > 0;
  }

  previewUrl(): string {
    const address = this.server?.address();
    const port = address && typeof address !== "string" ? address.port : this.port;
    return `http://127.0.0.1:${port}/`;
  }

  private broadcast(event: string, data: unknown): void {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const c of this.sseClients) c.write(payload);
  }

  // ----------------------------------------------------------------- HTTP

  private handle(req: IncomingMessage, res: ServerResponse): void {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const host = (req.headers.host ?? "").replace(/:\d+$/, "");
    if (host && host !== "127.0.0.1" && host !== "localhost") {
      json(res, 403, { error: "forbidden host" });
      return;
    }

    if (url.pathname === "/bridge" && req.method === "POST") {
      if (url.searchParams.get("token") !== this.token) {
        json(res, 401, { error: "bad token: reinstall the LibreSprite script (libresprite-mcp install-script)" });
        return;
      }
      readBody(req)
        .then((body) => this.onPoll(body, res))
        .catch((err) => json(res, 400, { error: String(err) }));
      return;
    }

    if (url.pathname === "/" && req.method === "GET") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
      res.end(PREVIEW_HTML);
      return;
    }

    if (url.pathname === "/frame.png" && req.method === "GET") {
      if (!this.lastFrame) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { "content-type": "image/png", "cache-control": "no-store" });
      res.end(this.lastFrame.png);
      return;
    }

    if (url.pathname === "/events" && req.method === "GET") {
      res.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-store",
        connection: "keep-alive",
      });
      res.write(`event: status\ndata: ${JSON.stringify({ connected: this.isConnected, hello: this.hello })}\n\n`);
      if (this.lastFrame) {
        res.write(
          `event: frame\ndata: ${JSON.stringify({ ...this.lastFrame.meta, png: this.lastFrame.png.toString("base64") })}\n\n`,
        );
      }
      this.sseClients.add(res);
      req.on("close", () => this.sseClients.delete(res));
      return;
    }

    json(res, 404, { error: "not found" });
  }

  private onPoll(body: string, res: ServerResponse): void {
    let msg: { hello?: HelloInfo; results?: Array<{ id: string; ok: boolean; result?: unknown; error?: string }> } = {};
    try {
      msg = JSON.parse(body);
    } catch {
      json(res, 400, { error: "invalid JSON" });
      return;
    }
    if (
      !msg || typeof msg !== "object" || Array.isArray(msg) ||
      (msg.hello !== undefined && (!msg.hello || typeof msg.hello !== "object" || Array.isArray(msg.hello))) ||
      (msg.results !== undefined && (!Array.isArray(msg.results) ||
        msg.results.some((r) => !r || typeof r.id !== "string" || typeof r.ok !== "boolean")))
    ) {
      json(res, 400, { error: "invalid bridge poll" });
      return;
    }
    this.lastSeen = Date.now();
    this.everConnected = true;
    if (msg.hello) this.hello = msg.hello;
    for (const r of msg.results ?? []) {
      const p = this.inflight.get(r.id);
      if (!p) continue;
      this.inflight.delete(r.id);
      clearTimeout(p.timer);
      if (r.ok) p.resolve(r.result);
      else p.reject(new Error(`LibreSprite: ${r.error ?? "unknown error"}`));
    }
    this.checkConnection();

    // A previous poll still held (the app restarted its loop): release it empty.
    if (this.held) {
      clearTimeout(this.held.timer);
      json(this.held.res, 200, { cmds: [] });
      this.held = null;
    }
    if (this.queue.length) {
      this.sendCommands(res);
      return;
    }
    const timer = setTimeout(() => {
      if (this.held?.res === res) this.held = null;
      this.lastSeen = Date.now();
      json(res, 200, { cmds: [] });
    }, HOLD_MS);
    this.held = { res, timer };
    res.on("close", () => {
      if (this.held?.res === res) {
        clearTimeout(this.held.timer);
        this.held = null;
      }
    });
  }
}

function json(res: ServerResponse, status: number, body: unknown): void {
  if (res.writableEnded) return;
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > 64 * 1024 * 1024) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}
