import { useEffect, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { Activity, RefreshCw, Unplug, Upload } from "lucide-react";
import { db } from "../../db/db";
import type { Run } from "../../db/types";
import { Card, CardHeader, Callout, Scale, useToast } from "../../components/ui";
import { fmtDate, fmtDuration, fmtPace } from "../../lib/dates";
import { pace } from "../../lib/calc";
import { api } from "../../lib/api";
import { syncNow } from "../../lib/sync";
import { readRunFiles } from "../../lib/runImport";

type Status = { configured: boolean; connected: boolean; athlete?: string; lastSync?: number; lastError?: string; lastImported?: number; hasActivityScope?: boolean };

/** Ask the Mac to check Strava (throttled there), then pull any new runs into this device. */
export async function stravaCheck(force = false) {
  try {
    const r = await api(`/api/strava/sync${force ? "?force=1" : ""}`, { method: "POST" });
    const j = await r.json();
    if (j.imported > 0) await syncNow();
    return j as { imported: number; error?: string; skipped?: boolean };
  } catch { return { imported: 0, error: "Mac not reachable" }; }
}

const ago = (t?: number) => { if (!t) return "never"; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };

export function StravaCard() {
  const [s, setS] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const toast = useToast();
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const load = () => api("/api/strava/status").then((r) => r.json()).then(setS).catch(() => setS(null));

  useEffect(() => {
    load();
    // Message from the Strava connect round-trip (…/#/settings?strava=…)
    const m = location.hash.match(/[?&]strava=([^&]+)/);
    if (m) {
      const msg = decodeURIComponent(m[1]);
      if (msg.startsWith("connected:")) { const n = Number(msg.split(":")[1]); setNote(`Strava connected. ${n ? `Imported ${n} run${n > 1 ? "s" : ""} from the last 6 weeks.` : "No new runs in the last 6 weeks."}`); syncNow(); }
      else setNote(msg);
      history.replaceState(null, "", "#/settings");
    }
    // While not set up, keep checking so the card updates as soon as .env is saved.
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, []);

  const sync = async () => { setBusy(true); const r = await stravaCheck(true); setBusy(false); load(); toast(r.error ? r.error : r.imported ? `Imported ${r.imported} run${r.imported > 1 ? "s" : ""}` : "No new runs on Strava"); };
  const disconnect = async () => { if (!confirm("Disconnect Strava? Runs already imported stay.")) return; await api("/api/strava/disconnect", { method: "POST" }); load(); };

  return (
    <Card accent="run" hover={false} fold="set-strava">
      <CardHeader label="Strava" accent="run" icon={<Activity size={14} className="text-white/50" />} right={s?.connected ? <span className="text-[13px] text-emerald-300">Connected</span> : null} />
      {note && <div className="mb-3"><Callout tone={note.startsWith("Strava connected") ? "good" : "warn"}>{note}</Callout></div>}
      {!s ? <div className="text-[14px] t3">Needs the Mac to be running.</div>
        : s.connected ? (
          <>
            <p className="text-[14px] leading-relaxed text-white/85">Runs from your band (Mi Fitness → Strava) are imported automatically{s.athlete ? ` for ${s.athlete}` : ""}: every 20 minutes and whenever you open the app. Each new run asks you once how hard it felt.</p>
            <div className="mt-2 text-[13px] t3">Last check {ago(s.lastSync)}.</div>
            {s.lastError && <div className="mt-2"><Callout tone="warn">{s.lastError}</Callout></div>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button className="btn btn-sm" disabled={busy} onClick={sync}><RefreshCw size={15} className={busy ? "animate-spin" : ""} /> Check now</button>
              <button className="btn btn-sm btn-ghost" onClick={disconnect}><Unplug size={15} /> Disconnect</button>
            </div>
          </>
        ) : s.configured ? (
          local ? (
            <>
              <p className="text-[14px] leading-relaxed text-white/85">Your Strava codes are in place. Connect once and approve; runs then arrive by themselves.</p>
              <a className="btn btn-primary mt-3 w-full" href="/api/strava/connect">Connect Strava</a>
              <div className="mt-2 text-[13px] t3">On the Strava page, keep "View data about your activities" ticked.</div>
            </>
          ) : <p className="text-[14px] text-white/85">Open Settings on the <b>Mac</b> to connect Strava (Strava only sends you back to the Mac). The iPhone then gets the runs through sync.</p>
        ) : (
          <>
            <ImportRuns />
            <details className="mt-4 text-[13px] t3">
              <summary className="cursor-pointer">Have a Strava subscription? Set up automatic import</summary>
              <ol className="mt-2 space-y-2 leading-relaxed text-white/80">
                <li>1. On the Mac, go to <b>strava.com/settings/api</b> and create an app: name <code>Athlete OS</code>, category <code>Training</code>, website <code>http://localhost</code>, <b>Authorization Callback Domain</b> <code>localhost</code>.</li>
                <li>2. Copy the <b>Client ID</b> and <b>Client Secret</b> into <code>~/athlete-os/.env</code>:<br /><code className="text-[13px]">STRAVA_CLIENT_ID=12345<br />STRAVA_CLIENT_SECRET=abc…</code></li>
                <li>3. Save the file. This card switches to a <b>Connect Strava</b> button by itself.</li>
              </ol>
            </details>
          </>
        )}
    </Card>
  );
}

/** Import from files: Strava's activities.csv (Download your data) or single .gpx / .tcx exports. */
function ImportRuns() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: "good" | "warn"; text: string } | null>(null);
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (!files.length) return;
    setBusy(true); setResult(null);
    try {
      const { acts, problems } = await readRunFiles(files);
      if (!acts.length) { setResult({ tone: "warn", text: problems[0] ?? "No runs found in that file." }); return; }
      const r = await api("/api/strava/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acts }) });
      if (!r.ok) throw new Error("The Mac couldn't import them.");
      const j = await r.json();
      await syncNow();
      const parts = [
        j.imported ? `Imported ${j.imported} new run${j.imported > 1 ? "s" : ""}.` : "No new runs: they're all in the app already.",
        j.linked ? `${j.linked} matched ${j.linked > 1 ? "runs" : "a run"} you typed in yourself.` : "",
        problems.length ? problems.join(" ") : "",
      ].filter(Boolean);
      setResult({ tone: j.imported || j.linked ? "good" : "warn", text: parts.join(" ") });
    } catch (err: any) {
      setResult({ tone: "warn", text: err?.message === "Failed to fetch" ? "Needs the Mac to be running." : String(err?.message || err) });
    } finally { setBusy(false); }
  };
  return (
    <>
      <p className="text-[14px] leading-relaxed text-white/85">Strava keeps automatic access for paying subscribers, so bring your runs in with a file instead. It takes a minute, and runs you import twice are never doubled.</p>
      <ol className="mt-3 space-y-2 text-[14px] leading-relaxed text-white/85">
        <li>1. On strava.com go to <b>Settings › My Account › Download or Delete Your Account › Request your archive</b>. Strava emails you a link (usually within a few hours).</li>
        <li>2. Download it. Your Mac unzips it into a folder.</li>
        <li>3. Press the button below and pick <b>activities.csv</b> from that folder.</li>
      </ol>
      <label className={`btn btn-primary mt-3 w-full cursor-pointer ${busy ? "pointer-events-none opacity-60" : ""}`}>
        <Upload size={16} /> {busy ? "Importing…" : "Import runs from a file"}
        <input type="file" multiple accept=".csv,.gpx,.tcx,text/csv,application/gpx+xml" className="hidden" onChange={pick} />
      </label>
      <div className="mt-2 text-[13px] t3">For one new run: open it on strava.com, press <b>⋯ › Export GPX</b>, then import that file. Runs from the last 2 weeks ask how hard they felt; older ones just fill your history and shoe mileage.</div>
      {result && <div className="mt-3"><Callout tone={result.tone}>{result.text}</Callout></div>}
    </>
  );
}

/** Imported runs that still need "how did it feel?" (effort + shins). Two taps each. */
export function StravaReview({ compact = false, className = "" }: { compact?: boolean; className?: string }) {
  const pending = useLiveQuery(() => db.runs.filter((r) => !!r.needsReview).toArray(), []) ?? [];
  if (!pending.length) return null;
  const list = [...pending].sort((a, b) => b.date.localeCompare(a.date)).slice(0, compact ? 1 : 3);
  return (
    <div className={`space-y-3 ${className}`}>
      {list.map((r) => <ReviewRow key={r.id} run={r} more={compact ? pending.length - 1 : 0} />)}
    </div>
  );
}

function ReviewRow({ run, more }: { run: Run; more: number }) {
  const [rpe, setRpe] = useState(run.rpe);
  const [shin, setShin] = useState(run.shinPain ?? 0);
  const toast = useToast();
  const save = async () => { await db.runs.update(run.id!, { rpe, shinPain: shin, needsReview: false }); toast("Run rated"); };
  return (
    <Card accent="run" hover={false}>
      <CardHeader label={`New run · ${fmtDate(run.date)}`} accent="run" right={more > 0 ? <span className="text-[13px] t3">+{more} more</span> : null} />
      <div className="mb-3 text-[15px]"><span className="font-medium">{run.km} km</span><span className="t3"> · {fmtDuration(run.sec)} · {fmtPace(pace(run))}/km{run.avgHr ? ` · HR ${run.avgHr}` : ""}</span></div>
      <div className="label mb-1.5">How hard did it feel? (RPE)</div>
      <Scale value={rpe} onChange={setRpe} min={1} max={10} labels={["very easy", "all-out"]} />
      <div className="label mb-1.5 mt-3">Shins</div>
      <Scale value={shin} onChange={setShin} min={0} max={5} labels={["no pain", "bad"]} />
      <button className="btn btn-primary mt-3 w-full" onClick={save}>Save</button>
      <div className="mt-1.5 text-[12px] t3">Effort was pre-filled from your heart rate. Adjust it if it felt different.</div>
    </Card>
  );
}
