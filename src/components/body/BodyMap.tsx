import type { Muscle } from "../../db/types";
import { MUSCLE_LABEL } from "../../lib/library";

// A stylised front/back figure. Each region is tied to a muscle group and coloured by weekly sets.
type Shape = { m: Muscle; d: string } ;
const E = (cx: number, cy: number, rx: number, ry: number) => `M ${cx - rx} ${cy} a ${rx} ${ry} 0 1 0 ${rx * 2} 0 a ${rx} ${ry} 0 1 0 ${-rx * 2} 0`;
const R = (x: number, y: number, w: number, h: number, r: number) => `M ${x + r} ${y} h ${w - 2 * r} a ${r} ${r} 0 0 1 ${r} ${r} v ${h - 2 * r} a ${r} ${r} 0 0 1 ${-r} ${r} h ${-(w - 2 * r)} a ${r} ${r} 0 0 1 ${-r} ${-r} v ${-(h - 2 * r)} a ${r} ${r} 0 0 1 ${r} ${-r} z`;
const mirror = (fn: (s: 1 | -1) => string) => [fn(1), fn(-1)];
const X = (s: number, dx: number) => 60 + s * dx; // figure centred at x=60

const FRONT: Shape[] = [
  ...mirror((s) => E(X(s, 13), 52, 12, 9)).map((d) => ({ m: "chest" as Muscle, d })),
  ...mirror((s) => E(X(s, 28), 42, 7, 7)).map((d) => ({ m: "frontDelts" as Muscle, d })),
  ...mirror((s) => E(X(s, 33), 46, 4, 7)).map((d) => ({ m: "sideDelts" as Muscle, d })),
  ...mirror((s) => E(X(s, 32), 64, 5, 11)).map((d) => ({ m: "biceps" as Muscle, d })),
  ...mirror((s) => E(X(s, 35), 88, 4.5, 12)).map((d) => ({ m: "forearms" as Muscle, d })),
  { m: "abs", d: R(51, 63, 18, 34, 5) },
  ...mirror((s) => E(X(s, 15), 80, 4, 12)).map((d) => ({ m: "obliques" as Muscle, d })),
  ...mirror((s) => E(X(s, 12), 103, 5, 5)).map((d) => ({ m: "hipFlexors" as Muscle, d })),
  ...mirror((s) => E(X(s, 13), 128, 8, 20)).map((d) => ({ m: "quads" as Muscle, d })),
  ...mirror((s) => E(X(s, 4.5), 124, 3, 14)).map((d) => ({ m: "adductors" as Muscle, d })),
  ...mirror((s) => E(X(s, 13), 176, 4, 16)).map((d) => ({ m: "shins" as Muscle, d })),
];
const BACK: Shape[] = [
  { m: "traps", d: `M 48 36 Q 60 30 72 36 L 68 50 Q 60 54 52 50 Z` },
  ...mirror((s) => E(X(s, 29), 43, 7, 7)).map((d) => ({ m: "rearDelts" as Muscle, d })),
  ...mirror((s) => E(X(s, 9), 56, 8, 7)).map((d) => ({ m: "upperBack" as Muscle, d })),
  ...mirror((s) => `M ${X(s, 6)} 62 Q ${X(s, 22)} 58 ${X(s, 20)} 74 Q ${X(s, 16)} 88 ${X(s, 6)} 90 Z`).map((d) => ({ m: "lats" as Muscle, d })),
  { m: "lowerBack", d: R(52, 88, 16, 13, 5) },
  ...mirror((s) => E(X(s, 32), 63, 5, 11)).map((d) => ({ m: "triceps" as Muscle, d })),
  ...mirror((s) => E(X(s, 35), 88, 4.5, 12)).map((d) => ({ m: "forearms" as Muscle, d })),
  ...mirror((s) => E(X(s, 9), 110, 9.5, 9)).map((d) => ({ m: "glutes" as Muscle, d })),
  ...mirror((s) => E(X(s, 12), 137, 7.5, 16)).map((d) => ({ m: "hamstrings" as Muscle, d })),
  ...mirror((s) => E(X(s, 13), 172, 5.5, 13)).map((d) => ({ m: "calves" as Muscle, d })),
];

// Silhouette (shared by both views)
const SIL = [
  E(60, 18, 10, 12), // head
  R(54, 28, 12, 8, 3), // neck
  `M 34 38 Q 60 30 86 38 L 84 70 Q 80 96 76 104 L 44 104 Q 40 96 36 70 Z`, // torso
  ...mirror((s) => `M ${X(s, 24)} 38 Q ${X(s, 40)} 42 ${X(s, 39)} 72 L ${X(s, 40)} 100 Q ${X(s, 36)} 104 ${X(s, 31)} 100 L ${X(s, 27)} 74 Q ${X(s, 25)} 54 ${X(s, 24)} 46 Z`),
  ...mirror((s) => `M ${X(s, 1.5)} 102 L ${X(s, 22)} 102 Q ${X(s, 22)} 150 ${X(s, 18)} 192 L ${X(s, 8)} 192 Q ${X(s, 4)} 150 ${X(s, 1.5)} 112 Z`),
];

export function BodyMap({ sets, view, onHover, highlight }: { sets: Record<string, number>; view: "front" | "back"; onHover?: (m: Muscle | null) => void; highlight?: Muscle | null }) {
  const shapes = view === "front" ? FRONT : BACK;
  const col = (m: Muscle) => {
    const v = Math.min((sets[m] || 0) / 12, 1); // ~12 weekly sets = fully lit
    if (v === 0) return "rgba(255,255,255,0.07)";
    return `url(#heat-${Math.ceil(v * 4)})`;
  };
  return (
    <svg viewBox="0 0 120 200" className="h-full w-full" onMouseLeave={() => onHover?.(null)}>
      <defs>
        {[1, 2, 3, 4].map((i) => (
          <linearGradient key={i} id={`heat-${i}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#d1a8ff" stopOpacity={0.25 + i * 0.18} />
            <stop offset="100%" stopColor="#8a6bff" stopOpacity={0.25 + i * 0.18} />
          </linearGradient>
        ))}
        <filter id="glowf"><feGaussianBlur stdDeviation="1.6" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      </defs>
      {SIL.map((d, i) => <path key={i} d={d} fill="rgba(255,255,255,0.045)" stroke="rgba(255,255,255,0.12)" strokeWidth={0.6} />)}
      {shapes.map((s, i) => (
        <path key={i} d={s.d} fill={col(s.m)} stroke={highlight === s.m ? "#fff" : "rgba(255,255,255,0.15)"} strokeWidth={highlight === s.m ? 1 : 0.4}
          filter={(sets[s.m] || 0) >= 9 ? "url(#glowf)" : undefined}
          opacity={highlight && highlight !== s.m ? 0.45 : 1}
          style={{ transition: "opacity 200ms, stroke 200ms", cursor: "pointer" }}
          onMouseEnter={() => onHover?.(s.m)} onClick={() => onHover?.(s.m)}>
          <title>{MUSCLE_LABEL[s.m]}: {sets[s.m] || 0} sets</title>
        </path>
      ))}
    </svg>
  );
}

/** Segment figure for Boditrax: arms, legs, core coloured by a value; labels drawn by the parent. */
export function SegmentFigure({ values, accent = "#8a6bff" }: { values: Partial<Record<"lArm" | "rArm" | "lLeg" | "rLeg" | "core", number>>; accent?: string }) {
  const max = Math.max(...Object.values(values).filter((v): v is number => v != null), 1);
  const op = (v?: number) => (v == null ? 0.08 : 0.25 + 0.65 * (v / max));
  // Note: "L" is the person's left, shown on the right side of the figure (as if facing you).
  return (
    <svg viewBox="0 0 120 200" className="h-full w-full">
      <path d={E(60, 18, 10, 12)} fill="rgba(255,255,255,.08)" />
      <path d={SIL[2]} fill={accent} fillOpacity={op(values.core)} stroke="rgba(255,255,255,.2)" strokeWidth={0.6} />
      <path d={SIL[3]} fill={accent} fillOpacity={op(values.lArm)} stroke="rgba(255,255,255,.2)" strokeWidth={0.6} />
      <path d={SIL[4]} fill={accent} fillOpacity={op(values.rArm)} stroke="rgba(255,255,255,.2)" strokeWidth={0.6} />
      <path d={SIL[5]} fill={accent} fillOpacity={op(values.lLeg)} stroke="rgba(255,255,255,.2)" strokeWidth={0.6} />
      <path d={SIL[6]} fill={accent} fillOpacity={op(values.rLeg)} stroke="rgba(255,255,255,.2)" strokeWidth={0.6} />
    </svg>
  );
}
