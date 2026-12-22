import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo, useState } from "react";
import { Bar as RBar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { History, Plus, Trash2, BookmarkPlus, TrendingDown } from "lucide-react";
import { db, getMeta, setMeta } from "../db/db";
import type { LogEntry, MealName } from "../db/types";
import { Card, CardHeader, CountUp, Rings, MacroBar, PageHead, Sheet, Field, NumInput, Callout, GlassTooltip, cx, ACCENT, useToast } from "../components/ui";
import { DaySwitcher, useSwipeDays } from "../components/layout/Shell";
import { useDay, useDayData, useProfileSafe, useTargets } from "../lib/hooks";
import { kcalFloor, adaptiveTdee, sum } from "../lib/calc";
import { addDays, dayShort, fmtDate, lastNDays, today, diffDays } from "../lib/dates";
import { FoodSheet, MEALS } from "./parts/FoodSheet";
import { copyLogs, dayBefore, mealLabel, mealNow } from "../lib/foodLog";

export default function Nutrition() {
  const { date, setDate } = useDay();
  const profile = useProfileSafe();
  const d = useDayData(date);
  const tt = useTargets(date);
  const swipe = useSwipeDays(date, setDate);
  const [sheet, setSheet] = useState<MealName | null>(null);
  const [edit, setEdit] = useState<LogEntry | null>(null);
  const before = useLiveQuery(() => dayBefore(date), [date]) ?? [];
  const toast = useToast();
  const t = tt?.targets, tot = tt?.totals;

  const headline = useMemo(() => {
    if (!t || !tot) return { title: "…", sub: "" };
    const pLeft = Math.round(t.p - tot.p);
    if (!tot.kcal) return { title: "Nothing logged yet.", sub: `Target ${t.kcalMin.toLocaleString()}–${t.kcalMax.toLocaleString()} kcal and ${t.p} g protein.` };
    if (pLeft <= 0) return { title: `Protein hit. ${Math.round(tot.p)} of ${t.p} g.`, sub: `${Math.round(tot.kcal).toLocaleString()} kcal eaten, target ${t.kcalMin.toLocaleString()}–${t.kcalMax.toLocaleString()}.` };
    return { title: `${Math.round(tot.kcal).toLocaleString()} kcal in. ${pLeft} g protein to go.`, sub: `Target ${t.kcalMin.toLocaleString()}–${t.kcalMax.toLocaleString()} kcal · ${t.dayType === "high" ? "high-carb training day" : t.dayType === "rest" ? "rest day, a little lower on carbs" : "normal day"}.` };
  }, [t, tot]);

  const byMeal = useMemo(() => {
    const m = new Map<MealName, LogEntry[]>();
    d?.logs.sort((a, b) => a.createdAt - b.createdAt).forEach((l) => m.set(l.meal, [...(m.get(l.meal) || []), l]));
    return m;
  }, [d]);

  const proteinHit = !!(t && tot && tot.p >= t.p);

  return (
    <div {...swipe}>
      <PageHead eyebrow="Nutrition" title={headline.title} sub={headline.sub} right={<DaySwitcher date={date} setDate={setDate} />} />

      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr] lg:items-start">
        <div className="min-w-0 space-y-4">
        <Card accent="nutri" pulse={proteinHit}>
          <CardHeader label="Today's fuel" accent="nutri" />
          {t && tot && (
            <div className="flex flex-col items-center gap-6 sm:flex-row">
              <Rings size={196} stroke={15} gap={5} rings={[{ value: tot.kcal, max: t.kcal, accent: "nutri" }, { value: tot.p, max: t.p, accent: "rec" }, { value: tot.c, max: t.c, accent: "gym" }]}>
                <CountUp value={Math.round(tot.kcal)} className="num text-[34px]" />
                <span className="mt-1 text-[12px] t3">of {t.kcal.toLocaleString()}</span>
              </Rings>
              <div className="w-full flex-1 space-y-4">
                <MacroBar label="Protein" value={tot.p} target={t.p} accent="rec" />
                <MacroBar label="Carbs" value={tot.c} target={t.c} accent="gym" />
                <MacroBar label="Fat" value={tot.f} target={t.f} accent="run" floor />
                <div className="text-[13px] t3">{Math.round(t.kcal - tot.kcal) >= 0 ? `${Math.round(t.kcal - tot.kcal).toLocaleString()} kcal left` : `${Math.round(tot.kcal - t.kcal)} kcal over`} · range {t.kcalMin.toLocaleString()}–{t.kcalMax.toLocaleString()}</div>
              </div>
            </div>
          )}
        </Card>
          <FuellingNote date={date} />
        <Card accent="nutri" hover={false}>
          <CardHeader label="Food log" accent="nutri" right={<button className="btn btn-sm btn-primary" onClick={() => setSheet(date === today() ? mealNow() : "snack")}><Plus size={15} /> Log food</button>} />
          <div className="space-y-2">
            {MEALS.map((m) => {
              const items = byMeal.get(m.id) || [];
              const k = Math.round(sum(items.map((i) => i.kcal)));
              const prev = items.length ? [] : before.filter((l) => l.meal === m.id);
              return (
                <div key={m.id} className="rounded-2xl border border-white/[.06] bg-white/[.03] p-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-baseline gap-2"><span className="text-[15px] font-semibold">{m.label}</span>{k > 0 && <span className="text-[13px] tabular-nums t3">{k} kcal · P {Math.round(sum(items.map((i) => i.p)))} g</span>}</div>
                    <div className="flex gap-1">
                      {items.length > 1 && <SaveMealButton items={items} />}
                      <button className="btn btn-sm btn-icon btn-ghost" onClick={() => setSheet(m.id)} aria-label={`Add to ${m.label}`}><Plus size={18} /></button>
                    </div>
                  </div>
                  {prev.length > 0 && (
                    <button className="chip mt-1 flex w-full min-w-0 justify-start" onClick={async () => { await copyLogs(date, m.id, prev); toast(`${mealLabel(m.id)} copied from the day before`); }}>
                      <History size={14} className="flex-none" /><span className="truncate">Same as {date === today() ? "yesterday" : "the day before"}: {prev.map((x) => x.name).join(", ")}</span>
                    </button>
                  )}
                  {items.length > 0 && (
                    <div className="mt-1.5">
                      {items.map((i) => (
                        <button key={i.id} onClick={() => setEdit(i)} className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-1 text-left hover:bg-white/5">
                          <div className="min-w-0 flex-1"><div className="truncate text-[14.5px]">{i.name}</div><div className="truncate text-[13px] t3">{i.qty !== 1 ? `${i.qty} × ` : ""}{i.serving} · P {i.p} · C {i.c} · F {i.f}</div></div>
                          <span className="text-[14px] tabular-nums t2">{Math.round(i.kcal)}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
        </div>
        <div className="min-w-0 space-y-4">
          <TdeeCard />
          <ProteinChart end={date} target={profile.proteinTarget} />
        </div>
      </div>

      <FoodSheet open={!!sheet} onClose={() => setSheet(null)} date={date} meal={sheet ?? "snack"} />
      <EditEntry entry={edit} onClose={() => setEdit(null)} />
    </div>
  );
}

function SaveMealButton({ items }: { items: LogEntry[] }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  return (
    <>
      <button className="btn btn-sm btn-icon btn-ghost" onClick={() => setOpen(true)} aria-label="Save as meal"><BookmarkPlus size={17} /></button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Save as a meal">
        <p className="mb-4 text-[14px] t2">Save these {items.length} items so you can log them again with one tap.</p>
        <Field label="Meal name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Usual breakfast" /></Field>
        <button className="btn btn-primary mt-4 w-full" disabled={!name} onClick={async () => { await db.savedMeals.add({ name, uses: 0, items: items.map(({ name, qty, serving, kcal, p, c, f }) => ({ name, qty, serving, kcal, p, c, f })) }); toast("Meal saved"); setOpen(false); }}>Save meal</button>
      </Sheet>
    </>
  );
}

function EditEntry({ entry, onClose }: { entry: LogEntry | null; onClose: () => void }) {
  const [v, setV] = useState<LogEntry | null>(null);
  const [mult, setMult] = useState("1");
  if (entry && (!v || v.id !== entry.id)) { setV(entry); setMult("1"); }
  if (!v) return null;
  const m = Number(mult.replace(",", ".")) || 1;
  return (
    <Sheet open={!!entry} onClose={() => { setV(null); onClose(); }} title="Edit entry">
      <div className="space-y-3">
        <Field label="Name"><input className="input" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Meal"><select className="input" value={v.meal} onChange={(e) => setV({ ...v, meal: e.target.value as MealName })}>{MEALS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</select></Field>
          <Field label="Scale portion ×" hint="Multiplies all values"><input className="input" inputMode="decimal" value={mult} onChange={(e) => setMult(e.target.value)} /></Field>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {(["kcal", "p", "c", "f"] as const).map((k) => <Field key={k} label={{ kcal: "kcal", p: "Protein", c: "Carbs", f: "Fat" }[k]}><NumInput className="input-num" value={v[k]} onValue={(n) => setV({ ...v, [k]: n ?? 0 })} /></Field>)}
        </div>
        <div className="flex gap-2 pt-2">
          <button className="btn flex-none text-rose-300" onClick={async () => { await db.logs.delete(v.id!); setV(null); onClose(); }}><Trash2 size={16} /> Delete</button>
          <button className="btn btn-primary flex-1" onClick={async () => {
            await db.logs.put({ ...v, qty: v.qty * m, kcal: Math.round(v.kcal * m), p: Math.round(v.p * m * 10) / 10, c: Math.round(v.c * m * 10) / 10, f: Math.round(v.f * m * 10) / 10 });
            setV(null); onClose();
          }}>Save</button>
        </div>
      </div>
    </Sheet>
  );
}

function ProteinChart({ end, target }: { end: string; target: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const data = useLiveQuery(async () => {
    const days = lastNDays(end, 14);
    const logs = await db.logs.where("date").between(days[0], end, true, true).toArray();
    return days.map((d) => ({ d, p: Math.round(sum(logs.filter((l) => l.date === d).map((l) => l.p))) }));
  }, [end]);
  const hits = data?.filter((x) => x.p >= target).length ?? 0;
  return (
    <Card accent="rec" hover={false} fold="nut-protein">
      <CardHeader label="Protein · 14 days" accent="rec" brief={`${hits}/14`} right={<span className="text-[13px] t3">{hits}/14 days on target</span>} />
      <div className="h-[260px]" data-noswipe>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 10, right: 4, left: -18, bottom: 0 }} onMouseLeave={() => setHover(null)} onMouseMove={(s: any) => setHover(s?.activeTooltipIndex ?? null)}>
            <defs>
              <linearGradient id="pbar" x1="0" y1="1" x2="0" y2="0"><stop offset="0%" stopColor={ACCENT.rec.a} /><stop offset="100%" stopColor={ACCENT.rec.b} /></linearGradient>
              <linearGradient id="pbarLow" x1="0" y1="1" x2="0" y2="0"><stop offset="0%" stopColor="#4f9dff" /><stop offset="100%" stopColor="#7cd3ff" /></linearGradient>
            </defs>
            <XAxis dataKey="d" tickFormatter={(d) => dayShort(d)[0]} tick={{ fill: "rgba(255,255,255,.62)", fontSize: 12 }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fill: "rgba(255,255,255,.62)", fontSize: 12 }} axisLine={false} tickLine={false} />
            <Tooltip cursor={false} content={<GlassTooltip labelFmt={(d: string) => fmtDate(d)} fmt={(v: number) => `${v} g`} />} />
            <ReferenceLine y={target} stroke="rgba(255,255,255,.55)" strokeDasharray="4 4" label={{ value: `${target} g`, position: "insideTopRight", fill: "rgba(255,255,255,.6)", fontSize: 12 }} />
            <RBar dataKey="p" radius={[8, 8, 8, 8]} animationDuration={900}>
              {data?.map((x, i) => <Cell key={x.d} fill={x.p >= target ? "url(#pbar)" : "url(#pbarLow)"} fillOpacity={hover == null || hover === i ? 1 : 0.3} style={{ transition: "fill-opacity 200ms" }} />)}
            </RBar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

function TdeeCard() {
  const profile = useProfileSafe();
  const toast = useToast();
  const data = useLiveQuery(async () => {
    const [weights, logs, stored] = await Promise.all([db.weights.toArray(), db.logs.where("date").aboveOrEqual(addDays(today(), -30)).toArray(), getMeta<{ value: number; updated: string; history?: { date: string; tdee: number }[] }>("tdee")]);
    return { weights, logs, stored };
  }, []);
  const est = useMemo(() => {
    if (!data) return null;
    const prev = data.stored?.value;
    return adaptiveTdee(data.weights, data.logs, profile, addDays(today(), -1), prev);
  }, [data, profile]);

  // Weekly update of the stored estimate.
  useEffect(() => {
    if (!est || !data) return;
    const s = data.stored;
    if (!s?.updated || diffDays(today(), s.updated) >= 7) {
      setMeta("tdee", { value: est.tdee, updated: today(), history: [...(s?.history || []), { date: today(), tdee: est.tdee }].slice(-52) });
    }
  }, [est, data]);

  if (!est) return <Card accent="nutri"><CardHeader label="Adaptive expenditure" accent="nutri" /><div className="shimmer h-32" /></Card>;
  const differs = Math.abs(est.suggestedKcal - profile.kcalTarget) >= 50;
  const apply = async () => {
    await db.profile.update("me", { kcalTarget: est.suggestedKcal, kcalMin: Math.max(kcalFloor(profile), est.suggestedKcal - 100), kcalMax: est.suggestedKcal + 100 });
    toast(`Target updated to ${est.suggestedKcal.toLocaleString()} kcal`);
  };
  const rateOk = est.ratePerWeek <= -profile.rateMinKg + 0.05 && est.ratePerWeek >= -profile.rateMaxKg - 0.1;
  return (
    <Card accent="nutri" fold="nut-tdee">
      <CardHeader label="Adaptive expenditure" accent="nutri" brief={`${est.suggestedKcal.toLocaleString()} kcal`} icon={<TrendingDown size={14} className="text-white/50" />} right={<span className={cx("rounded-full px-2 py-0.5 text-[12px] font-semibold uppercase tracking-wider", est.confidence === "high" ? "bg-emerald-300/15 text-emerald-200" : est.confidence === "medium" ? "bg-sky-300/15 text-sky-200" : "bg-white/10 t2")}>{est.confidence} confidence</span>} />
      <div className="grid grid-cols-2 gap-5">
        <div><div className="label mb-1">Real TDEE</div><div className="flex items-baseline gap-1"><CountUp value={est.tdee} className="num text-[44px]" /><span className="text-[13px] t3">kcal</span></div></div>
        <div><div className="label mb-1">Suggested target</div><div className="flex items-baseline gap-1"><CountUp value={est.suggestedKcal} className="num text-[44px]" /><span className="text-[13px] t3">kcal</span></div><div className="text-[13px] t3">range {est.suggestedRange[0].toLocaleString()}–{est.suggestedRange[1].toLocaleString()}</div></div>
      </div>
      <div className="mt-4 grid grid-cols-3 gap-3 rounded-2xl bg-white/[.04] p-3 text-[13px]">
        <div><div className="t3">Avg intake</div><div className="tabular-nums">{est.avgIntake ? est.avgIntake.toLocaleString() : "–"} kcal</div></div>
        <div><div className="t3">Trend change</div><div className="tabular-nums">{est.trendChangeKg > 0 ? "+" : ""}{est.trendChangeKg} kg / {est.windowDays} d</div></div>
        <div><div className="t3">Rate</div><div className={cx("tabular-nums", rateOk ? "text-emerald-300" : "text-amber-300")}>{est.ratePerWeek > 0 ? "+" : ""}{est.ratePerWeek} kg/wk</div></div>
      </div>
      <p className="mt-3 text-[13px] leading-relaxed t3">{est.note} Expenditure = average intake minus the energy in your trend-weight change (7,700 kcal per kg). Suggested target keeps you at {profile.rateMinKg}–{profile.rateMaxKg} kg/week and never goes under {kcalFloor(profile).toLocaleString()} kcal. Updated weekly.</p>
      {differs && <button className="btn mt-3 w-full" onClick={apply}>Use {est.suggestedKcal.toLocaleString()} kcal as my target (now {profile.kcalTarget.toLocaleString()})</button>}
    </Card>
  );
}

function FuellingNote({ date }: { date: string }) {
  const tt = useTargets(date);
  const d = useDayData(date);
  if (!tt || !d) return null;
  const longRun = d.plan?.run && (d.plan.run.type === "long" || d.plan.run.km * 6.3 > 75);
  const msgs: { tone: "info" | "good"; text: string }[] = [];
  if (tt.targets.dayType === "high") msgs.push({ tone: "info", text: `High-carb day (long run, legs or HYROX): carbs set to ${tt.targets.c} g. Put most of them around the session: a carb-rich meal 2–3 h before and a post-workout meal with protein.` });
  if (tt.targets.dayType === "rest") msgs.push({ tone: "info", text: `Rest day: carbs trimmed to ${tt.targets.c} g. Protein stays at ${tt.targets.p} g.` });
  if (longRun) msgs.push({ tone: "info", text: `Your run today is over 75 minutes: take 30–60 g of carbs per hour while running (one gel or 2–3 dates every 25–30 min).` });
  if (!msgs.length) return null;
  return <div className="space-y-2">{msgs.map((m, i) => <Callout key={i} tone={m.tone}>{m.text}</Callout>)}</div>;
}
