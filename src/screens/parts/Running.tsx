import { StravaReview } from "./Strava";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo, useState } from "react";
import { Plus, Wand2, Pencil } from "lucide-react";
import { Bar as RBar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from "recharts";
import { db } from "../../db/db";
import type { Run, RunType } from "../../db/types";
import { Card, CardHeader, CountUp, Sheet, Field, Scale, Callout, Empty, GlassTooltip, cx, ACCENT, useToast, Rings } from "../../components/ui";
import { bestEfforts, bestForPrediction, hrZones, kmJumpWarning, pace, riegel, sessionLoads, shinWarning, trainingLoad, weeklyKm, sum } from "../../lib/calc";
import { fmtDate, fmtDuration, fmtPace, parseDuration, today, addDays, weekStart } from "../../lib/dates";
import { useProfileSafe } from "../../lib/hooks";
import { WeekPlanner } from "./WeekPlanner";
import { labelRun } from "../Today";

export const RUN_TYPES: { id: RunType; label: string }[] = [
  { id: "easy", label: "Easy" }, { id: "long", label: "Long" }, { id: "tempo", label: "Tempo" },
  { id: "intervals", label: "Intervals" }, { id: "norwegian", label: "Norwegian 4x4" }, { id: "race", label: "Race" },
];

export function RunSheet({ open, onClose, run }: { open: boolean; onClose: () => void; run?: Run | null }) {
  const shoes = useLiveQuery(() => db.shoes.filter((s) => !s.retired).toArray(), []) ?? [];
  const blank = { date: today(), km: "", time: "", type: "easy" as RunType, avgHr: "", rpe: 4, shoeId: undefined as number | undefined, notes: "", shinPain: 0 };
  const [v, setV] = useState(blank);
  const toast = useToast();
  useEffect(() => {
    if (!open) return;
    setV(run ? { date: run.date, km: String(run.km), time: fmtDuration(run.sec), type: run.type, avgHr: run.avgHr ? String(run.avgHr) : "", rpe: run.rpe, shoeId: run.shoeId, notes: run.notes ?? "", shinPain: run.shinPain ?? 0 } : { ...blank, shoeId: shoes[0]?.id });
  }, [open, run?.id, shoes.length]); // eslint-disable-line
  const km = Number(v.km.replace(",", ".")) || 0;
  const sec = parseDuration(v.time);
  const p = km > 0 && sec > 0 ? sec / km : NaN;
  const save = async () => {
    const rec: Run = { ...(run ?? {}), date: v.date, km, sec, type: v.type, avgHr: v.avgHr ? Number(v.avgHr) : undefined, rpe: v.rpe, shoeId: v.shoeId, notes: v.notes || undefined, shinPain: v.shinPain, example: false, needsReview: false };
    await db.runs.put(rec);
    const shoe = shoes.find((s) => s.id === v.shoeId);
    if (shoe) {
      const total = shoe.startKm + sum((await db.runs.where("shoeId").equals(shoe.id!).toArray()).map((r) => r.km));
      if (total >= 700) toast(`${shoe.name}: ${Math.round(total)} km. Time to replace them.`);
      else if (total >= 500) toast(`${shoe.name}: ${Math.round(total)} km. Start looking for a new pair.`);
    }
    toast(run ? "Run updated" : `Run saved · ${fmtPace(sec / km)}/km`);
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title={run ? "Edit run" : "Log a run"}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Distance (km)"><input className="input" inputMode="decimal" placeholder="8.0" value={v.km} onChange={(e) => setV({ ...v, km: e.target.value })} /></Field>
          <Field label="Time (mm:ss or h:mm:ss)"><input className="input" inputMode="numeric" placeholder="49:30" value={v.time} onChange={(e) => setV({ ...v, time: e.target.value })} /></Field>
        </div>
        <div className="flex items-center justify-between rounded-2xl bg-white/5 px-4 py-3"><span className="label">Pace</span><span className="num text-[26px]">{isFinite(p) ? `${fmtPace(p)} /km` : "–"}</span></div>
        <Field label="Type"><div className="flex flex-wrap gap-1.5">{RUN_TYPES.map((t) => <button key={t.id} className="chip" data-on={v.type === t.id} onClick={() => setV({ ...v, type: t.id })}>{t.label}</button>)}</div></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Date"><input type="date" className="input" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} /></Field>
          <Field label="Avg heart rate (optional)"><input className="input" inputMode="numeric" value={v.avgHr} onChange={(e) => setV({ ...v, avgHr: e.target.value.replace(/\D/g, "") })} /></Field>
        </div>
        <Field label="Effort (RPE 1–10)"><Scale value={v.rpe} onChange={(x) => setV({ ...v, rpe: x })} min={1} max={10} labels={["Very easy", "Max"]} /></Field>
        <Field label="Shoe"><select className="input" value={v.shoeId ?? ""} onChange={(e) => setV({ ...v, shoeId: e.target.value ? Number(e.target.value) : undefined })}><option value="">No shoe</option>{shoes.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        <Field label="Shin / calf pain after the run (0 = none, 5 = bad)"><Scale value={v.shinPain} onChange={(x) => setV({ ...v, shinPain: x })} min={0} max={5} /></Field>
        <Field label="Notes"><input className="input" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} placeholder="How did it feel?" /></Field>
        <div className="flex gap-2">
          {run?.id && <button className="btn text-rose-300" onClick={async () => { await db.runs.delete(run.id!); onClose(); }}>Delete</button>}
          <button className="btn btn-primary flex-1" disabled={!km || !(sec > 0)} onClick={save}>Save run</button>
        </div>
      </div>
    </Sheet>
  );
}

export function RunningOverview({ openLog }: { openLog: boolean }) {
  const profile = useProfileSafe();
  const t = today();
  const data = useLiveQuery(async () => ({ runs: await db.runs.toArray(), workouts: await db.workouts.toArray(), hyrox: await db.hyrox.toArray() }), []);
  const [logOpen, setLogOpen] = useState(openLog);
  const [edit, setEdit] = useState<Run | null>(null);
  const [planner, setPlanner] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const [zonesEdit, setZonesEdit] = useState(false);

  const runs = data?.runs ?? [];
  const load = useMemo(() => (data ? trainingLoad(sessionLoads(data.runs, data.workouts, data.hyrox), t) : null), [data, t]);
  const weeks = useMemo(() => weeklyKm(runs, 12, t), [runs, t]);
  const jump = kmJumpWarning(runs, t);
  const shin = shinWarning(runs, t);
  const best = useMemo(() => bestEfforts(runs), [runs]);
  const basis = bestForPrediction(runs, t);
  const zones = hrZones(profile.maxHr, profile.restingHr);
  const thisWeek = weeks[weeks.length - 1]?.km ?? 0;
  const recent = [...runs].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
  const easyShare = useMemo(() => {
    const r = runs.filter((x) => x.date > addDays(t, -28));
    const total = sum(r.map((x) => x.sec));
    const easy = sum(r.map((x) => (x.type === "easy" || x.type === "long" ? x.sec : x.type === "norwegian" || x.type === "intervals" ? x.sec * 0.55 : x.sec * 0.4)));
    return total ? Math.round((easy / total) * 100) : null;
  }, [runs, t]);

  if (!data) return <div className="shimmer h-64" />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" onClick={() => setLogOpen(true)}><Plus size={16} /> Log run</button>
        <button className="btn" onClick={() => setPlanner(true)}><Wand2 size={16} /> Plan next week</button>
      </div>
      <StravaReview />
      {(jump || shin || load?.status === "high" || load?.status === "low") && (
        <div className="space-y-2">
          {shin && <Callout tone="bad">{shin}</Callout>}
          {load?.status === "high" && <Callout tone="bad">{load.message}</Callout>}
          {jump && <Callout tone="warn">{jump}</Callout>}
          {load?.status === "low" && <Callout tone="warn">{load.message}</Callout>}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card accent="run">
          <CardHeader label="Training load" accent="run" right={<span className="text-[13px] t3">7-day vs 28-day</span>} />
          {load && (
            <div className="flex items-center gap-5">
              <Rings size={128} stroke={12} rings={[{ value: Math.min(load.ratio ?? 0, 2), max: 2, accent: load.status === "high" ? "run" : load.status === "ok" ? "rec" : "nutri" }]}>
                <span className="num text-[34px]">{load.ratio != null ? load.ratio.toFixed(2) : "–"}</span><span className="text-[12px] t3">ratio</span>
              </Rings>
              <div className="flex-1 text-[13px]">
                <div className="t2">Acute <span className="text-white tabular-nums">{Math.round(load.acute)}</span></div>
                <div className="t2">Chronic / wk <span className="text-white tabular-nums">{Math.round(load.chronicWeekly)}</span></div>
                <p className="mt-2 leading-snug t3">{load.message}</p>
              </div>
            </div>
          )}
          <div className="mt-3 text-[12px] t3">Load = minutes × RPE, for runs, gym and HYROX. Sweet spot 0.8–1.3.</div>
        </Card>

        <Card accent="run">
          <CardHeader label="This week" accent="run" right={easyShare != null && <span className={cx("text-[13px]", easyShare >= 75 ? "text-emerald-300" : "text-amber-300")}>{easyShare}% easy (4 wk)</span>} />
          <div className="flex items-baseline gap-2"><CountUp value={thisWeek} decimals={1} className="num text-[56px]" /><span className="t3">km</span></div>
          <div className="mt-1 text-[13px] t3">Last week {weeks[weeks.length - 2]?.km ?? 0} km · aim for ≤ +10% per week and ~80% easy running.</div>
        </Card>

        <Card fold="run-weeks" accent="run" className="md:col-span-2 xl:col-span-1">
          <CardHeader label="Weekly km · 12 weeks" accent="run" />
          <div className="h-[150px]" data-noswipe>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weeks} margin={{ top: 6, right: 0, left: -22, bottom: 0 }} onMouseLeave={() => setHover(null)} onMouseMove={(s: any) => setHover(s?.activeTooltipIndex ?? null)}>
                <defs><linearGradient id="kmbar" x1="0" y1="1" x2="0" y2="0"><stop stopColor={ACCENT.run.a} /><stop offset="1" stopColor={ACCENT.run.b} /></linearGradient></defs>
                <XAxis dataKey="week" tickFormatter={(w) => fmtDate(w)} tick={{ fill: "rgba(255,255,255,.62)", fontSize: 12 }} axisLine={false} tickLine={false} interval={3} />
                <YAxis tick={{ fill: "rgba(255,255,255,.62)", fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip cursor={false} content={<GlassTooltip labelFmt={(w: string) => `Week of ${fmtDate(w)}`} fmt={(v: number) => `${v} km`} />} />
                <RBar dataKey="km" radius={6} fill="url(#kmbar)" animationDuration={900}>
                  {weeks.map((w, i) => <Cell key={w.week} fillOpacity={hover == null || hover === i ? 1 : 0.3} style={{ transition: "fill-opacity 200ms" }} />)}
                </RBar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card fold="run-race" accent="run">
          <CardHeader label="Race predictor" accent="run" right={<span className="text-[12px] t3">Riegel</span>} />
          {basis ? (
            <>
              <div className="space-y-2">
                {[["5K", 5], ["10K", 10], ["Half", 21.0975], ["Marathon", 42.195]].map(([l, d]) => {
                  const s = riegel(basis.sec, basis.km, d as number);
                  return <div key={l as string} className="grid grid-cols-[1fr_auto_76px] items-baseline gap-3"><span className="text-[14px] t2">{l}</span><span className="num text-right text-[24px]">{fmtDuration(s)}</span><span className="text-right text-[13px] t3">{fmtPace(s / (d as number))}/km</span></div>;
                })}
              </div>
              <div className="mt-3 text-[12px] leading-snug t3">From your best recent effort: {basis.km} km in {fmtDuration(basis.sec)} ({fmtDate(basis.date)}). Marathon predictions are optimistic until long runs reach 30 km+.</div>
            </>
          ) : <Empty title="Log a run of 3 km+">Predictions appear after your first run.</Empty>}
        </Card>

        <Card fold="run-best" accent="run">
          <CardHeader label="Best efforts" accent="run" />
          <div className="space-y-2.5 text-[14px]">
            {[["Fastest 1K pace", best.k1 ? `${fmtPace(pace(best.k1.run))}/km` : "–"], ["Fastest 5K", best.k5 ? fmtDuration(best.k5.sec) : "–"], ["Fastest 10K", best.k10 ? fmtDuration(best.k10.sec) : "–"], ["Longest run", best.longest ? `${best.longest.km} km` : "–"]].map(([l, v]) => (
              <div key={l} className="flex justify-between"><span className="t2">{l}</span><span className="tabular-nums">{v}</span></div>
            ))}
          </div>
          <div className="mt-3 text-[12px] t3">From whole-run averages (no GPS splits), so they understate true bests.</div>
        </Card>

        <Card fold="run-hr" accent="run">
          <CardHeader label="Heart-rate zones" accent="run" right={<button className="btn btn-sm btn-icon btn-ghost" onClick={() => setZonesEdit(true)} aria-label="Edit HR"><Pencil size={14} /></button>} />
          <div className="space-y-1.5">
            {zones.map((z) => (
              <div key={z.z} className="flex items-center gap-3 text-[13px]">
                <span className="w-6 font-semibold" style={{ color: ["#7cd3ff", "#22c58b", "#ffc36b", "#ff7a2f", "#ff5a5a"][z.z - 1] }}>Z{z.z}</span>
                <span className="flex-1 t2">{z.name}</span>
                <span className="tabular-nums">{z.lo}–{z.hi}</span>
              </div>
            ))}
          </div>
          <div className="mt-3 text-[12px] t3">Karvonen: max {profile.maxHr}, rest {profile.restingHr}. Easy runs belong in Z1–Z2.</div>
        </Card>
      </div>

      <Card accent="run" hover={false}>
        <CardHeader label="Recent runs" accent="run" />
        {recent.length ? (
          <div className="space-y-1">
            {recent.map((r) => (
              <button key={r.id} onClick={() => setEdit(r)} className="flex min-h-[56px] w-full items-center gap-3 rounded-2xl px-2 text-left hover:bg-white/5">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-medium">{r.km} km {labelRun(r.type)}{r.stravaId && <span className="ml-2 rounded-full bg-orange-400/15 px-2 py-0.5 text-[12px] text-orange-200">Strava</span>}{(r.shinPain ?? 0) >= 3 && <span className="ml-2 rounded-full bg-rose-400/15 px-2 py-0.5 text-[12px] text-rose-200">shins {r.shinPain}/5</span>}</div>
                  <div className="text-[13px] t3">{fmtDate(r.date)} · {fmtDuration(r.sec)} · RPE {r.rpe}{r.avgHr ? ` · ${r.avgHr} bpm` : ""}</div>
                </div>
                <span className="flex-none text-[15px] tabular-nums">{fmtPace(pace(r))}<span className="text-[13px] t3">/km</span></span>
              </button>
            ))}
          </div>
        ) : <Empty title="No runs yet" action={<button className="btn btn-primary btn-sm" onClick={() => setLogOpen(true)}>Log your first run</button>} />}
      </Card>

      <RunSheet open={logOpen || !!edit} run={edit} onClose={() => { setLogOpen(false); setEdit(null); }} />
      <WeekPlanner open={planner} onClose={() => setPlanner(false)} />
      <Sheet open={zonesEdit} onClose={() => setZonesEdit(false)} title="Heart-rate settings">
        <HrEdit onDone={() => setZonesEdit(false)} />
      </Sheet>
    </div>
  );
}

function HrEdit({ onDone }: { onDone: () => void }) {
  const p = useProfileSafe();
  const [max, setMax] = useState(String(p.maxHr));
  const [rest, setRest] = useState(String(p.restingHr));
  return (
    <div className="space-y-3">
      <Field label="Max heart rate" hint="Default is the Tanaka estimate (208 − 0.7 × age). A real max from a hard race finish is better."><input className="input" inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value)} /></Field>
      <Field label="Resting heart rate"><input className="input" inputMode="numeric" value={rest} onChange={(e) => setRest(e.target.value)} /></Field>
      <button className="btn btn-primary w-full" onClick={async () => { await db.profile.update("me", { maxHr: Number(max) || p.maxHr, restingHr: Number(rest) || p.restingHr }); onDone(); }}>Save</button>
    </div>
  );
}

export const _ws = weekStart;
