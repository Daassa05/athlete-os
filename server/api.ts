// Local API that runs inside the Vite server (dev and preview).
// Everything except /api/pair needs the Mac itself or a paired device (see auth.ts).
// - /api/pair, /api/devices : connect a phone with a code shown on the Mac, list and remove devices
// - /api/status             : is AI enabled, backups, addresses for the phone
// - /api/ai                 : proxies a request to Claude using the key from .env (the key never reaches the browser)
// - /api/sync2              : merges each device's changes into the Mac's copy (store.ts) and returns what it missed
// - /api/backup             : dated copies in ./backups (backups.ts); also written automatically once a day
import fs from "node:fs";
import os from "node:os";
import { execSync } from "node:child_process";
import path from "node:path";
import type { Plugin, Connect } from "vite";
import Anthropic from "@anthropic-ai/sdk";
import { Auth, reqHost } from "./auth.ts";
import { Backups } from "./backups.ts";
import { Store } from "./store.ts";
import { Strava } from "./strava.ts";
import { env as readEnv } from "./env.ts";

const ROOT = process.cwd();
const BACKUP_DIR = path.join(ROOT, "backups");
const DATA_DIR = path.join(ROOT, "data");
const ICLOUD = readEnv("BACKUP_COPY_DIR") ?? path.join(os.homedir(), "Library/Mobile Documents/com~apple~CloudDocs");

const KB = 1024, MB = 1024 * KB;
class HttpError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }

/** Read a request body, refusing anything larger than the limit. */
export function readBody(req: Connect.IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    if (Number(req.headers["content-length"]) > limit) { req.resume(); return reject(new HttpError(413, "Too large.")); }
    const parts: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > limit) { req.removeAllListeners("data"); req.resume(); return reject(new HttpError(413, "Too large.")); }
      parts.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(parts).toString("utf8")));
    req.on("error", reject);
  });
}
async function readJson(req: Connect.IncomingMessage, limit: number): Promise<any> {
  const raw = await readBody(req, limit);
  try { return JSON.parse(raw || "{}") ?? {}; } catch { throw new HttpError(400, "Not valid JSON."); }
}

function json(res: any, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(body));
}

/** The Mac's Bonjour name (System Settings › General › Sharing › Local hostname), e.g. "Mos-MacBook-Air.local". */
let cachedName: string | null = null, cachedAt = 0;
function bonjourName() {
  if (cachedName && Date.now() - cachedAt < 5 * 60_000) return cachedName; // macOS can rename the Mac while we run
  cachedAt = Date.now(); cachedName = null;
  try { if (process.platform === "darwin") cachedName = execSync("scutil --get LocalHostName", { encoding: "utf8" }).trim() + ".local"; } catch { /* fall back below */ }
  if (!cachedName) { const h = os.hostname(); cachedName = h.includes(".") ? h : h + ".local"; }
  return cachedName;
}

/** Addresses the iPhone can use. The .local name (Bonjour) stays the same when the Mac's IP changes. */
function phoneAddresses(req: Connect.IncomingMessage) {
  const proto = (req.socket as any).encrypted ? "https" : "http";
  const port = (reqHost(req) || "").split(":")[1] || "5173";
  const name = bonjourName();
  const ips = Object.values(os.networkInterfaces()).flat()
    .filter((i): i is os.NetworkInterfaceInfo => !!i && i.family === "IPv4" && !i.internal)
    .map((i) => `${proto}://${i.address}:${port}`);
  return { named: name.endsWith(".local") ? `${proto}://${name}:${port}` : null, ips };
}

/** Names the browser may use to reach this Mac. Add others (a custom domain, Tailscale) as ALLOWED_HOSTS=a,b in .env. */
const ownNames = () => [bonjourName(), os.hostname(), ...(readEnv("ALLOWED_HOSTS") ?? "").split(",").map((x) => x.trim()).filter(Boolean)];

export function athleteApi(env: Record<string, string>): Plugin {
  // The key is re-read from .env when that file changes, so adding it works without a restart.
  let client: Anthropic | null = null, clientKey = "";
  const ai = () => {
    const key = readEnv("ANTHROPIC_API_KEY", env) ?? "";
    if (key !== clientKey) { clientKey = key; client = key ? new Anthropic({ apiKey: key }) : null; }
    return { client, model: readEnv("ANTHROPIC_MODEL", env) || "claude-sonnet-5-5" };
  };
  const backups = new Backups(BACKUP_DIR, DATA_DIR, ICLOUD);
  const store = new Store(DATA_DIR, () => backups.newest());
  const auth = new Auth(DATA_DIR, ownNames);
  const strava = new Strava(DATA_DIR, store);

  const handler: Connect.NextHandleFunction = async (req, res, next) => {
    const url = req.url || "";
    if (!url.startsWith("/api/")) return next();
    try {
      const post = req.method === "POST";
      if (url.startsWith("/api/pair") && post && !url.startsWith("/api/pair/code")) {
        if (!auth.sameSite(req)) return json(res, 403, { error: "This address isn't allowed." });
        const body = await readJson(req, 4 * KB);
        const r = auth.pair(body.code, body.name);
        return json(res, "key" in r ? 200 : 400, r);
      }
      const who = auth.check(req);
      if (!who.ok) return json(res, who.status, { error: who.error, pair: who.pair });

      if (url.startsWith("/api/pair/code") && post) {
        if (!who.local) return json(res, 403, { error: "Open Settings on the Mac (localhost) to get a code." });
        return json(res, 200, auth.newCode());
      }
      if (url.startsWith("/api/devices/remove") && post) {
        if (!who.local) return json(res, 403, { error: "Remove devices from the Mac." });
        auth.remove((await readJson(req, 4 * KB)).id);
        return json(res, 200, { devices: auth.list() });
      }
      if (url.startsWith("/api/devices")) return json(res, 200, { devices: auth.list(), current: who.device?.id, local: who.local });

      if (url.startsWith("/api/status")) {
        const { client, model } = ai();
        return json(res, 200, {
          ai: !!client, model, local: who.local, phone: phoneAddresses(req), backupsDir: BACKUP_DIR, backups: backups.list().slice(0, 30),
          recovered: store.recovered, copy: { on: backups.copyOn, available: backups.copyAvailable, error: backups.copyError },
        });
      }

      if (url.startsWith("/api/ai") && req.method === "POST") {
        const { client, model } = ai();
        if (!client) return json(res, 503, { error: "No ANTHROPIC_API_KEY in .env" });
        const body = await readJson(req, 2 * MB);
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
        const host = reqHost(req) || "localhost:5173";
        const origin = `${(req.socket as any).encrypted ? "https" : "http"}://${host}`;
        const back = (msg: string) => { res.statusCode = 302; res.setHeader("Location", `/#/settings?strava=${encodeURIComponent(msg)}`); res.end(); };
        if (url.startsWith("/api/strava/status")) return json(res, 200, strava.status());
        if (url.startsWith("/api/strava/connect")) {
          if (!strava.configured) return back("Add STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET to .env first.");
          if (!who.local) return back("Connect Strava from the Mac (localhost). The iPhone gets the runs through sync.");
          res.statusCode = 302; res.setHeader("Location", strava.authorizeUrl(origin)); return res.end();
        }
        if (url.startsWith("/api/strava/callback")) {
          const q = new URL(url, origin).searchParams;
          if (q.get("error")) return back("Strava connection cancelled.");
          if (!strava.takeState(q.get("state"))) return back("That Strava link expired. Press Connect Strava again.");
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
          const body = await readJson(req, 20 * MB);
          return json(res, 200, strava.importFile(body.acts));
        }
        if (url.startsWith("/api/strava/disconnect") && req.method === "POST") { await strava.disconnect(); return json(res, 200, { ok: true }); }
      }

      if (url.startsWith("/api/sync2/status")) return json(res, 200, { rev: store.rev, empty: store.isEmpty });

      if (url.startsWith("/api/sync2/replace") && post) {
        const snap = await readJson(req, 500 * MB);
        if (!store.isEmpty) backups.write(store.snapshot(), "before-import"); // an import can always be undone
        const rev = store.replace(snap);
        backups.write(store.snapshot(), "daily"); // today's copy now holds the new state, so a later recovery doesn't bring back the old one
        return json(res, 200, { ok: true, rev, gen: store.gen });
      }

      if (url.startsWith("/api/sync2") && post) {
        const body = await readJson(req, 500 * MB);
        if (store.isEmpty) return json(res, 200, { empty: true, rev: 0 });
        const out: any = store.sync(Number(body.lastRev) || 0, Array.isArray(body.ops) ? body.ops : [], typeof body.gen === "string" ? body.gen : undefined, body.now);
        // A failed backup (full disk, say) must not stop the sync itself.
        if (!out.resend) try { out.backup = backups.dailyIfDue(() => store.snapshot()) ?? undefined; } catch (e: any) { console.error("[athlete-os] daily backup failed:", e?.message); }
        return json(res, 200, out);
      }

      if (url.startsWith("/api/backup/copy") && post) return json(res, 200, await backups.setCopy(!!(await readJson(req, 4 * KB)).on, () => store.snapshot()));

      if (url.startsWith("/api/backup/restore") && post) {
        const snap = backups.read(String((await readJson(req, 4 * KB)).file));
        const undo = backups.write(store.snapshot(), "before-restore");
        store.replace(snap);
        backups.write(store.snapshot(), "daily");
        return json(res, 200, { ok: true, undo });
      }

      if (url.startsWith("/api/backup") && post) return json(res, 200, { ok: true, file: backups.write(store.snapshot(), "manual"), dir: BACKUP_DIR });

      return json(res, 404, { error: "not found" });
    } catch (e: any) {
      if (!(e instanceof HttpError)) console.error("[athlete-os api]", e?.message || e);
      return json(res, e instanceof HttpError ? e.status : 500, { error: String(e?.message || e) });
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
      if (n.endsWith(".local")) console.log(`  On your iPhone (same Wi-Fi), open in Safari: ${fs.existsSync("certs/cert.pem") ? "https" : "http"}://${n}:5173  (or the Network address below)\n`);
      else console.log("  On your iPhone (same Wi-Fi), open the Network address below in Safari.\n");
    },
  };
}
