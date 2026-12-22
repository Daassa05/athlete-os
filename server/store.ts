// The Mac's copy of all data, merged record by record from every device.
//
// Every change carries the time it was made, so the newest edit wins no matter which device syncs first.
// Edits to different fields of the same record (creatine ticked on the phone, water on the Mac) are combined.
// data/state.json holds the tables, those edit times and a short log of which records changed recently.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

type Row = Record<string, any>;
type Key = string | number;
/** at: when it was changed (ms). f: for a partial edit, the changed fields and when each one changed. */
export type Op = { t: string; k: Key; op: "put" | "del"; row?: Row; at?: number; f?: Record<string, number> };
type Stamp = { a: number; f?: Record<string, number>; d?: 1 }; // d: deleted
type LogEntry = { rev: number; t: string; k: Key };
interface State {
  v: 2; gen: string; rev: number; logStart: number;
  tables: Record<string, Record<string, Row>>; photos: Record<string, Row>;
  times: Record<string, Record<string, Stamp>>; log: LogEntry[];
}

const LOG_MAX = 4000;
const TOMBSTONE_MS = 180 * 86400_000;
const TABLES = ["profile", "weights", "scans", "checkins", "checklist", "foods", "savedMeals", "logs", "exercises", "templates", "workouts", "hyrox", "runs", "shoes", "goals", "dayPlans", "coach", "meta"];
const LOCAL_META = new Set(["updatedAt", "lastSync"]);
const PK: Record<string, string> = { profile: "id", checkins: "date", checklist: "date", dayPlans: "date", meta: "key" };
const keyOf = (t: string, row: Row) => row[PK[t] ?? "id"];
const isRow = (r: unknown): r is Row => !!r && typeof r === "object" && !Array.isArray(r);

/** Same content, ignoring key order and undefined fields. */
export function same(a: any, b: any): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]));
}

export function isSnapshot(s: any): boolean {
  return s?.app === "athlete-os" && isRow(s.data) && Object.values(s.data).every((rows) => Array.isArray(rows));
}

export class Store {
  private file: string;
  private legacy: string;
  private newestBackup: () => any | null;
  private s: State;
  /** Set when the data file was damaged at startup, to tell the user what happened. */
  recovered: { kept: string; from: string | null } | null = null;

  constructor(dataDir: string, newestBackup: () => { file: string; snapshot: any } | null = () => null) {
    this.file = path.join(dataDir, "state.json");
    this.legacy = path.join(dataDir, "sync.json");
    this.newestBackup = newestBackup;
    this.s = this.load();
  }

  private empty(): State { return { v: 2, gen: crypto.randomUUID(), rev: 0, logStart: 0, tables: {}, photos: {}, times: {}, log: [] }; }

  private load(): State {
    if (fs.existsSync(this.file)) {
      try {
        const st = JSON.parse(fs.readFileSync(this.file, "utf8"));
        if (!isRow(st) || !isRow(st.tables) || !Array.isArray(st.log)) throw new Error("unexpected content");
        st.photos ??= {}; st.times ??= {}; st.gen ??= crypto.randomUUID();
        return st as State;
      } catch (e: any) {
        return this.recover(e);
      }
    }
    if (fs.existsSync(this.legacy)) {
      // Upgrade from the first version, which stored one whole snapshot.
      try {
        const st = this.empty();
        this.fill(st, JSON.parse(fs.readFileSync(this.legacy, "utf8")), 0);
        st.rev = 1; st.logStart = 1;
        this.save(st);
        return st;
      } catch (e: any) { console.error("[athlete-os] could not read data/sync.json:", e?.message); }
    }
    return this.empty();
  }

  /** The data file is damaged: keep it aside, start from the newest backup, and let the devices fill in the rest. */
  private recover(e: any): State {
    const kept = `state.damaged-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    fs.renameSync(this.file, path.join(path.dirname(this.file), kept));
    const st = this.empty(); // new gen: every device sends its full copy on its next sync
    const b = this.newestBackup();
    if (b) { this.fill(st, b.snapshot, 0); st.rev = 1; st.logStart = 1; this.save(st); }
    this.recovered = { kept, from: b?.file ?? null };
    console.error(`[athlete-os] data/state.json was damaged (${e?.message}). Kept it as data/${kept}; ${b ? `restored ${b.file}` : "no backup found"}.`);
    return st;
  }

  private save(st = this.s) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + ".tmp";
    const fd = fs.openSync(tmp, "w", 0o600);
    try { fs.writeFileSync(fd, JSON.stringify(st)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, this.file); // atomic: a crash mid-write never leaves a broken file
  }

  private fill(st: State, snap: any, at: number) {
    st.tables = {}; st.photos = {}; st.times = {};
    for (const t of TABLES) {
      st.tables[t] = {};
      for (const row of snap.data?.[t] ?? []) {
        if (!isRow(row) || (t === "meta" && LOCAL_META.has(row.key))) continue;
        const k = JSON.stringify(keyOf(t, row));
        st.tables[t][k] = row;
        if (at) (st.times[t] ??= {})[k] = { a: at };
      }
    }
    for (const p of snap.photos ?? []) { const k = JSON.stringify(p.id); st.photos[k] = p; if (at) (st.times.photos ??= {})[k] = { a: at }; }
  }

  get rev() { return this.s.rev; }
  get gen() { return this.s.gen; }
  get isEmpty() { return this.s.rev === 0 && !Object.values(this.s.tables).some((t) => Object.keys(t).length); }

  /** Export format, identical to the app's JSON export (used for full sync and backups). */
  snapshot() {
    const data: Record<string, Row[]> = {};
    for (const t of TABLES) data[t] = Object.values(this.s.tables[t] ?? {});
    return { app: "athlete-os", version: 1, updatedAt: Date.now(), exportedAt: new Date().toISOString(), device: "Mac server", data, photos: Object.values(this.s.photos) };
  }

  /** Replace everything (import of a backup, or the very first device). Other devices then reload fully. */
  replace(snap: any) {
    if (!isSnapshot(snap)) throw new Error("not an Athlete OS snapshot");
    this.fill(this.s, snap, Date.now());
    this.s.rev += 1;
    this.s.logStart = this.s.rev;
    this.s.log = [];
    this.save();
    return this.s.rev;
  }

  /** All rows of a table (read-only use). */
  rows(t: string): Row[] { return Object.values(this.s.tables[t] ?? {}); }

  /** Changes made by the Mac itself (e.g. Strava imports). Every device picks them up on its next sync. */
  apply(ops: Op[]) { if (ops.length) this.sync(this.s.rev, ops); }

  private bucket(t: string) { return t === "photos" ? this.s.photos : (this.s.tables[t] ??= {}); }

  /** Merge one change. Returns true if the Mac's copy changed. */
  private merge(o: Op, at: number, f: Record<string, number> | undefined): boolean {
    const bucket = this.bucket(o.t), times = (this.s.times[o.t] ??= {});
    const k = JSON.stringify(o.k);
    const cur = bucket[k], st = times[k];
    const newest = st ? Math.max(st.a, ...Object.values(st.f ?? {})) : -1;

    if (o.op === "del") {
      if (st && at <= newest) return false; // edited after it was deleted elsewhere: keep it
      times[k] = { a: at, d: 1 };
      if (!cur) return false;
      delete bucket[k];
      return true;
    }
    if (!isRow(o.row)) return false;
    if (!cur) {
      if (st && at <= st.a) return false; // deleted after this edit was made
      bucket[k] = o.row; times[k] = { a: at };
      return true;
    }
    const base = st?.a ?? 0, fieldTimes = { ...(st?.f ?? {}) };
    if (f) {
      // Partial edit: take only the fields that are newer than what we have.
      const next = { ...cur };
      let took = false;
      for (const [field, ft] of Object.entries(f)) {
        if (ft <= (fieldTimes[field] ?? base)) continue;
        if (o.row[field] === undefined) delete next[field]; else next[field] = o.row[field];
        fieldTimes[field] = ft; took = true;
      }
      if (!took) return false;
      times[k] = { a: base, f: fieldTimes };
      const changed = !same(next, cur);
      bucket[k] = next;
      return changed;
    }
    if (st && at <= base) return false;
    const next = { ...o.row };
    const keep: Record<string, number> = {};
    for (const [field, ft] of Object.entries(fieldTimes)) {
      if (ft <= at) continue;
      keep[field] = ft;
      if (cur[field] === undefined) delete next[field]; else next[field] = cur[field];
    }
    times[k] = Object.keys(keep).length ? { a: at, f: keep } : { a: at };
    bucket[k] = next;
    return !same(next, cur);
  }

  /** Merge one device's changes; return what that device hasn't seen yet.
   *  gen: which copy of the Mac's data the device last synced with. deviceNow: its clock, to correct a wrong one. */
  sync(lastRev: number, ops: Op[], gen?: string, deviceNow?: number) {
    // The Mac's file was lost or restored since: ask for the device's full copy so nothing newer is lost.
    if (gen && gen !== this.s.gen) return { resend: true, gen: this.s.gen, rev: this.s.rev };

    const now = Date.now();
    const skew = Number.isFinite(deviceNow) && Math.abs(now - deviceNow!) > 5000 ? now - deviceNow! : 0;
    // Tiny times (from a resend) mean "age unknown, only use it if there's nothing better": leave them as they are.
    const fix = (x: unknown) => { const n = Number(x); return !Number.isFinite(n) ? now : n < 1e12 ? Math.max(0, n) : Math.min(n + skew, now); };

    const sent = new Map<string, Op>();
    let changed = false;
    for (const o of ops) {
      if (!isRow(o) || typeof o.t !== "string" || (o.op !== "put" && o.op !== "del")) continue;
      if (typeof o.k !== "string" && typeof o.k !== "number") continue;
      if (o.t !== "photos" && !TABLES.includes(o.t)) continue;
      if (o.t === "meta" && LOCAL_META.has(String(o.k))) continue;
      sent.set(JSON.stringify([o.t, o.k]), o);
      const f = isRow(o.f) && Object.keys(o.f).length ? Object.fromEntries(Object.entries(o.f).map(([a, b]) => [a, fix(b)])) : undefined;
      if (this.merge(o, o.at == null ? now : fix(o.at), f)) {
        changed = true;
        this.s.log.push({ rev: ++this.s.rev, t: o.t, k: o.k });
      }
    }
    if (this.s.log.length > LOG_MAX) {
      this.s.log = this.s.log.slice(-LOG_MAX);
      this.s.logStart = this.s.log[0].rev - 1;
    }
    if (sent.size) { this.pruneTombstones(now); this.save(); }

    const base = { rev: this.s.rev, gen: this.s.gen, changed };
    const needFull = lastRev === 0 || lastRev < this.s.logStart || lastRev > this.s.rev;
    if (needFull) return { ...base, full: this.snapshot() };

    // Send the current version of everything that changed since, plus any record we merged differently from what was sent.
    const keys = new Set(sent.keys());
    for (const e of this.s.log) if (e.rev > lastRev) keys.add(JSON.stringify([e.t, e.k]));
    const out: Op[] = [];
    for (const id of keys) {
      const [t, k] = JSON.parse(id) as [string, Key];
      const row = this.bucket(t)[JSON.stringify(k)];
      const mine = sent.get(id);
      if (mine && (row ? mine.op === "put" && same(mine.row, row) : mine.op === "del")) continue; // already identical there
      out.push(row ? { t, k, op: "put", row } : { t, k, op: "del" });
    }
    return { ...base, ops: out };
  }

  private pruneTombstones(now: number) {
    for (const times of Object.values(this.s.times)) for (const [k, st] of Object.entries(times)) if (st.d && now - st.a > TOMBSTONE_MS && st.a > 1e12) delete times[k];
  }
}
