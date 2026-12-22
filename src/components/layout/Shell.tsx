import { motion, useReducedMotion } from "framer-motion";
import { Sun, Apple, Dumbbell, Activity, Flag, Settings, ChevronLeft, ChevronRight, Cloud, CloudOff, Link2, Plus, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "../ui";
import { PairBanner } from "../Pairing";
import { openQuickAdd } from "../QuickAdd";
import { addDays, fmtDayTitle, today } from "../../lib/dates";
import { onSync, type SyncState } from "../../lib/sync";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../../db/db";

export type Route = "today" | "nutrition" | "training" | "body" | "plan" | "settings";
export const NAV: { id: Route; label: string; icon: any; accent: string }[] = [
  { id: "today", label: "Today", icon: Sun, accent: "#9ff5cf" },
  { id: "nutrition", label: "Nutrition", icon: Apple, accent: "#7cd3ff" },
  { id: "training", label: "Training", icon: Dumbbell, accent: "#d1a8ff" },
  { id: "body", label: "Body", icon: Activity, accent: "#ffc36b" },
  { id: "plan", label: "Plan", icon: Flag, accent: "#ffffff" },
];

export function Background() {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="absolute inset-0 bg-[var(--base)]" />
      <div className="absolute inset-0 bg-cover bg-center transition-opacity duration-700" style={{ backgroundImage: "url(/bg.jpg)", opacity: "var(--photo-opacity)" as any }} />
      <div className="absolute inset-0" style={{ opacity: "var(--glow-opacity)" as any }}>
        <div className="glow-1 absolute -left-[15%] -top-[20%] h-[60vmax] w-[60vmax] rounded-full" style={{ background: "radial-gradient(circle, rgba(79,157,255,.55), transparent 62%)" }} />
        <div className="glow-2 absolute -bottom-[25%] -right-[15%] h-[60vmax] w-[60vmax] rounded-full" style={{ background: "radial-gradient(circle, rgba(155,123,255,.45), transparent 62%)" }} />
        <div className="glow-1 absolute bottom-[10%] left-[20%] h-[40vmax] w-[40vmax] rounded-full" style={{ background: "radial-gradient(circle, rgba(255,138,61,.22), transparent 65%)", animationDelay: "-9s" }} />
      </div>
      <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(11,13,18,.15) 0%, rgba(11,13,18,.35) 55%, rgba(11,13,18,.7) 100%)" }} />
    </div>
  );
}

function SyncDot() {
  const [s, setS] = useState<SyncState>({ status: "idle" });
  useEffect(() => { const off = onSync(setS); return () => { off(); }; }, []);
  const ok = s.status === "ok" || s.status === "syncing" || s.status === "idle";
  return (
    <span title={s.message || "Sync"} className="flex items-center gap-1.5 text-[13px] t3">
      {s.status === "pair" ? <Link2 size={14} /> : ok ? <Cloud size={14} className={s.status === "syncing" ? "animate-pulse" : ""} /> : <CloudOff size={14} />}
      <span className="hidden side:inline">{s.status === "pair" ? "Not connected" : s.status === "syncing" ? "Syncing…" : ok ? "Synced with Mac" : "Offline: saved on device"}</span>
    </span>
  );
}

export function Shell({ route, go, children, aiOn }: { route: Route; go: (r: Route) => void; children: ReactNode; aiOn: boolean }) {
  const me = useLiveQuery(() => db.profile.get("me"), []);
  const profileName = me?.name, profileCity = me?.city;
  return (
    <div className="min-h-full">
      <Background />
      {/* Sidebar: icons only on tablets, small laptops and sideways phones, full width from 1360 px */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[calc(84px+env(safe-area-inset-left))] flex-col p-3 pl-[calc(12px+env(safe-area-inset-left))] side:w-[232px] side:p-4 md:flex">
        <div className="glass flex h-full flex-col overflow-y-auto no-scrollbar p-1.5 side:p-3">
          <div className="mb-3 flex items-center justify-center gap-2.5 pt-3 short:hidden side:mb-5 side:justify-start side:px-3">
            <img src="/icons/icon-192.png" alt="" className="h-8 w-8 rounded-[10px]" />
            <div className="hidden side:block">
              <div className="text-[15px] font-semibold tracking-tight">Athlete OS</div>
              <div className="text-[12px] t3">{[profileName, profileCity].filter(Boolean).join(" · ") || "Your profile"}</div>
            </div>
          </div>
          <button onClick={() => openQuickAdd()} title="Add food, weight or a run (N)" aria-label="Add food, weight or a run" className="btn btn-primary mb-2 w-full flex-none px-0 short:min-h-[40px] side:mb-4"><Plus size={18} /><span className="hidden side:inline">Add</span></button>
          <nav className="flex flex-col gap-1 short:gap-0">
            {NAV.map((n) => {
              const on = route === n.id;
              return (
                <button key={n.id} onClick={() => go(n.id)} title={n.label} aria-label={n.label} aria-current={on ? "page" : undefined} className={cx("relative flex min-h-[48px] items-center justify-center gap-3 rounded-2xl px-3 short:min-h-[44px] side:min-h-[44px] side:justify-start text-[15px] font-medium transition-colors", on ? "text-white" : "t2 hover:text-white")}>
                  {on && <motion.div layoutId="side-active" className="absolute inset-0 rounded-2xl border border-white/10 bg-white/10" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                  <n.icon size={19} className="relative" style={on ? { color: n.accent } : undefined} />
                  <span className="relative hidden side:inline">{n.label}</span>
                </button>
              );
            })}
          </nav>
          <div className="mt-auto flex flex-col items-center gap-2 side:items-stretch side:px-2 side:pb-2">
            <div className="hidden items-center gap-1.5 text-[13px] t3 side:flex"><Sparkles size={14} /> {aiOn ? "AI coach on" : "AI off: manual mode"}</div>
            <div className="short:hidden"><SyncDot /></div>
            <button onClick={() => go("settings")} title="Settings" aria-label="Settings" aria-current={route === "settings" ? "page" : undefined} className={cx("flex min-h-[44px] w-full items-center justify-center gap-3 side:mt-2 side:justify-start rounded-2xl px-3 text-[15px] font-medium", route === "settings" ? "bg-white/10 text-white" : "t2 hover:text-white")}>
              <Settings size={19} /> <span className="hidden side:inline">Settings</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile top bar */}
      <div className="sticky top-0 z-30 flex items-center justify-between px-5 pb-2 pt-[calc(10px+env(safe-area-inset-top))] md:hidden">
        <div className="flex items-center gap-2">
          <img src="/icons/icon-192.png" alt="" className="h-7 w-7 rounded-[9px]" />
          <span className="text-[15px] font-semibold tracking-tight">Athlete OS</span>
        </div>
        <div className="flex items-center gap-3">
          <SyncDot />
          <button onClick={() => go("settings")} className="btn btn-icon btn-ghost -mr-2" aria-label="Settings"><Settings size={20} /></button>
        </div>
      </div>

      <main className="px-4 pb-[calc(160px+env(safe-area-inset-bottom))] pt-2 md:ml-[calc(84px+env(safe-area-inset-left))] md:px-6 md:pb-12 md:pt-8 side:ml-[232px] side:px-10">
        <div className="mx-auto max-w-[1180px] 2xl:max-w-[1560px]"><PairBanner />{children}</div>
      </main>

      {/* Mobile tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(10px,env(safe-area-inset-bottom))] md:hidden">
        <div className="glass mx-auto flex max-w-md items-stretch justify-between rounded-[26px] px-1.5 py-1.5" style={{ background: "rgba(20,24,34,.55)" }}>
          {NAV.map((n) => {
            const on = route === n.id;
            return (
              <button key={n.id} onClick={() => go(n.id)} aria-current={on ? "page" : undefined} className="relative flex min-h-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-[20px]" aria-label={n.label}>
                {on && <motion.div layoutId="tab-active" className="absolute inset-0 rounded-[20px] bg-white/10" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                <n.icon size={21} className="relative transition-colors" style={{ color: on ? n.accent : "rgba(255,255,255,.65)" }} />
                <span className={cx("relative text-[12px] font-medium", on ? "text-white" : "t3")}>{n.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

/** Page wrapper: fade + 8px slide. */
export function Page({ children, k }: { children: ReactNode; k: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div key={k} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={reduce ? undefined : { opacity: 0, y: -8 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
      {children}
    </motion.div>
  );
}

/** Day switcher with arrows; also supports horizontal swipe on touch devices via useSwipeDays. */
export function DaySwitcher({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const t = today();
  return (
    <div className="glass flex w-fit flex-none items-center gap-1 rounded-full p-1" style={{ borderRadius: 999 }}>
      <button className="btn btn-icon btn-ghost btn-sm rounded-full" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day"><ChevronLeft size={18} /></button>
      <button className="min-h-[44px] min-w-[120px] px-2 text-center text-[14px] font-medium" onClick={() => setDate(t)}>{fmtDayTitle(date)}</button>
      <button className="btn btn-icon btn-ghost btn-sm rounded-full" onClick={() => setDate(addDays(date, 1))} disabled={date >= t} aria-label="Next day"><ChevronRight size={18} /></button>
    </div>
  );
}

export function useSwipeDays(date: string, setDate: (d: string) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (e: React.TouchEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input,textarea,select,.recharts-wrapper,[data-noswipe]")) { start.current = null; return; }
      start.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    },
    onTouchEnd: (e: React.TouchEvent) => {
      if (!start.current) return;
      const dx = e.changedTouches[0].clientX - start.current.x, dy = e.changedTouches[0].clientY - start.current.y;
      start.current = null;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.8) {
        if (dx > 0) setDate(addDays(date, -1));
        else if (date < today()) setDate(addDays(date, 1));
      }
    },
  };
}
