import { lazy, Suspense, useEffect, useState } from "react";
import { Apple, Footprints, Plus, Scale as ScaleIcon } from "lucide-react";
import { Sheet, useToast } from "./ui";
import { NAV, type Route } from "./layout/Shell";
import { mealNow, saveWeight } from "../lib/foodLog";
import { useDay } from "../lib/hooks";
import { addDays, today } from "../lib/dates";

const FoodSheet = lazy(() => import("../screens/parts/FoodSheet").then((m) => ({ default: m.FoodSheet })));
const RunSheet = lazy(() => import("../screens/parts/Running").then((m) => ({ default: m.RunSheet })));

type What = "menu" | "food" | "weight" | "run" | "help";
export const openQuickAdd = (w: What = "menu") => window.dispatchEvent(new CustomEvent("ao:add", { detail: w }));

const OPTIONS = [
  { id: "food", label: "Food", sub: "Search, photo, scan or type", icon: Apple, color: "#7cd3ff" },
  { id: "weight", label: "Weight", sub: "Today's weigh-in", icon: ScaleIcon, color: "#ffc36b" },
  { id: "run", label: "Run", sub: "Distance, time and effort", icon: Footprints, color: "#9ff5cf" },
] as const;
const KEYS: [string, string][] = [["1 – 5", "Switch screen"], ["6", "Settings"], ["N", "Add something"], ["F", "Log food"], ["W", "Log weight"], ["R", "Log a run"], ["← →", "Previous or next day"], ["T", "Back to today"], ["Esc", "Close a window"], ["?", "This list"]];

export function QuickAdd({ route, go }: { route: Route; go: (r: Route) => void }) {
  const [open, setOpen] = useState<What | null>(null);
  const [used, setUsed] = useState<Set<What>>(new Set()); // load each form the first time it's opened
  const { date, setDate } = useDay();
  const show = (w: What) => { setUsed((u) => new Set(u).add(w)); setOpen(w); };
  const close = () => setOpen(null);

  useEffect(() => {
    const onAdd = (e: Event) => show((e as CustomEvent<What>).detail);
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || (e.target as HTMLElement).closest?.("input,textarea,select,[contenteditable]") || document.querySelector("[role=dialog]")) return;
      const k = e.key.toLowerCase(), n = Number(k);
      if (n >= 1 && n <= 5) go(NAV[n - 1].id);
      else if (n === 6) go("settings");
      else if (k === "n") show("menu"); else if (k === "f") show("food"); else if (k === "w") show("weight"); else if (k === "r") show("run"); else if (k === "?") show("help");
      else if ((route === "today" || route === "nutrition") && k === "arrowleft") setDate(addDays(date, -1));
      else if ((route === "today" || route === "nutrition") && k === "arrowright") { if (date < today()) setDate(addDays(date, 1)); }
      else if (k === "t") setDate(today());
      else return;
      e.preventDefault();
    };
    window.addEventListener("ao:add", onAdd); window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("ao:add", onAdd); window.removeEventListener("keydown", onKey); };
  }, [route, date]); // eslint-disable-line

  return (
    <>
      {route !== "settings" && (
        <button className="fab fixed bottom-[calc(86px+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-white text-[#0b0d12] shadow-2xl transition-transform active:scale-95 md:hidden" onClick={() => show("menu")} aria-label="Add food, weight or a run"><Plus size={26} /></button>
      )}
      <Sheet open={open === "menu"} onClose={close} title="Add">
        <div className="space-y-2">
          {OPTIONS.map((o) => (
            <button key={o.id} onClick={() => show(o.id)} className="flex min-h-[64px] w-full items-center gap-4 rounded-2xl bg-white/5 px-4 text-left hover:bg-white/10">
              <o.icon size={22} style={{ color: o.color }} /><span><span className="block text-[16px] font-semibold">{o.label}</span><span className="block text-[13px] t3">{o.sub}</span></span>
            </button>
          ))}
        </div>
      </Sheet>
      <WeightSheet open={open === "weight"} onClose={close} />
      <Sheet open={open === "help"} onClose={close} title="Keyboard shortcuts">
        <div className="space-y-1">{KEYS.map(([k, l]) => <div key={k} className="flex min-h-[36px] items-center justify-between text-[15px]"><span className="t2">{l}</span><kbd className="rounded-lg bg-white/10 px-2.5 py-1 font-sans text-[13px] font-semibold">{k}</kbd></div>)}</div>
      </Sheet>
      <Suspense fallback={null}>
        {used.has("food") && <FoodSheet open={open === "food"} onClose={close} date={date} meal={date === today() ? mealNow() : "snack"} />}
        {used.has("run") && <RunSheet open={open === "run"} onClose={close} />}
      </Suspense>
    </>
  );
}

function WeightSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [v, setV] = useState("");
  const toast = useToast();
  useEffect(() => { if (open) setV(""); }, [open]);
  const kg = Number(v.replace(",", "."));
  const ok = kg > 30 && kg < 300;
  return (
    <Sheet open={open} onClose={onClose} title="Today's weight">
      <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); if (!ok) return; await saveWeight(kg); toast(`Weigh-in saved: ${kg} kg`); onClose(); }}>
        <input autoFocus className="input !text-[22px]" inputMode="decimal" aria-label="Weight in kg" placeholder="kg" value={v} onChange={(e) => setV(e.target.value)} />
        <button className="btn btn-primary" disabled={!ok}>Save</button>
      </form>
      <p className="mt-3 text-[13px] t3">Best every morning after the toilet, before food. Saving again today replaces the earlier one.</p>
    </Sheet>
  );
}
