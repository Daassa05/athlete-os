import { StravaReview } from "./parts/Strava";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo, useState } from "react";
import { Check, Dumbbell, Footprints, Moon, Pill, Droplets, Beef, Play, Plus, Flame, Zap } from "lucide-react";
import { db } from "../db/db";
import type { CheckIn } from "../db/types";
import { Card, CardHeader, CountUp, Rings, MacroBar, PageHead, Sheet, Field, Scale, Callout, cx, ACCENT, useToast } from "../components/ui";
import { DaySwitcher, useSwipeDays, type Route } from "../components/layout/Shell";
import { useDay, useDayData, useProfileSafe, useTargets } from "../lib/hooks";
import { readiness, streak, sum, weightTrend, trendRate, dayTypeOf } from "../lib/calc";
import { dayLong, fmtDate, today, addDays, fmtDuration } from "../lib/dates";
import { TrendSpark } from "./parts/TrendSpark";

export default function Today({ go }: { go: (r: Route) => void }) {
  const { date, setDate } = useDay();
  const profile = useProfileSafe();
  const d = useDayData(date);
  const tt = useTargets(date);
  const [checkinOpen, setCheckinOpen] = useState(false);
  const swipe = useSwipeDays(date, setDate);
  const toast = useToast();

  const history = useLiveQuery(async () => {
    const from = addDays(today(), -400);
    const [checklists, checkins, logs, weights] = await Promise.all([
      db.checklist.toArray(), db.checkins.where("date").aboveOrEqual(from).toArray(),
      db.logs.where("date").aboveOrEqual(from).toArray(), db.weights.toArray(),
    ]);
    const protein = new Map<string, number>();
    logs.forEach((l) => protein.set(l.date, (protein.get(l.date) || 0) + l.p));
    return { cl: new Map(checklists.map((c) => [c.date, c])), ci: new Map(checkins.map((c) => [c.date, c])), protein, weights };
  }, []);

  const r = d?.checkin ? readiness(d.checkin, profile.restingHr) : null;
  const t = tt?.targets, tot = tt?.totals;
  const proteinHit = !!(t && tot && tot.p >= t.p);

  const headline = useMemo(() => {
    if (!d || !t || !tot) return { title: "…", sub: "" };
    const kcalLeft = t.kcal - tot.kcal;
    const pLeft = Math.max(0, t.p - tot.p);
    const plan = d.plan;
    const planText = plan?.rest ? "Rest day" : [plan?.gym, plan?.run ? `${plan.run.km} km ${plan.run.type === "norwegian" ? "4x4" : plan.run.type} run` : "", plan?.hyrox ? "HYROX" : ""].filter(Boolean).join(" + ") || "No session planned";
    const isPast = date < today();
    if (isPast) {
      const done = [...d.workouts.map((w) => w.name), ...d.runs.map((x) => `${x.km} km run`)].join(" + ");
      return { title: `${proteinHit ? "Protein hit" : "Protein missed"}: ${Math.round(tot.p)} of ${t.p} g.`, sub: `${Math.round(tot.kcal).toLocaleString()} kcal eaten${done ? ` · ${done}` : ""}.` };
    }
    if (!r) return { title: `Morning, ${profile.name}. Check in to see your readiness.`, sub: `On the plan: ${planText}. It takes 20 seconds.` };
    if ((r.rec === "Go easy" || r.rec === "Rest") && plan?.run) return { title: `Easy day: recovery is low, keep the run short.`, sub: `Readiness ${r.score}. Swap the ${plan.run.km} km for ${Math.max(3, Math.round(plan.run.km * 0.6))} km easy, or rest.` };
    if (r.rec === "Rest") return { title: "Rest day: your body is asking for it.", sub: `Readiness ${r.score}. Walk, eat your protein, sleep early.` };
    if (proteinHit) return { title: `Protein hit. ${Math.round(tot.p)} of ${t.p} g.`, sub: kcalLeft > 0 ? `${Math.round(kcalLeft).toLocaleString()} kcal left in today's budget.` : `${Math.round(-kcalLeft)} kcal over target.` };
    if (r.rec === "Train hard") return { title: `Green light. ${planText} today.`, sub: `Readiness ${r.score}. ${Math.round(pLeft)} g protein and ${Math.max(0, Math.round(kcalLeft)).toLocaleString()} kcal to go.` };
    return { title: `${r.rec}: ${planText.toLowerCase()}.`, sub: `Readiness ${r.score}. ${Math.round(pLeft)} g protein and ${Math.max(0, Math.round(kcalLeft)).toLocaleString()} kcal to go.` };
  }, [d, t, tot, r, date, profile.name, proteinHit]);

  const cl = d?.checklist;
  const toggle = async (key: "creatine" | "water" | "stepsDone") => {
    const cur = (await db.checklist.get(date)) || { date };
    await db.checklist.put({ ...cur, [key]: !(cur as any)[key] });
  };

  const items = history ? [
    { key: "creatine", label: "Creatine 5–6 g", icon: Pill, done: !!cl?.creatine, manual: true, streak: streak((x) => !!history.cl.get(x)?.creatine, date) },
    { key: "protein", label: `Protein ${t?.p ?? 170} g`, icon: Beef, done: proteinHit, manual: false, streak: streak((x) => (history.protein.get(x) || 0) >= profile.proteinTarget, date) },
    { key: "stepsDone", label: `${(profile.stepsGoal / 1000).toFixed(0)}k+ steps`, icon: Footprints, done: !!cl?.stepsDone, manual: true, streak: streak((x) => !!history.cl.get(x)?.stepsDone, date) },
    { key: "water", label: `Water ${profile.waterGoalL} L`, icon: Droplets, done: !!cl?.water, manual: true, streak: streak((x) => !!history.cl.get(x)?.water, date) },
    { key: "sleep", label: "Sleep 7 h+", icon: Moon, done: (d?.checkin?.sleepHours ?? 0) >= 7, manual: false, streak: streak((x) => (history.ci.get(x)?.sleepHours ?? 0) >= 7, date) },
  ] : [];

  const trend = useMemo(() => (history ? weightTrend(history.weights, addDays(today(), -42), today()) : []), [history]);
  const rate = trendRate(trend);
  const dt = d ? dayTypeOf(d.plan, d.runs, d.workouts.map((w) => w.name)) : "normal";

  const startGym = (name: string) => { sessionStorage.setItem("ao:start", name); go("training"); };
  const logRun = () => { sessionStorage.setItem("ao:logrun", "1"); go("training"); };

  return (
    <div {...swipe}>
      <PageHead
        eyebrow={`${dayLong(date)} · ${fmtDate(date, true)}`}
        title={headline.title}
        sub={headline.sub}
        right={<DaySwitcher date={date} setDate={setDate} />}
      />

      <StravaReview compact className="mb-4 max-w-xl" />

      {/* Phones: one list in this order. Tablets: two columns. Wide screens: three columns that each fill up on their own. */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 xl:items-start">
        <div className="contents xl:flex xl:flex-col xl:gap-4">
        {/* Readiness */}
        <Card className="order-1 xl:order-none" accent="rec" delay={0.02}>
          <CardHeader label="Readiness" accent="rec" right={<button className="btn btn-sm" onClick={() => setCheckinOpen(true)}>{d?.checkin ? "Edit" : "Check in"}</button>} />
          {r ? (
            <div className="flex items-center gap-5">
              <Rings size={132} stroke={12} rings={[{ value: r.score, max: 100, accent: "rec" }]}>
                <CountUp value={r.score} className="num text-[44px]" />
                <span className="text-[12px] t3">of 100</span>
              </Rings>
              <div className="min-w-0 flex-1">
                <div className="text-[19px] font-semibold tracking-tight" style={{ color: ACCENT.rec.b }}>{r.rec}</div>
                <p className="mt-1 text-[13px] leading-snug t2">{r.recDetail}</p>
              </div>
            </div>
          ) : (
            <button onClick={() => setCheckinOpen(true)} className="flex w-full items-center gap-5 text-left">
              <Rings size={132} stroke={12} rings={[{ value: 0, max: 100, accent: "rec" }]}><Zap size={26} className="text-white/40" /></Rings>
              <div><div className="text-[17px] font-semibold">20-second check-in</div><p className="mt-1 text-[13px] t2">Sleep, soreness and energy give you a 0–100 readiness score and a recommendation.</p></div>
            </button>
          )}
          {r && (
            <div className="mt-5 space-y-2">
              <div className="label">What drove it</div>
              {r.drivers.map((x) => (
                <div key={x.label} className="flex items-center gap-3 text-[13px]">
                  <span className="w-[104px] flex-none t2">{x.label}</span>
                  <div className="relative h-1.5 flex-1 rounded-full bg-white/[.06]">
                    <div className="absolute top-0 h-full rounded-full" style={{ left: x.impact >= 0 ? "50%" : `${50 + Math.max(-50, x.impact * 2.5)}%`, width: `${Math.min(50, Math.abs(x.impact) * 2.5)}%`, background: x.impact >= 0 ? `linear-gradient(90deg, ${ACCENT.rec.a}, ${ACCENT.rec.b})` : "linear-gradient(90deg,#ff6b6b,#ffb199)" }} />
                    <div className="absolute left-1/2 top-[-3px] h-[12px] w-px bg-white/25" />
                  </div>
                  <span className="w-16 flex-none text-right tabular-nums t3">{x.detail}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Week at a glance */}
        <WeekGlance date={date} />
        </div>
        <div className="contents xl:flex xl:flex-col xl:gap-4">
        {/* Calories */}
        <Card className="order-2 xl:order-none" accent="nutri" delay={0.06} pulse={proteinHit} onClick={() => go("nutrition")}>
          <CardHeader label="Fuel" accent="nutri" right={<span className="text-[13px] t3">{dt === "high" ? "High-carb day" : dt === "rest" ? "Rest day: lower carbs" : "Normal day"}</span>} />
          {t && tot && (
            <div className="flex items-center gap-5">
              <Rings size={132} stroke={11} gap={4} rings={[{ value: tot.kcal, max: t.kcal, accent: "nutri" }, { value: tot.p, max: t.p, accent: "rec" }]}>
                <CountUp value={Math.round(tot.kcal)} className="num text-[30px]" />
                <span className="mt-1 text-[12px] t3">of {t.kcal.toLocaleString()}</span>
              </Rings>
              <div className="min-w-0 flex-1 space-y-3">
                <MacroBar label="Protein" value={tot.p} target={t.p} accent="rec" />
                <MacroBar label="Carbs" value={tot.c} target={t.c} accent="nutri" />
                <MacroBar label="Fat" value={tot.f} target={t.f} accent="run" floor />
              </div>
            </div>
          )}
          {t && tot && <div className="mt-4 text-[13px] t3">Range {t.kcalMin.toLocaleString()}–{t.kcalMax.toLocaleString()} kcal · {tot.kcal < t.kcalMin ? `${Math.round(t.kcalMin - tot.kcal).toLocaleString()} to reach the range` : tot.kcal > t.kcalMax ? `${Math.round(tot.kcal - t.kcalMax)} over the range` : "in range"}</div>}
        </Card>

        {/* Weight trend */}
        <Card className="order-5 xl:order-none" accent="run" delay={0.18} onClick={() => go("body")}>
          <CardHeader label="Weight trend" accent="run" right={<span className="text-[13px] t3">7-day average</span>} />
          {trend.length > 0 && (
            <>
              <div className="flex items-baseline gap-2">
                <CountUp value={trend[trend.length - 1].trend} decimals={1} className="num text-[44px]" />
                <span className="t3">kg</span>
                {rate != null && <span className={cx("ml-auto text-[14px] font-medium", rate <= -profile.rateMinKg && rate >= -profile.rateMaxKg - 0.1 ? "text-emerald-300" : "text-amber-300")}>{rate > 0 ? "+" : ""}{rate.toFixed(2)} kg/wk</span>}
              </div>
              <div className="mt-3 h-[90px]"><TrendSpark data={trend} /></div>
              <div className="mt-2 text-[13px] t3">Goal pace: −{profile.rateMinKg} to −{profile.rateMaxKg} kg/week</div>
            </>
          )}
        </Card>

        </div>
        <div className="contents xl:flex xl:flex-col xl:gap-4">
        {/* Plan */}
        <Card className="order-3 xl:order-none" accent="gym" delay={0.1}>
          <CardHeader label={date === today() ? "Today's plan" : "Plan"} accent="gym" right={<button className="btn btn-sm" onClick={() => go("plan")}>Week</button>} />
          {d && (
            <div className="space-y-3">
              {d.plan?.gym && (
                <PlanRow icon={<Dumbbell size={18} />} accent="gym" title={`${d.plan.gym} session`} sub={d.workouts.some((w) => w.name === d.plan!.gym) ? "Done ✓" : "Gym · machines"}
                  action={!d.workouts.length && date === today() ? <button className="btn btn-sm" onClick={() => startGym(d.plan!.gym!)}><Play size={14} /> Start</button> : undefined} />
              )}
              {d.plan?.run && (
                <PlanRow icon={<Footprints size={18} />} accent="run" title={`${d.plan.run.km} km ${labelRun(d.plan.run.type)}`} sub={d.plan.run.note || (d.plan.run.type === "easy" || d.plan.run.type === "long" ? "Easy effort: 6:00–6:30/km, can hold a chat" : "Quality session")}
                  action={!d.runs.length && date === today() ? <button className="btn btn-sm" onClick={logRun}><Plus size={14} /> Log</button> : undefined} />
              )}
              {d.plan?.rest && <PlanRow icon={<Moon size={18} />} accent="rec" title="Rest day" sub="Walk, mobility, sleep. Carbs slightly lower today." />}
              {!d.plan && <p className="text-[14px] t2">Nothing planned. Your schedule is flexible: pick something on the Plan tab, or start a session now.</p>}
              {d.workouts.filter((w) => w.name !== d.plan?.gym).map((w) => <PlanRow key={w.id} icon={<Dumbbell size={18} />} accent="gym" title={w.name} sub={`Done · ${w.sets.filter((s) => s.done).length} sets`} />)}
              {d.runs.map((x) => <PlanRow key={x.id} icon={<Footprints size={18} />} accent="run" title={`${x.km} km ${labelRun(x.type)} ✓`} sub={`${fmtDuration(x.sec)} · ${fmtDuration(x.sec / x.km)}/km`} />)}
              {d.plan?.run && (d.plan.run.type === "long" && d.plan.run.km * 6.3 > 75) && (
                <Callout tone="info">Run over 75 min: take 30–60 g carbs per hour (a gel or 2–3 dates every 25–30 min), and have a carb-rich meal 2–3 h before.</Callout>
              )}
              {!d.plan && date === today() && (
                <div className="flex flex-wrap gap-2">{["Push", "Pull", "Legs", "Runner Legs"].map((n) => <button key={n} className="chip" onClick={() => startGym(n)}>{n}</button>)}<button className="chip" onClick={logRun}>Log run</button></div>
              )}
            </div>
          )}
        </Card>

        {/* Checklist */}
        <Card className="order-4 xl:order-none" accent="rec" delay={0.14}>
          <CardHeader label="Daily checklist" accent="rec" right={<span className="text-[13px] t3">{items.filter((i) => i.done).length}/{items.length}</span>} />
          <div className="space-y-1">
            {items.map((it) => (
              <button key={it.key} disabled={!it.manual} onClick={() => it.manual && toggle(it.key as any)}
                className={cx("flex min-h-[48px] w-full items-center gap-3 rounded-2xl px-2 text-left transition-colors", it.manual && "hover:bg-white/5 active:scale-[0.99]")}>
                <span className={cx("flex h-7 w-7 flex-none items-center justify-center rounded-full border transition-all", it.done ? "border-transparent" : "border-white/20")} style={it.done ? { background: `linear-gradient(135deg, ${ACCENT.rec.a}, ${ACCENT.rec.b})`, boxShadow: `0 0 12px ${ACCENT.rec.glow}` } : undefined}>
                  {it.done ? <Check size={15} className="text-[#06281c]" strokeWidth={3} /> : <it.icon size={14} className="text-white/45" />}
                </span>
                <span className={cx("flex-1 text-[15px]", it.done ? "text-white" : "t2")}>{it.label}{!it.manual && <span className="ml-1.5 text-[12px] t3">auto</span>}</span>
                <span className={cx("flex items-center gap-1 text-[13px] tabular-nums", it.streak > 0 ? "text-orange-300/90" : "t3")}><Flame size={13} />{it.streak}</span>
              </button>
            ))}
          </div>
        </Card>

        </div>
      </div>

      <CheckInSheet open={checkinOpen} onClose={() => setCheckinOpen(false)} date={date} initial={d?.checkin} onSaved={(s) => toast(`Readiness ${s}`)} baselineRhr={profile.restingHr} />
    </div>
  );
}

export const labelRun = (t: string) => ({ easy: "easy run", long: "long run", tempo: "tempo run", intervals: "intervals", norwegian: "Norwegian 4x4", race: "race" } as Record<string, string>)[t] ?? t;

function PlanRow({ icon, title, sub, action, accent }: { icon: React.ReactNode; title: string; sub: string; action?: React.ReactNode; accent: "gym" | "run" | "rec" }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-white/[.07] bg-white/[.04] p-3">
      <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl" style={{ background: `linear-gradient(135deg, ${ACCENT[accent].a}33, ${ACCENT[accent].b}22)`, color: ACCENT[accent].b }}>{icon}</span>
      <div className="min-w-0 flex-1"><div className="truncate text-[15px] font-medium">{title}</div><div className="truncate text-[13px] t3">{sub}</div></div>
      {action}
    </div>
  );
}

function WeekGlance({ date }: { date: string }) {
  const data = useLiveQuery(async () => {
    const from = addDays(date, -6);
    const [runs, workouts] = await Promise.all([db.runs.where("date").between(from, date, true, true).toArray(), db.workouts.where("date").between(from, date, true, true).toArray()]);
    return { km: sum(runs.map((r) => r.km)), runs: runs.length, sessions: workouts.length, sets: sum(workouts.map((w) => w.sets.filter((s) => s.done).length)) };
  }, [date]);
  return (
    <Card accent="gym" delay={0.22} className="order-6 xl:order-none">
      <CardHeader label="Last 7 days" accent="gym" />
      {data && (
        <div className="grid grid-cols-2 gap-5">
          <div><div className="label mb-1">Running</div><div className="flex items-baseline gap-1"><CountUp value={data.km} decimals={1} className="num text-[36px]" /><span className="t3 text-[13px]">km</span></div><div className="text-[13px] t3">{data.runs} runs</div></div>
          <div><div className="label mb-1">Gym</div><div className="flex items-baseline gap-1"><CountUp value={data.sessions} className="num text-[36px]" /><span className="t3 text-[13px]">sessions</span></div><div className="text-[13px] t3">{data.sets} hard sets</div></div>
        </div>
      )}
    </Card>
  );
}

export function CheckInSheet({ open, onClose, date, initial, onSaved, baselineRhr }: { open: boolean; onClose: () => void; date: string; initial?: CheckIn; onSaved?: (score: number) => void; baselineRhr: number }) {
  const [v, setV] = useState<CheckIn>(initial ?? { date, sleepHours: 7.5, sleepQuality: 3, soreness: 2, energy: 3 });
  const [rhr, setRhr] = useState(initial?.rhr ? String(initial.rhr) : "");
  useEffect(() => { if (open) { setV(initial ?? { date, sleepHours: 7.5, sleepQuality: 3, soreness: 2, energy: 3 }); setRhr(initial?.rhr ? String(initial.rhr) : ""); } }, [open, date]); // eslint-disable-line
  const preview = readiness({ ...v, rhr: rhr ? Number(rhr) : undefined }, baselineRhr);
  const save = async () => {
    const rec = { ...v, date, rhr: rhr ? Number(rhr) : undefined, example: false };
    await db.checkins.put(rec);
    onSaved?.(preview.score);
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Morning check-in">
      <div className="space-y-5">
        <Field label={`Sleep · ${v.sleepHours} h`}>
          <input type="range" min={3} max={11} step={0.25} value={v.sleepHours} onChange={(e) => setV({ ...v, sleepHours: Number(e.target.value) })} className="w-full accent-emerald-300" />
        </Field>
        <Field label="Sleep quality"><Scale value={v.sleepQuality} onChange={(x) => setV({ ...v, sleepQuality: x })} labels={["Awful", "Great"]} /></Field>
        <Field label="Muscle soreness"><Scale value={v.soreness} onChange={(x) => setV({ ...v, soreness: x })} labels={["None", "Very sore"]} /></Field>
        <Field label="Energy"><Scale value={v.energy} onChange={(x) => setV({ ...v, energy: x })} labels={["Drained", "Buzzing"]} /></Field>
        <Field label="Resting heart rate (optional)" hint={`Your baseline is ${baselineRhr} bpm.`}><input className="input" inputMode="numeric" placeholder="e.g. 56" value={rhr} onChange={(e) => setRhr(e.target.value.replace(/\D/g, ""))} /></Field>
        <div className="flex items-center justify-between rounded-2xl bg-white/5 p-4">
          <div><div className="label">Readiness</div><div className="num text-[34px]">{preview.score}</div></div>
          <div className="text-right text-[15px] font-semibold" style={{ color: ACCENT.rec.b }}>{preview.rec}</div>
        </div>
        <button className="btn btn-primary w-full" onClick={save}>Save check-in</button>
      </div>
    </Sheet>
  );
}
