import { animate, AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import { Children, createContext, isValidElement, useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type InputHTMLAttributes, type ReactNode } from "react";
import { ChevronDown, X } from "lucide-react";

export type Accent = "nutri" | "run" | "rec" | "gym" | "neutral";
export const ACCENT: Record<Accent, { a: string; b: string; glow: string }> = {
  nutri: { a: "#4f9dff", b: "#7cd3ff", glow: "rgba(79,157,255,.38)" },
  run: { a: "#ff7a2f", b: "#ffc36b", glow: "rgba(255,138,61,.38)" },
  rec: { a: "#22c58b", b: "#9ff5cf", glow: "rgba(52,211,153,.36)" },
  gym: { a: "#8a6bff", b: "#d1a8ff", glow: "rgba(155,123,255,.4)" },
  neutral: { a: "#cfd8ea", b: "#ffffff", glow: "rgba(200,215,255,.28)" },
};

const cx = (...c: (string | false | undefined | null)[]) => c.filter(Boolean).join(" ");
export { cx };

/* ---------- Phone-only folding ----------
   <Card fold="some-id"> shows only its header on phones until tapped, and remembers the choice. Always open on larger screens. */
const phoneMq = typeof matchMedia === "function" ? matchMedia("(max-width: 767px)") : null;
export const useIsPhone = () => useSyncExternalStore((f) => { phoneMq?.addEventListener("change", f); return () => phoneMq?.removeEventListener("change", f); }, () => !!phoneMq?.matches);
const FoldCtx = createContext<{ open: boolean; toggle: () => void } | null>(null);
function useFold(id?: string) {
  const phone = useIsPhone();
  const [open, setOpen] = useState(() => !!id && localStorage.getItem(`ao:fold:${id}`) === "1");
  if (!id || !phone) return null;
  return { open, toggle: () => { localStorage.setItem(`ao:fold:${id}`, open ? "0" : "1"); setOpen(!open); } };
}

/* ---------- Card ---------- */
export function Card({ children, className, accent = "neutral", hover = true, pulse = false, onClick, delay = 0, as = "div", fold }: {
  children: ReactNode; className?: string; accent?: Accent; hover?: boolean; pulse?: boolean; onClick?: () => void; delay?: number; as?: "div" | "button"; fold?: string;
}) {
  const f = useFold(fold);
  const reduce = useReducedMotion();
  const Comp: any = as === "button" ? motion.button : motion.div;
  return (
    <Comp
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay, ease: [0.22, 1, 0.36, 1] }}
      onClick={onClick}
      style={{ ["--glow" as any]: ACCENT[accent].glow }}
      className={cx("glass min-w-0 text-left", f && !f.open ? "px-5 py-1" : "p-5", hover && "glass-hover", pulse && "goal-pulse", onClick && "cursor-pointer active:scale-[0.99]", className)}
    >
      <FoldCtx.Provider value={f}>{f && !f.open ? Children.toArray(children).filter((c) => isValidElement(c) && c.type === CardHeader) : children}</FoldCtx.Provider>
    </Comp>
  );
}

export function CardHeader({ label, right, accent, icon, brief }: { label: string; right?: ReactNode; accent?: Accent; icon?: ReactNode; brief?: ReactNode }) {
  const f = useContext(FoldCtx);
  const title = <CardTitle label={label} accent={accent} icon={icon} />;
  if (f) return (
    <div className={cx("relative", f.open && "mb-4 space-y-3")}>
      <button type="button" className="flex min-h-[52px] w-full items-center justify-between gap-3 text-left" aria-expanded={f.open} onClick={f.toggle}>
        {title}
        <span className="flex items-center gap-2 text-[14px] t2">{!f.open && brief}<ChevronDown size={18} className={cx("flex-none transition-transform", f.open && "rotate-180")} /></span>
      </button>
      {f.open && right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
  return (
    <div className="relative mb-4 flex min-h-[24px] flex-wrap items-center justify-between gap-x-3 gap-y-2">
      {title}
      {right}
    </div>
  );
}
function CardTitle({ label, accent, icon }: { label: string; accent?: Accent; icon?: ReactNode }) {
  return (
      <div className="flex items-center gap-2">
        {accent && <span className="h-2 w-2 rounded-full" style={{ background: `linear-gradient(135deg, ${ACCENT[accent].a}, ${ACCENT[accent].b})`, boxShadow: `0 0 10px ${ACCENT[accent].glow}` }} />}
        {icon}
        <span className="label">{label}</span>
      </div>
  );
}

/* ---------- Count-up number ---------- */
export function CountUp({ value, decimals = 0, className, duration = 1.1, format }: { value: number; decimals?: number; className?: string; duration?: number; format?: (v: number) => string }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const prev = useRef(0);
  const fmt = (v: number) => (format ? format(v) : v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }));
  useEffect(() => {
    if (!ref.current) return;
    if (reduce || !inView) { ref.current.textContent = fmt(value); if (inView) prev.current = value; return; }
    const ctrl = animate(prev.current, value, { duration, ease: [0.22, 1, 0.36, 1], onUpdate: (v) => { if (ref.current) ref.current.textContent = fmt(v); } });
    prev.current = value;
    return () => ctrl.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, inView, reduce]);
  return <span ref={ref} className={className}>{fmt(reduce ? value : 0)}</span>;
}

/* ---------- Rings ---------- */
export interface RingSpec { value: number; max: number; accent: Accent; label?: string }
export function Rings({ rings, size = 180, stroke = 14, gap = 5, children }: { rings: RingSpec[]; size?: number; stroke?: number; gap?: number; children?: ReactNode }) {
  const id = useId();
  const reduce = useReducedMotion();
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <defs>
          {rings.map((r, i) => (
            <linearGradient key={i} id={`${id}-g${i}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={ACCENT[r.accent].a} />
              <stop offset="100%" stopColor={ACCENT[r.accent].b} />
            </linearGradient>
          ))}
        </defs>
        {rings.map((r, i) => {
          const radius = size / 2 - stroke / 2 - i * (stroke + gap);
          const c = 2 * Math.PI * radius;
          const frac = Math.max(0, Math.min(r.value / (r.max || 1), 1));
          return (
            <g key={i}>
              <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} />
              <motion.circle
                cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={`url(#${id}-g${i})`} strokeWidth={stroke} strokeLinecap="round"
                strokeDasharray={c}
                initial={{ strokeDashoffset: reduce ? c * (1 - frac) : c }}
                animate={{ strokeDashoffset: c * (1 - frac) }}
                transition={{ duration: reduce ? 0 : 1.2, delay: reduce ? 0 : 0.1 + i * 0.12, ease: [0.22, 1, 0.36, 1] }}
                style={{ filter: `drop-shadow(0 0 6px ${ACCENT[r.accent].glow})` }}
              />
            </g>
          );
        })}
      </svg>
      {children && <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>}
    </div>
  );
}

/* ---------- Progress bar ---------- */
export function Bar({ value, max, accent, height = 8, marker }: { value: number; max: number; accent: Accent; height?: number; marker?: number }) {
  const reduce = useReducedMotion();
  const frac = Math.max(0, Math.min(value / (max || 1), 1));
  return (
    <div className="relative w-full overflow-visible rounded-full" style={{ height, background: "rgba(255,255,255,0.08)" }}>
      <motion.div
        className="h-full rounded-full"
        style={{ background: `linear-gradient(90deg, ${ACCENT[accent].a}, ${ACCENT[accent].b})`, boxShadow: `0 0 12px ${ACCENT[accent].glow}` }}
        initial={{ width: reduce ? `${frac * 100}%` : 0 }}
        animate={{ width: `${frac * 100}%` }}
        transition={{ duration: reduce ? 0 : 1, ease: [0.22, 1, 0.36, 1], delay: 0.15 }}
      />
      {marker != null && <div className="absolute top-1/2 h-[calc(100%+8px)] w-[2px] -translate-y-1/2 rounded bg-white/60" style={{ left: `${Math.min(marker, 1) * 100}%` }} />}
    </div>
  );
}

export function MacroBar({ label, value, target, accent, unit = "g", floor }: { label: string; value: number; target: number; accent: Accent; unit?: string; floor?: boolean }) {
  const hit = value >= target * (floor ? 1 : 0.95);
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-[13px] t2">{label}</span>
        <span className="text-[13px] tabular-nums">
          <span className={hit ? "text-white" : ""}>{Math.round(value)}</span>
          <span className="t3"> / {target}{unit}{floor ? " min" : ""}</span>
        </span>
      </div>
      <Bar value={value} max={target} accent={accent} height={6} />
    </div>
  );
}

/* ---------- Page header with day-summary headline ---------- */
export function PageHead({ eyebrow, title, sub, right }: { eyebrow: string; title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <motion.header initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} className="mb-5 flex flex-col gap-4 md:mb-7 lg:flex-row lg:items-end lg:justify-between">
      <div className="max-w-3xl">
        <div className="label mb-3">{eyebrow}</div>
        <h1 className="headline text-[30px] side:text-[44px] md:text-[38px]">{title}</h1>
        {sub && <p className="mt-3 text-[15px] leading-relaxed t2 md:text-[17px]">{sub}</p>}
      </div>
      {right}
    </motion.header>
  );
}

/* ---------- Segmented tabs with animated underline ---------- */
export function Tabs<T extends string>({ tabs, value, onChange, layoutId }: { tabs: { id: T; label: string }[]; value: T; onChange: (v: T) => void; layoutId: string }) {
  return (
    <div className="relative mb-6 flex gap-1 overflow-x-auto no-scrollbar border-b border-white/10">
      {tabs.map((t) => (
        <button key={t.id} onClick={() => onChange(t.id)} className={cx("relative min-h-[44px] flex-none whitespace-nowrap px-3 text-[15px] sm:px-4 font-medium transition-colors", value === t.id ? "text-white" : "t3 hover:text-white/80")}>
          {t.label}
          {value === t.id && <motion.div layoutId={layoutId} className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-white" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
        </button>
      ))}
    </div>
  );
}

/* ---------- Sheet / dialog ---------- */
export function Sheet({ open, onClose, title, children, wide = false }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  // Keyboard and screen-reader users land inside the window, and go back to where they were afterwards.
  useEffect(() => {
    if (!open) return;
    const from = document.activeElement as HTMLElement | null;
    if (!box.current?.contains(from)) box.current?.focus({ preventScroll: true });
    return () => from?.focus?.({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = ""; };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center md:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-black/55 backdrop-blur-sm" onClick={onClose} />
          <motion.div
            ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
            initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className={cx("relative outline-none max-h-[92dvh] w-full overflow-y-auto rounded-t-[28px] border border-white/10 bg-[#141823]/90 p-5 pb-[calc(20px+env(safe-area-inset-bottom))] shadow-2xl backdrop-blur-2xl md:rounded-[28px] md:p-7", wide ? "md:max-w-3xl" : "md:max-w-lg")}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20 md:hidden" />
            <div className="mb-5 flex items-center justify-between gap-4">
              <h2 className="text-[20px] font-semibold tracking-tight">{title}</h2>
              <button className="btn btn-icon btn-ghost -mr-2" onClick={onClose} aria-label="Close"><X size={20} /></button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ---------- Skeleton ---------- */
export function Skeleton({ className }: { className?: string }) { return <div className={cx("shimmer", className)} />; }
export function PageSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-12 w-3/4" />
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2].map((i) => <div key={i} className="glass h-56 p-5"><Skeleton className="mb-4 h-3 w-24" /><Skeleton className="h-28 w-28 rounded-full" /></div>)}
      </div>
    </div>
  );
}

/* ---------- Form bits ---------- */
/** Number box that keeps what you type ("22.", "0,5", empty) while reporting the number. */
export function NumInput({ value, onValue, className, ...rest }: { value: number | undefined; onValue: (n: number | undefined) => void } & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const parse = (t: string) => { const n = Number(t.replace(",", ".")); return t.trim() && Number.isFinite(n) ? n : undefined; };
  const [text, setText] = useState(value == null ? "" : String(value));
  // Follow changes from outside, but never rewrite text that already means the same number.
  useEffect(() => { setText((t) => ((parse(t) ?? 0) === (value ?? 0) ? t : value == null ? "" : String(value))); }, [value]);
  return <input inputMode="decimal" {...rest} className={cx("input", className)} value={text}
    onFocus={(e) => { e.target.select(); rest.onFocus?.(e); }}
    onChange={(e) => { const t = e.target.value.replace(/[^\d.,]/g, ""); setText(t); onValue(parse(t)); }}
    onBlur={(e) => { setText(value == null ? "" : String(value)); rest.onBlur?.(e); }} />;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className="label mb-1.5 block">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[13px] t3">{hint}</span>}
    </label>
  );
}

export function Scale({ value, onChange, min = 1, max = 5, labels }: { value: number; onChange: (v: number) => void; min?: number; max?: number; labels?: [string, string] }) {
  const opts = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  return (
    <div>
      <div className="flex gap-1.5">
        {opts.map((o) => (
          <button key={o} type="button" onClick={() => onChange(o)} className={cx("h-11 flex-1 rounded-xl border text-[15px] font-semibold transition-all active:scale-[0.97]", value === o ? "border-transparent bg-white text-[#0b0d12]" : "border-white/10 bg-white/5 t2 hover:bg-white/10")}>{o}</button>
        ))}
      </div>
      {labels && <div className="mt-1 flex justify-between text-[12px] t3"><span>{labels[0]}</span><span>{labels[1]}</span></div>}
    </div>
  );
}

export function Stat({ label, value, unit, sub, accent }: { label: string; value: ReactNode; unit?: string; sub?: ReactNode; accent?: Accent }) {
  return (
    <div>
      <div className="label mb-1.5">{label}</div>
      <div className="flex items-baseline gap-1">
        <span className="num text-[28px]" style={accent ? { color: ACCENT[accent].b } : undefined}>{value}</span>
        {unit && <span className="text-[13px] t3">{unit}</span>}
      </div>
      {sub && <div className="mt-1 text-[13px] t3">{sub}</div>}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 px-6 py-10 text-center">
      <div className="text-[15px] font-medium">{title}</div>
      {children && <div className="mt-1 max-w-sm text-[13px] t3">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Callout({ tone = "info", children }: { tone?: "info" | "warn" | "good" | "bad"; children: ReactNode }) {
  const c = { info: "border-sky-300/20 bg-sky-300/[0.06]", warn: "border-amber-300/25 bg-amber-300/[0.07]", good: "border-emerald-300/25 bg-emerald-300/[0.07]", bad: "border-rose-300/25 bg-rose-400/[0.08]" }[tone];
  const dot = { info: "bg-sky-300", warn: "bg-amber-300", good: "bg-emerald-300", bad: "bg-rose-300" }[tone];
  return <div className={cx("flex gap-3 rounded-2xl border px-4 py-3 text-[13.5px] leading-relaxed text-white/85", c)}><span className={cx("mt-[7px] h-1.5 w-1.5 flex-none rounded-full", dot)} /><div>{children}</div></div>;
}

/* ---------- Toasts / celebrations ---------- */
type ToastT = { id: number; text: ReactNode; kind: "info" | "pr" };
const ToastCtx = createContext<(t: ReactNode, kind?: ToastT["kind"]) => void>(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastT[]>([]);
  const push = (text: ReactNode, kind: ToastT["kind"] = "info") => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, text, kind }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), kind === "pr" ? 3600 : 2600);
  };
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-[calc(12px+env(safe-area-inset-top))] z-[60] flex flex-col items-center gap-2 px-4">
        <AnimatePresence>
          {items.map((t) => t.kind === "pr" ? (
            <motion.div key={t.id} initial={{ opacity: 0, scale: 0.6, y: -10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ type: "spring", stiffness: 380, damping: 18 }}
              className="relative overflow-hidden rounded-3xl border border-white/20 bg-[#1b1630]/90 px-6 py-4 text-center shadow-2xl backdrop-blur-2xl" style={{ boxShadow: "0 0 60px rgba(155,123,255,.45)" }}>
              <motion.div className="absolute inset-0 opacity-60" style={{ background: "conic-gradient(from 0deg, #8a6bff, #ff7a2f, #22c58b, #4f9dff, #8a6bff)" }} animate={{ rotate: 360 }} transition={{ duration: 3, ease: "linear", repeat: Infinity }} />
              <div className="absolute inset-[2px] rounded-[22px] bg-[#16131f]" />
              <div className="relative">
                <div className="text-[34px] font-bold tracking-tight text-grad grad-gym">PR!</div>
                <div className="text-[14px] text-white/85">{t.text}</div>
              </div>
            </motion.div>
          ) : (
            <motion.div key={t.id} initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} className="rounded-full border border-white/15 bg-[#1a1f2b]/85 px-4 py-2.5 text-[14px] shadow-xl backdrop-blur-xl">{t.text}</motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Chart tooltip as a glass pill ---------- */
export function GlassTooltip({ active, payload, label, fmt, labelFmt }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-full border border-white/15 bg-[#151a25]/80 px-3 py-1.5 text-[13px] shadow-xl backdrop-blur-xl">
      <span className="t3 mr-2">{labelFmt ? labelFmt(label) : label}</span>
      {payload.filter((p: any) => p.value != null && (!fmt || typeof p.value === "number") && p.dataKey !== "date").map((p: any, i: number) => (
        <span key={i} className="mr-2 font-medium tabular-nums last:mr-0" style={{ color: p.color && !String(p.color).startsWith("url") ? p.color : "#fff" }}>{fmt ? fmt(p.value, p.name) : p.value}</span>
      ))}
    </div>
  );
}

export function useHoverIndex() { return useState<number | null>(null); }
