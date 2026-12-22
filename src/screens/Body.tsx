import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo, useState } from "react";
import { Area, ComposedChart, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis, LineChart, CartesianGrid } from "recharts";
import { Plus, Camera, Scale as ScaleIcon, CalendarClock, Trash2 } from "lucide-react";
import { db } from "../db/db";
import type { Scan, Photo } from "../db/types";
import { Card, CardHeader, CountUp, PageHead, Sheet, Field, NumInput, Callout, Empty, GlassTooltip, cx, ACCENT, useToast } from "../components/ui";
import { SegmentFigure } from "../components/body/BodyMap";
import { useProfileSafe } from "../lib/hooks";
import { nextScan, scanComparable, scanDerived, trendRate, weightTrend, round } from "../lib/calc";
import { saveWeight } from "../lib/foodLog";
import { addDays, diffDays, fmtDate, today } from "../lib/dates";

export default function Body() {
  const profile = useProfileSafe();
  const weights = useLiveQuery(() => db.weights.orderBy("date").toArray(), []) ?? [];
  const scans = useLiveQuery(() => db.scans.orderBy("date").toArray(), []) ?? [];
  const t = today();
  const [range, setRange] = useState<"1M" | "3M" | "6M" | "All">("3M");
  const [scanOpen, setScanOpen] = useState(false);
  const [editScan, setEditScan] = useState<Scan | null>(null);
  const trendAll = useMemo(() => weightTrend(weights, undefined, t), [weights, t]);
  const from = range === "All" ? trendAll[0]?.date : addDays(t, -{ "1M": 30, "3M": 91, "6M": 182 }[range]);
  const trend = trendAll.filter((p) => p.date >= (from ?? ""));
  const rate = trendRate(trendAll);
  const cur = trendAll[trendAll.length - 1]?.trend;
  const next = nextScan(profile.scanAnchor, t);
  const daysToScan = diffDays(next, t);
  const latest = scans[scans.length - 1];

  const title = cur ? `Trend ${cur.toFixed(1)} kg${rate != null ? `, ${rate < 0 ? "down" : "up"} ${Math.abs(rate).toFixed(2)} kg a week.` : "."}` : "Log a weigh-in to start your trend.";
  const sub = rate != null ? (rate <= -profile.rateMinKg && rate >= -profile.rateMaxKg - 0.05 ? `Right in your ${profile.rateMinKg}–${profile.rateMaxKg} kg/week target zone.` : rate > -profile.rateMinKg ? `Slower than your ${profile.rateMinKg}–${profile.rateMaxKg} kg/week goal. Check the adaptive target in Nutrition.` : "Faster than planned: make sure protein and training performance hold up.") : "";

  return (
    <div>
      <PageHead eyebrow="Body" title={title} sub={sub} />
      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card accent="run" hover={false}>
          <CardHeader label="Weight · 7-day trend" accent="run" right={<div className="flex gap-1">{(["1M", "3M", "6M", "All"] as const).map((r) => <button key={r} className="chip" data-on={range === r} onClick={() => setRange(r)}>{r}</button>)}</div>} />
          <div className="mb-3 flex flex-wrap items-end gap-6">
            <div><div className="label mb-1">Trend</div><div className="flex items-baseline gap-1"><CountUp value={cur ?? 0} decimals={1} className="num text-[56px]" /><span className="t3">kg</span></div></div>
            <div><div className="label mb-1">Weekly rate</div><div className={cx("num text-[28px]", rate != null && rate <= -profile.rateMinKg + 0.05 ? "text-emerald-300" : "text-amber-300")}>{rate != null ? `${rate > 0 ? "+" : ""}${rate.toFixed(2)}` : "–"}</div></div>
            <div><div className="label mb-1">{weights.length ? `Since ${fmtDate(weights[0].date)}` : "Total"}</div><div className="num text-[28px]">{weights.length ? `${(cur! - weights[0].kg).toFixed(1)}` : "–"}</div></div>
          </div>
          <div className="h-[260px]" data-noswipe>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={trend} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
                <defs>
                  <linearGradient id="wFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={ACCENT.run.a} stopOpacity={0.3} /><stop offset="100%" stopColor={ACCENT.run.a} stopOpacity={0} /></linearGradient>
                  <linearGradient id="wLine" x1="0" y1="0" x2="1" y2="0"><stop stopColor={ACCENT.run.a} /><stop offset="1" stopColor={ACCENT.run.b} /></linearGradient>
                </defs>
                <CartesianGrid vertical={false} stroke="rgba(255,255,255,.05)" />
                <XAxis dataKey="date" tickFormatter={(d) => fmtDate(d)} tick={{ fill: "rgba(255,255,255,.62)", fontSize: 12 }} axisLine={false} tickLine={false} minTickGap={40} />
                <YAxis domain={["dataMin - 0.5", "dataMax + 0.5"]} tickFormatter={(v) => v.toFixed(0)} tick={{ fill: "rgba(255,255,255,.62)", fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ stroke: "rgba(255,255,255,.2)" }} content={<GlassTooltip labelFmt={(d: string) => fmtDate(d, true)} fmt={(v: number, n: string) => `${n === "kg" ? "Scale" : "Trend"} ${v.toFixed(1)}`} />} />
                <Area dataKey="trend" name="trend" type="monotone" stroke="url(#wLine)" strokeWidth={2.5} fill="url(#wFill)" dot={false} animationDuration={1000} activeDot={{ r: 5, fill: "#fff" }} />
                <Scatter dataKey="kg" name="kg" isAnimationActive={false} shape={(p: any) => (p.payload.kg != null ? <circle cx={p.cx} cy={p.cy} r={3} fill="rgba(255,255,255,.55)" /> : <g />)} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 text-[13px] t3">Dots are scale readings, the line is the 7-day moving average. Daily weight swings 1–2 kg with water and food; the trend is what matters.</div>
        </Card>

        <div className="flex flex-col gap-4">
          <WeighIn />
          <Card accent="rec" fold="body-next">
            <CardHeader label="Next body scan" accent="rec" brief={daysToScan === 0 ? "today" : `${daysToScan} d`} icon={<CalendarClock size={14} className="text-white/50" />} />
            <div className="flex items-baseline gap-2"><CountUp value={daysToScan} className="num text-[56px]" /><span className="t3">{daysToScan === 1 ? "day" : "days"}</span></div>
            <div className="text-[14px] t2">Saturday {fmtDate(next, true)}{daysToScan === 0 && " · today!"}</div>
            <ul className="mt-3 space-y-1 text-[13px] t3">
              <li>• Every second Saturday, in the morning</li>
              <li>• Before eating, drinking a lot, or training</li>
              <li>• After using the toilet, same clothes</li>
              {!!profile.creatineStart && <li>• Creatine adds water in the first weeks: lean mass may read a bit high</li>}
            </ul>
          </Card>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {latest ? <LatestScan scan={latest} prev={scans[scans.length - 2]} anchor={profile.scanAnchor} creatineStart={profile.creatineStart} onEdit={() => { setEditScan(latest); setScanOpen(true); }} /> : <Card><Empty title="No scans yet" /></Card>}
        {latest && <Segments scan={[...scans].reverse().find((s) => s.muscleSeg) ?? latest} />}
      </div>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-2">
      <ScanCharts scans={scans} />

      <Card accent="rec" hover={false} fold="body-scans">
        <CardHeader label="All scans" accent="rec" brief={scans.length} right={<button className="btn btn-sm btn-primary" onClick={() => { setEditScan(null); setScanOpen(true); }}><Plus size={15} /> Add scan</button>} />
        <div className="space-y-1">
          {[...scans].reverse().map((s) => {
            const d = scanDerived(s);
            const c = scanComparable(s, profile.scanAnchor);
            return (
              <button key={s.id} onClick={() => { setEditScan(s); setScanOpen(true); }} className="grid min-h-[52px] w-full grid-cols-[1fr_auto] items-center gap-3 rounded-2xl px-2 text-left hover:bg-white/5 md:grid-cols-[150px_1fr_auto]">
                <span className="text-[14px]">{fmtDate(s.date, true)}{s.time && <span className="t3"> · {s.time}</span>}</span>
                <span className="hidden text-[13px] t2 md:block">{s.weight} kg · fat {d.fatPct?.toFixed(1)}%{s.muscleKg ? ` · muscle ${s.muscleKg} kg` : ""}{s.visceral ? ` · visceral ${s.visceral}` : ""}</span>
                <span className={cx("rounded-full px-2.5 py-1 text-[12px] font-medium", c.ok ? "bg-emerald-300/15 text-emerald-200" : "bg-amber-300/15 text-amber-200")}>{c.ok ? "Comparable" : "Less comparable"}</span>
              </button>
            );
          })}
        </div>
      </Card>
      </div>

      <Photos />
      <ScanSheet open={scanOpen} onClose={() => setScanOpen(false)} initial={editScan} />
    </div>
  );
}

function WeighIn() {
  const t = today();
  const todays = useLiveQuery(() => db.weights.where("date").equals(t).first(), [t]);
  const [v, setV] = useState("");
  const toast = useToast();
  const save = async () => {
    const kg = Number(v.replace(",", "."));
    if (!(kg > 30 && kg < 300)) { toast("Enter your weight in kg"); return; }
    await saveWeight(kg);
    setV(""); toast(`Weigh-in saved: ${kg} kg`);
  };
  return (
    <Card accent="run">
      <CardHeader label="Today's weigh-in" accent="run" icon={<ScaleIcon size={14} className="text-white/50" />} />
      {todays && <div className="mb-3 text-[14px] t2">Logged <span className="text-white">{todays.kg} kg</span> today. Enter again to correct it.</div>}
      <div className="flex gap-2">
        <input className="input text-[20px]" inputMode="decimal" placeholder="kg" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === "Enter" && save()} />
        <button className="btn btn-primary" onClick={save}>Save</button>
      </div>
      <div className="mt-2 text-[13px] t3">Best: every morning after the toilet, before food.</div>
    </Card>
  );
}

function Delta({ v, unit = "", good = "down", d = 1 }: { v?: number; unit?: string; good?: "down" | "up"; d?: number }) {
  if (v == null || isNaN(v) || Math.abs(v) < 10 ** -d / 2) return null;
  const isGood = good === "down" ? v < 0 : v > 0;
  return <span className={cx("ml-1.5 text-[13px] tabular-nums", isGood ? "text-emerald-300" : "text-rose-300")}>{v > 0 ? "+" : ""}{v.toFixed(d)}{unit}</span>;
}

function LatestScan({ scan, prev, anchor, creatineStart, onEdit }: { scan: Scan; prev?: Scan; anchor: string; creatineStart?: string; onEdit: () => void }) {
  const d = scanDerived(scan), p = prev ? scanDerived(prev) : null;
  const c = scanComparable(scan, anchor);
  const cells: [string, string | undefined, React.ReactNode][] = [
    ["Body fat", d.fatPct?.toFixed(1) + "%", <Delta v={p?.fatPct != null && d.fatPct != null ? d.fatPct - p.fatPct : undefined} unit="%" />],
    ["Fat mass", d.fatKg?.toFixed(1) + " kg", <Delta v={p?.fatKg != null && d.fatKg != null ? d.fatKg - p.fatKg : undefined} />],
    ["Muscle", scan.muscleKg ? `${scan.muscleKg} kg` : undefined, <Delta v={prev?.muscleKg && scan.muscleKg ? scan.muscleKg - prev.muscleKg : undefined} good="up" />],
    ["Fat-free", d.ffm ? `${d.ffm.toFixed(1)} kg` : undefined, <Delta v={p?.ffm && d.ffm ? d.ffm - p.ffm : undefined} good="up" />],
    ["Water", scan.waterKg ? `${scan.waterKg} kg · ${d.waterPct?.toFixed(0)}%` : undefined, null],
    ["Visceral", scan.visceral?.toString(), null],
    ["BMR", scan.bmr ? `${scan.bmr.toLocaleString()} kcal` : undefined, null],
    ["Metabolic age", scan.metabolicAge?.toString(), null],
    ["Cellular", scan.cellular ? `${scan.cellular} / 12` : undefined, null],
    ["Leg muscle score", scan.legScore?.toString(), null],
    ["SMI", scan.smi ? `${scan.smi} kg/m²` : undefined, null],
    ["Physique", scan.physique, null],
  ];
  return (
    <Card accent="rec" hover={false}>
      <CardHeader label={`Latest scan · ${fmtDate(scan.date, true)}${scan.time ? ` ${scan.time}` : ""}`} accent="rec" right={<button className="btn btn-sm" onClick={onEdit}>Edit</button>} />
      {!c.ok && <div className="mb-3"><Callout tone="warn">Less comparable: {c.reasons.join(", ")}. Compare it with care.{!!creatineStart && scan.date >= creatineStart && scan.date <= addDays(creatineStart, 28) && " You started creatine in the 4 weeks before this scan: it raises water and can inflate lean-mass readings."}</Callout></div>}
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
        {cells.filter(([, v]) => v && !v.startsWith("undefined")).map(([l, v, delta]) => (
          <div key={l}><div className="label mb-0.5">{l}</div><div className="text-[17px] tabular-nums">{v}{delta}</div></div>
        ))}
      </div>
      {prev && <div className="mt-3 text-[13px] t3">Changes vs {fmtDate(prev.date)}.</div>}
    </Card>
  );
}

function Segments({ scan }: { scan: Scan }) {
  const [mode, setMode] = useState<"muscle" | "fat">("muscle");
  const vals = (mode === "muscle" ? scan.muscleSeg : scan.fatSeg) ?? {};
  const bal = (l?: number, r?: number) => (l && r ? round(((r - l) / ((l + r) / 2)) * 100, 1) : null);
  const arm = bal(vals.lArm, vals.rArm), leg = bal(vals.lLeg, vals.rLeg);
  const lbl = (k: keyof typeof vals, name: string) => <div className="text-[13px]"><div className="t3">{name}</div><div className="text-[16px] tabular-nums">{vals[k] ?? "–"} <span className="text-[12px] t3">kg</span></div></div>;
  return (
    <Card accent={mode === "muscle" ? "gym" : "run"} hover={false} fold="body-seg">
      <CardHeader label="By body part" accent={mode === "muscle" ? "gym" : "run"} right={<div className="flex gap-1">{(["muscle", "fat"] as const).map((m) => <button key={m} className="chip" data-on={mode === m} onClick={() => setMode(m)}>{m === "muscle" ? "Muscle" : "Fat"}</button>)}</div>} />
      <div className="grid grid-cols-[1fr_150px_1fr] items-center gap-2">
        <div className="space-y-8 text-right">{lbl("rArm", "Right arm")}{lbl("rLeg", "Right leg")}</div>
        <div className="h-[230px]"><SegmentFigure values={vals} accent={mode === "muscle" ? ACCENT.gym.a : ACCENT.run.a} /></div>
        <div className="space-y-8">{lbl("lArm", "Left arm")}{lbl("lLeg", "Left leg")}</div>
      </div>
      <div className="mt-2 text-center text-[13px]"><span className="t3">Core </span><span className="tabular-nums">{vals.core ?? "–"} kg</span></div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-[13px]">
        <div className="rounded-2xl bg-white/[.04] p-3"><div className="label">Arm balance</div><div className="mt-1">{arm == null ? "–" : Math.abs(arm) < 3 ? <span className="text-emerald-300">Balanced ({Math.abs(arm)}%)</span> : <span className="text-amber-300">{arm > 0 ? "Right" : "Left"} +{Math.abs(arm)}%</span>}</div></div>
        <div className="rounded-2xl bg-white/[.04] p-3"><div className="label">Leg balance</div><div className="mt-1">{leg == null ? "–" : Math.abs(leg) < 3 ? <span className="text-emerald-300">Balanced ({Math.abs(leg)}%)</span> : <span className="text-amber-300">{leg > 0 ? "Right" : "Left"} +{Math.abs(leg)}%</span>}</div></div>
      </div>
      <div className="mt-2 text-[12px] t3">Figure shown facing you: your left side is on the right. Differences under ~3% are within scan noise.</div>
    </Card>
  );
}

const METRICS: { id: string; label: string; get: (s: Scan) => number | undefined; unit: string }[] = [
  { id: "weight", label: "Weight", get: (s) => s.weight, unit: "kg" },
  { id: "fatKg", label: "Fat kg", get: (s) => scanDerived(s).fatKg, unit: "kg" },
  { id: "fatPct", label: "Fat %", get: (s) => scanDerived(s).fatPct, unit: "%" },
  { id: "muscle", label: "Muscle", get: (s) => s.muscleKg, unit: "kg" },
  { id: "ffm", label: "Fat-free", get: (s) => scanDerived(s).ffm, unit: "kg" },
  { id: "visceral", label: "Visceral", get: (s) => s.visceral, unit: "" },
  { id: "metAge", label: "Metabolic age", get: (s) => s.metabolicAge, unit: "yrs" },
  { id: "cell", label: "Cellular integrity", get: (s) => s.cellular, unit: "/12" },
];
function ScanCharts({ scans }: { scans: Scan[] }) {
  const [m, setM] = useState("fatPct");
  const metric = METRICS.find((x) => x.id === m)!;
  const data = scans.map((s) => ({ date: s.date, v: metric.get(s) != null ? round(metric.get(s)!, 1) : null })).filter((x) => x.v != null);
  return (
    <Card accent="rec" hover={false} fold="body-trend">
      <CardHeader label="Scans over time" accent="rec" />
      <div className="mb-4 flex gap-1.5 overflow-x-auto no-scrollbar">{METRICS.map((x) => <button key={x.id} className="chip" data-on={m === x.id} onClick={() => setM(x.id)}>{x.label}</button>)}</div>
      {data.length >= 1 ? (
        <div className="h-[220px]" data-noswipe>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 10, right: 16, left: -10, bottom: 0 }}>
              <defs><linearGradient id="scanLine" x1="0" x2="1"><stop stopColor={ACCENT.rec.a} /><stop offset="1" stopColor={ACCENT.rec.b} /></linearGradient></defs>
              <CartesianGrid vertical={false} stroke="rgba(255,255,255,.05)" />
              <XAxis dataKey="date" tickFormatter={(d) => fmtDate(d)} tick={{ fill: "rgba(255,255,255,.62)", fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis domain={["dataMin - 1", "dataMax + 1"]} tick={{ fill: "rgba(255,255,255,.62)", fontSize: 12 }} axisLine={false} tickLine={false} />
              <Tooltip cursor={{ stroke: "rgba(255,255,255,.2)" }} content={<GlassTooltip labelFmt={(d: string) => fmtDate(d, true)} fmt={(v: number) => `${v} ${metric.unit}`} />} />
              <Line dataKey="v" stroke="url(#scanLine)" strokeWidth={3} dot={{ r: 5, fill: "#0b0d12", stroke: ACCENT.rec.b, strokeWidth: 2 }} activeDot={{ r: 7, fill: "#fff" }} animationDuration={900} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : <Empty title={`No ${metric.label.toLowerCase()} data yet`}>It appears after your next full scan.</Empty>}
      {data.length < 3 && <div className="mt-2 text-[13px] t3">Trends become meaningful after 3+ comparable scans.</div>}
    </Card>
  );
}

/* ---------- Scan entry: kilos in, percentages computed ---------- */
type NumKeys = "weight" | "fatKg" | "fatFreeKg" | "muscleKg" | "waterKg" | "icwKg" | "ecwKg" | "boneKg" | "visceral" | "bmr" | "tdee" | "metabolicAge" | "bmi" | "smi" | "legScore" | "cellular" | "proteinPct";
const FIELDS: [NumKeys, string][] = [["weight", "Weight kg"], ["fatKg", "Fat kg"], ["fatFreeKg", "Fat-free kg"], ["muscleKg", "Muscle kg"], ["waterKg", "Water kg"], ["icwKg", "Intracellular kg"], ["ecwKg", "Extracellular kg"], ["boneKg", "Bone kg"], ["visceral", "Visceral fat"], ["bmr", "BMR kcal"], ["tdee", "TDEE kcal"], ["metabolicAge", "Metabolic age"], ["bmi", "BMI"], ["smi", "SMI kg/m²"], ["legScore", "Leg muscle score"], ["cellular", "Cellular integrity /12"], ["proteinPct", "Protein %"]];
const SEGS: ["lArm" | "rArm" | "lLeg" | "rLeg" | "core", string][] = [["lArm", "L arm"], ["rArm", "R arm"], ["lLeg", "L leg"], ["rLeg", "R leg"], ["core", "Core"]];
const CSEGS: ["lTorso" | "rTorso" | "lArm" | "rArm" | "lLeg" | "rLeg" | "lowerTorso", string][] = [["lTorso", "L torso"], ["rTorso", "R torso"], ["lArm", "L arm"], ["rArm", "R arm"], ["lLeg", "L leg"], ["rLeg", "R leg"], ["lowerTorso", "Lower torso"]];

function ScanSheet({ open, onClose, initial }: { open: boolean; onClose: () => void; initial: Scan | null }) {
  const [s, setS] = useState<Scan>({ date: today(), time: "08:00", weight: 0 });
  const toast = useToast();
  useEffect(() => { if (open) setS(initial ?? { date: today(), time: "08:00", weight: 0, muscleSeg: {}, fatSeg: {}, cellularSeg: {} }); }, [open, initial]);
  const d = s.weight ? scanDerived(s) : null;
  const save = async () => {
    if (!(s.weight > 30 && s.weight < 300)) { toast("Enter the scan weight first"); return; }
    await db.scans.put({ ...s, example: false });
    if (!initial && s.weight) { const w = await db.weights.where("date").equals(s.date).first(); if (!w) await db.weights.add({ date: s.date, kg: s.weight }); }
    toast("Scan saved"); onClose();
  };
  const segInputs = (k: "muscleSeg" | "fatSeg" | "cellularSeg", label: string, segs: [string, string][]) => (
    <div>
      <div className="label mb-2">{label}</div>
      <div className="grid grid-cols-4 gap-2 md:grid-cols-7">
        {segs.map(([sk, sl]) => <Field key={sk} label={sl}><NumInput className="input-num" value={(s[k] as any)?.[sk]} onValue={(n) => setS({ ...s, [k]: { ...(s[k] as any), [sk]: n } })} /></Field>)}
      </div>
    </div>
  );
  return (
    <Sheet open={open} onClose={onClose} title={initial ? "Edit scan" : "New body scan"} wide>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Date"><input type="date" className="input" value={s.date} onChange={(e) => setS({ ...s, date: e.target.value })} /></Field>
          <Field label="Time"><input type="time" className="input" value={s.time ?? ""} onChange={(e) => setS({ ...s, time: e.target.value })} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {FIELDS.map(([k, l]) => <Field key={k} label={l}><NumInput className="input-num" value={k === "weight" && !s.weight ? undefined : (s[k] as number | undefined)} onValue={(n) => setS({ ...s, [k]: k === "weight" ? n ?? 0 : n })} /></Field>)}
          <Field label="Physique"><input className="input" value={s.physique ?? ""} onChange={(e) => setS({ ...s, physique: e.target.value })} /></Field>
        </div>
        {d && (
          <div className="grid grid-cols-3 gap-2 rounded-2xl bg-white/5 p-3 text-[13px] md:grid-cols-6">
            {[["Fat", d.fatPct], ["Muscle", d.musclePct], ["Water", d.waterPct], ["Bone", d.bonePct], ["ICW of water", d.icwPct], ["ECW of water", d.ecwPct]].map(([l, v]) => <div key={l as string}><div className="t3">{l}</div><div className="tabular-nums">{v != null ? `${(v as number).toFixed(1)}%` : "–"}</div></div>)}
          </div>
        )}
        {segInputs("muscleSeg", "Muscle by segment (kg)", SEGS)}
        {segInputs("fatSeg", "Fat by segment (kg)", SEGS)}
        {segInputs("cellularSeg", "Cellular integrity by segment", CSEGS)}
        <Field label="Notes"><input className="input" value={s.notes ?? ""} onChange={(e) => setS({ ...s, notes: e.target.value })} /></Field>
        <div className="flex gap-2">
          {initial?.id && <button className="btn text-rose-300" onClick={async () => { if (confirm("Delete this scan?")) { await db.scans.delete(initial.id!); onClose(); } }}><Trash2 size={15} /></button>}
          <button className="btn btn-primary flex-1" disabled={!s.weight} onClick={save}>Save scan</button>
        </div>
      </div>
    </Sheet>
  );
}

/* ---------- Progress photos with compare slider ---------- */
function Photos() {
  const photos = useLiveQuery(() => db.photos.orderBy("date").toArray(), []) ?? [];
  const [pose, setPose] = useState<Photo["pose"]>("front");
  const list = photos.filter((p) => p.pose === pose);
  const [a, setA] = useState<number | null>(null);
  const [b, setB] = useState<number | null>(null);
  const [pos, setPos] = useState(50);
  const urls = useMemo(() => new Map(photos.map((p) => [p.id!, URL.createObjectURL(p.blob)])), [photos]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  const A = list.find((p) => p.id === a) ?? list[0], B = list.find((p) => p.id === b) ?? list[list.length - 1];
  const add = async (file: File) => {
    const img = await createImageBitmap(file);
    const scale = Math.min(1, 1400 / Math.max(img.width, img.height));
    const c = document.createElement("canvas"); c.width = img.width * scale; c.height = img.height * scale;
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob>((r) => c.toBlob((x) => r(x!), "image/jpeg", 0.85));
    await db.photos.add({ date: today(), pose, blob });
  };
  return (
    <Card accent="neutral" hover={false} className="mt-4" fold="body-photos">
      <CardHeader label="Progress photos" brief={photos.length || ""} right={<label className="btn btn-sm cursor-pointer"><Camera size={15} /> Add {pose}<input type="file" accept="image/*" capture="user" className="hidden" onChange={(e) => e.target.files?.[0] && add(e.target.files[0])} /></label>} />
      <div className="mb-4 flex gap-1.5">{(["front", "side", "back"] as const).map((p) => <button key={p} className="chip capitalize" data-on={pose === p} onClick={() => { setPose(p); setA(null); setB(null); }}>{p}</button>)}</div>
      {list.length === 0 ? <Empty title={`No ${pose} photos yet`}>Stored only on your devices. Same light, same spot, same time of day.</Empty> : (
        <div className="grid gap-4 md:grid-cols-[1fr_260px]">
          <div className="relative mx-auto aspect-[3/4] w-full max-w-[420px] select-none overflow-hidden rounded-2xl bg-black/40" data-noswipe>
            {B && <img src={urls.get(B.id!)} alt="" className="absolute inset-0 h-full w-full object-cover" />}
            {A && <img src={urls.get(A.id!)} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }} />}
            <div className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_12px_rgba(0,0,0,.6)]" style={{ left: `${pos}%` }} />
            <input type="range" min={0} max={100} value={pos} onChange={(e) => setPos(Number(e.target.value))} className="absolute inset-x-0 bottom-3 mx-auto w-[80%]" aria-label="Compare" />
            <span className="absolute left-3 top-3 rounded-full bg-black/50 px-2 py-1 text-[12px]">{A && fmtDate(A.date)}</span>
            <span className="absolute right-3 top-3 rounded-full bg-black/50 px-2 py-1 text-[12px]">{B && fmtDate(B.date)}</span>
          </div>
          <div className="space-y-3">
            <Field label="Left (before)"><select className="input" value={A?.id} onChange={(e) => setA(Number(e.target.value))}>{list.map((p) => <option key={p.id} value={p.id}>{fmtDate(p.date, true)}</option>)}</select></Field>
            <Field label="Right (after)"><select className="input" value={B?.id} onChange={(e) => setB(Number(e.target.value))}>{list.map((p) => <option key={p.id} value={p.id}>{fmtDate(p.date, true)}</option>)}</select></Field>
            {B && <button className="text-[13px] text-rose-300/80" onClick={() => db.photos.delete(B.id!)}>Delete right photo</button>}
          </div>
        </div>
      )}
    </Card>
  );
}

export const _x = Line;
