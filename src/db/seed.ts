import { db, setMeta, getMeta, setSuppress } from "./db";
import type { Profile, Scan, Weight, Run, Workout, WorkoutSet, LogEntry, MealName, FoodItem, DayPlan, Exercise, CheckIn, Checklist } from "./types";
import { EXERCISES, TEMPLATES } from "../lib/library";
import { addDays, today, weekStart, dow } from "../lib/dates";

// A neutral example athlete. Everyone edits this in Settings › About you and Targets.
const nextSaturday = () => { const t = today(); return addDays(t, (6 - dow(t) + 7) % 7 || 7); };
export const DEFAULT_PROFILE: Profile = {
  id: "me", name: "Athlete", age: 30, sex: "male", heightCm: 178, city: "",
  restingHr: 58, maxHr: 187, // Tanaka estimate 208 - 0.7 x age; edit if you know your real max
  kcalTarget: 2400, kcalMin: 2300, kcalMax: 2500, kcalFloor: 1900, proteinTarget: 160, fatMin: 60,
  rateMinKg: 0.3, rateMaxKg: 0.6, initialTdee: 2850,
  scanAnchor: "", creatineStart: "",
  gymSplit: "Example: Push / Pull / Legs / Upper / Lower + 1 long run. Runs on 2 gym days. Days are flexible.",
  notes: "Example notes for the coach: equipment you prefer, injuries to work around, races you're training for. Edit in Settings.",
  theme: "glass", stepsGoal: 8000, waterGoalL: 2.5, carbCycling: true,
};

// Example body data, relative to today and flagged as example (removed by "Clear example data").
const exampleWeights = (): Weight[] => [[-210, 88.4], [-160, 87.1], [-110, 85.6], [-70, 84.5], [-40, 83.6], [-20, 82.9]]
  .map(([d, kg]) => ({ date: addDays(today(), d), kg, example: true }));

const exampleScans = (): Scan[] => [
  { date: addDays(today(), -29), weight: 83.3, fatPct: 22, notes: "Example scan: only weight and body fat recorded.", example: true },
  {
    date: addDays(today(), -1), time: "08:15", weight: 81.8, fatKg: 17.2, fatFreeKg: 64.6, muscleKg: 61.4, waterKg: 47.0, icwKg: 28.0, ecwKg: 19.0,
    boneKg: 3.2, visceral: 6, bmr: 1850, tdee: 2870, metabolicAge: 28, bmi: 25.8, smi: 9.5, legScore: 84, cellular: 6.6,
    cellularSeg: { lTorso: 6.5, rTorso: 6.5, lArm: 6.3, rArm: 6.6, lLeg: 6.7, rLeg: 6.8, lowerTorso: 6.7 },
    proteinPct: 18, physique: "Standard",
    muscleSeg: { lArm: 3.5, rArm: 3.6, lLeg: 10.6, rLeg: 10.7, core: 33.0 },
    fatSeg: { lArm: 1.0, rArm: 1.0, lLeg: 2.3, rLeg: 2.3, core: 10.6 },
    notes: "Example scan.", example: true,
  },
];

const STARTER_FOODS: Omit<FoodItem, "id">[] = [
  { name: "Skyr / Greek yogurt (0%)", serving: "150 g", servingG: 150, kcal: 95, p: 16.5, c: 6, f: 0.3, uses: 9, favorite: true },
  { name: "Whey isolate", serving: "1 scoop (30 g)", servingG: 30, kcal: 112, p: 26, c: 1, f: 0.5, uses: 12, favorite: true },
  { name: "Rolled oats", serving: "60 g", servingG: 60, kcal: 225, p: 8, c: 36, f: 4.2, uses: 8 },
  { name: "Banana", serving: "1 banana", kcal: 105, p: 1.3, c: 27, f: 0.4, uses: 10 },
  { name: "Chicken breast", serving: "200 g", servingG: 200, kcal: 330, p: 62, c: 0, f: 7, uses: 7, favorite: true },
  { name: "Basmati rice (cooked)", serving: "250 g", servingG: 250, kcal: 300, p: 8.8, c: 62, f: 1, uses: 7 },
  { name: "Eggs", serving: "1 egg", servingG: 50, kcal: 72, p: 6.3, c: 0.4, f: 4.8, uses: 6 },
  { name: "Liquid egg whites", serving: "100 g", servingG: 100, kcal: 48, p: 11, c: 0.6, f: 0.2, uses: 6 },
  { name: "Sourdough toast", serving: "1 slice", servingG: 50, kcal: 120, p: 4.5, c: 23, f: 0.8, uses: 5 },
  { name: "Lean beef patty 5%", serving: "1 patty (100 g)", servingG: 100, kcal: 125, p: 21, c: 0, f: 5, uses: 4 },
  { name: "Wholewheat pasta (cooked)", serving: "250 g", servingG: 250, kcal: 370, p: 14, c: 70, f: 2.5, uses: 4 },
  { name: "Energy gel", serving: "1 gel", kcal: 90, p: 0, c: 22, f: 0, uses: 1 },
];

let seeding: Promise<boolean> | null = null;
export function seedIfEmpty() { return (seeding ??= doSeed()); }
async function doSeed() {
  if (await db.profile.get("me")) return false;
  setSuppress(true);
  try {
    await db.transaction("rw", [db.profile, db.weights, db.scans, db.exercises, db.templates, db.shoes, db.goals, db.foods, db.savedMeals, db.meta], async () => {
      await db.profile.put({ ...DEFAULT_PROFILE, scanAnchor: nextSaturday() });
      const ids = await db.exercises.bulkAdd(EXERCISES as Exercise[], { allKeys: true });
      const byName = new Map(EXERCISES.map((e, i) => [e.name, ids[i] as number]));
      await db.templates.bulkAdd(TEMPLATES.map((t) => ({ name: t.name, color: t.color, exercises: t.ex.map(([n, sets]) => ({ exerciseId: byName.get(n)!, sets })) })));
      await db.shoes.add({ name: "My running shoes", size: "", bought: addDays(today(), -60), price: 0, role: "Daily trainer (example: edit or replace)", startKm: 0 });
      await db.goals.bulkAdd([
        { name: "First half marathon", date: addDays(today(), 135), target: "Finish under 2:10 (6:10/km)", kind: "half", icon: "🏃" },
        { name: "First sprint triathlon", date: addDays(today(), 185), target: "750 m swim, 20 km bike, 5 km run: finish strong", kind: "sprintTri", icon: "🏊", progress: 10 },
        { name: "First Olympic triathlon", date: addDays(today(), 260), target: "1.5 km swim, 40 km bike, 10 km run", kind: "olympicTri", icon: "🚴", progress: 5 },
        { name: "First marathon", date: addDays(today(), 310), target: "Finish under 4:45", kind: "marathon", icon: "🏅" },
      ]);
      await db.foods.bulkAdd(STARTER_FOODS as FoodItem[]);
      await db.savedMeals.bulkAdd([
        { name: "Protein oats", uses: 5, items: [
          { name: "Rolled oats", qty: 1, serving: "60 g", kcal: 225, p: 8, c: 36, f: 4.2 },
          { name: "Whey isolate", qty: 1, serving: "1 scoop (30 g)", kcal: 112, p: 26, c: 1, f: 0.5 },
          { name: "Banana", qty: 1, serving: "1 banana", kcal: 105, p: 1.3, c: 27, f: 0.4 }] },
        { name: "Chicken & rice bowl", uses: 6, items: [
          { name: "Chicken breast", qty: 1, serving: "200 g", kcal: 330, p: 62, c: 0, f: 7 },
          { name: "Basmati rice (cooked)", qty: 1, serving: "250 g", kcal: 300, p: 8.8, c: 62, f: 1 },
          { name: "Vegetables", qty: 1, serving: "150 g", kcal: 50, p: 2.5, c: 9, f: 0.5 }] },
      ]);
      await setMeta("tdee", { value: DEFAULT_PROFILE.initialTdee, updated: "" });
    });
    await seedExamples();
  } finally {
    setSuppress(false);
  }
  return true;
}

// Deterministic pseudo-random so example data looks the same every time.
let seed = 42;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const jitter = (v: number, pct: number) => v * (1 + (rnd() * 2 - 1) * pct);
const r1 = (v: number) => Math.round(v * 10) / 10;

export async function seedExamples() {
  seed = 42;
  const t = today();
  const ex = await db.exercises.toArray();
  const templates = await db.templates.toArray();
  const exById = new Map(ex.map((e) => [e.id!, e]));

  // Older example weigh-ins and two example scans (skipped if you already have your own on those days).
  const real = new Set((await db.weights.toArray()).map((w) => w.date));
  await db.weights.bulkAdd(exampleWeights().filter((w) => !real.has(w.date)));
  if (!(await db.scans.count())) await db.scans.bulkAdd(exampleScans());
  // Daily example weigh-ins for the last 16 days (skips days that already have a real weigh-in).
  const weights: Weight[] = [];
  for (let i = 15; i >= 0; i--) {
    const d = addDays(t, -i);
    if (real.has(d)) continue;
    const base = 82.6 - (15 - i) * 0.07; // about -0.5 kg/week
    weights.push({ date: d, kg: r1(base + (rnd() - 0.5) * 0.5), example: true });
  }

  // Training history: 4 weeks following the split, with runs on two push/pull days + a long run.
  const runs: Run[] = [];
  const workouts: Workout[] = [];
  const plans: DayPlan[] = [];
  const pattern = ["Push", "Pull", "Runner Legs", "Push", "Pull", "LONG", "REST"]; // Mon..Sun
  const ws0 = addDays(weekStart(t), -21);
  const progressBump = (weekIdx: number) => weekIdx * 2.5;
  for (let day = 0; day < 28; day++) {
    const d = addDays(ws0, day);
    if (d > t) break;
    const p = pattern[day % 7];
    const weekIdx = Math.floor(day / 7);
    if (d === t) continue; // leave today open for real logging
    if (p === "LONG") {
      const km = [10, 11, 10, 12][weekIdx];
      runs.push({ date: d, km, sec: Math.round(km * jitter(392, 0.02)), type: weekIdx === 2 ? "norwegian" : "long", rpe: 6, avgHr: 152, shinPain: weekIdx === 1 ? 2 : 1, notes: weekIdx === 2 ? "4x4 min hard, 3 min easy jog" : "Steady, felt good", example: true });
    } else if (p !== "REST") {
      const tpl = templates.find((x) => x.name === p)!;
      const start = new Date(d + "T18:00:00").getTime();
      const sets: WorkoutSet[] = [];
      tpl.exercises.forEach((te) => {
        const e = exById.get(te.exerciseId)!;
        const baseW = e.isometric || e.equipment === "bodyweight" ? 0 : startWeight(e.name) + progressBump(weekIdx) * (e.increment >= 5 ? 2 : 0.5);
        for (let s = 0; s < te.sets; s++) {
          const reps = Math.min(e.repMax, e.repMin + weekIdx + (s === 0 ? 1 : 0));
          sets.push({ exerciseId: e.id!, weight: r1(baseW), reps, rir: s === te.sets - 1 ? 1 : 2, done: true });
        }
      });
      workouts.push({ date: d, name: p, startedAt: start, endedAt: start + (55 + Math.round(rnd() * 15)) * 60000, sets, rpe: 7, example: true });
      if ((p === "Push" && day % 7 === 0) || (p === "Pull" && day % 7 === 4)) {
        const tempo = day % 7 === 4 && weekIdx % 2 === 1;
        const km = tempo ? 5 : [6, 7, 7, 8][weekIdx];
        runs.push({ date: d, km, sec: Math.round(km * (tempo ? jitter(336, 0.01) : jitter(378, 0.02))), type: tempo ? "tempo" : "easy", rpe: tempo ? 8 : 4, avgHr: tempo ? 174 : 146, shinPain: weekIdx === 3 && day % 7 === 0 ? 3 : 1, example: true });
      }
    }
  }
  // This week's plan (Mon..Sun), editable.
  const ws = weekStart(t);
  pattern.forEach((p, i) => {
    const d = addDays(ws, i);
    const plan: DayPlan = { date: d, example: true };
    if (p === "LONG") plan.run = { type: "long", km: 12, note: "Conversational pace, 6:20-6:40/km" };
    else if (p === "REST") plan.rest = true;
    else plan.gym = p;
    if (i === 0) plan.run = { type: "easy", km: 7 };
    if (i === 4) plan.run = { type: "easy", km: 6 };
    plans.push(plan);
  });

  // Food logs for the last 14 days + breakfast and lunch today.
  const logs: LogEntry[] = [];
  const meals: [MealName, string, string, number, number, number, number][][] = [
    [["breakfast", "Protein oats (oats, whey, banana)", "1 bowl", 442, 35, 64, 5]],
    [["breakfast", "Eggs & sourdough", "2 eggs, 4 whites, 1 toast", 336, 30, 24, 10.5]],
  ];
  const lunches: [MealName, string, string, number, number, number, number][] = [
    ["lunch", "Chicken & rice bowl", "1 bowl", 680, 73, 71, 8.5],
    ["lunch", "Steak haché, pâtes complètes", "2 patties + 250 g", 620, 56, 70, 12.5],
    ["lunch", "Tuna wrap & salad", "2 wraps", 590, 48, 68, 13],
  ];
  const dinners: [MealName, string, string, number, number, number, number][] = [
    ["dinner", "Salmon, potatoes, veg", "1 plate", 720, 45, 60, 30],
    ["dinner", "Chicken stir-fry with rice", "1 plate", 690, 55, 82, 14],
    ["dinner", "Tarte flambée (half) + skyr", "1/2 tarte + 150 g", 545, 31, 51, 23],
    ["dinner", "Turkey pasta bolognese", "1 plate", 710, 52, 88, 14],
  ];
  for (let i = 13; i >= 0; i--) {
    const d = addDays(t, -i);
    const day: [MealName, string, string, number, number, number, number][] = [
      meals[i % 2][0], lunches[i % 3], dinners[i % 4],
      ["snack", "Skyr + whey", "150 g + 1 scoop", 207, 42, 7, 0.8],
      ["snack", "Granola, banana, peanut butter", "50 g + 1 + 1 tbsp", 425, 10, 63, 17],
    ];
    if (i % 3 === 0) day.push(["preRun", "Banana & dates", "1 + 2", 237, 2, 63, 0.4]);
    if (i % 2 === 1) day.push(["postWorkout", "Whey shake + rice cakes", "1 scoop + 3", 217, 28, 23, 1.4]);
    if (i % 5 === 2) day.push(["snack", "Dark chocolate", "20 g", 120, 1.6, 9, 8.5]);
    const items = i === 0 ? day.slice(0, 2) : day;
    items.forEach(([meal, name, serving, kcal, p, c, f], k) => logs.push({ date: d, meal, name, serving, qty: 1, kcal: Math.round(jitter(kcal, 0.06)), p: r1(jitter(p, 0.05)), c: r1(jitter(c, 0.06)), f: r1(f), createdAt: Date.now() - i * 86400000 + k, example: true }));
  }

  const checkins: CheckIn[] = [], checklist: Checklist[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = addDays(t, -i);
    checkins.push({ date: d, sleepHours: r1(6.4 + rnd() * 2), sleepQuality: 3 + Math.round(rnd()), soreness: 2 + Math.round(rnd() * 2), energy: 3 + Math.round(rnd() * 1.4), rhr: 55 + Math.round(rnd() * 4), example: true });
    checklist.push({ date: d, creatine: i !== 6, water: rnd() > 0.25, steps: 6500 + Math.round(rnd() * 5000), stepsDone: undefined, example: true });
  }

  await db.transaction("rw", [db.weights, db.runs, db.workouts, db.logs, db.checkins, db.checklist, db.dayPlans, db.hyrox], async () => {
    await db.weights.bulkAdd(weights);
    await db.runs.bulkAdd(runs);
    await db.workouts.bulkAdd(workouts);
    await db.logs.bulkAdd(logs);
    await db.checkins.bulkPut(checkins);
    await db.checklist.bulkPut(checklist.map((c) => ({ ...c, stepsDone: (c.steps ?? 0) >= 8000 })));
    await db.dayPlans.bulkPut(plans);
    await db.hyrox.add({
      date: addDays(t, -9), totalSec: 2280, rpe: 8, example: true, notes: "Half-HYROX sim",
      stations: [
        { name: "SkiErg 1000 m", detail: "", sec: 268 }, { name: "Run 1 km", detail: "", sec: 345 },
        { name: "Rowing 1000 m", detail: "", sec: 255 }, { name: "Run 1 km", detail: "", sec: 352 },
        { name: "Sled Push 50 m", detail: "100 kg", sec: 190 }, { name: "Farmers Carry 200 m", detail: "2x24 kg", sec: 150 },
        { name: "Sandbag Lunges 100 m", detail: "10 kg", sec: 330 }, { name: "Wall Balls 100", detail: "6 kg", sec: 390 },
      ],
    });
  });
  await setMeta("hasExamples", true);
}

function startWeight(name: string) {
  const m: Record<string, number> = {
    "Machine Chest Press": 60, "Incline Machine Press": 50, "Pec Deck Fly": 45, "Machine Shoulder Press": 40, "Cable Lateral Raise": 7.5,
    "Triceps Pushdown (rope)": 25, "Overhead Cable Triceps Extension": 20, "Lat Pulldown": 60, "Chest-Supported Machine Row": 55,
    "Single-Arm Cable Pulldown": 17.5, "Reverse Pec Deck": 35, "Face Pull": 22.5, "Machine Preacher Curl": 25, "Bayesian Cable Curl": 10,
    "Hack Squat": 60, "Romanian Deadlift (Smith)": 60, "Leg Extension": 50, "Seated Leg Curl": 45, "Hip Adduction Machine": 50,
    "Standing Calf Raise": 60, "Cable Crunch": 35, "Single-Leg Calf Raise (Smith)": 20, "Bulgarian Split Squat": 12, "Cable Hip Flexor March": 10,
    "Soleus Hold, bent knee (isometric, sec)": 0,
  };
  return m[name] ?? 20;
}

/** Remove everything flagged as example. Keeps your profile, your own weigh-ins and scans, foods, library, goals, shoes. */
export async function clearExamples() {
  const tables = [db.weights, db.scans, db.runs, db.workouts, db.logs, db.checkins, db.checklist, db.dayPlans, db.hyrox] as any[];
  await db.transaction("rw", tables, async () => {
    for (const t of tables) await t.filter((x: any) => !!x.example).delete();
  });
  await setMeta("hasExamples", false);
}

export const hasExamples = () => getMeta<boolean>("hasExamples", false);
