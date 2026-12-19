import { useState } from "react";
import { Sparkles, Loader2, Wand2 } from "lucide-react";
import { db } from "../../db/db";
import type { DayPlan, Run, RunType } from "../../db/types";
import { Sheet, Callout, cx, useToast } from "../../components/ui";
import { addDays, dayShort, fmtDate, today, weekStart } from "../../lib/dates";
import { aiStatus, askClaude, extractJSON } from "../../lib/ai";
import { avg, kmJumpWarning, readiness, sessionLoads, shinWarning, sum, trainingLoad, weeklyKm, round } from "../../lib/calc";

interface Ctx { start: string; busy: number[]; lastWeekKm: number; prevWeekKm: number; lastLong: number; readinessAvg: number | null; loadRatio: number | null; shin: boolean; jump: boolean; quality: "norwegian" | "tempo"; weeksToHalf: number }

async function gatherContext(start: string, busy: number[]): Promise<Ctx> {
  const t = today();
  const [runs, workouts, hyrox, checkins, profile, goals] = await Promise.all([db.runs.toArray(), db.workouts.toArray(), db.hyrox.toArray(), db.checkins.where("date").aboveOrEqual(addDays(t, -3)).toArray(), db.profile.get("me"), db.goals.toArray()]);
  const wk = weeklyKm(runs, 3, t);
  const recent = runs.filter((r) => r.date >= addDays(t, -21));
  const lastLong = Math.max(0, ...recent.map((r) => r.km));
  const lastQuality = runs.filter((r) => r.type === "norwegian" || r.type === "tempo").sort((a, b) => b.date.localeCompare(a.date))[0];
  const half = goals.find((g) => g.kind === "half");
  return {
    start, busy,
    lastWeekKm: Math.max(wk[1].km, wk[2].km), prevWeekKm: wk[0].km, lastLong,
    readinessAvg: checkins.length ? Math.round(avg(checkins.map((c) => readiness(c, profile?.restingHr ?? 56).score))) : null,
    loadRatio: trainingLoad(sessionLoads(runs, workouts, hyrox), t).ratio,
    shin: !!shinWarning(runs, t), jump: !!kmJumpWarning(runs, t),
    quality: lastQuality?.type === "norwegian" ? "tempo" : "norwegian",
    weeksToHalf: half ? Math.max(1, Math.round((new Date(half.date).getTime() - Date.now()) / (7 * 864e5))) : 20,
  };
}

/** Rule-based planner: the same logic the AI is asked to follow, so the app works without a key. */
export function ruleBasedWeek(c: Ctx): { days: DayPlan[]; summary: string } {
  let target = c.lastWeekKm ? Math.min(c.lastWeekKm * 1.1, c.lastWeekKm + 3) : 18;
  const reasons: string[] = [];
  if (c.shin) { target = c.lastWeekKm * 0.7; reasons.push("shin/calf pain flagged, so volume drops about 30%"); }
  else if ((c.loadRatio ?? 1) > 1.3 || (c.readinessAvg ?? 70) < 50) { target = c.lastWeekKm * 0.9; reasons.push("load ratio or readiness says hold back, so volume eases about 10%"); }
  else reasons.push(`volume builds about 10% from ${round(c.lastWeekKm, 1)} km`);
  target = round(Math.max(12, target), 0);
  const long = round(Math.min(Math.max(8, c.lastLong + (c.shin ? -1 : 1)), 20, target * 0.42), 0);
  const quality = c.quality === "norwegian" ? { type: "norwegian" as RunType, km: 8, note: "10 min warm-up, 4 × 4 min hard (RPE 8–9) with 3 min jog, cool-down" } : { type: "tempo" as RunType, km: 7, note: "2 km easy, 3 km at 5:35–5:45/km (comfortably hard), 2 km easy" };
  const easyTotal = Math.max(6, target - long - quality.km);
  const fourth = easyTotal > 14;
  const easyRuns = fourth ? [round(easyTotal / 3, 0), round(easyTotal / 3, 0), round(easyTotal / 3, 0)] : [round(easyTotal / 2, 0), round(easyTotal / 2, 0)];
  // Slots in priority order. Busy days get skipped and sessions slide to the next free day.
  type S = Omit<DayPlan, "date">;
  const slots: S[] = [
    { gym: "Push", run: { type: "easy", km: easyRuns[0], note: "Easy: 6:00–6:30/km, nose-breathing pace" } },
    { gym: "Pull", ...(fourth ? { run: { type: "easy" as RunType, km: easyRuns[2], note: "Short and easy" } } : {}) },
    { gym: "Runner Legs" },
    { gym: "Push", run: { ...quality } },
    { gym: "Pull", run: { type: "easy", km: easyRuns[1], note: "Easy, can hold a conversation" } },
    { run: { type: "long", km: long, note: `Long run at easy pace. Take 30–60 g carbs/hour if over 75 min.` } },
    { rest: true, note: "Rest: walk, mobility, sleep" },
  ];
  const days: DayPlan[] = [];
  const free = [0, 1, 2, 3, 4, 5, 6].filter((i) => !c.busy.includes(i));
  // Keep long run on the weekend if possible.
  const order = [...slots];
  const assigned: (S | null)[] = Array(7).fill(null);
  const longSlot = order.splice(5, 1)[0];
  const longDay = [5, 6, 4].find((i) => free.includes(i)) ?? free[free.length - 1];
  if (longDay != null) assigned[longDay] = longSlot;
  const rest = order.pop()!;
  let fi = 0;
  const freeLeft = free.filter((i) => i !== longDay);
  for (const s of order) { if (fi < freeLeft.length) assigned[freeLeft[fi++]] = s; }
  for (let i = 0; i < 7; i++) days.push({ date: addDays(c.start, i), ...(assigned[i] ?? (c.busy.includes(i) ? { rest: true, note: "Busy day" } : rest)) });
  const runs = days.filter((d) => d.run).map((d) => d.run!);
  const km = sum(runs.map((r) => r.km));
  const hardKm = sum(runs.filter((r) => r.type === "norwegian" || r.type === "tempo").map((r) => r.km * 0.4));
  return { days, summary: `Plan: ${round(km, 0)} km over ${runs.length} runs, long run ${long} km, ${Math.round((1 - hardKm / km) * 100)}% easy. Because ${reasons.join("; ")}. ${c.weeksToHalf} weeks to the half marathon.` };
}

export function WeekPlanner({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nextMon = addDays(weekStart(today()), 7);
  const [start, setStart] = useState(nextMon);
  const [busy, setBusy] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [plan, setPlan] = useState<{ days: DayPlan[]; summary: string; source: "ai" | "rules" } | null>(null);
  const [err, setErr] = useState("");
  const toast = useToast();

  const generate = async () => {
    setLoading(true); setErr("");
    const ctx = await gatherContext(start, busy);
    const fallback = ruleBasedWeek(ctx);
    try {
      if (!(await aiStatus()).ai) throw new Error("no-ai");
      const profile = await db.profile.get("me");
      const reply = await askClaude({
        effort: "medium",
        messages: [{ role: "user", content: `Build my training week starting Monday ${start} (7 days, ${start} to ${addDays(start, 6)}).
About me: ${profile?.gymSplit} ${profile?.notes} Easy pace 6:00–6:30/km, 5K in 28 min is quick. Runs 3–4x a week. Machines preferred.
Busy days (no training, mark rest): ${busy.map((i) => dayShort(addDays(start, i))).join(", ") || "none"}.
Data: last week ${ctx.lastWeekKm} km, week before ${ctx.prevWeekKm} km, longest recent run ${ctx.lastLong} km, average readiness last 3 days ${ctx.readinessAvg ?? "unknown"}/100, acute:chronic load ratio ${ctx.loadRatio?.toFixed(2) ?? "unknown"}, shin pain flag ${ctx.shin}, weekly km jump flag ${ctx.jump}. Half marathon in ${ctx.weeksToHalf} weeks, then marathon by end of 2027.
Rules: weekly km up at most ~10% (hold or cut if shin flag, load ratio > 1.3 or readiness < 50). 80/20: at least 80% of running time easy. One quality session max (alternate Norwegian 4x4 and tempo; last quality was ${ctx.quality === "tempo" ? "Norwegian 4x4" : "tempo"}). Long run progresses by 1–1.5 km toward 15–20 km. Gym: Push, Pull, Runner Legs, Push, Pull; put easy runs on 2 of the push/pull days; quality/long runs not the day after Runner Legs if avoidable. One full rest day.
Reply with JSON only: {"summary": "2-3 sentences on the week's logic", "days": [{"date":"YYYY-MM-DD","gym": "Push"|"Pull"|"Legs"|"Runner Legs"|null,"run": {"type":"easy"|"long"|"tempo"|"intervals"|"norwegian","km": number,"note": string}|null,"rest": boolean,"note": string}]}` }],
        maxTokens: 3000,
      });
      const j = extractJSON<{ summary: string; days: any[] }>(reply);
      if (!Array.isArray(j.days) || j.days.length !== 7) throw new Error("bad plan");
      const days: DayPlan[] = j.days.map((d, i) => ({ date: addDays(start, i), gym: d.gym || undefined, run: d.run && d.run.km ? { type: d.run.type, km: Number(d.run.km), note: d.run.note } : undefined, rest: !!d.rest, note: d.note }));
      // Safety net: never accept a >20% jump in planned km.
      const km = sum(days.map((d) => d.run?.km ?? 0));
      if (ctx.lastWeekKm > 5 && km > ctx.lastWeekKm * 1.2) throw new Error("AI plan jumped volume too much");
      setPlan({ days, summary: j.summary, source: "ai" });
    } catch (e: any) {
      setPlan({ ...fallback, source: "rules" });
      if (e?.message !== "no-ai") setErr(`AI plan not used (${e?.message}). Showing the rule-based plan.`);
    }
    setLoading(false);
  };

  const apply = async () => {
    if (!plan) return;
    await db.dayPlans.bulkPut(plan.days.map((d) => ({ ...d, example: false })));
    toast("Week added to your plan");
    setPlan(null); onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title="Plan a week" wide>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="label mr-1">Week of</span>
          {[weekStart(today()), nextMon].map((s) => <button key={s} className="chip" data-on={start === s} onClick={() => { setStart(s); setPlan(null); }}>{s === nextMon ? "Next week" : "This week"} · {fmtDate(s)}</button>)}
        </div>
        <div>
          <div className="label mb-2">Busy days (no training)</div>
          <div className="flex flex-wrap gap-1.5">
            {[0, 1, 2, 3, 4, 5, 6].map((i) => <button key={i} className="chip min-w-[52px] justify-center" data-on={busy.includes(i)} onClick={() => { setBusy(busy.includes(i) ? busy.filter((x) => x !== i) : [...busy, i]); setPlan(null); }}>{dayShort(addDays(start, i))}</button>)}
          </div>
        </div>
        <button className="btn btn-primary w-full" onClick={generate} disabled={loading}>{loading ? <Loader2 size={16} className="animate-spin" /> : <Wand2 size={16} />} Generate plan</button>
        {err && <Callout tone="warn">{err}</Callout>}
        {plan && (
          <>
            <Callout tone="info"><span className="mr-1 inline-flex items-center gap-1 font-semibold">{plan.source === "ai" ? <><Sparkles size={13} /> Claude</> : "Rule-based"}:</span>{plan.summary}</Callout>
            <div className="grid gap-2 md:grid-cols-7">
              {plan.days.map((d) => (
                <div key={d.date} className={cx("rounded-2xl border border-white/10 bg-white/[.04] p-3", d.rest && "opacity-70")}>
                  <div className="label">{dayShort(d.date)} {fmtDate(d.date).split(" ")[0]}</div>
                  {d.gym && <div className="mt-2 text-[13px] font-semibold text-violet-200">{d.gym}</div>}
                  {d.run && <div className="mt-1 text-[13px] font-semibold text-orange-200">{d.run.km} km {d.run.type === "norwegian" ? "4x4" : d.run.type}</div>}
                  {d.rest && <div className="mt-2 text-[13px] font-semibold text-emerald-200">Rest</div>}
                  <div className="mt-1 text-[11.5px] leading-snug t3">{d.run?.note || d.note}</div>
                </div>
              ))}
            </div>
            <button className="btn btn-primary w-full" onClick={apply}>Add to my plan</button>
          </>
        )}
      </div>
    </Sheet>
  );
}

export type { Run };
