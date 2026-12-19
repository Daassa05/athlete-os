// Builds a data snapshot for the coach, plus rule-based review and answers used when there is no API key.
import { db, getMeta } from "../db/db";
import { addDays, lastNDays, today, fmtDate } from "./dates";
import { kcalFloor, adaptiveTdee, avg, kmJumpWarning, readiness, sessionLoads, shinWarning, sum, trainingLoad, trendRate, weightTrend, round, scanDerived } from "./calc";
import type { Profile } from "../db/types";

export interface Snapshot {
  period: { from: string; to: string };
  profile: Pick<Profile, "name" | "age" | "sex" | "heightCm" | "kcalTarget" | "kcalFloor" | "proteinTarget" | "rateMinKg" | "rateMaxKg" | "gymSplit" | "notes">;
  nutrition: { daysLogged: number; avgKcal: number; avgProtein: number; proteinDaysHit: number; prevAvgKcal: number };
  weight: { trendNow?: number; trendWeekAgo?: number; ratePerWeek: number | null; weighIns: number; tdee: number; tdeeConfidence: string };
  training: { gymSessions: number; hardSets: number; runs: number; km: number; prevKm: number; longestRun: number; hyrox: number; loadRatio: number | null; loadStatus: string; easyShare: number | null; warnings: string[] };
  recovery: { readinessAvg: number | null; sleepAvg: number | null; checkins: number; creatineDays: number };
  latestScan?: { date: string; weight: number; fatPct?: number; muscleKg?: number; visceral?: number };
}

export async function buildSnapshot(end = today(), days = 7): Promise<Snapshot> {
  const from = addDays(end, -(days - 1));
  const prevFrom = addDays(from, -days), prevTo = addDays(from, -1);
  const [profile, logs, weights, runs, workouts, hyrox, checkins, checklist, scans, tdeeMeta] = await Promise.all([
    db.profile.get("me"), db.logs.where("date").between(addDays(end, -30), end, true, true).toArray(), db.weights.toArray(),
    db.runs.toArray(), db.workouts.toArray(), db.hyrox.toArray(), db.checkins.where("date").between(from, end, true, true).toArray(),
    db.checklist.where("date").between(from, end, true, true).toArray(), db.scans.orderBy("date").toArray(), getMeta<{ value: number }>("tdee"),
  ]);
  const p = profile!;
  const dayK = (a: string, b: string) => lastNDays(b, (new Date(b).getTime() - new Date(a).getTime()) / 864e5 + 1).map((d) => ({ d, k: sum(logs.filter((l) => l.date === d).map((l) => l.kcal)), pr: sum(logs.filter((l) => l.date === d).map((l) => l.p)) })).filter((x) => x.k > 1200);
  const cur = dayK(from, end), prev = dayK(prevFrom, prevTo);
  const trend = weightTrend(weights, undefined, end);
  const tAt = (d: string) => trend.find((x) => x.date === d)?.trend;
  const inRange = <T extends { date: string }>(a: T[], f = from, t = end) => a.filter((x) => x.date >= f && x.date <= t);
  const wk = inRange(workouts).filter((w) => w.endedAt);
  const rr = inRange(runs);
  const r4 = runs.filter((x) => x.date > addDays(end, -28) && x.date <= end);
  const t4 = sum(r4.map((x) => x.sec));
  const est = adaptiveTdee(weights, logs, p, end, tdeeMeta?.value);
  const load = trainingLoad(sessionLoads(runs, workouts, hyrox), end);
  const warnings = [shinWarning(runs, end), kmJumpWarning(runs, end), load.status === "high" || load.status === "low" ? load.message : null].filter(Boolean) as string[];
  const ls = scans[scans.length - 1];
  return {
    period: { from, to: end },
    profile: { name: p.name, age: p.age, sex: p.sex, heightCm: p.heightCm, kcalTarget: p.kcalTarget, kcalFloor: p.kcalFloor, proteinTarget: p.proteinTarget, rateMinKg: p.rateMinKg, rateMaxKg: p.rateMaxKg, gymSplit: p.gymSplit, notes: p.notes },
    nutrition: { daysLogged: cur.length, avgKcal: Math.round(avg(cur.map((x) => x.k))), avgProtein: Math.round(avg(cur.map((x) => x.pr))), proteinDaysHit: cur.filter((x) => x.pr >= p.proteinTarget).length, prevAvgKcal: Math.round(avg(prev.map((x) => x.k))) },
    weight: { trendNow: tAt(end) && round(tAt(end)!, 2), trendWeekAgo: tAt(addDays(end, -7)) && round(tAt(addDays(end, -7))!, 2), ratePerWeek: trendRate(trend) != null ? round(trendRate(trend)!, 2) : null, weighIns: inRange(weights).length, tdee: est.tdee, tdeeConfidence: est.confidence },
    training: {
      gymSessions: wk.length, hardSets: sum(wk.map((w) => w.sets.length)), runs: rr.length, km: round(sum(rr.map((r) => r.km)), 1),
      prevKm: round(sum(inRange(runs, prevFrom, prevTo).map((r) => r.km)), 1), longestRun: Math.max(0, ...rr.map((r) => r.km)), hyrox: inRange(hyrox).length,
      loadRatio: load.ratio != null ? round(load.ratio, 2) : null, loadStatus: load.status,
      easyShare: t4 ? Math.round((sum(r4.filter((x) => x.type === "easy" || x.type === "long").map((x) => x.sec)) / t4) * 100) : null, warnings,
    },
    recovery: { readinessAvg: checkins.length ? Math.round(avg(checkins.map((c) => readiness(c, p.restingHr).score))) : null, sleepAvg: checkins.length ? round(avg(checkins.map((c) => c.sleepHours)), 1) : null, checkins: checkins.length, creatineDays: checklist.filter((c) => c.creatine).length },
    latestScan: ls ? { date: ls.date, weight: ls.weight, fatPct: scanDerived(ls).fatPct && round(scanDerived(ls).fatPct!, 1), muscleKg: ls.muscleKg, visceral: ls.visceral } : undefined,
  };
}

export function ruleReview(s: Snapshot): string {
  const good: string[] = [], fix: { score: number; text: string }[] = [];
  const n = s.nutrition, w = s.weight, t = s.training, r = s.recovery, p = s.profile;
  if (n.proteinDaysHit >= 5) good.push(`Protein on target ${n.proteinDaysHit} of 7 days, which is what protects muscle in a deficit.`);
  else fix.push({ score: 8 - n.proteinDaysHit, text: `Protein hit only ${n.proteinDaysHit} of 7 days. Add a fixed protein anchor: skyr + whey as a daily snack gets you ~40 g.` });
  if (w.ratePerWeek != null) {
    if (w.ratePerWeek <= -p.rateMinKg && w.ratePerWeek >= -p.rateMaxKg - 0.05) good.push(`Trend weight is falling ${Math.abs(w.ratePerWeek)} kg/week, right in the ${p.rateMinKg}–${p.rateMaxKg} target.`);
    else if (w.ratePerWeek > -p.rateMinKg) fix.push({ score: 6, text: `Weight trend is ${w.ratePerWeek > 0 ? "up" : "down"} ${Math.abs(w.ratePerWeek)} kg/week, slower than planned. Before cutting calories, check logging accuracy (oils, sauces, drinks) for a week; creatine water can also mask 0.5–1 kg of fat loss for a few weeks.` });
    else fix.push({ score: 5, text: `You are losing ${Math.abs(w.ratePerWeek)} kg/week, faster than planned. Eat about 150–200 kcal more to protect muscle and run quality.` });
  }
  if (t.gymSessions >= 4) good.push(`${t.gymSessions} gym sessions and ${t.hardSets} hard sets: the split is being followed.`);
  else if (t.gymSessions < 3) fix.push({ score: 4, text: `Only ${t.gymSessions} gym sessions. Even on a busy week, two full-body-ish sessions keep the muscle signal strong.` });
  if (t.km > 0) good.push(`${t.km} km over ${t.runs} runs${t.longestRun ? `, longest ${t.longestRun} km` : ""}.`);
  if (t.warnings.length) fix.push({ score: 9, text: t.warnings[0] });
  if (t.easyShare != null && t.easyShare < 75) fix.push({ score: 5, text: `Only ${t.easyShare}% of running was easy over 4 weeks. Slow the easy runs down (6:15–6:30/km) so the hard days can be hard.` });
  if (r.sleepAvg != null && r.sleepAvg < 7) fix.push({ score: 7, text: `Sleep averaged ${r.sleepAvg} h. Under 7 h hurts recovery, appetite control and muscle retention: aim for a fixed lights-out.` });
  else if (r.sleepAvg != null) good.push(`Sleep averaged ${r.sleepAvg} h.`);
  if (n.daysLogged < 5) fix.push({ score: 6, text: `Food logged on ${n.daysLogged} days: the adaptive TDEE needs 5+ full days a week to be accurate.` });
  fix.sort((a, b) => b.score - a.score);
  const focus = t.warnings.length ? "Hold running volume flat, keep every run easy, and do the runner-legs session." : `Keep running volume to about ${round(Math.max(t.km, 10) * 1.1, 0)} km, long run +1 km, and stay at ${p.kcalTarget.toLocaleString()} kcal with ${p.proteinTarget} g protein.`;
  return [
    `**Summary (${fmtDate(s.period.from)}–${fmtDate(s.period.to)})**`,
    `Training: ${t.gymSessions} gym sessions, ${t.runs} runs (${t.km} km${t.prevKm ? `, ${t.prevKm} km the week before` : ""})${t.hyrox ? `, ${t.hyrox} HYROX` : ""}. Load ratio ${t.loadRatio ?? "n/a"}.`,
    `Nutrition: ${n.avgKcal ? n.avgKcal.toLocaleString() : "–"} kcal and ${n.avgProtein || "–"} g protein on average (${n.daysLogged} days logged).`,
    `Weight: trend ${w.trendNow ?? "–"} kg (${w.ratePerWeek != null ? `${w.ratePerWeek > 0 ? "+" : ""}${w.ratePerWeek} kg/week` : "not enough data"}). Estimated TDEE ${w.tdee.toLocaleString()} kcal.`,
    `Recovery: readiness ${r.readinessAvg ?? "–"}, sleep ${r.sleepAvg ?? "–"} h, creatine ${r.creatineDays}/7 days.`,
    "",
    `**What went well**`,
    ...(good.length ? good.slice(0, 3).map((g) => `- ${g}`) : ["- You showed up and logged data. That is the base everything else builds on."]),
    "",
    `**One thing to fix**`,
    `- ${fix[0]?.text ?? "Nothing major. Keep doing exactly this."}`,
    "",
    `**Next week's focus**`,
    `- ${focus}`,
  ].join("\n");
}

export function ruleAnswer(q: string, s: Snapshot): string {
  const x = q.toLowerCase();
  const w = s.weight, n = s.nutrition, t = s.training, r = s.recovery;
  if (/stall|plateau|weight|not losing|scale|gain/.test(x)) {
    const parts = [`Your 7-day trend is ${w.trendNow ?? "–"} kg vs ${w.trendWeekAgo ?? "–"} a week ago (${w.ratePerWeek ?? "–"} kg/week).`];
    if (n.avgKcal && w.tdee) parts.push(`You averaged ${n.avgKcal.toLocaleString()} kcal against an estimated expenditure of ${w.tdee.toLocaleString()} kcal, a deficit of about ${Math.max(0, w.tdee - n.avgKcal)} kcal/day${w.tdee - n.avgKcal > 300 ? ", which should show up as loss over 2–3 weeks" : ""}.`);
    parts.push("Common reasons for a short stall: water from creatine (started in December), more carbs or salt, a hard leg day (muscle inflammation holds water), and unlogged oils or drinks. Judge it over 2–3 weeks of trend, not one week.");
    if (n.daysLogged < 5) parts.push(`Only ${n.daysLogged} days were fully logged, so the intake figure is uncertain.`);
    return parts.join(" ");
  }
  if (/protein/.test(x)) return `You averaged ${n.avgProtein} g protein and hit ${s.profile.proteinTarget} g on ${n.proteinDaysHit} of 7 days. About 1.6–2.2 g per kg of lean mass is the evidence-based range in a deficit; ${s.profile.proteinTarget} g fits that. Spread it over 4 meals of 35–45 g.`;
  if (/shin|calf|pain|injur/.test(x)) return `${t.warnings.find((w) => /shin/i.test(w)) ?? "No repeated shin pain flagged this week."} Keep weekly km increases near 10%, run most km easy, and keep the runner-legs work (tibialis raises, soleus holds, calf raises). Pain that changes your stride or lasts more than a few days needs a physio.`;
  if (/run|km|load|half|marathon|pace/.test(x)) return `This week: ${t.km} km over ${t.runs} runs (last week ${t.prevKm} km). Load ratio ${t.loadRatio ?? "n/a"} (${t.loadStatus}). ${t.easyShare != null ? `${t.easyShare}% of the last 4 weeks was easy running.` : ""} Next step toward the half: add about 1 km to the long run each week and keep 80% of running easy.`;
  if (/sleep|tired|readiness|recover|energy/.test(x)) return `Readiness averaged ${r.readinessAvg ?? "–"} with ${r.sleepAvg ?? "–"} h of sleep. If readiness sits under 60 for several days, cut one hard session and add 30–60 min of sleep before cutting more food.`;
  if (/calor|eat|kcal|deficit|tdee/.test(x)) return `Your estimated TDEE is ${w.tdee.toLocaleString()} kcal (${w.tdeeConfidence} confidence). Your target is ${s.profile.kcalTarget.toLocaleString()} kcal. For ${s.profile.rateMinKg}–${s.profile.rateMaxKg} kg/week you need roughly a 450–650 kcal daily deficit; never go below ${kcalFloor(s.profile).toLocaleString()} kcal with this much training.`;
  return `Here is your week: ${t.gymSessions} gym sessions, ${t.km} km running, ${n.avgKcal ? n.avgKcal.toLocaleString() + " kcal" : "intake not logged"} and ${n.avgProtein || "–"} g protein a day, weight trend ${w.ratePerWeek ?? "–"} kg/week. Ask about weight, protein, running, shins, sleep or calories. (Add an Anthropic API key in .env for full answers to any question.)`;
}
