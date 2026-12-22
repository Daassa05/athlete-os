import { useLiveQuery } from "dexie-react-hooks";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Plus, Trash2, Timer, X, Play, ChevronDown, Pencil, Library, TrendingUp, Minus } from "lucide-react";
import { Bar as RBar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { db } from "../../db/db";
import type { Exercise, Muscle, Workout, WorkoutSet, Template } from "../../db/types";
import { Card, CardHeader, Sheet, Field, NumInput, Scale, Callout, Empty, GlassTooltip, cx, ACCENT, useToast, CountUp } from "../../components/ui";
import { BodyMap } from "../../components/body/BodyMap";
import { e1rm, progression, setsPerMuscle } from "../../lib/calc";
import { MUSCLE_LABEL } from "../../lib/library";
import { addDays, fmtDate, today, weekStart, fmtDuration } from "../../lib/dates";

/* ================= Rest timer ================= */
let audioCtx: AudioContext | null = null;
function beep() {
  try {
    audioCtx ??= new (window.AudioContext || (window as any).webkitAudioContext)();
    const ctx = audioCtx;
    [0, 0.22, 0.44].forEach((t, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = i === 2 ? 1046 : 880; o.type = "sine";
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.35, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.18);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.2);
    });
  } catch { /* audio unavailable */ }
  if ("vibrate" in navigator) navigator.vibrate([200, 100, 200]);
}
const unlockAudio = () => { try { audioCtx ??= new (window.AudioContext || (window as any).webkitAudioContext)(); audioCtx.resume(); } catch { /* */ } };

function RestTimer({ endsAt, total, onChange, onDone }: { endsAt: number; total: number; onChange: (endsAt: number, total: number) => void; onDone: () => void }) {
  const [now, setNow] = useState(Date.now());
  const fired = useRef(false);
  useEffect(() => { fired.current = false; const i = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(i); }, [endsAt]);
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000));
  useEffect(() => { if (left === 0 && !fired.current) { fired.current = true; beep(); setTimeout(onDone, 1500); } }, [left, onDone]);
  const frac = total ? left / total : 0;
  return (
    <motion.div initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }}
      className="fixed inset-x-0 bottom-[calc(84px+env(safe-area-inset-bottom))] z-40 mx-auto flex w-[min(420px,calc(100%-24px))] items-center gap-3 rounded-full border border-white/15 bg-[#1a1730]/85 p-2 pl-4 shadow-2xl backdrop-blur-2xl md:bottom-8">
      <div className="relative h-9 w-9">
        <svg viewBox="0 0 36 36" className="-rotate-90"><circle cx="18" cy="18" r="15" fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="3" /><circle cx="18" cy="18" r="15" fill="none" stroke="url(#rtg)" strokeWidth="3" strokeLinecap="round" strokeDasharray={94.2} strokeDashoffset={94.2 * (1 - frac)} style={{ transition: "stroke-dashoffset 250ms linear" }} /><defs><linearGradient id="rtg"><stop stopColor={ACCENT.gym.a} /><stop offset="1" stopColor={ACCENT.gym.b} /></linearGradient></defs></svg>
        <Timer size={14} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-white/70" />
      </div>
      <div className="flex-1"><div className="label">Rest</div><div className="num text-[24px] tabular-nums">{left === 0 ? "Go!" : fmtDuration(left)}</div></div>
      <button className="btn btn-sm btn-icon rounded-full" onClick={() => onChange(endsAt - 15000, total)} aria-label="Minus 15 seconds"><Minus size={16} /></button>
      <button className="btn btn-sm rounded-full" onClick={() => onChange(endsAt + 15000, total + 15)}>+15</button>
      <button className="btn btn-sm rounded-full" onClick={onDone}>Skip</button>
    </motion.div>
  );
}

/* ================= Active workout ================= */
export function ActiveWorkout({ workout, onFinished }: { workout: Workout; onFinished: () => void }) {
  const exercises = useLiveQuery(() => db.exercises.toArray(), []) ?? [];
  const exMap = useMemo(() => new Map(exercises.map((e) => [e.id!, e])), [exercises]);
  const history = useLiveQuery(() => db.workouts.where("date").belowOrEqual(today()).toArray(), []) ?? [];
  const [w, setW] = useState<Workout>(workout);
  const [rest, setRest] = useState<{ endsAt: number; total: number } | null>(null);
  const [picker, setPicker] = useState(false);
  const [finish, setFinish] = useState(false);
  const [rpe, setRpe] = useState(7);
  const toast = useToast();

  useEffect(() => setW(workout), [workout.id]); // eslint-disable-line
  const save = (next: Workout) => { setW(next); db.workouts.put(next); };

  const order = useMemo(() => [...new Set(w.sets.map((s) => s.exerciseId))], [w.sets]);
  const past = useMemo(() => history.filter((h) => h.id !== w.id && h.endedAt).sort((a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt), [history, w.id]);
  const lastSetsFor = (exId: number) => { const h = past.find((p) => p.sets.some((s) => s.exerciseId === exId && s.done)); return h ? h.sets.filter((s) => s.exerciseId === exId && s.done) : []; };
  const bestE1rm = (exId: number) => Math.max(0, ...past.flatMap((p) => p.sets.filter((s) => s.exerciseId === exId && s.done).map((s) => e1rm(s.weight, s.reps, s.rir))));

  const updSet = (idx: number, patch: Partial<WorkoutSet>) => save({ ...w, sets: w.sets.map((s, i) => (i === idx ? { ...s, ...patch } : s)) });
  const toggleDone = (idx: number) => {
    const s = w.sets[idx];
    const done = !s.done;
    updSet(idx, { done });
    if (!done) return;
    unlockAudio();
    const ex = exMap.get(s.exerciseId);
    const restSec = ex && (ex.equipment === "machine" || ex.equipment === "barbell") && ex.repMin <= 8 ? 150 : 90;
    setRest({ endsAt: Date.now() + restSec * 1000, total: restSec });
    const est = e1rm(s.weight, s.reps, s.rir);
    const best = bestE1rm(s.exerciseId);
    const sessionBest = Math.max(0, ...w.sets.filter((x, i) => i !== idx && x.done && x.exerciseId === s.exerciseId).map((x) => e1rm(x.weight, x.reps, x.rir)));
    if (best > 0 && est > best && est > sessionBest && s.weight > 0) toast(<>{ex?.name}: {s.weight} kg × {s.reps}<br /><span className="t3">est. 1RM {est} kg (was {best})</span></>, "pr");
  };
  const addSet = (exId: number) => {
    const sets = w.sets.filter((s) => s.exerciseId === exId);
    const last = sets[sets.length - 1];
    const idx = w.sets.lastIndexOf(last);
    const ns = [...w.sets]; ns.splice(idx + 1, 0, { exerciseId: exId, weight: last?.weight ?? 0, reps: last?.reps ?? 10, rir: 2, done: false });
    save({ ...w, sets: ns });
  };
  const removeSet = (idx: number) => save({ ...w, sets: w.sets.filter((_, i) => i !== idx) });
  const removeExercise = (exId: number) => save({ ...w, sets: w.sets.filter((s) => s.exerciseId !== exId) });
  const addExercise = (ex: Exercise) => {
    const last = lastSetsFor(ex.id!);
    const prog = progression(ex, last);
    const n = 3;
    save({ ...w, sets: [...w.sets, ...Array.from({ length: n }, () => ({ exerciseId: ex.id!, weight: prog?.weight ?? 0, reps: ex.repMin, rir: 2, done: false }))] });
    setPicker(false);
  };
  const doneSets = w.sets.filter((s) => s.done).length;
  const elapsed = Math.round((Date.now() - w.startedAt) / 60000);

  return (
    <div className="mx-auto max-w-3xl space-y-3" data-workout>
      <Card accent="gym" hover={false}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="label">In progress · {elapsed} min</div>
            <div className="headline mt-1 text-[28px]">{w.name}</div>
            <div className="text-[13px] t3">{doneSets} of {w.sets.length} sets done</div>
          </div>
          <div className="flex gap-2">
            <button className="btn btn-sm" onClick={async () => { if (confirm("Discard this workout?")) { await db.workouts.delete(w.id!); onFinished(); } }}><X size={15} /> Discard</button>
            <button className="btn btn-sm btn-primary" onClick={() => setFinish(true)}><Check size={15} /> Finish</button>
          </div>
        </div>
      </Card>

      {order.map((exId) => {
        const ex = exMap.get(exId);
        if (!ex) return null;
        const last = lastSetsFor(exId);
        const prog = progression(ex, last);
        return (
          <Card key={exId} accent="gym" hover={false} className="p-4">
            <div className="mb-2 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[16px] font-semibold">{ex.name}</div>
                <div className="text-[13px] t3">{MUSCLE_LABEL[ex.muscle]} · {ex.repMin}–{ex.repMax} {ex.isometric ? "sec" : "reps"}{last.length ? ` · Last: ${last.map((s) => `${s.weight ? s.weight + "×" : ""}${s.reps}`).join(", ")}` : " · first time"}</div>
              </div>
              <button className="btn btn-sm btn-icon btn-ghost -mr-2 -mt-1" onClick={() => removeExercise(exId)} aria-label="Remove exercise"><Trash2 size={15} className="text-white/40" /></button>
            </div>
            {prog && <div className="mb-3 flex items-center gap-2 rounded-xl bg-violet-400/10 px-3 py-2 text-[13px] text-violet-100"><TrendingUp size={14} /> {prog.weight > 0 ? `${prog.weight} kg × ${prog.repsTarget}` : `${prog.repsTarget} ${ex.isometric ? "sec" : "reps"}`}: {prog.reason}</div>}
            <div className="grid grid-cols-[28px_1fr_1fr_1fr_44px] items-center gap-2 px-1 pb-1 text-center"><span className="label">Set</span><span className="label">kg</span><span className="label">{ex.isometric ? "sec" : "reps"}</span><span className="label">RIR</span><span /></div>
            {w.sets.map((s, idx) => s.exerciseId !== exId ? null : (
              <motion.div layout key={idx} className={cx("grid grid-cols-[28px_1fr_1fr_1fr_44px] items-center gap-2 rounded-xl py-1", s.done && "bg-emerald-300/[.06]")}>
                <button className="flex h-11 items-center justify-center text-[14px] t2" onClick={() => { if (confirm("Remove this set?")) removeSet(idx); }} aria-label="Remove set" title="Remove set">{w.sets.slice(0, idx + 1).filter((x) => x.exerciseId === exId).length}</button>
                <NumInput className="input-num min-h-[44px]" value={s.weight} onValue={(n) => updSet(idx, { weight: n ?? 0 })} aria-label="Weight" />
                <NumInput className="input-num min-h-[44px]" inputMode="numeric" value={s.reps} onValue={(n) => updSet(idx, { reps: n ?? 0 })} aria-label="Reps" />
                <NumInput className="input-num min-h-[44px]" inputMode="numeric" value={s.rir} onValue={(n) => updSet(idx, { rir: n ?? 0 })} aria-label="Reps in reserve" />
                <button onClick={() => toggleDone(idx)} aria-label="Complete set" className={cx("flex h-11 w-11 items-center justify-center rounded-xl border transition-all active:scale-95", s.done ? "border-transparent" : "border-white/15 bg-white/5")} style={s.done ? { background: `linear-gradient(135deg, ${ACCENT.rec.a}, ${ACCENT.rec.b})` } : undefined}>
                  <Check size={18} strokeWidth={3} className={s.done ? "text-[#06281c]" : "text-white/30"} />
                </button>
              </motion.div>
            ))}
            <button className="btn btn-sm btn-ghost mt-1 w-full" onClick={() => addSet(exId)}><Plus size={14} /> Add set</button>
          </Card>
        );
      })}
      <button className="btn w-full" onClick={() => setPicker(true)}><Plus size={16} /> Add exercise</button>

      <ExercisePicker open={picker} onClose={() => setPicker(false)} onPick={addExercise} />
      <Sheet open={finish} onClose={() => setFinish(false)} title="Finish workout">
        <div className="space-y-4">
          <p className="text-[14px] t2">{doneSets} sets in {elapsed} min. How hard was the whole session? (Used for training load.)</p>
          <Field label="Session RPE (1 = very easy, 10 = max)"><Scale value={rpe} onChange={setRpe} min={1} max={10} /></Field>
          <button className="btn btn-primary w-full" onClick={async () => { await db.workouts.put({ ...w, sets: w.sets.filter((s) => s.done), endedAt: Date.now(), rpe }); setFinish(false); toast("Workout saved 💪"); onFinished(); }}>Save workout</button>
        </div>
      </Sheet>
      <AnimatePresence>{rest && <RestTimer endsAt={rest.endsAt} total={rest.total} onChange={(endsAt, total) => setRest({ endsAt, total })} onDone={() => setRest(null)} />}</AnimatePresence>
    </div>
  );
}

export async function startWorkout(name: string): Promise<Workout> {
  const tpl = await db.templates.where("name").equals(name).first();
  const exercises = await db.exercises.toArray();
  const exMap = new Map(exercises.map((e) => [e.id!, e]));
  const past = (await db.workouts.toArray()).filter((x) => x.endedAt).sort((a, b) => b.date.localeCompare(a.date) || b.startedAt - a.startedAt);
  const sets: WorkoutSet[] = [];
  tpl?.exercises.forEach((te) => {
    const ex = exMap.get(te.exerciseId);
    if (!ex) return;
    const h = past.find((p) => p.sets.some((s) => s.exerciseId === ex.id));
    const last = h ? h.sets.filter((s) => s.exerciseId === ex.id) : [];
    const prog = progression(ex, last);
    for (let i = 0; i < te.sets; i++) sets.push({ exerciseId: ex.id!, weight: prog?.weight ?? last[i]?.weight ?? 0, reps: last[i]?.reps ?? ex.repMin, rir: 2, done: false });
  });
  const w: Workout = { date: today(), name, startedAt: Date.now(), sets };
  w.id = await db.workouts.add(w);
  return w;
}

/* ================= Exercise picker / library ================= */
function ExercisePicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (e: Exercise) => void }) {
  const exercises = useLiveQuery(() => db.exercises.toArray(), []) ?? [];
  const [q, setQ] = useState("");
  const list = exercises.filter((e) => !q || e.name.toLowerCase().includes(q.toLowerCase()) || MUSCLE_LABEL[e.muscle].toLowerCase().includes(q.toLowerCase()));
  return (
    <Sheet open={open} onClose={onClose} title="Add exercise">
      <input className="input mb-3" placeholder="Search by name or muscle" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="max-h-[55vh] overflow-y-auto">
        {list.map((e) => (
          <button key={e.id} onClick={() => onPick(e)} className="flex min-h-[48px] w-full items-center justify-between rounded-xl px-2 text-left hover:bg-white/5">
            <span className="text-[15px]">{e.name}</span><span className="text-[13px] t3">{MUSCLE_LABEL[e.muscle]} · {e.equipment}</span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

const MUSCLES = Object.keys(MUSCLE_LABEL) as Muscle[];
export function LibrarySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const exercises = useLiveQuery(() => db.exercises.orderBy("name").toArray(), []) ?? [];
  const [edit, setEdit] = useState<Exercise | null>(null);
  const blank: Exercise = { name: "", muscle: "chest", secondary: [], equipment: "machine", repMin: 8, repMax: 12, increment: 2.5 };
  return (
    <Sheet open={open} onClose={() => { setEdit(null); onClose(); }} title={edit ? (edit.id ? "Edit exercise" : "New exercise") : "Exercise library"} wide>
      {!edit ? (
        <>
          <button className="btn btn-primary mb-3 w-full" onClick={() => setEdit(blank)}><Plus size={16} /> New exercise</button>
          <div className="max-h-[60vh] overflow-y-auto">
            {exercises.map((e) => (
              <button key={e.id} onClick={() => setEdit(e)} className="flex min-h-[48px] w-full items-center justify-between gap-3 rounded-xl px-2 text-left hover:bg-white/5">
                <span className="text-[15px]">{e.name}</span><span className="flex-none text-[13px] t3">{MUSCLE_LABEL[e.muscle]} · {e.repMin}–{e.repMax} · +{e.increment} kg</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="space-y-3">
          <Field label="Name"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Main muscle"><select className="input" value={edit.muscle} onChange={(e) => setEdit({ ...edit, muscle: e.target.value as Muscle })}>{MUSCLES.map((m) => <option key={m} value={m}>{MUSCLE_LABEL[m]}</option>)}</select></Field>
            <Field label="Equipment"><select className="input" value={edit.equipment} onChange={(e) => setEdit({ ...edit, equipment: e.target.value as any })}>{["machine", "cable", "dumbbell", "barbell", "bodyweight", "other"].map((m) => <option key={m}>{m}</option>)}</select></Field>
          </div>
          <Field label="Also works"><div className="flex flex-wrap gap-1.5">{MUSCLES.filter((m) => m !== edit.muscle).map((m) => <button key={m} className="chip" data-on={edit.secondary.includes(m)} onClick={() => setEdit({ ...edit, secondary: edit.secondary.includes(m) ? edit.secondary.filter((x) => x !== m) : [...edit.secondary, m] })}>{MUSCLE_LABEL[m]}</button>)}</div></Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Reps min"><NumInput className="input-num" inputMode="numeric" value={edit.repMin} onValue={(n) => setEdit({ ...edit, repMin: n ?? 0 })} /></Field>
            <Field label="Reps max"><NumInput className="input-num" inputMode="numeric" value={edit.repMax} onValue={(n) => setEdit({ ...edit, repMax: n ?? 0 })} /></Field>
            <Field label="Step (kg)"><NumInput className="input-num" value={edit.increment} onValue={(n) => setEdit({ ...edit, increment: n ?? 0 })} /></Field>
          </div>
          <div className="flex gap-2 pt-2">
            <button className="btn" onClick={() => setEdit(null)}>Back</button>
            {edit.id && <button className="btn text-rose-300" onClick={async () => { await db.exercises.delete(edit.id!); setEdit(null); }}><Trash2 size={15} /></button>}
            <button className="btn btn-primary flex-1" disabled={!edit.name} onClick={async () => { await db.exercises.put(edit); setEdit(null); }}>Save</button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

function TemplateSheet({ tpl, onClose }: { tpl: Template | null; onClose: () => void }) {
  const exercises = useLiveQuery(() => db.exercises.toArray(), []) ?? [];
  const exMap = new Map(exercises.map((e) => [e.id!, e]));
  const [t, setT] = useState<Template | null>(null);
  const [pick, setPick] = useState(false);
  useEffect(() => setT(tpl), [tpl]);
  if (!t) return null;
  const move = (i: number, d: number) => { const ex = [...t.exercises]; const [x] = ex.splice(i, 1); ex.splice(Math.max(0, Math.min(ex.length, i + d)), 0, x); setT({ ...t, exercises: ex }); };
  return (
    <Sheet open={!!tpl} onClose={onClose} title={`Edit template`}>
      <Field label="Name"><input className="input mb-3" value={t.name} onChange={(e) => setT({ ...t, name: e.target.value })} /></Field>
      <div className="space-y-1">
        {t.exercises.map((te, i) => (
          <div key={i} className="flex items-center gap-2 rounded-xl bg-white/[.04] p-2">
            <div className="flex flex-col"><button className="t3 text-[12px]" onClick={() => move(i, -1)}>▲</button><button className="t3 text-[12px]" onClick={() => move(i, 1)}>▼</button></div>
            <span className="flex-1 truncate text-[14px]">{exMap.get(te.exerciseId)?.name ?? "?"}</span>
            <NumInput className="input-num w-14 min-h-[36px]" inputMode="numeric" value={te.sets} onValue={(n) => setT({ ...t, exercises: t.exercises.map((x, j) => (j === i ? { ...x, sets: n ?? 1 } : x)) })} aria-label="Sets" />
            <span className="text-[13px] t3">sets</span>
            <button className="btn btn-sm btn-icon btn-ghost" onClick={() => setT({ ...t, exercises: t.exercises.filter((_, j) => j !== i) })}><X size={15} /></button>
          </div>
        ))}
      </div>
      <button className="btn btn-sm mt-2 w-full" onClick={() => setPick(true)}><Plus size={14} /> Add exercise</button>
      <button className="btn btn-primary mt-4 w-full" onClick={async () => { await db.templates.put(t); onClose(); }}>Save template</button>
      <ExercisePicker open={pick} onClose={() => setPick(false)} onPick={(e) => { setT({ ...t, exercises: [...t.exercises, { exerciseId: e.id!, sets: 3 }] }); setPick(false); }} />
    </Sheet>
  );
}

/* ================= Gym overview ================= */
export function GymOverview({ onStart }: { onStart: (name: string) => void }) {
  const templates = useLiveQuery(() => db.templates.toArray(), []) ?? [];
  const exercises = useLiveQuery(() => db.exercises.toArray(), []) ?? [];
  const ws = weekStart(today());
  const week = useLiveQuery(() => db.workouts.where("date").between(ws, addDays(ws, 6), true, true).toArray(), [ws]) ?? [];
  const recent = useLiveQuery(() => db.workouts.orderBy("date").reverse().limit(12).toArray(), []) ?? [];
  const [view, setView] = useState<"front" | "back">("front");
  const [hover, setHover] = useState<Muscle | null>(null);
  const [all12, setAll12] = useState(false);
  const [lib, setLib] = useState(false);
  const [editTpl, setEditTpl] = useState<Template | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [barHover, setBarHover] = useState<number | null>(null);
  const exMap = useMemo(() => new Map(exercises.map((e) => [e.id!, e])), [exercises]);
  const perMuscle = useMemo(() => setsPerMuscle(week.filter((w) => w.endedAt), exMap), [week, exMap]);
  const chart = Object.entries(perMuscle).map(([m, v]) => ({ m, label: MUSCLE_LABEL[m as Muscle], v: Math.round(v * 2) / 2 })).sort((a, b) => b.v - a.v);
  const all = useLiveQuery(() => db.workouts.toArray(), []) ?? [];
  const prs = useMemo(() => {
    // Best estimated 1RM per exercise across all history, most recent PRs first.
    const best = new Map<number, { e: number; w: number; r: number; date: string }>();
    all.filter((w) => w.endedAt).sort((a, b) => a.date.localeCompare(b.date)).forEach((w) => w.sets.filter((s) => s.done && s.weight > 0).forEach((s) => {
      const e = e1rm(s.weight, s.reps, s.rir);
      if (e > (best.get(s.exerciseId)?.e ?? 0)) best.set(s.exerciseId, { e, w: s.weight, r: s.reps, date: w.date });
    }));
    return [...best.entries()].sort((a, b) => b[1].date.localeCompare(a[1].date)).slice(0, 8);
  }, [all]);

  return (
    <div className="space-y-4">
      <Card accent="gym" hover={false}>
        <CardHeader label="Start a session" accent="gym" right={<button className="btn btn-sm" onClick={() => setLib(true)}><Library size={14} /> Library</button>} />
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
          {templates.map((t) => (
            <div key={t.id} className="group relative">
              <button onClick={() => { unlockAudio(); onStart(t.name); }} className="flex min-h-[92px] w-full flex-col justify-between rounded-2xl border border-white/10 p-3 text-left transition-all hover:-translate-y-0.5 hover:border-white/20 active:scale-[0.98]" style={{ background: `linear-gradient(140deg, ${t.color}40, ${t.color}10)` }}>
                <Play size={16} className="text-white/80" />
                <div><div className="text-[16px] font-semibold">{t.name}</div><div className="text-[13px] t3">{t.exercises.length} exercises · {t.exercises.reduce((s, x) => s + x.sets, 0)} sets</div></div>
              </button>
              <button className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-xl text-white/70 hover:bg-white/10 hover:text-white" onClick={() => setEditTpl(t)} aria-label={`Edit ${t.name}`}><Pencil size={15} /></button>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card accent="gym" hover={false} fold="gym-map">
          <CardHeader label="Muscles trained this week" accent="gym" right={
            <div className="flex gap-1">{(["front", "back"] as const).map((v) => <button key={v} className="chip" data-on={view === v} onClick={() => setView(v)}>{v === "front" ? "Front" : "Back"}</button>)}</div>} />
          <div className="flex items-center gap-4">
            <div className="h-[300px] w-[180px] flex-none" data-noswipe><BodyMap sets={perMuscle} view={view} onHover={setHover} highlight={hover} /></div>
            <div className="flex-1">
              {hover ? (
                <><div className="label">{MUSCLE_LABEL[hover]}</div><div className="num mt-1 text-[48px]">{perMuscle[hover] ?? 0}</div><div className="text-[13px] t3">sets this week (secondary work counts half)</div></>
              ) : (
                <><div className="label">This week</div><div className="mt-1 flex items-baseline gap-2"><CountUp value={week.filter((w) => w.endedAt).length} className="num text-[48px]" /><span className="t3">sessions</span></div><div className="text-[13px] t3">Tap a muscle to see its sets. 10–20 hard sets per muscle per week is a good hypertrophy target.</div></>
              )}
              <div className="mt-4 flex items-center gap-2 text-[12px] t3"><span>0</span><div className="h-2 flex-1 rounded-full" style={{ background: "linear-gradient(90deg, rgba(255,255,255,.07), #8a6bff)" }} /><span>12+ sets</span></div>
            </div>
          </div>
        </Card>
        <Card accent="gym" hover={false} fold="gym-sets">
          <CardHeader label="Sets per muscle · this week" accent="gym" />
          {chart.length ? (
            <div style={{ height: Math.max(200, chart.length * 24) }} data-noswipe>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart} layout="vertical" margin={{ left: 0, right: 16, top: 0, bottom: 0 }} onMouseLeave={() => setBarHover(null)} onMouseMove={(s: any) => setBarHover(s?.activeTooltipIndex ?? null)}>
                  <defs><linearGradient id="gymbar" x1="0" x2="1"><stop stopColor={ACCENT.gym.a} /><stop offset="1" stopColor={ACCENT.gym.b} /></linearGradient></defs>
                  <XAxis type="number" hide domain={[0, "dataMax + 2"]} />
                  <YAxis type="category" dataKey="label" width={96} tick={{ fill: "rgba(255,255,255,.6)", fontSize: 12 }} axisLine={false} tickLine={false} />
                  <Tooltip cursor={false} content={<GlassTooltip fmt={(v: number) => `${v} sets`} />} />
                  <RBar dataKey="v" radius={8} barSize={12} fill="url(#gymbar)" animationDuration={900}>
                    {chart.map((c, i) => <Cell key={c.m} fillOpacity={barHover == null || barHover === i ? 1 : 0.3} style={{ transition: "fill-opacity 200ms" }} />)}
                  </RBar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <Empty title="No sets yet this week">Start a session to fill this chart.</Empty>}
        </Card>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card accent="gym" hover={false}>
        <CardHeader label="Recent workouts" accent="gym" />
        {recent.filter((w) => w.endedAt).length === 0 && <Empty title="No workouts logged yet" />}
        <div className="space-y-1.5">
          {recent.filter((w) => w.endedAt).slice(0, all12 ? 12 : 5).map((w) => {
            const byEx = [...new Set(w.sets.map((s) => s.exerciseId))];
            return (
              <div key={w.id} className="rounded-2xl border border-white/[.06] bg-white/[.03]">
                <button className="flex min-h-[52px] w-full items-center gap-3 px-3 text-left" onClick={() => setOpen(open === w.id ? null : w.id!)}>
                  <span className="h-8 w-1 rounded-full" style={{ background: templates.find((t) => t.name === w.name)?.color ?? "#8a6bff" }} />
                  <div className="flex-1"><div className="text-[15px] font-medium">{w.name}</div><div className="text-[13px] t3">{fmtDate(w.date)} · {w.sets.length} sets · {Math.round(((w.endedAt ?? w.startedAt) - w.startedAt) / 60000)} min · RPE {w.rpe ?? "–"}</div></div>
                  <ChevronDown size={16} className={cx("t3 transition-transform", open === w.id && "rotate-180")} />
                </button>
                {open === w.id && (
                  <div className="space-y-1 px-4 pb-3 text-[13px]">
                    {byEx.map((id) => <div key={id} className="flex justify-between gap-3"><span className="t2">{exMap.get(id)?.name}</span><span className="text-right tabular-nums t3">{w.sets.filter((s) => s.exerciseId === id).map((s) => `${s.weight ? s.weight + "×" : ""}${s.reps}`).join("  ")}</span></div>)}
                    <button className="mt-2 text-[13px] text-rose-300/80" onClick={() => { if (confirm("Delete this workout?")) db.workouts.delete(w.id!); }}>Delete workout</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {!all12 && recent.filter((w) => w.endedAt).length > 5 && <button className="btn btn-sm btn-ghost mt-2 w-full" onClick={() => setAll12(true)}>Show more</button>}
      </Card>
      <Card accent="gym" hover={false} fold="gym-prs">
        <CardHeader label="Personal records · estimated 1RM" accent="gym" />
        {prs.length ? (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2">
            {prs.map(([id, p]) => (
              <div key={id} className="flex items-center justify-between rounded-2xl bg-white/[.04] px-3 py-2.5">
                <div className="min-w-0"><div className="truncate text-[14px]">{exMap.get(id)?.name}</div><div className="text-[13px] t3">{p.w} kg × {p.r} · {fmtDate(p.date)}</div></div>
                <div className="text-right"><span className="num text-[24px] text-grad grad-gym">{p.e}</span><span className="ml-1 text-[13px] t3">kg</span></div>
              </div>
            ))}
          </div>
        ) : <Empty title="No records yet">PRs are detected automatically when you complete a set.</Empty>}
      </Card>
      </div>
      <Callout tone="info">Progression rule (double progression): keep the weight until every working set reaches the top of the rep range, then add the step weight and drop back to the bottom of the range. Leave 1–3 reps in reserve on most sets.</Callout>

      <LibrarySheet open={lib} onClose={() => setLib(false)} />
      <TemplateSheet tpl={editTpl} onClose={() => setEditTpl(null)} />
    </div>
  );
}
