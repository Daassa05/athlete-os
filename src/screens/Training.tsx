import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import { db } from "../db/db";
import type { Hyrox, HyroxStation, Workout } from "../db/types";
import { Card, CardHeader, PageHead, Tabs, Sheet, Field, Scale, Empty, cx, useToast } from "../components/ui";
import { ActiveWorkout, GymOverview, startWorkout } from "./parts/Gym";
import { RunningOverview } from "./parts/Running";
import { HYROX_STATIONS } from "../lib/library";
import { addDays, fmtDate, fmtDuration, parseDuration, today, weekStart } from "../lib/dates";
import { kmJumpWarning, sessionLoads, shinWarning, sum, trainingLoad, weeklyKm } from "../lib/calc";

type Tab = "gym" | "running" | "hyrox";

export default function Training() {
  const [tab, setTab] = useState<Tab>(() => (sessionStorage.getItem("ao:logrun") ? "running" : (sessionStorage.getItem("ao:tab") as Tab) || "gym"));
  const [openLog] = useState(() => { const v = !!sessionStorage.getItem("ao:logrun"); sessionStorage.removeItem("ao:logrun"); return v; });
  const active = useLiveQuery(() => db.workouts.filter((w) => !w.endedAt).first(), []);
  const [activeW, setActiveW] = useState<Workout | null>(null);
  const toast = useToast();

  useEffect(() => { sessionStorage.setItem("ao:tab", tab); }, [tab]);
  useEffect(() => { if (active) setActiveW(active); else setActiveW(null); }, [active?.id]); // eslint-disable-line
  useEffect(() => {
    const name = sessionStorage.getItem("ao:start");
    if (!name) return;
    sessionStorage.removeItem("ao:start");
    (async () => {
      if (await db.workouts.filter((w) => !w.endedAt).first()) { toast("Finish your current workout first"); return; }
      setTab("gym");
      setActiveW(await startWorkout(name));
    })();
  }, []); // eslint-disable-line

  const head = useHeadline(tab, !!activeW);

  return (
    <div>
      <PageHead eyebrow="Training" title={head.title} sub={head.sub} />
      <Tabs layoutId="train-tabs" value={tab} onChange={setTab} tabs={[{ id: "gym", label: "Gym" }, { id: "running", label: "Running" }, { id: "hyrox", label: "HYROX" }]} />
      {tab === "gym" && (activeW ? <ActiveWorkout workout={activeW} onFinished={() => setActiveW(null)} /> : <GymOverview onStart={async (n) => setActiveW(await startWorkout(n))} />)}
      {tab === "running" && <RunningOverview openLog={openLog} />}
      {tab === "hyrox" && <HyroxTab />}
    </div>
  );
}

function useHeadline(tab: Tab, inWorkout: boolean) {
  const data = useLiveQuery(async () => ({ runs: await db.runs.toArray(), workouts: await db.workouts.toArray(), hyrox: await db.hyrox.toArray() }), []);
  return useMemo(() => {
    if (!data) return { title: "…", sub: "" };
    const t = today();
    const ws = weekStart(t);
    if (tab === "gym") {
      if (inWorkout) return { title: "Session in progress. Log every set.", sub: "Tap the tick when a set is done: the rest timer starts on its own." };
      const wk = data.workouts.filter((w) => w.endedAt && w.date >= ws);
      const sets = sum(wk.map((w) => w.sets.length));
      return { title: wk.length ? `${wk.length} session${wk.length > 1 ? "s" : ""} this week, ${sets} hard sets.` : "Fresh week. Pick a session and go.", sub: "Push / Pull / Legs / Push / Pull, flexible days. Machines first." };
    }
    if (tab === "running") {
      const km = weeklyKm(data.runs, 1, t)[0].km;
      const load = trainingLoad(sessionLoads(data.runs, data.workouts, data.hyrox), t);
      const warn = shinWarning(data.runs, t) ? "Shins are talking: cut volume this week." : kmJumpWarning(data.runs, t) ? "Volume jumped more than 10%: keep the rest easy." : load.status === "high" ? "Load is high: add an easy day." : null;
      return { title: warn ?? `${km} km this week. ${load.ratio != null ? `Load ratio ${load.ratio.toFixed(2)}: ${load.status === "ok" ? "on track." : load.status === "low" ? "room to build." : "building baseline."}` : "Keep stacking easy miles."}`, sub: "Building toward 15–20 km long runs and the half marathon." };
    }
    const last = [...data.hyrox].sort((a, b) => b.date.localeCompare(a.date))[0];
    return { title: last ? `Last HYROX session: ${fmtDuration(last.totalSec)}.` : "Log your first HYROX session.", sub: "SkiErg, sled, rower, farmers carry, lunges, wall balls." };
  }, [data, tab, inWorkout]);
}

function HyroxTab() {
  const list = useLiveQuery(() => db.hyrox.orderBy("date").reverse().toArray(), []) ?? [];
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<Hyrox | null>(null);
  return (
    <div className="space-y-4">
      <button className="btn btn-primary" onClick={() => { setEdit(null); setOpen(true); }}><Plus size={16} /> Log HYROX session</button>
      {list.length === 0 && <Empty title="No HYROX sessions yet">Log stations, weights and times; total time is added up for you.</Empty>}
      <div className="grid gap-4 md:grid-cols-2">
        {list.map((h) => {
          const max = Math.max(...h.stations.map((s) => s.sec), 1);
          return (
            <Card key={h.id} accent="run" onClick={() => { setEdit(h); setOpen(true); }}>
              <CardHeader label={fmtDate(h.date, true)} accent="run" right={<span className="text-[12px] t3">RPE {h.rpe}</span>} />
              <div className="mb-3 flex items-baseline gap-2"><span className="num text-[44px]">{fmtDuration(h.totalSec)}</span><span className="t3">{h.notes}</span></div>
              <div className="space-y-1.5">
                {h.stations.map((s, i) => (
                  <div key={i} className="grid grid-cols-[1fr_auto] gap-x-3 text-[13px]">
                    <span className="truncate t2">{s.name}{s.detail && <span className="t3"> · {s.detail}</span>}</span>
                    <span className="tabular-nums">{fmtDuration(s.sec)}</span>
                    <div className="col-span-2 mt-1 h-1 rounded-full bg-white/[.06]"><div className="h-full rounded-full grad-run" style={{ width: `${(s.sec / max) * 100}%` }} /></div>
                  </div>
                ))}
              </div>
            </Card>
          );
        })}
      </div>
      <HyroxSheet open={open} onClose={() => setOpen(false)} initial={edit} />
    </div>
  );
}

function HyroxSheet({ open, onClose, initial }: { open: boolean; onClose: () => void; initial: Hyrox | null }) {
  const [date, setDate] = useState(today());
  const [rows, setRows] = useState<{ name: string; detail: string; time: string }[]>([]);
  const [rpe, setRpe] = useState(8);
  const [notes, setNotes] = useState("");
  const [override, setOverride] = useState("");
  useEffect(() => {
    if (!open) return;
    setDate(initial?.date ?? today()); setRpe(initial?.rpe ?? 8); setNotes(initial?.notes ?? ""); setOverride("");
    setRows(initial ? initial.stations.map((s) => ({ name: s.name, detail: s.detail, time: fmtDuration(s.sec) })) : [{ name: HYROX_STATIONS[0], detail: "", time: "" }]);
  }, [open, initial]);
  const total = sum(rows.map((r) => parseDuration(r.time) || 0));
  const save = async () => {
    const stations: HyroxStation[] = rows.filter((r) => r.name).map((r) => ({ name: r.name, detail: r.detail, sec: parseDuration(r.time) || 0 }));
    const rec: Hyrox = { ...(initial ?? {}), date, stations, totalSec: override ? parseDuration(override) : total, rpe, notes: notes || undefined, example: false };
    await db.hyrox.put(rec);
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title={initial ? "Edit HYROX session" : "HYROX session"} wide>
      <div className="space-y-3">
        <Field label="Date"><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <div className="label">Stations</div>
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-[1fr_90px_80px_36px] gap-2">
            <select className="input" value={r.name} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}>{[...new Set([...HYROX_STATIONS, r.name])].map((s) => <option key={s}>{s}</option>)}</select>
            <input className="input" placeholder="kg/reps" value={r.detail} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, detail: e.target.value } : x)))} />
            <input className="input input-num" placeholder="m:ss" inputMode="numeric" value={r.time} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, time: e.target.value } : x)))} />
            <button className="btn btn-icon btn-ghost btn-sm" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Remove"><X size={15} /></button>
          </div>
        ))}
        <button className="btn btn-sm w-full" onClick={() => setRows([...rows, { name: HYROX_STATIONS[rows.length % HYROX_STATIONS.length], detail: "", time: "" }])}><Plus size={14} /> Add station</button>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-2xl bg-white/5 p-3"><div className="label">Total (sum)</div><div className="num mt-1 text-[28px]">{fmtDuration(total)}</div></div>
          <Field label="Or official total"><input className="input" placeholder="h:mm:ss" value={override} onChange={(e) => setOverride(e.target.value)} /></Field>
        </div>
        <Field label="Effort (RPE)"><Scale value={rpe} onChange={setRpe} min={1} max={10} /></Field>
        <Field label="Notes"><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <div className="flex gap-2">
          {initial?.id && <button className="btn text-rose-300" onClick={async () => { await db.hyrox.delete(initial.id!); onClose(); }}>Delete</button>}
          <button className="btn btn-primary flex-1" onClick={save}>Save session</button>
        </div>
      </div>
    </Sheet>
  );
}

export const _u = { addDays, cx };
