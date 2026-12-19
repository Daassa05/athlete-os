import { motion, useReducedMotion } from "framer-motion";
import { Sun, Apple, Dumbbell, Activity, Flag, Settings, ChevronLeft, ChevronRight, Cloud, CloudOff, Sparkles } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "../ui";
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
    <span title={s.message || "Sync"} className="flex items-center gap-1.5 text-[12px] t3">
      {ok ? <Cloud size={14} className={s.status === "syncing" ? "animate-pulse" : ""} /> : <CloudOff size={14} />}
      <span className="hidden lg:inline">{s.status === "syncing" ? "Syncing…" : ok ? "Synced with Mac" : "Offline: saved on device"}</span>
    </span>
  );
}

export function Shell({ route, go, children, aiOn }: { route: Route; go: (r: Route) => void; children: ReactNode; aiOn: boolean }) {
  const me = useLiveQuery(() => db.profile.get("me"), []);
  const profileName = me?.name, profileCity = me?.city;
  return (
    <div className="min-h-full">
      <Background />
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[232px] flex-col p-4 md:flex">
        <div className="glass flex h-full flex-col p-3">
          <div className="mb-6 flex items-center gap-2.5 px-3 pt-3">
            <img src="/icons/icon-192.png" alt="" className="h-8 w-8 rounded-[10px]" />
            <div>
              <div className="text-[15px] font-semibold tracking-tight">Athlete OS</div>
              <div className="text-[11px] t3">{[profileName, profileCity].filter(Boolean).join(" · ") || "Your profile"}</div>
            </div>
          </div>
          <nav className="flex flex-col gap-1">
            {NAV.map((n) => {
              const on = route === n.id;
              return (
                <button key={n.id} onClick={() => go(n.id)} className={cx("relative flex min-h-[44px] items-center gap-3 rounded-2xl px-3 text-[15px] font-medium transition-colors", on ? "text-white" : "t2 hover:text-white")}>
                  {on && <motion.div layoutId="side-active" className="absolute inset-0 rounded-2xl border border-white/10 bg-white/10" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                  <n.icon size={19} className="relative" style={on ? { color: n.accent } : undefined} />
                  <span className="relative">{n.label}</span>
                </button>
              );
            })}
          </nav>
          <div className="mt-auto flex flex-col gap-2 px-2 pb-2">
            <div className="flex items-center gap-1.5 text-[12px] t3"><Sparkles size={14} /> {aiOn ? "AI coach on" : "AI off: manual mode"}</div>
            <SyncDot />
            <button onClick={() => go("settings")} className={cx("mt-2 flex min-h-[44px] items-center gap-3 rounded-2xl px-3 text-[15px] font-medium", route === "settings" ? "bg-white/10 text-white" : "t2 hover:text-white")}>
              <Settings size={19} /> Settings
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

      <main className="px-4 pb-[calc(110px+env(safe-area-inset-bottom))] pt-2 md:ml-[232px] md:px-10 md:pb-16 md:pt-10">
        <div className="mx-auto max-w-[1180px]">{children}</div>
      </main>

      {/* Mobile tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(10px,env(safe-area-inset-bottom))] md:hidden">
        <div className="glass mx-auto flex max-w-md items-stretch justify-between rounded-[26px] px-1.5 py-1.5" style={{ background: "rgba(20,24,34,.55)" }}>
          {NAV.map((n) => {
            const on = route === n.id;
            return (
              <button key={n.id} onClick={() => go(n.id)} className="relative flex min-h-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-[20px]" aria-label={n.label}>
                {on && <motion.div layoutId="tab-active" className="absolute inset-0 rounded-[20px] bg-white/10" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                <n.icon size={21} className="relative transition-colors" style={{ color: on ? n.accent : "rgba(255,255,255,.5)" }} />
                <span className={cx("relative text-[10.5px] font-medium", on ? "text-white" : "t3")}>{n.label}</span>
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
    <div className="glass flex w-fit items-center gap-1 rounded-full p-1" style={{ borderRadius: 999 }}>
      <button className="btn btn-icon btn-ghost btn-sm rounded-full" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day"><ChevronLeft size={18} /></button>
      <button className="min-w-[120px] px-2 text-center text-[14px] font-medium" onClick={() => setDate(t)}>{fmtDayTitle(date)}</button>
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
