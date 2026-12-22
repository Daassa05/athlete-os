import { StravaCard } from "./parts/Strava";
import { useEffect, useState } from "react";
import { Download, Upload, HardDriveDownload, RefreshCw, Eraser, Sparkles, Palette } from "lucide-react";
import { db } from "../db/db";
import type { Profile, ThemeName } from "../db/types";
import { Card, CardHeader, PageHead, Field, NumInput, Callout, cx, useToast } from "../components/ui";
import { useProfile } from "../lib/hooks";
import { exportAll, importFile, backupNow, restoreBackup, syncNow, onSync, type SyncState } from "../lib/sync";
import { clearExamples, hasExamples, seedExamples } from "../db/seed";
import { api, postJson } from "../lib/api";
import { DevicesCard } from "../components/Pairing";
import { fmtDate } from "../lib/dates";

interface ServerStatus {
  ai: boolean; model?: string; local?: boolean; backupsDir?: string; backups?: { file: string; mtime: number; size: number }[];
  phone?: { named: string | null; ips: string[] }; recovered?: { kept: string; from: string | null } | null;
  copy?: { on: boolean; available: boolean; error: string | null };
}

export default function Settings() {
  const profile = useProfile();
  const [edits, setEdits] = useState<Partial<Profile>>({}); // only what you changed here is saved, so edits from another device stay
  const [ai, setAi] = useState<ServerStatus | null>(null);
  const [examples, setExamples] = useState(false);
  const [sync, setSync] = useState<SyncState>({ status: "idle" });
  const toast = useToast();
  const load = () => api("/api/status").then((r) => r.json()).then(setAi).catch(() => {});
  useEffect(() => { load(); hasExamples().then(setExamples); const off = onSync(setSync); return () => { off(); }; }, []);
  if (!profile) return <div className="shimmer h-64" />;

  const p: Profile = { ...profile, ...edits };
  const changed = (Object.keys(edits) as (keyof Profile)[]).some((k) => edits[k] !== profile[k]);
  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => setEdits((e) => ({ ...e, [k]: v }));
  const num = (k: keyof Profile) => (n?: number) => set(k, (n ?? 0) as any);
  const save = async () => { await db.profile.update("me", edits); setEdits({}); toast("Settings saved"); };
  const theme = (t: ThemeName) => db.profile.update("me", { theme: t });
  const copy = async (on: boolean) => {
    const r = await postJson("/api/backup/copy", { on }).catch((e) => ({ on: false, error: e.message }));
    toast(r.error ? "iCloud copy not switched on" : r.on ? "iCloud copy on" : "iCloud copy off");
    setAi((x) => x && { ...x, copy: { ...x.copy!, on: r.on, error: r.error ?? null } });
  };

  return (
    <div>
      <PageHead eyebrow="Settings" title="Your profile, targets and data." sub="Everything stays on your devices, except barcode lookups, AI requests if you add a key, and an iCloud copy if you switch it on." />
      {/* Two columns that fill up on their own; one list on phones and tablets. */}
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <div className="min-w-0 space-y-4">
        <Card accent="neutral" hover={false}>
          <CardHeader label="Theme" icon={<Palette size={14} className="text-white/50" />} />
          <div className="grid grid-cols-3 gap-2">
            {([["glass", "Glass", "linear-gradient(160deg,#3a5fa8,#1b2238 55%,#e3976a)"], ["calm", "Calm", "linear-gradient(160deg,#2c3546,#181d28)"], ["night", "Night", "#000"]] as const).map(([id, label, bg]) => (
              <button key={id} onClick={() => theme(id)} className={cx("rounded-2xl border p-2 text-left transition-all active:scale-[0.97]", p.theme === id ? "border-white/60" : "border-white/10 hover:border-white/25")}>
                <div className="mb-2 h-16 rounded-xl" style={{ background: bg }} />
                <div className="px-1 text-[14px] font-medium">{label}</div>
              </button>
            ))}
          </div>
        </Card>
        <DevicesCard address={ai?.phone && (ai.phone.named ?? ai.phone.ips[0])} />
        <Card accent="neutral" hover={false} fold="set-data">
          <CardHeader label="Your data" />
          {ai?.recovered && <div className="mb-3"><Callout tone="warn">The Mac's data file was damaged and has been {ai.recovered.from ? "restored from the last backup" : "started again"}. Your devices filled in what they had. The damaged file is kept as <code>data/{ai.recovered.kept}</code>.</Callout></div>}
          <div className="mb-3 flex min-h-[44px] items-center justify-between gap-3 text-[14px] t2">
            <span>{sync.message ?? "Not synced yet"}</span>
            <button className="btn btn-sm flex-none" onClick={() => syncNow()}><RefreshCw size={15} className={sync.status === "syncing" ? "animate-spin" : ""} /> Sync now</button>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <button className="btn" onClick={exportAll}><Download size={16} /> Export everything</button>
            <label className="btn cursor-pointer"><Upload size={16} /> Import a file<input type="file" accept="application/json,.json" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f || !confirm("Importing replaces the data on all your devices with the file's data. The Mac keeps a backup of what you have now. Continue?")) return; try { await importFile(f); setEdits({}); toast("Data imported"); } catch (err: any) { toast(err.message); } }} /></label>
          </div>
          <div className="divider my-4" />
          <div className="flex items-center justify-between gap-3">
            <div><div className="text-[15px] font-medium">Backups</div><div className="text-[13px] t3">Every day by itself, on the Mac</div></div>
            <button className="btn btn-sm flex-none" onClick={async () => { try { await backupNow(); toast("Backup saved"); load(); } catch (e: any) { toast(e.message === "Failed to fetch" ? "The Mac isn't reachable" : e.message); } }}><HardDriveDownload size={15} /> Back up now</button>
          </div>
          {!!ai?.backups?.length && (
            <details className="mt-2 text-[14px]">
              <summary className="flex min-h-[44px] cursor-pointer items-center t2">Restore a backup ({ai.backups.length})</summary>
              <div className="max-h-[260px] space-y-1 overflow-y-auto">
                {ai.backups.map((b) => { const d = new Date(b.mtime); const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; return (
                  <div key={b.file} className="flex min-h-[48px] items-center justify-between gap-3 rounded-xl bg-white/[.04] px-3">
                    <span>{fmtDate(day, true)}, {d.toTimeString().slice(0, 5)}<span className="t3">{/before/.test(b.file) ? " · before a restore or import" : /manual/.test(b.file) ? " · yours" : ""}</span></span>
                    <button className="btn btn-sm btn-ghost" onClick={async () => { if (!confirm("Go back to this backup on all your devices? The Mac saves what you have now first, so you can undo this.")) return; try { await restoreBackup(b.file); setEdits({}); toast("Backup restored"); load(); } catch (e: any) { toast(e.message); } }}>Restore</button>
                  </div>); })}
              </div>
            </details>
          )}
          {ai?.local && ai.copy?.available && (
            <label className="mt-1 flex min-h-[44px] items-center gap-3 text-[14px]"><input type="checkbox" checked={ai.copy.on} onChange={(e) => copy(e.target.checked)} /><span>Also keep a copy in my iCloud Drive<span className="block text-[13px] t3">Protects you if the Mac is lost. Includes progress photos.</span></span></label>
          )}
          {ai?.copy?.error && <div className="mt-2"><Callout tone="warn">{ai.copy.error}</Callout></div>}
          <div className="divider my-4" />
          {examples ? (
            <button className="btn w-full" onClick={async () => { if (confirm("Remove all example data? Your profile and anything you entered yourself stay.")) { await clearExamples(); setExamples(false); toast("Example data cleared"); } }}><Eraser size={16} /> Clear example data</button>
          ) : (
            <button className="btn w-full" onClick={async () => { await seedExamples(); setExamples(true); toast("Example days added"); }}>Add example days again</button>
          )}
        </Card>
        <StravaCard />
        <Card fold="set-ai" accent="neutral" hover={false}>
          <CardHeader label="AI" brief={ai?.ai ? "On" : "Off"} icon={<Sparkles size={14} className="text-white/50" />} />
          {ai?.ai ? <Callout tone="good">Connected. Using <b>{ai.model}</b> through your Mac. The key stays in the .env file.</Callout>
            : <Callout tone="info">AI is off, and everything still works: photos go through your own Claude app, food text uses the built-in table, and plans and reviews use rules. To use a paid API key instead, open <code>.env</code> in the project folder, paste it after <code>ANTHROPIC_API_KEY=</code> and save. It switches on by itself within a few seconds.</Callout>}
        </Card>
        </div>
        <div className="min-w-0 space-y-4">
        <Card fold="set-about" accent="neutral" hover={false}>
          <CardHeader label="About you" />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name"><input className="input" value={p.name} onChange={(e) => set("name", e.target.value)} /></Field>
            <Field label="Sex"><select className="input" value={p.sex} onChange={(e) => set("sex", e.target.value as Profile["sex"])}><option value="male">Male</option><option value="female">Female</option></select></Field>
            <Field label="City"><input className="input" value={p.city} onChange={(e) => set("city", e.target.value)} /></Field>
            <Field label="Age"><NumInput inputMode="numeric" value={p.age} onValue={num("age")} /></Field>
            <Field label="Height (cm)"><NumInput inputMode="numeric" value={p.heightCm} onValue={num("heightCm")} /></Field>
            <Field label="Resting HR"><NumInput inputMode="numeric" value={p.restingHr} onValue={num("restingHr")} /></Field>
            <Field label="Max HR"><NumInput inputMode="numeric" value={p.maxHr} onValue={num("maxHr")} /></Field>
            <Field label="Creatine since" hint="Optional"><input type="date" className="input" value={p.creatineStart} onChange={(e) => set("creatineStart", e.target.value)} /></Field>
            <Field label="A scan Saturday" hint="Scans repeat every 14 days from here"><input type="date" className="input" value={p.scanAnchor} onChange={(e) => set("scanAnchor", e.target.value)} /></Field>
          </div>
          <div className="mt-3 space-y-3">
            <Field label="Gym split"><textarea className="input min-h-[70px]" value={p.gymSplit} onChange={(e) => set("gymSplit", e.target.value)} /></Field>
            <Field label="Notes for the coach"><textarea className="input min-h-[70px]" value={p.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
          </div>
        </Card>
        <Card fold="set-targets" accent="nutri" hover={false}>
          <CardHeader label="Targets" accent="nutri" brief={`${p.kcalTarget.toLocaleString()} kcal`} />
          <div className="grid grid-cols-3 gap-3">
            <Field label="kcal target"><NumInput inputMode="numeric" value={p.kcalTarget} onValue={num("kcalTarget")} /></Field>
            <Field label="Range min"><NumInput inputMode="numeric" value={p.kcalMin} onValue={num("kcalMin")} /></Field>
            <Field label="Range max"><NumInput inputMode="numeric" value={p.kcalMax} onValue={num("kcalMax")} /></Field>
            <Field label="Protein g"><NumInput inputMode="numeric" value={p.proteinTarget} onValue={num("proteinTarget")} /></Field>
            <Field label="Calorie floor" hint="Never suggested below"><NumInput inputMode="numeric" value={p.kcalFloor ?? 2100} onValue={num("kcalFloor")} /></Field>
            <Field label="Fat floor g"><NumInput inputMode="numeric" value={p.fatMin} onValue={num("fatMin")} /></Field>
            <Field label="Start TDEE"><NumInput inputMode="numeric" value={p.initialTdee} onValue={num("initialTdee")} /></Field>
            <Field label="Loss min kg/wk"><NumInput inputMode="decimal" value={p.rateMinKg} onValue={num("rateMinKg")} /></Field>
            <Field label="Loss max kg/wk"><NumInput inputMode="decimal" value={p.rateMaxKg} onValue={num("rateMaxKg")} /></Field>
            <Field label="Steps goal"><NumInput inputMode="numeric" value={p.stepsGoal} onValue={num("stepsGoal")} /></Field>
            <Field label="Water L"><NumInput inputMode="decimal" value={p.waterGoalL} onValue={num("waterGoalL")} /></Field>
          </div>
          <label className="mt-4 flex items-center gap-2 text-[14px] t2"><input type="checkbox" checked={p.carbCycling} onChange={(e) => set("carbCycling", e.target.checked)} /> Training-day fuelling: more carbs on long-run / leg days, fewer on rest days</label>
          <div className="mt-2 text-[13px] t3">Carbs fill whatever is left after protein and the fat floor.</div>
        </Card>
        </div>
      </div>
      {changed && (
        <div className="sticky bottom-[calc(92px+env(safe-area-inset-bottom))] z-20 mt-4 flex justify-end gap-2 md:bottom-6">
          <button className="btn bg-[#1a1f2b]" onClick={() => setEdits({})}>Undo</button>
          <button className="btn btn-primary shadow-2xl" onClick={save}>Save settings</button>
        </div>
      )}
    </div>
  );
}
