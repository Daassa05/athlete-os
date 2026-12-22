// Dated copies of everything, in ./backups. One automatic copy a day (when something changed), tidied by itself:
// the last 14 days plus one per month for a year. Copies you make yourself are never deleted.
// Optional second copy in another folder (iCloud Drive), off until switched on in Settings.
import fs from "node:fs";
import path from "node:path";
import { isSnapshot } from "./store.ts";

const AUTO = /^athlete-os-(\d{4}-\d\d-\d\d)\.json$/;
const ANY = /^athlete-os-[\w-]+\.json$/;
const KEEP_DAYS = 14, KEEP_MONTHS = 12;

/** Which automatic backups to delete. */
export function toPrune(files: string[]): string[] {
  const auto = files.filter((f) => AUTO.test(f)).sort().reverse();
  const keep = new Set(auto.slice(0, KEEP_DAYS));
  const months = new Set<string>();
  for (const f of auto) { const m = f.match(AUTO)![1].slice(0, 7); if (!months.has(m) && months.size < KEEP_MONTHS) { months.add(m); keep.add(f); } }
  return auto.filter((f) => !keep.has(f));
}

const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export class Backups {
  dir: string;
  private config: string;
  private copyDir: string;
  copyError: string | null = null;

  constructor(dir: string, dataDir: string, copyDir: string) {
    this.dir = dir; this.config = path.join(dataDir, "backup-copy.json"); this.copyDir = copyDir;
  }

  list() {
    if (!fs.existsSync(this.dir)) return [];
    return fs.readdirSync(this.dir).filter((f) => ANY.test(f))
      .map((f) => { const st = fs.statSync(path.join(this.dir, f)); return { file: f, mtime: st.mtimeMs, size: st.size }; })
      .sort((a, b) => b.mtime - a.mtime);
  }

  write(snapshot: any, reason: "daily" | "manual" | "before-restore" | "before-import") {
    fs.mkdirSync(this.dir, { recursive: true });
    const d = new Date();
    const file = `athlete-os-${localDay(d)}${reason === "daily" ? "" : `-${reason}-${d.toTimeString().slice(0, 8).replace(/:/g, "")}`}.json`;
    const full = path.join(this.dir, file);
    fs.writeFileSync(full + ".tmp", JSON.stringify(snapshot), { mode: 0o600 });
    fs.renameSync(full + ".tmp", full);
    for (const f of toPrune(fs.readdirSync(this.dir))) fs.rmSync(path.join(this.dir, f), { force: true });
    void this.copy(file);
    return file;
  }

  dailyIfDue(snapshot: () => any) {
    return fs.existsSync(path.join(this.dir, `athlete-os-${localDay()}.json`)) ? null : this.write(snapshot(), "daily");
  }

  read(file: string) {
    if (!ANY.test(file)) throw new Error("Unknown backup.");
    const s = JSON.parse(fs.readFileSync(path.join(this.dir, file), "utf8"));
    if (!isSnapshot(s)) throw new Error("That file isn't a complete backup.");
    return s;
  }

  /** Newest backup that can be read, for automatic recovery. */
  newest() {
    for (const { file } of this.list()) { try { return { file, snapshot: this.read(file) }; } catch { /* try an older one */ } }
    return null;
  }

  /* ---------- Second copy ---------- */
  get copyOn() { try { return !!JSON.parse(fs.readFileSync(this.config, "utf8")).on; } catch { return false; } }
  get copyPlace() { return path.join(this.copyDir, "Athlete OS backups"); }
  get copyAvailable() { return fs.existsSync(this.copyDir); }

  private async copy(file: string) {
    if (!this.copyOn) return;
    try {
      await fs.promises.mkdir(this.copyPlace, { recursive: true });
      await fs.promises.copyFile(path.join(this.dir, file), path.join(this.copyPlace, file));
      for (const f of toPrune(await fs.promises.readdir(this.copyPlace))) await fs.promises.rm(path.join(this.copyPlace, f), { force: true });
      this.copyError = null;
    } catch (e: any) {
      this.copyError = e?.code === "EPERM" || e?.code === "EACCES"
        ? "macOS blocked access to iCloud Drive. Allow “node” in System Settings › Privacy & Security › Files and Folders (or Full Disk Access), then switch this on again."
        : `Couldn't write to iCloud Drive (${e?.code || e?.message}).`;
      console.error("[athlete-os] backup copy:", e?.message);
    }
  }

  /** Switch the second copy on or off. Switching on writes one right away, so a problem shows immediately. */
  async setCopy(on: boolean, snapshot: () => any) {
    this.copyError = null;
    if (on && !this.copyAvailable) return { on: false, error: "iCloud Drive isn't switched on for this Mac." };
    fs.mkdirSync(path.dirname(this.config), { recursive: true });
    fs.writeFileSync(this.config, JSON.stringify({ on }));
    if (!on) return { on: false };
    const file = this.list()[0]?.file ?? this.write(snapshot(), "daily");
    const slow = new Promise<"slow">((r) => setTimeout(() => r("slow"), 20_000).unref());
    if ((await Promise.race([this.copy(file), slow])) === "slow") this.copyError = "macOS is asking for permission on the Mac's screen. Allow it, then switch this on again.";
    if (this.copyError) { fs.writeFileSync(this.config, JSON.stringify({ on: false })); return { on: false, error: this.copyError }; }
    return { on: true };
  }
}
