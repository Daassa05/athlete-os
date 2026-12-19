// Local API that runs inside the Vite server (dev and preview).
// - /api/status   : is AI enabled, where backups go
// - /api/ai       : proxies a request to Claude using the key from .env (the key never reaches the browser)
// - /api/sync2    : merges each device's changes into the Mac's copy (see store.ts) and returns what it missed
// - /api/backup   : writes a dated JSON backup into ./backups (also done automatically once a week)
import fs from "node:fs";
import os from "node:os";
import { execSync } from "node:child_process";
import path from "node:path";
import type { Plugin, Connect } from "vite";
import Anthropic from "@anthropic-ai/sdk";
import { Store } from "./store.ts";
import { Strava } from "./strava.ts";
import { env as readEnv } from "./env.ts";

const ROOT = process.cwd();
const BACKUP_DIR = path.join(ROOT, "backups");
const DATA_DIR = path.join(ROOT, "data");
const WEEK_MS = 7 * 24 * 3600 * 1000;

function readBody(req: Connect.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => (data += c));
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

function json(res: any, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

/** The Mac's Bonjour name (System Settings › General › Sharing › Local hostname), e.g. "Mos-MacBook-Air.local". */
let cachedName: string | null = null;
function bonjourName() {
  if (cachedName) return cachedName;
  try { if (process.platform === "darwin") cachedName = execSync("scutil --get LocalHostName", { encoding: "utf8" }).trim() + ".local"; } catch { /* fall back below */ }
  if (!cachedName) { const h = os.hostname(); cachedName = h.includes(".") ? h : h + ".local"; }
  return cachedName;
}

/** Addresses the iPhone can use. The .local name (Bonjour) stays the same when the Mac's IP changes. */
function phoneAddresses(req: Connect.IncomingMessage) {
  const proto = (req.socket as any).encrypted ? "https" : "http";
  const port = (req.headers.host || "").split(":")[1] || "5173";
  const name = bonjourName();
  const ips = Object.values(os.networkInterfaces()).flat()
    .filter((i): i is os.NetworkInterfaceInfo => !!i && i.family === "IPv4" && !i.internal)
    .map((i) => `${proto}://${i.address}:${port}`);
  return { named: name.endsWith(".local") ? `${proto}://${name}:${port}` : null, ips };
}

function listBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => ({ file: f, mtime: fs.statSync(path.join(BACKUP_DIR, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
}

function writeBackup(snapshot: string, reason: "weekly" | "manual") {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const d = new Date();
  const stamp = d.toISOString().slice(0, 10);
  const file = `athlete-os-${stamp}${reason === "manual" ? "-manual-" + d.toTimeString().slice(0, 8).replace(/:/g, "") : ""}.json`;
  fs.writeFileSync(path.join(BACKUP_DIR, file), snapshot);
  return file;
}

function weeklyBackupIfDue(snapshot: string) {
  const latest = listBackups()[0];
  if (!latest || Date.now() - latest.mtime > WEEK_MS) return writeBackup(snapshot, "weekly");
  return null;
}

export function athleteApi(env: Record<string, string>): Plugin {
  // The key is re-read from .env when that file changes, so adding it works without a restart.
  let client: Anthropic | null = null, clientKey = "";
  const ai = () => {
    const key = readEnv("ANTHROPIC_API_KEY", env) ?? "";
    if (key !== clientKey) { clientKey = key; client = key ? new Anthropic({ apiKey: key }) : null; }
    return { client, model: readEnv("ANTHROPIC_MODEL", env) || "claude-sonnet-5-5" };
  };
  const store = new Store(DATA_DIR);
  const strava = new Strava(DATA_DIR, store);

  const handler: Connect.NextHandleFunction = async (req, res, next) => {
    const url = req.url || "";
    if (!url.startsWith("/api/")) return next();
    try {
      if (url.startsWith("/api/status")) {
        const { client, model } = ai();
        return json(res, 200, { ai: !!client, model, backupsDir: BACKUP_DIR, backups: listBackups().slice(0, 5), phone: phoneAddresses(req) });
      }

      if (url.startsWith("/api/ai") && req.method === "POST") {
        const { client, model } = ai();
        if (!client) return json(res, 503, { error: "No ANTHROPIC_API_KEY in .env" });
        const body = JSON.parse(await readBody(req));
        const params: any = {
          model,
          max_tokens: Math.min(body.maxTokens ?? 4000, 16000),
          system: body.system,
          messages: body.messages,
          output_config: { effort: body.effort ?? "low" },
        };
        let msg: any;
        try {
          // Server-side fallback: if Claude declines on a safety classifier, the API retries on a fallback model.
          msg = await client.beta.messages.create({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" } as any);
        } catch (e: any) {
          if (e?.status === 400) msg = await client.messages.create(params);
          else throw e;
        }
        if (msg.stop_reason === "refusal") return json(res, 200, { text: "", refused: true });
        const text = (msg.content as any[]).filter((b) => b.type === "text").map((b) => b.text).join("");
        return json(res, 200, { text, model: msg.model });
      }

      if (url.startsWith("/api/strava/")) {
        const host = req.headers.host || "localhost:5173";
        const origin = `${(req.socket as any).encrypted ? "https" : "http"}://${host}`;
        const isLocal = /^(localhost|127\.0\.0\.1)(:|$)/.test(host);
        const back = (msg: string) => { res.statusCode = 302; res.setHeader("Location", `/#/settings?strava=${encodeURIComponent(msg)}`); res.end(); };
        if (url.startsWith("/api/strava/status")) return json(res, 200, strava.status());
        if (url.startsWith("/api/strava/connect")) {
          if (!strava.configured) return back("Add STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET to .env first.");
          if (!isLocal) return back("Connect Strava from the Mac (localhost). The iPhone gets the runs through sync.");
          res.statusCode = 302; res.setHeader("Location", strava.authorizeUrl(origin)); return res.end();
        }
        if (url.startsWith("/api/strava/callback")) {
          const q = new URL(url, origin).searchParams;
          if (q.get("error")) return back("Strava connection cancelled.");
          const scope = q.get("scope") || "";
          if (!/activity:read/.test(scope)) return back("Please tick 'View data about your activities' when Strava asks, then connect again.");
          try { const r = await strava.finishConnect(q.get("code") || "", scope); return back(r.error ? `Connected, but: ${r.error}` : `connected:${r.imported}`); }
          catch (e: any) { return back(String(e?.message || e)); }
        }
        if (url.startsWith("/api/strava/sync") && req.method === "POST") {
          if (store.isEmpty) return json(res, 200, { imported: 0, skipped: true });
          return json(res, 200, await strava.sync(url.includes("force=1")));
        }
        if (url.startsWith("/api/strava/import") && req.method === "POST") {
          const body = JSON.parse(await readBody(req));
          return json(res, 200, strava.importFile(body.acts));
        }
        if (url.startsWith("/api/strava/disconnect") && req.method === "POST") { await strava.disconnect(); return json(res, 200, { ok: true }); }
      }

      if (url.startsWith("/api/sync2/status")) {
        return json(res, 200, { rev: store.rev, empty: store.isEmpty });
      }

      if (url.startsWith("/api/sync2/replace") && req.method === "POST") {
        const rev = store.replace(JSON.parse(await readBody(req)));
        return json(res, 200, { ok: true, rev });
      }

      if (url.startsWith("/api/sync2") && req.method === "POST") {
        const body = JSON.parse(await readBody(req));
        if (store.isEmpty) return json(res, 200, { empty: true, rev: 0 });
        const out: any = store.sync(Number(body.lastRev) || 0, Array.isArray(body.ops) ? body.ops : []);
        // Weekly backup file in ./backups, written by the Mac whenever a device syncs and the last one is 7+ days old.
        const latest = listBackups()[0];
        if (!latest || Date.now() - latest.mtime > WEEK_MS) out.backup = writeBackup(JSON.stringify(store.snapshot()), "weekly");
        return json(res, 200, out);
      }

      if (url.startsWith("/api/backup") && req.method === "POST") {
        const raw = await readBody(req);
        JSON.parse(raw); // validate
        const file = url.includes("weekly=1") ? weeklyBackupIfDue(raw) : writeBackup(raw, "manual");
        return json(res, 200, { ok: true, file, dir: BACKUP_DIR });
      }

      return json(res, 404, { error: "not found" });
    } catch (e: any) {
      console.error("[athlete-os api]", e?.message || e);
      return json(res, 500, { error: String(e?.message || e) });
    }
  };

  return {
    name: "athlete-os-api",
    configureServer(server) {
      server.middlewares.use(handler);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler);
      const a = ai();
      console.log(`\n  Athlete OS · AI coach: ${a.client ? `on (${a.model})` : "off, no key in .env (everything still works)"} · Strava: ${strava.status().connected ? "connected" : strava.configured ? "ready to connect in Settings" : "not set up"}`);
      const n = bonjourName();
      if (n.endsWith(".local")) console.log(`  On your iPhone (same Wi-Fi), open in Safari: http://${n}:5173  (or the Network address below)\n`);
      else console.log("  On your iPhone (same Wi-Fi), open the Network address below in Safari.\n");
    },
  };
}
