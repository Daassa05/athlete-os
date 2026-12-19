import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Wand2, Sparkles, Send, Loader2, Footprints, Waves, Bike, Medal, Flag, Pencil, RefreshCw } from "lucide-react";
import { db } from "../db/db";
import type { DayPlan, Goal, RunType, Shoe } from "../db/types";
import { Card, CardHeader, CountUp, PageHead, Sheet, Field, Callout, Empty, Bar, cx, ACCENT, useToast, Tabs } from "../components/ui";
import { addDays, dayShort, diffDays, dow, fmtDate, today, weekStart } from "../lib/dates";
import { sum } from "../lib/calc";
import { WeekPlanner } from "./parts/WeekPlanner";
import { RUN_TYPES } from "./parts/Running";
import { buildSnapshot, ruleAnswer, ruleReview } from "../lib/coach";
import { aiStatus, askClaude, COACH_SYSTEM } from "../lib/ai";

let reviewStarted = "";
const GOAL_ICON = { half: Footprints, marathon: Medal, sprintTri: Waves, olympicTri: Bike, custom: Flag } as const;

export default function Plan() {
  const goals = useLiveQuery(() => db.goals.orderBy("date").toArray(), []) ?? [];
  const runs = useLiveQuery(() => db.runs.toArray(), []) ?? [];
  const t = today();
  const next = goals.find((g) => g.date >= t && !g.done);
  const days = next ? diffDays(next.date, t) : 0;
  const [tab, setTab] = useState<"plan" | "coach">(() => (sessionStorage.getItem("ao:plantab") as any) || "plan");
  useEffect(() => sessionStorage.setItem("ao:plantab", tab), [tab]);
  return (
    <div>
      <PageHead eyebrow="Plan & goals" title={next ? `${days} days to your ${next.name.toLowerCase().replace(/^first /, "first ")}.` : "Set your next goal."} sub={next ? `${fmtDate(next.date, true)} · ${next.target}` : undefined} />
      <Tabs layoutId="plan-tabs" value={tab} onChange={setTab} tabs={[{ id: "plan", label: "Plan" }, { id: "coach", label: "AI coach" }]} />
      {tab === "plan" ? (
        <div className="space-y-4">
          <WeekCalendar />
          <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
            <Goals goals={goals} runs={runs} />
            <Gear />
          </div>
        </div>
      ) : <Coach />}
    </div>
  );
}

/* ---------------- Week calendar ---------------- */
function WeekCalendar() {
  const [offset, setOffset] = useState(0);
  const ws = addDays(weekStart(today()), offset * 7);
  const plans = useLiveQuery(() => db.dayPlans.where("date").between(ws, addDays(ws, 6), true, true).toArray(), [ws]) ?? [];
  const done = useLiveQuery(async () => ({ runs: await db.runs.where("date").between(ws, addDays(ws, 6), true, true).toArray(), workouts: await db.workouts.where("date").between(ws, addDays(ws, 6), true, true).toArray() }), [ws]);
  const [edit, setEdit] = useState<DayPlan | null>(null);
  const [planner, setPlanner] = useState(false);
  const km = sum(plans.map((p) => p.run?.km ?? 0));
  return (
    <Card accent="gym" hover={false}>
      <CardHeader label={`Week of ${fmtDate(ws)} · ${km} km planned`} accent="gym" right={
        <div className="flex gap-1">
          <button className="chip" data-on={offset === 0} onClick={() => setOffset(0)}>This week</button>
          <button className="chip" data-on={offset === 1} onClick={() => setOffset(1)}>Next</button>
          <button className="btn btn-sm" onClick={() => setPlanner(true)}><Wand2 size={14} /> Generate</button>
        </div>} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-7">
        {Array.from({ length: 7 }, (_, i) => {
          const d = addDays(ws, i);
          const p = plans.find((x) => x.date === d);
          const isToday = d === today();
          const did = done ? [...done.workouts.filter((w) => w.date === d && w.endedAt).map((w) => w.name), ...done.runs.filter((r) => r.date === d).map((r) => `${r.km} km`)] : [];
          return (
            <button key={d} onClick={() => setEdit(p ?? { date: d })} className={cx("flex min-h-[64px] flex-row items-start gap-3 rounded-2xl border p-3 text-left transition-all hover:-translate-y-0.5 hover:border-white/20 sm:min-h-[150px] sm:flex-col sm:gap-1", isToday ? "border-white/30 bg-white/10" : "border-white/[.07] bg-white/[.03]")}>
              <div className="w-12 flex-none sm:w-auto"><div className="label">{dayShort(d)}</div><div className="text-[18px] font-light">{fmtDate(d).split(" ")[0]}</div></div>
              <div className="min-w-0 flex-1 space-y-1">
                {p?.gym && <div className="text-[13px] font-semibold" style={{ color: ACCENT.gym.b }}>{p.gym}</div>}
                {p?.run && <div className="text-[13px] font-semibold" style={{ color: ACCENT.run.b }}>{p.run.km} km {p.run.type === "norwegian" ? "4x4" : p.run.type}</div>}
                {p?.hyrox && <div className="text-[13px] font-semibold text-orange-200">HYROX</div>}
                {p?.rest && <div className="text-[13px] font-semibold" style={{ color: ACCENT.rec.b }}>Rest</div>}
                {!p && <div className="text-[12px] t3">Tap to plan</div>}
                {did.length > 0 && <div className="text-[11.5px] text-emerald-300">✓ {did.join(", ")}</div>}
              </div>
            </button>
          );
        })}
      </div>
      <DayEdit plan={edit} onClose={() => setEdit(null)} />
      <WeekPlanner open={planner} onClose={() => setPlanner(false)} />
    </Card>
  );
}

function DayEdit({ plan, onClose }: { plan: DayPlan | null; onClose: () => void }) {
  const templates = useLiveQuery(() => db.templates.toArray(), []) ?? [];
  const [p, setP] = useState<DayPlan | null>(null);
  useEffect(() => setP(plan), [plan]);
  if (!p) return null;
  return (
    <Sheet open={!!plan} onClose={onClose} title={`${dayShort(p.date)} ${fmtDate(p.date)}`}>
      <div className="space-y-4">
        <Field label="Gym"><div className="flex flex-wrap gap-1.5"><button className="chip" data-on={!p.gym} onClick={() => setP({ ...p, gym: undefined })}>None</button>{templates.map((t) => <button key={t.id} className="chip" data-on={p.gym === t.name} onClick={() => setP({ ...p, gym: t.name, rest: false })}>{t.name}</button>)}</div></Field>
        <Field label="Run"><div className="flex flex-wrap gap-1.5"><button className="chip" data-on={!p.run} onClick={() => setP({ ...p, run: undefined })}>None</button>{RUN_TYPES.filter((r) => r.id !== "race").map((r) => <button key={r.id} className="chip" data-on={p.run?.type === r.id} onClick={() => setP({ ...p, rest: false, run: { type: r.id as RunType, km: p.run?.km ?? (r.id === "long" ? 12 : 6), note: p.run?.note } })}>{r.label}</button>)}</div></Field>
        {p.run && <div className="grid grid-cols-[100px_1fr] gap-2"><Field label="km"><input className="input" inputMode="decimal" value={p.run.km} onChange={(e) => setP({ ...p, run: { ...p.run!, km: Number(e.target.value.replace(",", ".")) || 0 } })} /></Field><Field label="Note"><input className="input" value={p.run.note ?? ""} onChange={(e) => setP({ ...p, run: { ...p.run!, note: e.target.value } })} /></Field></div>}
        <div className="flex gap-2">
          <button className="chip" data-on={!!p.hyrox} onClick={() => setP({ ...p, hyrox: !p.hyrox })}>HYROX</button>
          <button className="chip" data-on={!!p.rest} onClick={() => setP({ ...p, rest: !p.rest, gym: undefined, run: undefined, hyrox: false })}>Rest day</button>
        </div>
        <div className="flex gap-2">
          <button className="btn" onClick={async () => { await db.dayPlans.delete(p.date); onClose(); }}>Clear</button>
          <button className="btn btn-primary flex-1" onClick={async () => { await db.dayPlans.put({ ...p, example: false }); onClose(); }}>Save</button>
        </div>
      </div>
    </Sheet>
  );
}

/* ---------------- Goals ---------------- */
function goalProgress(g: Goal, longest: number) {
  if (g.kind === "half") return { pct: Math.min(1, longest / 21.1), label: `Longest run ${longest} of 21.1 km` };
  if (g.kind === "marathon") return { pct: Math.min(1, longest / 42.2), label: `Longest run ${longest} of 42.2 km` };
  return { pct: (g.progress ?? 0) / 100, label: `${g.progress ?? 0}% ready (set manually)` };
}
function Goals({ goals, runs }: { goals: Goal[]; runs: { km: number }[] }) {
  const longest = Math.max(0, ...runs.map((r) => r.km));
  const [edit, setEdit] = useState<Goal | null>(null);
  const t = today();
  return (
    <Card accent="run" hover={false}>
      <CardHeader label="Your goals" accent="run" right={<button className="btn btn-sm" onClick={() => setEdit({ name: "", date: `${new Date().getFullYear() + 1}-12-31`, target: "", kind: "custom", icon: "" })}><Plus size={14} /> Goal</button>} />
      <div className="relative space-y-3 pl-6">
        <div className="absolute bottom-3 left-[9px] top-3 w-px bg-gradient-to-b from-orange-300/60 via-violet-300/40 to-transparent" />
        {goals.map((g) => {
          const Icon = GOAL_ICON[g.kind];
          const pr = goalProgress(g, longest);
          const d = diffDays(g.date, t);
          return (
            <button key={g.id} onClick={() => setEdit(g)} className="relative block w-full rounded-2xl border border-white/[.07] bg-white/[.03] p-4 text-left transition-all hover:-translate-y-0.5 hover:border-white/20">
              <span className="absolute -left-[22px] top-5 flex h-4 w-4 items-center justify-center rounded-full border-2 border-[#151925]" style={{ background: d < 0 || g.done ? ACCENT.rec.a : ACCENT.run.a }} />
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl" style={{ background: `${ACCENT.run.a}26`, color: ACCENT.run.b }}><Icon size={18} /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2"><span className="text-[16px] font-semibold">{g.name}</span><span className="flex-none text-[13px] tabular-nums t2">{g.done ? "Done ✓" : d >= 0 ? `${d} days` : "passed"}</span></div>
                  <div className="text-[12.5px] t3">{fmtDate(g.date, true)} · {g.target}</div>
                  <div className="mt-3"><Bar value={pr.pct} max={1} accent="run" height={6} /></div>
                  <div className="mt-1 text-[11.5px] t3">{pr.label}</div>
                </div>
              </div>
            </button>
          );
        })}
        <div className="relative rounded-2xl border border-dashed border-white/10 p-4 text-[13px] t3">
          <span className="absolute -left-[22px] top-5 h-4 w-4 rounded-full border-2 border-[#151925] bg-white/20" />
          Bigger dreams further out? Add them with + Goal. One block at a time.
        </div>
      </div>
      <GoalSheet goal={edit} onClose={() => setEdit(null)} />
    </Card>
  );
}

function GoalSheet({ goal, onClose }: { goal: Goal | null; onClose: () => void }) {
  const [g, setG] = useState<Goal | null>(null);
  useEffect(() => setG(goal), [goal]);
  if (!g) return null;
  return (
    <Sheet open={!!goal} onClose={onClose} title={g.id ? "Edit goal" : "New goal"}>
      <div className="space-y-3">
        <Field label="Name"><input className="input" value={g.name} onChange={(e) => setG({ ...g, name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Date"><input type="date" className="input" value={g.date} onChange={(e) => setG({ ...g, date: e.target.value })} /></Field>
          <Field label="Type"><select className="input" value={g.kind} onChange={(e) => setG({ ...g, kind: e.target.value as Goal["kind"] })}>{[["half", "Half marathon"], ["marathon", "Marathon"], ["sprintTri", "Sprint triathlon"], ["olympicTri", "Olympic triathlon"], ["custom", "Other"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
        </div>
        <Field label="Target"><input className="input" value={g.target} onChange={(e) => setG({ ...g, target: e.target.value })} /></Field>
        {g.kind !== "half" && g.kind !== "marathon" && <Field label={`Readiness ${g.progress ?? 0}%`} hint="Running goals track your longest run automatically."><input type="range" min={0} max={100} value={g.progress ?? 0} onChange={(e) => setG({ ...g, progress: Number(e.target.value) })} className="w-full" /></Field>}
        <label className="flex items-center gap-2 text-[14px] t2"><input type="checkbox" checked={!!g.done} onChange={(e) => setG({ ...g, done: e.target.checked })} /> Completed</label>
        <div className="flex gap-2">
          {g.id && <button className="btn text-rose-300" onClick={async () => { await db.goals.delete(g.id!); onClose(); }}>Delete</button>}
          <button className="btn btn-primary flex-1" disabled={!g.name} onClick={async () => { await db.goals.put(g); onClose(); }}>Save</button>
        </div>
      </div>
    </Sheet>
  );
}

/* ---------------- Gear ---------------- */
function Gear() {
  const shoes = useLiveQuery(() => db.shoes.toArray(), []) ?? [];
  const runs = useLiveQuery(() => db.runs.toArray(), []) ?? [];
  const [edit, setEdit] = useState<Shoe | null>(null);
  return (
    <Card accent="run" hover={false}>
      <CardHeader label="Shoes" accent="run" right={<button className="btn btn-sm" onClick={() => setEdit({ name: "", size: "EU 43.5", bought: today(), price: 0, role: "", startKm: 0 })}><Plus size={14} /> Shoe</button>} />
      <div className="space-y-3">
        {shoes.map((s) => {
          const km = Math.round((s.startKm + sum(runs.filter((r) => r.shoeId === s.id).map((r) => r.km))) * 10) / 10;
          return (
            <div key={s.id} className={cx("rounded-2xl border border-white/[.07] bg-white/[.03] p-4", s.retired && "opacity-50")}>
              <div className="flex items-start justify-between gap-2">
                <div><div className="text-[15px] font-semibold">{s.name}</div><div className="text-[12px] t3">{s.size} · {s.role} · bought {fmtDate(s.bought, true)} · {s.price.toFixed(2)} €</div></div>
                <button className="btn btn-sm btn-icon btn-ghost -mr-2 -mt-1" onClick={() => setEdit(s)} aria-label="Edit shoe"><Pencil size={14} /></button>
              </div>
              <div className="mt-3 flex items-baseline gap-1"><CountUp value={km} decimals={1} className="num text-[32px]" /><span className="text-[13px] t3">km of ~700</span></div>
              <div className="relative mt-2"><Bar value={km} max={700} accent="run" height={6} marker={500 / 700} /></div>
              <div className="mt-1 flex justify-between text-[11px] t3"><span>0</span><span style={{ marginLeft: "60%" }}>500</span><span>700</span></div>
              {km >= 700 ? <div className="mt-2"><Callout tone="bad">Over 700 km: retire these for running.</Callout></div> : km >= 500 ? <div className="mt-2"><Callout tone="warn">Over 500 km: cushioning is fading, plan a replacement.</Callout></div> : null}
            </div>
          );
        })}
        {!shoes.length && <Empty title="No shoes yet" />}
      </div>
      <ShoeSheet shoe={edit} onClose={() => setEdit(null)} />
    </Card>
  );
}
function ShoeSheet({ shoe, onClose }: { shoe: Shoe | null; onClose: () => void }) {
  const [s, setS] = useState<Shoe | null>(null);
  useEffect(() => setS(shoe), [shoe]);
  if (!s) return null;
  return (
    <Sheet open={!!shoe} onClose={onClose} title={s.id ? "Edit shoe" : "New shoe"}>
      <div className="space-y-3">
        <Field label="Name"><input className="input" value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Size"><input className="input" value={s.size} onChange={(e) => setS({ ...s, size: e.target.value })} /></Field>
          <Field label="Price €"><input className="input" inputMode="decimal" value={s.price} onChange={(e) => setS({ ...s, price: Number(e.target.value.replace(",", ".")) || 0 })} /></Field>
          <Field label="Bought"><input type="date" className="input" value={s.bought} onChange={(e) => setS({ ...s, bought: e.target.value })} /></Field>
          <Field label="Km already on them"><input className="input" inputMode="decimal" value={s.startKm} onChange={(e) => setS({ ...s, startKm: Number(e.target.value) || 0 })} /></Field>
        </div>
        <Field label="Role"><input className="input" value={s.role} onChange={(e) => setS({ ...s, role: e.target.value })} placeholder="Daily trainer, race shoe…" /></Field>
        <label className="flex items-center gap-2 text-[14px] t2"><input type="checkbox" checked={!!s.retired} onChange={(e) => setS({ ...s, retired: e.target.checked })} /> Retired</label>
        <button className="btn btn-primary w-full" disabled={!s.name} onClick={async () => { await db.shoes.put(s); onClose(); }}>Save</button>
      </div>
    </Sheet>
  );
}

/* ---------------- AI coach ---------------- */
function Md({ text }: { text: string }) {
  return (
    <div className="space-y-1.5 text-[14.5px] leading-relaxed">
      {text.split("\n").map((l, i) => {
        if (!l.trim()) return <div key={i} className="h-1" />;
        const html = l.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
        if (/^#+\s/.test(l)) return <div key={i} className="pt-2 text-[15px] font-semibold" dangerouslySetInnerHTML={{ __html: html.replace(/^#+\s/, "") }} />;
        if (/^\s*[-•*]\s/.test(l)) return <div key={i} className="flex gap-2 pl-1"><span className="t3">•</span><span className="text-white/85" dangerouslySetInnerHTML={{ __html: html.replace(/^\s*[-•*]\s/, "") }} /></div>;
        return <p key={i} className="text-white/85" dangerouslySetInnerHTML={{ __html: html }} />;
      })}
    </div>
  );
}

function Coach() {
  const reviews = useLiveQuery(() => db.coach.where("kind").equals("review").reverse().sortBy("createdAt"), []) ?? [];
  const chat = useLiveQuery(() => db.coach.where("kind").equals("chat").sortBy("createdAt"), []) ?? [];
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [thinking, setThinking] = useState(false);
  const [ai, setAi] = useState(false);
  const toast = useToast();
  const bottom = useRef<HTMLDivElement>(null);
  const t = today();
  const sunday = dow(t) === 0 ? t : addDays(weekStart(t), -1); // most recent Sunday
  const latest = reviews[0];
  useEffect(() => { aiStatus().then((s) => setAi(s.ai)); }, []);
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [chat.length, thinking]);

  const generateReview = async () => {
    setBusy(true);
    const snap = await buildSnapshot(sunday === t ? t : sunday);
    let text = "", source: "ai" | "rules" = "rules";
    try {
      if (!(await aiStatus()).ai) throw new Error("no-ai");
      text = await askClaude({ effort: "medium", maxTokens: 2500, messages: [{ role: "user", content: `Write my weekly review from this data (JSON):\n${JSON.stringify(snap)}\n\nFormat in markdown with exactly these bold headings: **Summary**, **What went well**, **One thing to fix**, **Next week's focus**. Keep it under 250 words. Be honest about real problems. Use the numbers.` }] });
      source = "ai";
    } catch { text = ruleReview(snap); }
    await db.coach.add({ kind: "review", role: "assistant", text, date: sunday, createdAt: Date.now(), source });
    setBusy(false);
  };
  // Every Sunday (or the first visit after), a fresh review is written once.
  useEffect(() => {
    if (busy || reviewStarted === sunday) return;
    reviewStarted = sunday;
    db.coach.where("kind").equals("review").toArray().then((all) => { if (!all.some((r) => r.date === sunday)) generateReview(); });
  }, []); // eslint-disable-line

  const ask = async (question: string) => {
    if (!question.trim()) return;
    setQ("");
    await db.coach.add({ kind: "chat", role: "user", text: question, date: t, createdAt: Date.now(), source: "rules" });
    setThinking(true);
    const snap = await buildSnapshot(t, 14);
    let text = "", source: "ai" | "rules" = "rules";
    try {
      if (!(await aiStatus()).ai) throw new Error("no-ai");
      const history = chat.slice(-8).map((m) => ({ role: m.role, content: m.text }));
      text = await askClaude({ system: `${COACH_SYSTEM}\n\nThe athlete's logged data for the last 14 days (JSON):\n${JSON.stringify(snap)}\nToday is ${t}. Answer using this data. If the data can't answer the question, say what is missing.`, messages: [...history, { role: "user", content: question }], maxTokens: 2000 });
      source = "ai";
    } catch (e: any) {
      text = ruleAnswer(question, snap);
      if (e?.message !== "no-ai") toast("AI unavailable, answered from your data");
    }
    await db.coach.add({ kind: "chat", role: "assistant", text, date: t, createdAt: Date.now(), source });
    setThinking(false);
  };

  const suggestions = ["Why did my weight stall this week?", "Am I eating enough protein?", "Is my running load OK?", "How are my shins?"];
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card accent="rec" hover={false}>
        <CardHeader label={`Weekly review · ${latest ? fmtDate(latest.date) : "Sunday"}`} accent="rec" right={<button className="btn btn-sm" onClick={generateReview} disabled={busy}>{busy ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Refresh</button>} />
        {busy && !latest ? <div className="space-y-2"><div className="shimmer h-4 w-2/3" /><div className="shimmer h-4" /><div className="shimmer h-4 w-5/6" /><div className="shimmer h-4 w-1/2" /></div>
          : latest ? <><Md text={latest.text} /><div className="mt-4 text-[11.5px] t3">{latest.source === "ai" ? "Written by Claude from your data." : "Rule-based review (no API key). Add a key in .env for a written review."} Generated every Sunday.</div></>
          : <Empty title="No review yet" />}
      </Card>
      <Card accent="nutri" hover={false} className="flex min-h-[520px] flex-col">
        <CardHeader label="Ask the coach" accent="nutri" right={<span className="flex items-center gap-1 text-[12px] t3"><Sparkles size={13} />{ai ? "Claude" : "Data-based answers"}</span>} />
        <div className="-mx-1 flex-1 space-y-3 overflow-y-auto px-1 pb-2" style={{ maxHeight: 520 }}>
          {chat.length === 0 && <p className="text-[14px] t3">Ask anything about your training, food, weight or recovery. The coach reads your logged data and stays evidence-based: no crash diets, no sudden volume jumps.</p>}
          {chat.map((m) => (
            <div key={m.id} className={cx("max-w-[88%] rounded-2xl px-4 py-3", m.role === "user" ? "ml-auto bg-white/90 text-[14.5px] text-[#0b0d12]" : "border border-white/10 bg-white/[.05]")}>
              {m.role === "user" ? m.text : <Md text={m.text} />}
            </div>
          ))}
          {thinking && <div className="w-24 rounded-2xl border border-white/10 bg-white/[.05] px-4 py-3"><div className="flex gap-1">{[0, 1, 2].map((i) => <span key={i} className="h-1.5 w-1.5 animate-bounce rounded-full bg-white/60" style={{ animationDelay: `${i * 120}ms` }} />)}</div></div>}
          <div ref={bottom} />
        </div>
        <div className="mb-2 flex gap-1.5 overflow-x-auto no-scrollbar">{suggestions.map((s) => <button key={s} className="chip" onClick={() => ask(s)}>{s}</button>)}</div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
          <input className="input" placeholder="Ask your coach…" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn btn-primary btn-icon" disabled={!q.trim() || thinking} aria-label="Send"><Send size={17} /></button>
        </form>
      </Card>
    </div>
  );
}

export const _m = useMemo;
