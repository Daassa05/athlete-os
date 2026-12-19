// Reads run files in the browser and turns them into Strava-style activities for the Mac to import.
// Handles: activities.csv from Strava's "Download your data" (English or French headers),
// and single-run .gpx / .tcx exports (Strava, Mi Fitness or any watch app).

export interface Act {
  id: number; name?: string; sport_type: "Run"; start_date_local: string;
  distance: number; moving_time: number; elapsed_time: number;
  average_heartrate?: number; max_heartrate?: number;
}

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const pad = (n: number) => String(n).padStart(2, "0");
const localIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

function num(s: string | undefined) {
  if (s == null) return NaN;
  let t = s.trim().replace(/\s/g, "");
  if (!t) return NaN;
  if (t.includes(",") && t.includes(".")) t = t.replace(/,/g, "");
  else if (t.includes(",")) t = t.replace(",", ".");
  return parseFloat(t);
}

/** Small CSV reader (quoted fields, commas and line breaks inside quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let f = ""; let q = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(f); f = ""; if (row.some((x) => x !== "")) rows.push(row); row = [];
    } else f += c;
  }
  row.push(f); if (row.some((x) => x !== "")) rows.push(row);
  return rows;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, fev: 2, mar: 3, apr: 4, avr: 4, may: 5, mai: 5, jun: 6, jul: 7, aug: 8, aou: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function monthOf(word: string) {
  const w = norm(word);
  if (w.startsWith("juin")) return 6;
  if (w.startsWith("juil")) return 7;
  return MONTHS[w.slice(0, 3)];
}

/** Strava's export dates are UTC, e.g. "Dec 18, 2026, 6:12:45 PM" or "18 déc. 2026, 18:12:45". */
export function parseStravaDate(s: string): Date | null {
  s = s.trim();
  const iso = s.match(/(\d{4})-(\d\d)-(\d\d)[ T](\d\d?):(\d\d)(?::(\d\d))?/);
  if (iso) return new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3], +iso[4], +iso[5], +(iso[6] || 0)));
  const time = s.match(/(\d{1,2})[:h](\d\d)(?::(\d\d))?\s*([ap]\.?\s?m\.?)?/i);
  const year = s.match(/\b(\d{4})\b/);
  const word = s.match(/[A-Za-zÀ-ÿ]{3,}/g)?.find((w) => monthOf(w));
  if (!time || !year || !word) return null;
  let rest = s.replace(time[0], " ").replace(year[0], " ");
  const day = rest.match(/\b(\d{1,2})\b/);
  if (!day) return null;
  let h = +time[1];
  const ap = time[4]?.toLowerCase().replace(/[^ap]/g, "");
  if (ap === "p" && h < 12) h += 12;
  if (ap === "a" && h === 12) h = 0;
  const d = new Date(Date.UTC(+year[1], monthOf(word)! - 1, +day[1], h, +time[2], +(time[3] || 0)));
  return isNaN(+d) ? null : d;
}

export function fromStravaCsv(text: string): { acts: Act[]; skipped: number } {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error("This file has no activities in it.");
  const H = rows[0].map(norm);
  const col = (...tests: ((h: string) => boolean)[]) => H.findIndex((h) => tests.some((t) => t(h)));
  const has = (...w: string[]) => (h: string) => w.every((x) => h.includes(x));
  const iId = col((h) => h === "activity id", has("id", "activit"));
  const iDate = col((h) => h === "activity date", has("date", "activit"));
  const iName = col((h) => h === "activity name", has("nom", "activit"), has("name"));
  const iType = col((h) => h === "activity type", has("type", "activit"));
  const iMoving = col(has("moving time"), has("temps de deplacement"));
  const iElapsed = col(has("elapsed time"), has("temps ecoule"));
  const iAvgHr = col(has("average heart rate"), has("frequence cardiaque moyenne"));
  const iMaxHr = col(has("max heart rate"), has("frequence cardiaque max"));
  const dist = H.map((h, i) => (h === "distance" ? i : -1)).filter((i) => i >= 0);
  if (iId < 0 || iDate < 0 || iType < 0 || !dist.length) throw new Error("This doesn't look like Strava's activities.csv.");

  const acts: Act[] = []; let skipped = 0;
  for (const r of rows.slice(1)) {
    const type = norm(r[iType] || "");
    const isRun = /\b(run|running|course|trail|jogging)\b/.test(type) && !/\b(ride|velo|bike|cycl)/.test(type);
    if (!isRun) { skipped++; continue; }
    const when = parseStravaDate(r[iDate] || "");
    const id = num(r[iId]);
    // Two "Distance" columns: the first in km (as shown on Strava), the second in metres.
    let m = dist.length > 1 ? num(r[dist[1]]) : NaN;
    if (!(m > 0)) { const v = num(r[dist[0]]); m = v > 0 && v < 400 ? v * 1000 : v; }
    const moving = num(r[iMoving]), elapsed = num(r[iElapsed]);
    if (!when || !Number.isFinite(id) || !(m > 0)) { skipped++; continue; }
    const avg = num(r[iAvgHr]), max = num(r[iMaxHr]);
    acts.push({
      id, name: r[iName] || undefined, sport_type: "Run", start_date_local: localIso(when), distance: m,
      moving_time: moving > 0 ? moving : elapsed > 0 ? elapsed : 0, elapsed_time: elapsed > 0 ? elapsed : moving || 0,
      average_heartrate: avg > 0 ? avg : undefined, max_heartrate: max > 0 ? max : undefined,
    });
  }
  return { acts, skipped };
}

const xml = (text: string) => {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.getElementsByTagName("parsererror").length) throw new Error("The file is damaged or not a GPX/TCX file.");
  return doc;
};
const txt = (el: Element | Document, tag: string) => el.getElementsByTagName(tag)[0]?.textContent?.trim() ?? "";
const rad = (d: number) => (d * Math.PI) / 180;
function meters(a: [number, number], b: [number, number]) {
  const R = 6371000, dLat = rad(b[0] - a[0]), dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function fromGpx(text: string): Act | null {
  const doc = xml(text);
  const type = norm(txt(doc, "type"));
  if (type && !/run|course|trail|9/.test(type)) return null;
  const pts = Array.from(doc.getElementsByTagName("trkpt"));
  let m = 0, moving = 0, hrSum = 0, hrN = 0, hrMax = 0, prev: { p: [number, number]; t: number } | null = null, first = 0, last = 0;
  for (const el of pts) {
    const p: [number, number] = [parseFloat(el.getAttribute("lat") || ""), parseFloat(el.getAttribute("lon") || "")];
    const t = Date.parse(txt(el, "time"));
    if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
    const hr = parseFloat(el.getElementsByTagNameNS("*", "hr")[0]?.textContent || "");
    if (hr > 0) { hrSum += hr; hrN++; hrMax = Math.max(hrMax, hr); }
    if (Number.isFinite(t)) { if (!first) first = t; last = t; }
    if (prev) {
      const d = meters(prev.p, p); m += d;
      const dt = (t - prev.t) / 1000;
      if (dt > 0 && dt <= 60 && d / dt > 0.5) moving += dt;
    }
    prev = { p, t };
  }
  if (!first || m < 300) return null;
  return {
    id: first, name: txt(doc.getElementsByTagName("trk")[0] ?? doc, "name") || undefined, sport_type: "Run",
    start_date_local: localIso(new Date(first)), distance: m,
    moving_time: Math.round(moving || (last - first) / 1000), elapsed_time: Math.round((last - first) / 1000),
    average_heartrate: hrN ? Math.round(hrSum / hrN) : undefined, max_heartrate: hrMax || undefined,
  };
}

export function fromTcx(text: string): Act | null {
  const doc = xml(text);
  const act = doc.getElementsByTagName("Activity")[0];
  if (!act) return null;
  const sport = norm(act.getAttribute("Sport") || "");
  if (sport && !/run/.test(sport)) return null;
  const start = Date.parse(txt(act, "Id"));
  let m = 0, sec = 0, hrW = 0, hrMax = 0;
  for (const lap of Array.from(act.getElementsByTagName("Lap"))) {
    const s = parseFloat(txt(lap, "TotalTimeSeconds")) || 0;
    const d = parseFloat(Array.from(lap.children).find((c) => c.localName === "DistanceMeters")?.textContent || "") || 0;
    m += d; sec += s;
    const avg = parseFloat(txt(lap.getElementsByTagName("AverageHeartRateBpm")[0] ?? lap, "Value"));
    const max = parseFloat(txt(lap.getElementsByTagName("MaximumHeartRateBpm")[0] ?? lap, "Value"));
    if (avg > 0) hrW += avg * s;
    if (max > 0) hrMax = Math.max(hrMax, max);
  }
  if (!Number.isFinite(start) || m < 300) return null;
  return {
    id: start, name: txt(act, "Notes") || undefined, sport_type: "Run", start_date_local: localIso(new Date(start)), distance: m,
    moving_time: Math.round(sec), elapsed_time: Math.round(sec),
    average_heartrate: hrW && sec ? Math.round(hrW / sec) : undefined, max_heartrate: hrMax || undefined,
  };
}

/** Read the picked files. Returns the runs found and how many entries were not runs. */
export async function readRunFiles(files: File[]): Promise<{ acts: Act[]; skipped: number; problems: string[] }> {
  const acts: Act[] = []; let skipped = 0; const problems: string[] = [];
  for (const f of files) {
    const name = f.name.toLowerCase();
    try {
      const text = await f.text();
      if (name.endsWith(".csv")) { const r = fromStravaCsv(text); acts.push(...r.acts); skipped += r.skipped; }
      else if (name.endsWith(".gpx")) { const a = fromGpx(text); a ? acts.push(a) : skipped++; }
      else if (name.endsWith(".tcx")) { const a = fromTcx(text); a ? acts.push(a) : skipped++; }
      else if (name.endsWith(".zip")) problems.push(`${f.name}: open the zip first, then pick activities.csv inside it.`);
      else if (/\.(fit|gz)$/.test(name)) problems.push(`${f.name}: .fit files can't be read yet. On Strava use "Export GPX" instead.`);
      else problems.push(`${f.name}: not a .csv, .gpx or .tcx file.`);
    } catch (e: any) { problems.push(`${f.name}: ${e?.message || e}`); }
  }
  return { acts, skipped, problems };
}
