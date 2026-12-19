// The Mac's copy of all data, merged record by record from every device.
// data/state.json holds the tables plus a short log of recent changes ("revisions"), so a device that
// was away only needs the changes it missed. A device that missed more than the log holds gets a full copy.
import fs from "node:fs";
import path from "node:path";

type Row = Record<string, any>;
export type Op = { t: string; k: string | number; op: "put" | "del"; row?: Row };
type LogEntry = Op & { rev: number };
interface State { v: 2; rev: number; logStart: number; tables: Record<string, Record<string, Row>>; photos: Record<string, Row>; log: LogEntry[] }

const LOG_MAX = 4000;
const TABLES = ["profile", "weights", "scans", "checkins", "checklist", "foods", "savedMeals", "logs", "exercises", "templates", "workouts", "hyrox", "runs", "shoes", "goals", "dayPlans", "coach", "meta"];
const LOCAL_META = new Set(["updatedAt", "lastSync"]);
const PK: Record<string, string> = { profile: "id", checkins: "date", checklist: "date", dayPlans: "date", meta: "key" };
const keyOf = (t: string, row: Row) => row[PK[t] ?? "id"];

export class Store {
  private file: string;
  private legacy: string;
  private s: State;

  constructor(dataDir: string) {
    this.file = path.join(dataDir, "state.json");
    this.legacy = path.join(dataDir, "sync.json");
    this.s = this.load();
  }

  private empty(): State { return { v: 2, rev: 0, logStart: 0, tables: {}, photos: {}, log: [] }; }

  private load(): State {
    try {
      if (fs.existsSync(this.file)) return JSON.parse(fs.readFileSync(this.file, "utf8"));
      if (fs.existsSync(this.legacy)) {
        // Upgrade from the first version, which stored one whole snapshot.
        const st = this.empty();
        this.fill(st, JSON.parse(fs.readFileSync(this.legacy, "utf8")));
        st.rev = 1; st.logStart = 1;
        this.save(st);
        return st;
      }
    } catch (e) {
      console.error("[athlete-os] could not read data/state.json, starting empty:", e);
    }
    return this.empty();
  }

  private save(st = this.s) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(st));
    fs.renameSync(tmp, this.file); // atomic: a crash mid-write never leaves a broken file
  }

  private fill(st: State, snap: any) {
    st.tables = {};
    for (const t of TABLES) {
      st.tables[t] = {};
      for (const row of snap.data?.[t] ?? []) {
        if (t === "meta" && LOCAL_META.has(row.key)) continue;
        st.tables[t][JSON.stringify(keyOf(t, row))] = row;
      }
    }
    st.photos = {};
    for (const p of snap.photos ?? []) st.photos[JSON.stringify(p.id)] = p;
  }

  get rev() { return this.s.rev; }
  get isEmpty() { return this.s.rev === 0 && !Object.values(this.s.tables).some((t) => Object.keys(t).length); }

  /** Export format, identical to the app's JSON export (used for full sync and backups). */
  snapshot() {
    const data: Record<string, Row[]> = {};
    for (const t of TABLES) data[t] = Object.values(this.s.tables[t] ?? {});
    return { app: "athlete-os", version: 1, updatedAt: Date.now(), exportedAt: new Date().toISOString(), device: "Mac server", data, photos: Object.values(this.s.photos) };
  }

  /** Replace everything (import of a backup, or the very first device). Other devices then reload fully. */
  replace(snap: any) {
    if (snap?.app !== "athlete-os" || !snap.data) throw new Error("not an Athlete OS snapshot");
    this.fill(this.s, snap);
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

  /** Merge one device's changes; return what that device hasn't seen yet. */
  sync(lastRev: number, ops: Op[]) {
    const mine = new Set<number>();
    for (const o of ops) {
      if (!o || typeof o.t !== "string" || (o.op !== "put" && o.op !== "del")) continue;
      if (o.t !== "photos" && !TABLES.includes(o.t)) continue;
      if (o.t === "meta" && LOCAL_META.has(String(o.k))) continue;
      const bucket = o.t === "photos" ? this.s.photos : (this.s.tables[o.t] ??= {});
      const k = JSON.stringify(o.k);
      if (o.op === "del") delete bucket[k];
      else bucket[k] = o.row!;
      const rev = ++this.s.rev;
      mine.add(rev);
      this.s.log.push({ rev, t: o.t, k: o.k, op: o.op, row: o.row });
    }
    if (this.s.log.length > LOG_MAX) {
      this.s.log = this.s.log.slice(-LOG_MAX);
      this.s.logStart = this.s.log[0].rev - 1;
    }
    if (mine.size) this.save();
    const needFull = lastRev === 0 || lastRev < this.s.logStart || lastRev > this.s.rev;
    if (needFull) return { rev: this.s.rev, full: this.snapshot() };
    const missed = this.s.log.filter((e) => e.rev > lastRev && !mine.has(e.rev)).map(({ t, k, op, row }) => ({ t, k, op, row }));
    return { rev: this.s.rev, ops: missed, changed: mine.size > 0 };
  }
}
