import { Area, AreaChart, ResponsiveContainer, Tooltip, YAxis, Scatter, ComposedChart } from "recharts";
import { GlassTooltip } from "../../components/ui";
import { fmtDate } from "../../lib/dates";
import type { TrendPoint } from "../../lib/calc";

export function TrendSpark({ data, color = "#ff9a4a" }: { data: TrendPoint[]; color?: string }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
        <defs>
          <linearGradient id="tsFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.35} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
          <linearGradient id="tsLine" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#ff7a2f" />
            <stop offset="100%" stopColor="#ffc36b" />
          </linearGradient>
        </defs>
        <YAxis hide domain={["dataMin - 0.4", "dataMax + 0.4"]} />
        <Tooltip cursor={{ stroke: "rgba(255,255,255,.2)" }} content={<GlassTooltip labelFmt={(_: any) => ""} fmt={(v: number, n: string) => `${n === "kg" ? "Weighed " : "Trend "}${v.toFixed(1)} kg`} />} />
        <Area type="monotone" dataKey="trend" name="trend" stroke="url(#tsLine)" strokeWidth={2.5} fill="url(#tsFill)" isAnimationActive animationDuration={1100} dot={false} activeDot={{ r: 4, fill: "#fff", stroke: color }} />
        <Scatter dataKey="kg" name="kg" fill="rgba(255,255,255,.45)" shape={(p: any) => (p.payload.kg != null ? <circle cx={p.cx} cy={p.cy} r={2} fill="rgba(255,255,255,.45)" /> : <g />)} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
export const _fd = fmtDate; export const _a = AreaChart;
