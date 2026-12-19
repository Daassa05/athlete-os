// All dates are local calendar days as "YYYY-MM-DD".
export const pad = (n: number) => String(n).padStart(2, "0");
export const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromISO = (s: string) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const today = () => toISO(new Date());
export const addDays = (s: string, n: number) => { const d = fromISO(s); d.setDate(d.getDate() + n); return toISO(d); };
export const diffDays = (a: string, b: string) => Math.round((fromISO(a).getTime() - fromISO(b).getTime()) / 86400000);
export const range = (from: string, to: string) => { const out: string[] = []; for (let d = from; d <= to; d = addDays(d, 1)) out.push(d); return out; };
export const lastNDays = (end: string, n: number) => range(addDays(end, -(n - 1)), end);
/** Monday of the week containing s */
export const weekStart = (s: string) => { const d = fromISO(s); const wd = (d.getDay() + 6) % 7; d.setDate(d.getDate() - wd); return toISO(d); };
export const dow = (s: string) => fromISO(s).getDay(); // 0 = Sunday
const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAYL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const dayShort = (s: string) => DAY[dow(s)];
export const dayLong = (s: string) => DAYL[dow(s)];
export const fmtDate = (s: string, withYear = false) => { const d = fromISO(s); return `${d.getDate()} ${MON[d.getMonth()]}${withYear ? " " + d.getFullYear() : ""}`; };
export const fmtDayTitle = (s: string) => {
  const t = today();
  if (s === t) return "Today";
  if (s === addDays(t, -1)) return "Yesterday";
  if (s === addDays(t, 1)) return "Tomorrow";
  return `${dayLong(s)}, ${fmtDate(s)}`;
};
export const monthShort = (s: string) => MON[fromISO(s).getMonth()];

export const fmtDuration = (sec: number) => {
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
};
export const fmtPace = (secPerKm: number) => (isFinite(secPerKm) && secPerKm > 0 ? `${Math.floor(secPerKm / 60)}:${pad(Math.round(secPerKm % 60) % 60)}` : "–");
/** parse "28:00" or "1:02:30" or "28" (minutes) into seconds */
export const parseDuration = (s: string) => {
  const parts = s.trim().split(":").map(Number);
  if (parts.some(isNaN)) return NaN;
  if (parts.length === 1) return parts[0] * 60;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] * 3600 + parts[1] * 60 + parts[2];
};
