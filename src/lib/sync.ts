// Export / import / sync of ALL data.
// Sync works record by record: each device sends only what changed since its last sync and when, the Mac merges
// those changes into its copy (the newest edit wins, field by field) and sends back what the other devices changed.
// So logging on the phone and the Mac, even while apart, is safe.
import { api, NotPaired, postJson } from "./api";
import { db, DATA_TABLES, SYNC_TABLES, LOCAL_META, onDataChange, setSuppress, readDirty, writeDirty, type DirtyMap } from "../db/db";

export interface Snapshot { app: "athlete-os"; version: 1; updatedAt: number; exportedAt: string; device: string; data: Record<string, any[]>; photos?: { id?: number; date: string; pose: string; dataUrl: string }[] }
type Op = { t: string; k: string | number; op: "put" | "del"; row?: any; at?: number; f?: Record<string, number> };

const blobToDataUrl = (b: Blob) => new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.readAsDataURL(b); });
const dataUrlToBlob = async (u: string) => (await fetch(u)).blob();
const device = () => (/iPhone|iPad/.test(navigator.userAgent) ? "iPhone" : "Mac");
const table = (t: string) => (db as any)[t];

/* ---------- Full snapshots (export, import, backups, first sync) ---------- */
export async function makeSnapshot(includePhotos = true): Promise<Snapshot> {
  const data: Record<string, any[]> = {};
  for (const t of DATA_TABLES) data[t] = await table(t).toArray();
  data.meta = (await db.meta.toArray()).filter((m) => !LOCAL_META.has(m.key));
  const photos = includePhotos ? await Promise.all((await db.photos.toArray()).map(async (p) => ({ id: p.id, date: p.date, pose: p.pose, dataUrl: await blobToDataUrl(p.blob) }))) : undefined;
  return { app: "athlete-os", version: 1, updatedAt: Date.now(), exportedAt: new Date().toISOString(), device: device(), data, photos };
}

export async function restoreSnapshot(s: Snapshot) {
  if (s.app !== "athlete-os" || !s.data) throw new Error("This file is not an Athlete OS backup.");
  // Convert photos first: awaiting fetch() inside an IndexedDB transaction ends it early in Safari.
  const photos = s.photos ? await Promise.all(s.photos.map(async (p) => ({ id: p.id, date: p.date, pose: p.pose as any, blob: await dataUrlToBlob(p.dataUrl) }))) : null;
  setSuppress(true);
  try {
    await db.transaction("rw", SYNC_TABLES.map(table), async () => {
      for (const t of DATA_TABLES) { await table(t).clear(); if (s.data[t]?.length) await table(t).bulkPut(s.data[t]); }
      const keep = (await db.meta.toArray()).filter((m) => LOCAL_META.has(m.key));
      await db.meta.clear();
      await db.meta.bulkPut([...(s.data.meta || []).filter((m: any) => !LOCAL_META.has(m.key)), ...keep]);
      if (photos) { await db.photos.clear(); if (photos.length) await db.photos.bulkPut(photos); }
    });
  } finally { setSuppress(false); }
}

export function downloadJSON(obj: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(obj)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export async function exportAll() {
  const s = await makeSnapshot(true);
  downloadJSON(s, `athlete-os-export-${s.exportedAt.slice(0, 10)}.json`);
}

/** Importing a backup replaces the data on this device AND on the Mac (and so on every device). */
export async function importFile(file: File) {
  const s = JSON.parse(await file.text()) as Snapshot;
  await restoreSnapshot(s);
  writeDirty({});
  await replaceOnServer();
}

export async function backupNow() {
  await syncNow(); // so the backup includes what this device just logged
  return postJson<{ file: string; dir: string }>("/api/backup");
}

/** Put a backup back on the Mac and on every device. The Mac first saves the current state, so it can be undone. */
export async function restoreBackup(file: string) {
  await postJson("/api/backup/restore", { file });
  writeDirty({});
  await syncNow();
}

/* ---------- Sync status for the UI ---------- */
export type SyncState = { status: "idle" | "syncing" | "ok" | "offline" | "pair" | "error"; at?: number; message?: string; pending?: number };
let state: SyncState = { status: "idle" };
const subs = new Set<(s: SyncState) => void>();
export const onSync = (f: (s: SyncState) => void) => { subs.add(f); f(state); return () => subs.delete(f); };
const set = (s: SyncState) => { state = { ...s, pending: Object.keys(readDirty()).length }; subs.forEach((f) => f(state)); };

const REV_KEY = "ao:rev";
const getRev = () => Number(localStorage.getItem(REV_KEY) || 0);
const setRev = (r: number) => localStorage.setItem(REV_KEY, String(r));
const GEN_KEY = "ao:gen"; // which copy of the Mac's data we last synced with
const setGen = (g?: string) => { if (g) localStorage.setItem(GEN_KEY, g); };

export const isNewDevice = () => getRev() === 0;

// Never wait forever on an unreachable Mac (on a phone away from home a request can hang a minute).
function withTimeout(ms: number) { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; }

const post = (url: string, body: unknown) => postJson(url, body, withTimeout(60_000));

/** The Mac lost or restored its file: offer it every record we have. It only uses them where it has nothing newer. */
async function markEverythingDirty() {
  const d = readDirty();
  for (const t of SYNC_TABLES) for (const k of await table(t).toCollection().primaryKeys()) {
    if (t === "meta" && LOCAL_META.has(k)) continue;
    const id = JSON.stringify([t, k]);
    if (!d[id]) d[id] = { at: 1 };
    else delete d[id].f;
  }
  writeDirty(d);
}

async function replaceOnServer() {
  const snap = await makeSnapshot(true);
  const j = await post("/api/sync2/replace", snap);
  setRev(j.rev); setGen(j.gen);
}

/** Read the current value of every dirty record, ready to send. */
async function collectOps(dirty: DirtyMap): Promise<Op[]> {
  const ops: Op[] = [];
  for (const [id, { at, f }] of Object.entries(dirty)) {
    const [t, k] = JSON.parse(id) as [string, string | number];
    if (!table(t)) continue;
    const row = await table(t).get(k);
    if (!row) { ops.push({ t, k, op: "del", at }); continue; }
    if (t === "photos") ops.push({ t, k, op: "put", at, row: { id: row.id, date: row.date, pose: row.pose, dataUrl: await blobToDataUrl(row.blob) } });
    else ops.push({ t, k, op: "put", at, f, row });
  }
  return ops;
}

/** Apply changes that came from other devices, without marking them dirty again. */
async function applyOps(ops: Op[], skip: Set<string>) {
  const todo = ops.filter((o) => table(o.t) && !skip.has(JSON.stringify([o.t, o.k])));
  if (!todo.length) return;
  const prepared = await Promise.all(todo.map(async (o) => (o.t === "photos" && o.op === "put" ? { ...o, row: { id: o.row.id, date: o.row.date, pose: o.row.pose, blob: await dataUrlToBlob(o.row.dataUrl) } } : o)));
  setSuppress(true);
  try {
    await db.transaction("rw", [...new Set(prepared.map((o) => o.t))].map(table), async () => {
      for (const o of prepared) {
        if (o.op === "del") await table(o.t).delete(o.k);
        else await table(o.t).put(o.row);
      }
    });
  } finally { setSuppress(false); }
}

let running: Promise<void> | null = null;
let again = false;
/** One sync round: send local changes, receive everyone else's. Safe to call often. */
export function syncNow(): Promise<void> {
  if (running) { again = true; return running; }
  running = (async () => {
    do {
      again = false;
      await syncRound();
    } while (again);
  })().finally(() => { running = null; });
  return running;
}

/** A new device may have shown the example athlete before it was connected. Your own entries from that time are sent;
 *  example rows, and its settings and exercise library, are not: those come from the Mac. */
async function dropExamples() {
  const d = readDirty();
  for (const id of Object.keys(d)) {
    const [t, k] = JSON.parse(id) as [string, string | number];
    const row = await table(t)?.get(k);
    if (!row || row.example || ["profile", "meta", "exercises", "templates"].includes(t)) delete d[id];
  }
  writeDirty(d);
}

async function syncRound() {
  set({ ...state, status: "syncing" });
  try {
    if (isNewDevice() && !localStorage.getItem(GEN_KEY)) {
      const st = await serverStatus();
      if (st && st !== "pair" && !st.empty) await dropExamples();
    }
    const dirty = readDirty();
    const ops = await collectOps(dirty);
    const res = await post("/api/sync2", { lastRev: getRev(), gen: localStorage.getItem(GEN_KEY) ?? undefined, now: Date.now(), device: device(), ops });
    if (res.empty) { await seedServer(); set({ status: "ok", at: Date.now(), message: "Gave the Mac a copy of your data" }); return; }
    if (res.resend) { await markEverythingDirty(); setGen(res.gen); setRev(0); again = true; return; }
    // Clear only what was sent and hasn't changed again since.
    const now = readDirty();
    for (const [id, d] of Object.entries(dirty)) if (now[id]?.at === d.at) delete now[id];
    writeDirty(now);
    const stillDirty = new Set(Object.keys(now));
    if (res.full) {
      // First sync on this device (or it was away a long time): take the Mac's copy, then re-apply
      // anything changed here in the meantime so it isn't lost.
      const keepOps = await collectOps(now);
      await restoreSnapshot(res.full);
      await applyOps(keepOps, new Set());
    } else if (res.ops?.length) {
      await applyOps(res.ops, stillDirty);
    }
    setRev(res.rev); setGen(res.gen);
    const got = res.full ? "Loaded data from the Mac" : res.ops?.length ? `Got ${res.ops.length} change${res.ops.length > 1 ? "s" : ""} from your other device` : ops.length ? "Synced" : "Up to date";
    set({ status: "ok", at: Date.now(), message: res.backup ? "Synced. Daily backup saved" : got });
  } catch (e) {
    if (e instanceof NotPaired) set({ status: "pair", message: "Connect this device to your Mac to sync. Everything is saved here meanwhile." });
    else set({ status: "offline", message: "Mac not reachable. Everything is saved on this device and syncs when it's back." });
  }
}

/** Server status: null when the Mac can't be reached, "pair" when it doesn't know this device yet. */
export async function serverStatus(): Promise<{ rev: number; empty: boolean } | "pair" | null> {
  try { const r = await api("/api/sync2/status", { signal: withTimeout(4000) }); return r.ok ? await r.json() : null; } catch (e) { return e instanceof NotPaired ? "pair" : null; }
}

/** First connection of a brand-new setup: the Mac has nothing yet, so give it this device's data. */
export async function seedServer() {
  writeDirty({});
  await replaceOnServer();
}

let started = false;
export function startAutoSync() {
  if (started) return;
  started = true;
  navigator.storage?.persist?.().catch(() => {}); // ask the browser never to clear our data to free up space
  let timer: ReturnType<typeof setTimeout> | undefined;
  onDataChange(() => { set(state); clearTimeout(timer); timer = setTimeout(() => syncNow(), 1500); });
  // Catch up as soon as the device is back: app reopened, network back, window focused, and every 30 s while open.
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") syncNow(); });
  window.addEventListener("online", () => syncNow());
  window.addEventListener("focus", () => syncNow());
  setInterval(() => { if (document.visibilityState === "visible") syncNow(); }, 30_000);
}
