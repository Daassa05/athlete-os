// Pure calculations: readiness, trend weight, adaptive TDEE, training load, race prediction, HR zones, 1RM.
import type { CheckIn, Weight, LogEntry, Run, Workout, Hyrox, Profile, Exercise, WorkoutSet, Scan, DayPlan, Macros } from "../db/types";
import { addDays, diffDays, lastNDays, range, weekStart, dow, fromISO } from "./dates";

export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const sum = (a: number[]) => a.reduce((s, x) => s + x, 0);
export const avg = (a: number[]) => (a.length ? sum(a) / a.length : 0);
export const round = (v: number, d = 0) => { const p = 10 ** d; return Math.round(v * p) / p; };

/* ---------------- Readiness (0-100) ---------------- */
export interface Driver { label: string; impact: number; detail: string }
export interface Readiness { score: number; rec: "Train hard" | "Train as planned" | "Go easy" | "Rest"; recDetail: string; drivers: Driver[] }

export function readiness(c: CheckIn, baselineRhr: number): Readiness {
  // Each factor is scored 0..1, then weighted. Neutral is ~0.6 so drivers show +/- around it.
  const sleepH = c.sleepHours >= 8 ? 1 : c.sleepHours >= 7 ? 0.8 + (c.sleepHours - 7) * 0.2 : clamp((c.sleepHours - 4) / 3, 0, 1) * 0.8;
  const factors: { key: string; label: string; v: number; w: number; detail: string }[] = [
    { key: "sleep", label: "Sleep duration", v: sleepH, w: 25, detail: `${c.sleepHours} h` },
    { key: "quality", label: "Sleep quality", v: (c.sleepQuality - 1) / 4, w: 20, detail: `${c.sleepQuality}/5` },
    { key: "soreness", label: "Muscle soreness", v: (5 - c.soreness) / 4, w: 20, detail: `${c.soreness}/5` },
    { key: "energy", label: "Energy", v: (c.energy - 1) / 4, w: 20, detail: `${c.energy}/5` },
  ];
  if (c.rhr && baselineRhr) {
    const delta = c.rhr - baselineRhr; // +5 bpm above baseline is a real warning sign
    factors.push({ key: "rhr", label: "Resting HR", v: clamp(0.75 - delta * 0.1, 0, 1), w: 15, detail: `${c.rhr} bpm` });
  }
  const wsum = sum(factors.map((f) => f.w));
  const score = Math.round((sum(factors.map((f) => f.v * f.w)) / wsum) * 100);
  const drivers = factors
    .map((f) => ({ label: f.label, detail: f.detail, impact: Math.round(((f.v - 0.6) * f.w * 100) / wsum) }))
    .sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));
  let rec: Readiness["rec"], recDetail: string;
  if (score >= 80) { rec = "Train hard"; recDetail = "Green light for a key session: intervals, heavy sets or the long run."; }
  else if (score >= 62) { rec = "Train as planned"; recDetail = "Normal day. Stick to the plan and keep easy runs truly easy."; }
  else if (score >= 42) { rec = "Go easy"; recDetail = "Keep intensity low: shorter easy run or lighter gym session, stop 3 reps short."; }
  else { rec = "Rest"; recDetail = "Take a rest day or a 20-minute walk. Prioritise sleep and food."; }
  return { score, rec, recDetail, drivers };
}

/* ---------------- Weight trend ---------------- */
export interface TrendPoint { date: string; kg?: number; trend: number }
/** 7-day moving average over calendar days (uses weigh-ins that exist in the window). Gaps are interpolated. */
export function weightTrend(weights: Weight[], from?: string, to?: string): TrendPoint[] {
  if (!weights.length) return [];
  const byDate = new Map<string, number[]>();
  weights.forEach((w) => byDate.set(w.date, [...(byDate.get(w.date) || []), w.kg]));
  const dates = [...byDate.keys()].sort();
  const start = from ?? dates[0], end = to ?? dates[dates.length - 1];
  // Linear interpolation for days without a weigh-in, so sparse history still gives a smooth line.
  const known = dates.map((d) => ({ d, kg: avg(byDate.get(d)!) }));
  const interp = (d: string) => {
    let lo = known[0], hi = known[known.length - 1];
    for (const k of known) { if (k.d <= d) lo = k; if (k.d >= d) { hi = k; break; } }
    if (lo.d === hi.d) return lo.kg;
    const t = diffDays(d, lo.d) / diffDays(hi.d, lo.d);
    return lo.kg + (hi.kg - lo.kg) * t;
  };
  return range(start, end).map((d) => {
    const win = lastNDays(d, 7).filter((x) => x >= known[0].d && x <= known[known.length - 1].d).map(interp);
    const kgs = byDate.get(d);
    return { date: d, kg: kgs ? avg(kgs) : undefined, trend: win.length ? avg(win) : interp(d) };
  });
}

/** Weekly rate of change of the trend (kg/week, negative = losing), from a linear fit over `days`. */
export function trendRate(points: TrendPoint[], days = 14): number | null {
  const pts = points.slice(-days);
  if (pts.length < 7) return null;
  const xs = pts.map((_, i) => i), ys = pts.map((p) => p.trend);
  const mx = avg(xs), my = avg(ys);
  const slope = sum(xs.map((x, i) => (x - mx) * (ys[i] - my))) / sum(xs.map((x) => (x - mx) ** 2));
  return slope * 7;
}

/* ---------------- Nutrition ---------------- */
export const sumMacros = (items: Macros[]): Macros => ({
  kcal: sum(items.map((i) => i.kcal)), p: sum(items.map((i) => i.p)), c: sum(items.map((i) => i.c)), f: sum(items.map((i) => i.f)),
});

export type DayType = "high" | "normal" | "rest";
export function dayTypeOf(plan?: DayPlan, runs: Run[] = [], workoutNames: string[] = []): DayType {
  const longRun = runs.some((r) => r.type === "long" || r.sec > 75 * 60) || (plan?.run && (plan.run.type === "long" || plan.run.km >= 12));
  const legs = [plan?.gym, ...workoutNames].some((n) => n && /leg/i.test(n));
  if (longRun || legs || plan?.hyrox) return "high";
  if (plan?.rest && !runs.length && !workoutNames.length) return "rest";
  return "normal";
}

export interface Targets { kcal: number; kcalMin: number; kcalMax: number; p: number; c: number; f: number; dayType: DayType }
/** Daily targets with carb periodisation: +60 g carbs on high days, -50 g on rest days. */
export function targetsFor(profile: Profile, dayType: DayType): Targets {
  const adj = profile.carbCycling ? (dayType === "high" ? 60 : dayType === "rest" ? -50 : 0) : 0;
  const kcal = profile.kcalTarget + adj * 4;
  const f = profile.fatMin;
  const p = profile.proteinTarget;
  const c = Math.max(100, Math.round((kcal - p * 4 - f * 9) / 4));
  return { kcal, kcalMin: profile.kcalMin + adj * 4, kcalMax: profile.kcalMax + adj * 4, p, c, f, dayType };
}

/* ---------------- Adaptive TDEE (MacroFactor-style) ---------------- */
export interface TdeeEstimate {
  tdee: number; // estimated real expenditure
  avgIntake: number;
  loggedDays: number;
  trendChangeKg: number; // over window
  windowDays: number;
  ratePerWeek: number;
  suggestedKcal: number;
  suggestedRange: [number, number];
  confidence: "low" | "medium" | "high";
  note: string;
}
const KCAL_PER_KG = 7700;
export function adaptiveTdee(weights: Weight[], logs: LogEntry[], profile: Profile, end: string, prevTdee?: number, windowDays = 14): TdeeEstimate {
  const start = addDays(end, -(windowDays - 1));
  const byDay = new Map<string, number>();
  logs.filter((l) => l.date >= start && l.date <= end).forEach((l) => byDay.set(l.date, (byDay.get(l.date) || 0) + l.kcal));
  // Only count days that look fully logged (> 1200 kcal), so half-logged days don't fake a big deficit.
  const days = [...byDay.entries()].filter(([, k]) => k > 1200);
  const avgIntake = avg(days.map(([, k]) => k));
  const tp = weightTrend(weights.filter((w) => w.date <= end), undefined, end).filter((p) => p.date >= start);
  const prior = prevTdee ?? profile.initialTdee;
  let tdee = prior, change = 0, conf: TdeeEstimate["confidence"] = "low", note = "";
  const wInWindow = weights.filter((w) => w.date >= start && w.date <= end).length;
  if (days.length >= 5 && tp.length >= 7 && wInWindow >= 4) {
    change = tp[tp.length - 1].trend - tp[0].trend;
    const span = diffDays(tp[tp.length - 1].date, tp[0].date) || 1;
    const raw = avgIntake - (change * KCAL_PER_KG) / span;
    // Blend with the previous estimate so one noisy week can't swing it wildly.
    const weight = days.length >= 10 ? 0.6 : 0.4;
    tdee = prior * (1 - weight) + raw * weight;
    conf = days.length >= 10 && wInWindow >= 8 ? "high" : "medium";
    note = `Based on ${days.length} logged days and ${wInWindow} weigh-ins.`;
  } else {
    note = `Need at least 5 fully logged days and 4 weigh-ins in the last ${windowDays} days (have ${days.length} and ${wInWindow}). Using your starting estimate.`;
  }
  tdee = Math.round(tdee / 10) * 10;
  const mid = (profile.rateMinKg + profile.rateMaxKg) / 2;
  const deficit = (kg: number) => (kg * KCAL_PER_KG) / 7;
  const floor = kcalFloor(profile);
  const suggestedKcal = Math.max(floor, Math.round((tdee - deficit(mid)) / 10) * 10);
  const suggestedRange: [number, number] = [Math.max(floor, Math.round((tdee - deficit(profile.rateMaxKg)) / 10) * 10), Math.max(floor, Math.round((tdee - deficit(profile.rateMinKg)) / 10) * 10)];
  const ratePerWeek = trendRate(weightTrend(weights.filter((w) => w.date <= end), undefined, end)) ?? 0;
  return { tdee, avgIntake: Math.round(avgIntake), loggedDays: days.length, trendChangeKg: round(change, 2), windowDays, ratePerWeek: round(ratePerWeek, 2), suggestedKcal, suggestedRange, confidence: conf, note };
}

/** Lowest daily calories the app will ever suggest (set in Settings › Targets). */
export const kcalFloor = (p: { kcalFloor?: number }) => (p.kcalFloor && p.kcalFloor >= 1200 ? p.kcalFloor : 2100);

/* ---------------- Gym ---------------- */
/** Estimated 1RM: Epley, counting reps in reserve as reps you could have done. */
export const e1rm = (weight: number, reps: number, rir = 0) => (reps <= 0 || weight <= 0 ? 0 : round(weight * (1 + (reps + rir) / 30), 1));

export interface Progression { weight: number; repsTarget: string; reason: string }
/** Double progression: once every working set hits the top of the range, add weight and drop to the bottom. */
export function progression(ex: Exercise, lastSets: WorkoutSet[]): Progression | null {
  const sets = lastSets.filter((s) => s.done && s.weight > 0);
  if (!sets.length) return null;
  const topW = Math.max(...sets.map((s) => s.weight));
  const work = sets.filter((s) => s.weight === topW);
  const allTop = work.every((s) => s.reps >= ex.repMax);
  if (allTop) return { weight: round(topW + ex.increment, 2), repsTarget: `${ex.repMin}–${ex.repMin + 2}`, reason: `Hit ${ex.repMax}+ on all sets last time: add ${ex.increment} kg.` };
  const minReps = Math.min(...work.map((s) => s.reps));
  return { weight: topW, repsTarget: `${Math.min(minReps + 1, ex.repMax)}+`, reason: `Same weight, aim for one more rep on each set (range ${ex.repMin}–${ex.repMax}).` };
}

export function setsPerMuscle(workouts: Workout[], exercises: Map<number, Exercise>) {
  const out: Record<string, number> = {};
  workouts.forEach((w) => w.sets.filter((s) => s.done).forEach((s) => {
    const ex = exercises.get(s.exerciseId);
    if (!ex) return;
    out[ex.muscle] = (out[ex.muscle] || 0) + 1;
    ex.secondary.forEach((m) => (out[m] = (out[m] || 0) + 0.5));
  }));
  return out;
}

/* ---------------- Running ---------------- */
export const pace = (r: Pick<Run, "sec" | "km">) => (r.km > 0 ? r.sec / r.km : 0);
/** Riegel: T2 = T1 * (D2/D1)^1.06 */
export const riegel = (t1: number, d1: number, d2: number) => t1 * (d2 / d1) ** 1.06;

export function bestForPrediction(runs: Run[], end: string) {
  // Best recent effort: the run (>= 3 km, last 8 weeks) that predicts the fastest 10K.
  const recent = runs.filter((r) => r.km >= 3 && r.date >= addDays(end, -56) && r.date <= end);
  if (!recent.length) return null;
  return recent.reduce((best, r) => (riegel(r.sec, r.km, 10) < riegel(best.sec, best.km, 10) ? r : best));
}

export function bestEfforts(runs: Run[]) {
  const fastestOver = (km: number) => {
    const c = runs.filter((r) => r.km >= km);
    if (!c.length) return null;
    const r = c.reduce((b, x) => (pace(x) < pace(b) ? x : b));
    return { run: r, sec: pace(r) * km };
  };
  const longest = runs.length ? runs.reduce((b, x) => (x.km > b.km ? x : b)) : null;
  return { k1: fastestOver(1), k5: fastestOver(5), k10: fastestOver(10), half: fastestOver(21.0975), longest };
}

export interface HrZone { z: number; name: string; lo: number; hi: number; pct: [number, number] }
/** Karvonen (heart-rate reserve) zones. */
export function hrZones(maxHr: number, restHr: number): HrZone[] {
  const hrr = maxHr - restHr;
  const z: [string, number, number][] = [["Recovery", 0.5, 0.6], ["Easy / aerobic", 0.6, 0.7], ["Steady / tempo", 0.7, 0.8], ["Threshold", 0.8, 0.9], ["VO2 max", 0.9, 1]];
  return z.map(([name, a, b], i) => ({ z: i + 1, name, lo: Math.round(restHr + hrr * a), hi: Math.round(restHr + hrr * b), pct: [a, b] }));
}

export interface LoadInfo { acute: number; chronicWeekly: number; ratio: number | null; status: "high" | "low" | "ok" | "building"; message: string }
export function sessionLoads(runs: Run[], workouts: Workout[], hyrox: Hyrox[]) {
  const m = new Map<string, number>();
  const add = (d: string, v: number) => m.set(d, (m.get(d) || 0) + v);
  runs.forEach((r) => add(r.date, (r.sec / 60) * r.rpe));
  workouts.forEach((w) => { if (w.endedAt) add(w.date, ((w.endedAt - w.startedAt) / 60000) * (w.rpe ?? 7)); });
  hyrox.forEach((h) => add(h.date, (h.totalSec / 60) * h.rpe));
  return m;
}
export function trainingLoad(loads: Map<string, number>, end: string): LoadInfo {
  const acute = sum(lastNDays(end, 7).map((d) => loads.get(d) || 0));
  const chronic = sum(lastNDays(end, 28).map((d) => loads.get(d) || 0));
  const chronicWeekly = chronic / 4;
  const firstDay = [...loads.keys()].sort()[0];
  const historyDays = firstDay ? diffDays(end, firstDay) + 1 : 0;
  if (!chronicWeekly || historyDays < 21) return { acute, chronicWeekly, ratio: chronicWeekly ? acute / chronicWeekly : null, status: "building", message: "Building your baseline: the ratio becomes reliable after about 3 to 4 weeks of logging." };
  const ratio = acute / chronicWeekly;
  if (ratio > 1.3) return { acute, chronicWeekly, ratio, status: "high", message: `Load ratio ${ratio.toFixed(2)} is above 1.3: injury risk is higher. Hold volume or add an easy day.` };
  if (ratio < 0.8) return { acute, chronicWeekly, ratio, status: "low", message: `Load ratio ${ratio.toFixed(2)} is below 0.8: you may be losing fitness unless this is a planned deload.` };
  return { acute, chronicWeekly, ratio, status: "ok", message: `Load ratio ${ratio.toFixed(2)}: in the productive 0.8 to 1.3 range.` };
}

export function weeklyKm(runs: Run[], weeks: number, end: string) {
  const ws = weekStart(end);
  return Array.from({ length: weeks }, (_, i) => {
    const s = addDays(ws, -7 * (weeks - 1 - i)), e = addDays(s, 6);
    const km = sum(runs.filter((r) => r.date >= s && r.date <= e).map((r) => r.km));
    return { week: s, km: round(km, 1) };
  });
}
export function kmJumpWarning(runs: Run[], end: string): string | null {
  const w = weeklyKm(runs, 2, end);
  const [prev, cur] = [w[0].km, w[1].km];
  if (prev >= 5 && cur > prev * 1.1) return `This week is ${cur} km vs ${prev} km last week (+${Math.round((cur / prev - 1) * 100)}%). Keep weekly increases near 10%.`;
  return null;
}
export function shinWarning(runs: Run[], end: string): string | null {
  const bad = runs.filter((r) => r.date > addDays(end, -7) && r.date <= end && (r.shinPain ?? 0) >= 3);
  return bad.length >= 2 ? `Shin or calf pain of 3+ after ${bad.length} runs this week. Cut running volume by about a third, swap one run for the bike or rower, and keep doing the runner-legs work. See a physio if it lingers.` : null;
}

/* ---------------- Body ---------------- */
export function scanDerived(s: Scan) {
  const fatKg = s.fatKg ?? (s.fatPct != null ? (s.weight * s.fatPct) / 100 : undefined);
  const fatPct = fatKg != null ? (fatKg / s.weight) * 100 : s.fatPct;
  const ffm = s.fatFreeKg ?? (fatKg != null ? s.weight - fatKg : undefined);
  return {
    fatKg, fatPct, ffm,
    musclePct: s.muscleKg != null ? (s.muscleKg / s.weight) * 100 : undefined,
    waterPct: s.waterKg != null ? (s.waterKg / s.weight) * 100 : undefined,
    bonePct: s.boneKg != null ? (s.boneKg / s.weight) * 100 : undefined,
    icwPct: s.icwKg != null && s.waterKg ? (s.icwKg / s.waterKg) * 100 : undefined,
    ecwPct: s.ecwKg != null && s.waterKg ? (s.ecwKg / s.waterKg) * 100 : undefined,
  };
}
/** Scans are comparable when taken on a scheduled scan Saturday, in the morning. */
export function scanComparable(s: Scan, anchor: string) {
  const sat = dow(s.date) === 6;
  const onCycle = Math.abs(diffDays(s.date, anchor)) % 14 === 0;
  const morning = !s.time || Number(s.time.split(":")[0]) < 11;
  const reasons: string[] = [];
  if (!sat || !onCycle) reasons.push("not on a scheduled scan Saturday");
  if (!morning) reasons.push(`taken at ${s.time}, not fasted morning`);
  return { ok: reasons.length === 0, reasons };
}
export function nextScan(anchor: string, from: string) {
  // The anchor is the first scheduled scan; after it, every 14 days.
  let d = anchor;
  while (d < from) d = addDays(d, 14);
  return d;
}

/* ---------------- Streaks ---------------- */
export function streak(done: (d: string) => boolean, end: string, allowTodayMissing = true) {
  let n = 0, d = end;
  if (allowTodayMissing && !done(d)) d = addDays(d, -1);
  while (done(d) && n < 3650) { n++; d = addDays(d, -1); }
  return n;
}

export const weekdayIndex = (s: string) => (fromISO(s).getDay() + 6) % 7; // Mon = 0
