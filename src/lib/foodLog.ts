import { db } from "../db/db";
import type { FoodItem, LogEntry, Macros, MealName } from "../db/types";
import { addDays, today } from "./dates";

export const MEALS: { id: MealName; label: string }[] = [
  { id: "breakfast", label: "Breakfast" }, { id: "lunch", label: "Lunch" }, { id: "preRun", label: "Pre-run" },
  { id: "postWorkout", label: "Post-workout" }, { id: "dinner", label: "Dinner" }, { id: "snack", label: "Snack" },
];
export const mealLabel = (m: MealName) => MEALS.find((x) => x.id === m)!.label;
/** The meal you're most likely logging right now. */
export const mealNow = (h = new Date().getHours()): MealName => (h < 11 ? "breakfast" : h < 15 ? "lunch" : h >= 18 && h < 23 ? "dinner" : "snack");

export const r1 = (v: number) => Math.round(v * 10) / 10;
type NewItem = Macros & { name: string; qty: number; serving: string; foodId?: number };

export async function logItems(date: string, meal: MealName, items: NewItem[]) {
  const now = Date.now();
  await db.logs.bulkAdd(items.map((i, k) => ({ date, meal, name: i.name, qty: i.qty, serving: i.serving, foodId: i.foodId, kcal: Math.round(i.kcal), p: r1(i.p), c: r1(i.c), f: r1(i.f), createdAt: now + k })));
}
export async function bumpFood(id: number) {
  const f = await db.foods.get(id);
  if (f) await db.foods.update(id, { uses: (f.uses || 0) + 1, lastUsed: today() });
}
/** What was eaten the day before, by meal. */
export async function dayBefore(date: string): Promise<LogEntry[]> {
  return (await db.logs.where("date").equals(addDays(date, -1)).toArray()).sort((a, b) => a.createdAt - b.createdAt);
}
export const copyLogs = (date: string, meal: MealName, items: LogEntry[]) => logItems(date, meal, items);

/** What a portion of a saved food is worth per 100 g, when its weight is known. */
export const per100 = (f: FoodItem): Macros => { const k = 100 / (f.servingG || 100); return { kcal: f.kcal * k, p: f.p * k, c: f.c * k, f: f.f * k }; };

export async function saveWeight(kg: number) {
  const t = today();
  const cur = await db.weights.where("date").equals(t).first();
  if (cur) await db.weights.update(cur.id!, { kg, example: false });
  else await db.weights.add({ date: t, kg });
}
