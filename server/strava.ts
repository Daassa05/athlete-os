// Strava import: band → Mi Fitness → Strava → here. The Mac checks Strava every 20 minutes (and when the app
// opens) and adds new runs straight into its copy of the data; phone and Mac get them on their next sync.
// Setup: a personal API application on strava.com/settings/api, its Client ID and Secret in .env.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Store, Op } from "./store.ts";
import { env } from "./env.ts";

const OAUTH = () => env("STRAVA_OAUTH_BASE") ?? "https://www.strava.com/oauth";
const API = () => env("STRAVA_API_BASE") ?? "https://www.strava.com/api/v3";
const RUN_SPORTS = new Set(["Run", "TrailRun", "VirtualRun"]);
const FIRST_IMPORT_DAYS = 42; // enough history for the 28-day training-load ratio
const AUTO_EVERY_MS = 20 * 60 * 1000;
const MIN_GAP_MS = 3 * 60 * 1000; // app-open syncs at most every 3 minutes
const REVIEW_DAYS = 14;

interface Saved {
  access_token: string; refresh_token: string; expires_at: number;
  athlete?: { firstname?: string; lastname?: string };
  scope?: string; seen: number[]; lastSync?: number; lastError?: string; lastImported?: number;
}

let lastId = 0;
const serverId = () => { let id = Date.now() * 1000; if (id <= lastId) id = lastId + 1000; return (lastId = id); };

export class Strava {
  private file: string;
  private running: Promise<any> | null = null;

  constructor(dataDir: string, private store: Store) {
    this.file = path.join(dataDir, "strava.json");
    setInterval(() => { if (this.saved()) this.sync(true).catch(() => {}); }, AUTO_EVERY_MS).unref?.();
  }

  get clientId() { return env("STRAVA_CLIENT_ID"); }
  private get secret() { return env("STRAVA_CLIENT_SECRET"); }
  get configured() { return !!(this.clientId && this.secret); }

  private saved(): Saved | null { try { return JSON.parse(fs.readFileSync(this.file, "utf8")); } catch { return null; } }
  private save(s: Saved) { fs.mkdirSync(path.dirname(this.file), { recursive: true }); fs.writeFileSync(this.file, JSON.stringify(s, null, 1)); }

  status() {
    const s = this.saved();
    return {
      configured: this.configured, connected: !!s,
      athlete: s?.athlete ? [s.athlete.firstname, s.athlete.lastname].filter(Boolean).join(" ") : undefined,
      lastSync: s?.lastSync, lastError: s?.lastError, lastImported: s?.lastImported ?? 0,
      hasActivityScope: s ? /activity:read/.test(s.scope ?? "activity:read") : undefined,
    };
  }

  private state = "";
  /** True once, for the connect request we just started (so another site can't attach its own Strava account). */
  takeState(s: string | null) { const ok = !!this.state && s === this.state; this.state = ""; return ok; }

  authorizeUrl(origin: string) {
    this.state = crypto.randomBytes(16).toString("hex");
    const q = new URLSearchParams({
      client_id: this.clientId!, response_type: "code", state: this.state, approval_prompt: "auto",
      redirect_uri: `${origin}/api/strava/callback`, scope: "read,activity:read_all",
    });
    return `${OAUTH()}/authorize?${q}`;
  }

  private async token(params: Record<string, string>) {
    const r = await fetch(`${OAUTH()}/token`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: this.clientId, client_secret: this.secret, ...params }),
    });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j?.message ? `Strava: ${j.message}${j.errors?.length ? ` (${j.errors.map((e: any) => `${e.field} ${e.code}`).join(", ")})` : ""}` : `Strava answered ${r.status}`);
    return j;
  }

  /** Called when Strava sends you back after you approve. */
  async finishConnect(code: string, scope: string) {
    const j = await this.token({ code, grant_type: "authorization_code" });
    const prev = this.saved();
    this.save({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at, athlete: j.athlete, scope, seen: prev?.seen ?? [] });
    return this.sync(true);
  }

  async disconnect() {
    const s = this.saved();
    if (s) await fetch(`${OAUTH()}/deauthorize`, { method: "POST", headers: { Authorization: `Bearer ${s.access_token}` } }).catch(() => {});
    fs.rmSync(this.file, { force: true });
  }

  private async accessToken(s: Saved) {
    if (s.expires_at * 1000 > Date.now() + 60_000) return s.access_token;
    const j = await this.token({ grant_type: "refresh_token", refresh_token: s.refresh_token });
    Object.assign(s, { access_token: j.access_token, refresh_token: j.refresh_token, expires_at: j.expires_at });
    this.save(s);
    return s.access_token;
  }

  /** Import new runs. force=false is throttled (used when the app opens). */
  sync(force = false): Promise<{ imported: number; error?: string; skipped?: boolean }> {
    if (this.running) return this.running;
    const s = this.saved();
    if (!s) return Promise.resolve({ imported: 0, error: "not connected" });
    if (!this.configured) return Promise.resolve({ imported: 0, error: "Strava codes missing from .env" });
    if (!force && s.lastSync && Date.now() - s.lastSync < MIN_GAP_MS) return Promise.resolve({ imported: 0, skipped: true });
    this.running = this.doSync(s).finally(() => { this.running = null; });
    return this.running;
  }

  private async doSync(s: Saved) {
    try {
      const tok = await this.accessToken(s);
      const seen = new Set(s.seen);
      const after = Math.floor((s.lastSync ? s.lastSync - 3 * 86400_000 : Date.now() - FIRST_IMPORT_DAYS * 86400_000) / 1000);
      const acts: any[] = [];
      for (let page = 1; page <= 10; page++) {
        const r = await fetch(`${API()}/athlete/activities?after=${after}&per_page=100&page=${page}`, { headers: { Authorization: `Bearer ${tok}` } });
        if (r.status === 401) throw new Error("Strava refused access. Tap Disconnect, then Connect Strava again.");
        if (r.status === 429) throw new Error("Strava's hourly limit was reached. It retries automatically later.");
        if (!r.ok) throw new Error(`Strava answered ${r.status}`);
        const batch = (await r.json()) as any[];
        acts.push(...batch);
        if (batch.length < 100) break;
      }
      const ops = this.toOps(acts.filter((a) => RUN_SPORTS.has(a.sport_type ?? a.type) && !seen.has(a.id)), seen);
      this.store.apply(ops.map(({ isNew, ...o }: any) => o));
      const imported = ops.filter((o: any) => o.isNew).length; // new runs (linked ones you typed don't count)
      Object.assign(s, { seen: [...seen].slice(-3000), lastSync: Date.now(), lastError: undefined, lastImported: imported });
      this.save(s);
      if (imported) console.log(`[athlete-os] Strava: imported ${imported} run${imported > 1 ? "s" : ""}`);
      return { imported };
    } catch (e: any) {
      s.lastError = String(e?.message || e);
      s.lastSync = Date.now();
      this.save(s);
      console.error("[athlete-os] Strava:", s.lastError);
      return { imported: 0, error: s.lastError };
    }
  }

  /** Runs from a file (Strava's activities.csv, or .gpx/.tcx exports), already read in the browser.
   *  Works without the Strava API, which Strava now keeps for subscribers. */
  importFile(acts: any[]) {
    const clean = (Array.isArray(acts) ? acts : []).filter((a) => a && Number.isFinite(a.id) && a.distance > 0 && /^\d{4}-\d\d-\d\d/.test(String(a.start_date_local || "")));
    const ops = this.toOps(clean, new Set());
    this.store.apply(ops.map(({ isNew, ...o }: any) => o));
    const imported = ops.filter((o: any) => o.isNew).length;
    const linked = ops.length - imported;
    if (imported) console.log(`[athlete-os] Strava file: imported ${imported} run${imported > 1 ? "s" : ""}`);
    return { imported, linked, already: clean.length - ops.length, total: clean.length };
  }

  /** Turn Strava activities into runs. A run you already typed in (same day, similar distance) is linked, not doubled. */
  private toOps(acts: any[], seen: Set<number>): Op[] {
    const runs = this.store.rows("runs");
    const shoes = this.store.rows("shoes").filter((x) => !x.retired);
    const shoeId = shoes.length ? shoes.sort((a, b) => (b.bought || "").localeCompare(a.bought || ""))[0].id : undefined;
    const profile = this.store.rows("profile")[0] ?? {};
    const maxHr = Number(profile.maxHr) || 190, restHr = Number(profile.restingHr) || 60;
    const shoeSince = shoes.find((x) => x.id === shoeId)?.bought || "0000";
    const ops: Op[] = [];
    for (const a of acts.sort((x, y) => String(x.start_date).localeCompare(String(y.start_date)))) {
      seen.add(a.id);
      const date = String(a.start_date_local || a.start_date).slice(0, 10);
      const km = Math.round((a.distance / 1000) * 100) / 100;
      if (!(km > 0.3)) continue;
      const sec = Math.round(a.moving_time || a.elapsed_time || 0);
      const avgHr = a.has_heartrate !== false && a.average_heartrate ? Math.round(a.average_heartrate) : undefined;
      const max = a.max_heartrate ? Math.round(a.max_heartrate) : undefined;
      const type = runType(a, km);
      const near = (r: any) => r.date === date && Math.abs(r.km - km) <= Math.max(0.3, km * 0.08);
      if (runs.some((r) => r.stravaId === a.id || (r.stravaId && near(r)))) continue; // already imported
      const twin = runs.find((r) => !r.stravaId && near(r));
      if (twin) {
        ops.push({ t: "runs", k: twin.id, op: "put", row: { ...twin, stravaId: a.id, avgHr: twin.avgHr ?? avgHr, maxHr: twin.maxHr ?? max } });
        continue;
      }
      const id = serverId();
      const recent = Date.now() - Date.parse(date) < REVIEW_DAYS * 86400_000; // older runs from a file aren't queued for rating
      const row = {
        id, date, km, sec, type, avgHr, maxHr: max, shoeId: date >= shoeSince ? shoeId : undefined, stravaId: a.id, needsReview: recent, isNew: true,
        rpe: estimateRpe(avgHr, maxHr, restHr, type), shinPain: 0,
        notes: a.name && !/^(Morning|Afternoon|Evening|Night|Lunch) Run$/i.test(a.name) ? a.name : undefined,
      };
      runs.push(row);
      const { isNew, ...clean } = row;
      ops.push({ t: "runs", k: id, op: "put", row: clean, isNew } as Op);
    }
    return ops;
  }
}

function runType(a: any, km: number) {
  const n = String(a.name || "").toLowerCase();
  if (a.workout_type === 1 || /race|parkrun|10k race|semi|half marathon/.test(n)) return "race";
  if (/4x4|4 x 4|norweg/.test(n)) return "norwegian";
  if (/interval|fractionn|repeats|x\s?\d{3,4}\s?m/.test(n)) return "intervals";
  if (/tempo|threshold|seuil/.test(n)) return "tempo";
  if (a.workout_type === 2 || km >= 14) return "long";
  return "easy";
}

/** Effort guess from heart rate (Karvonen %), corrected by you with one tap in the app. */
function estimateRpe(avgHr: number | undefined, maxHr: number, restHr: number, type: string) {
  if (!avgHr) return ({ race: 8, intervals: 7, norwegian: 7, tempo: 6, long: 5, easy: 4 } as Record<string, number>)[type] ?? 4;
  const pct = (avgHr - restHr) / (maxHr - restHr);
  return pct < 0.6 ? 3 : pct < 0.7 ? 4 : pct < 0.78 ? 5 : pct < 0.85 ? 6 : pct < 0.9 ? 7 : 8;
}
