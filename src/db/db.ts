import Dexie, { type Table } from "dexie";
import type {
  Profile, Weight, Scan, CheckIn, Checklist, FoodItem, SavedMeal, LogEntry, Exercise, Template,
  Workout, Hyrox, Run, Shoe, Goal, Photo, DayPlan, CoachMsg, Meta,
} from "./types";

export class AthleteDB extends Dexie {
  profile!: Table<Profile, string>;
  weights!: Table<Weight, number>;
  scans!: Table<Scan, number>;
  checkins!: Table<CheckIn, string>;
  checklist!: Table<Checklist, string>;
  foods!: Table<FoodItem, number>;
  savedMeals!: Table<SavedMeal, number>;
  logs!: Table<LogEntry, number>;
  exercises!: Table<Exercise, number>;
  templates!: Table<Template, number>;
  workouts!: Table<Workout, number>;
  hyrox!: Table<Hyrox, number>;
  runs!: Table<Run, number>;
  shoes!: Table<Shoe, number>;
  goals!: Table<Goal, number>;
  photos!: Table<Photo, number>;
  dayPlans!: Table<DayPlan, string>;
  coach!: Table<CoachMsg, number>;
  meta!: Table<Meta, string>;

  constructor() {
    super("athlete-os");
    this.version(1).stores({
      profile: "id",
      weights: "++id, date",
      scans: "++id, date",
      checkins: "date",
      checklist: "date",
      foods: "++id, name, barcode, uses, lastUsed",
      savedMeals: "++id, name",
      logs: "++id, date, meal, foodId",
      exercises: "++id, name, muscle",
      templates: "++id, name",
      workouts: "++id, date",
      hyrox: "++id, date",
      runs: "++id, date, shoeId",
      shoes: "++id",
      goals: "++id, date",
      photos: "++id, date, pose",
      dayPlans: "date",
      coach: "++id, kind, createdAt",
      meta: "key",
    });
  }
}

export const db = new AthleteDB();

// Tables included in export / sync (photos are exported separately as data URLs).
export const DATA_TABLES = [
  "profile", "weights", "scans", "checkins", "checklist", "foods", "savedMeals", "logs", "exercises",
  "templates", "workouts", "hyrox", "runs", "shoes", "goals", "dayPlans", "coach",
] as const;

// Change tracking for sync. Every write marks that one record as "dirty" (kept in localStorage,
// so it survives closing the app). Sync sends only dirty records and the Mac merges them,
// so entries made on the phone and the Mac never overwrite each other.
export const SYNC_TABLES = [...DATA_TABLES, "photos", "meta"] as const;
export const LOCAL_META = new Set(["updatedAt", "lastSync"]); // device-only keys, never synced
type Listener = () => void;
const listeners = new Set<Listener>();
export const onDataChange = (fn: Listener) => { listeners.add(fn); return () => listeners.delete(fn); };
export let suppressChangeTracking = false;
export function setSuppress(v: boolean) { suppressChangeTracking = v; }

const DIRTY_KEY = "ao:dirty";
export type DirtyMap = Record<string, number>; // JSON.stringify([table, key]) -> change counter
export const readDirty = (): DirtyMap => { try { return JSON.parse(localStorage.getItem(DIRTY_KEY) || "{}"); } catch { return {}; } };
export const writeDirty = (d: DirtyMap) => localStorage.setItem(DIRTY_KEY, JSON.stringify(d));
let counter = Date.now();
let notifyTimer: ReturnType<typeof setTimeout> | undefined;
function markDirty(table: string, key: unknown) {
  if (suppressChangeTracking || key == null) return;
  if (table === "meta" && LOCAL_META.has(key as string)) return;
  const d = readDirty();
  d[JSON.stringify([table, key])] = ++counter;
  writeDirty(d);
  clearTimeout(notifyTimer);
  notifyTimer = setTimeout(() => listeners.forEach((l) => l()), 50);
}

// New records get IDs that can't clash between devices (time-based plus random), so the phone and the Mac
// can both create entries while apart.
// Each device has a fixed tag (last 3 digits); IDs from one device always increase, so they never repeat,
// and two devices only clash if they share a tag AND create something in the same millisecond.
const deviceTag = (() => {
  let t = Number(localStorage.getItem("ao:tag"));
  if (!t) { t = 1 + Math.floor(Math.random() * 999); localStorage.setItem("ao:tag", String(t)); }
  return t;
})();
let lastId = 0;
const newId = () => {
  let id = Date.now() * 1000 + deviceTag;
  if (id <= lastId) id = lastId + 1000;
  return (lastId = id);
};
for (const name of SYNC_TABLES) {
  const t = (db as any)[name] as Table<any, any>;
  const autoId = t.schema.primKey.auto;
  t.hook("creating", function (primKey: any, obj: any) {
    let key = primKey;
    if (key == null && autoId) { key = newId(); obj.id = key; }
    markDirty(name, key);
    return key == null ? undefined : key;
  });
  t.hook("updating", function (_mods: any, primKey: any) { markDirty(name, primKey); });
  t.hook("deleting", function (primKey: any) { markDirty(name, primKey); });
}

export async function getMeta<T = any>(key: string, fallback?: T): Promise<T> {
  const m = await db.meta.get(key);
  return (m?.value ?? fallback) as T;
}
export const setMeta = (key: string, value: any) => db.meta.put({ key, value });
