import { StravaCard } from "./parts/Strava";
import { useEffect, useState } from "react";
import { Download, Upload, HardDriveDownload, RefreshCw, Eraser, Sparkles, Smartphone, Palette } from "lucide-react";
import { db } from "../db/db";
import type { Profile, ThemeName } from "../db/types";
import { Card, CardHeader, PageHead, Field, Callout, cx, useToast } from "../components/ui";
import { useProfile } from "../lib/hooks";
import { exportAll, importFile, backupNow, syncNow, onSync, type SyncState } from "../lib/sync";
import { clearExamples, hasExamples, seedExamples } from "../db/seed";
import { aiStatus } from "../lib/ai";

export default function Settings() {
  const profile = useProfile();
  const [p, setP] = useState<Profile | null>(null);
  const [ai, setAi] = useState<{ ai: boolean; model?: string; backupsDir?: string; backups?: { file: string }[]; phone?: { named: string | null; ips: string[] } } | null>(null);
  const [examples, setExamples] = useState(false);
  const [sync, setSync] = useState<SyncState>({ status: "idle" });
  const toast = useToast();
  useEffect(() => { if (profile && !p) setP(profile); }, [profile, p]);
  useEffect(() => { aiStatus(true).then(setAi as any); fetch("/api/status").then((r) => r.json()).then((s) => setAi(s)).catch(() => {}); hasExamples().then(setExamples); const off = onSync(setSync); return () => { off(); }; }, []);
  if (!p) return <div className="shimmer h-64" />;

  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => setP({ ...p, [k]: v });
  const num = (k: keyof Profile) => (e: React.ChangeEvent<HTMLInputElement>) => set(k, (Number(e.target.value.replace(",", ".")) || 0) as any);
  const save = async () => { await db.profile.put(p); toast("Settings saved"); };
  const theme = async (t: ThemeName) => { setP({ ...p, theme: t }); await db.profile.update("me", { theme: t }); };
  const host = location.host;

  return (
    <div>
      <PageHead eyebrow="Settings" title="Your profile, targets and data." sub="Everything stays on your devices. Nothing leaves your Mac except AI requests (if you add a key) and barcode lookups." />
      <div className="grid gap-4 lg:grid-cols-2">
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

        <Card accent="neutral" hover={false}>
          <CardHeader label="AI" icon={<Sparkles size={14} className="text-white/50" />} />
          {ai?.ai ? <Callout tone="good">Connected. Using <b>{ai.model}</b> through your Mac. The key stays in the .env file.</Callout>
            : <Callout tone="info">AI is off, and everything still works: food text uses the built-in table, plans and reviews use rules. To turn it on, open <code>.env</code> in the project folder, paste your Anthropic API key after <code>ANTHROPIC_API_KEY=</code> and save. It switches on by itself within a few seconds.</Callout>}
        </Card>

        <StravaCard />

        <Card accent="neutral" hover={false}>
          <CardHeader label="About you" />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name"><input className="input" value={p.name} onChange={(e) => set("name", e.target.value)} /></Field>
            <Field label="Sex"><select className="input" value={p.sex} onChange={(e) => set("sex", e.target.value as Profile["sex"])}><option value="male">Male</option><option value="female">Female</option></select></Field>
            <Field label="City"><input className="input" value={p.city} onChange={(e) => set("city", e.target.value)} /></Field>
            <Field label="Age"><input className="input" inputMode="numeric" value={p.age} onChange={num("age")} /></Field>
            <Field label="Height (cm)"><input className="input" inputMode="numeric" value={p.heightCm} onChange={num("heightCm")} /></Field>
            <Field label="Resting HR"><input className="input" inputMode="numeric" value={p.restingHr} onChange={num("restingHr")} /></Field>
            <Field label="Max HR"><input className="input" inputMode="numeric" value={p.maxHr} onChange={num("maxHr")} /></Field>
            <Field label="Creatine since" hint="Optional"><input type="date" className="input" value={p.creatineStart} onChange={(e) => set("creatineStart", e.target.value)} /></Field>
            <Field label="A scan Saturday" hint="Scans repeat every 14 days from here"><input type="date" className="input" value={p.scanAnchor} onChange={(e) => set("scanAnchor", e.target.value)} /></Field>
          </div>
          <div className="mt-3 space-y-3">
            <Field label="Gym split"><textarea className="input min-h-[70px]" value={p.gymSplit} onChange={(e) => set("gymSplit", e.target.value)} /></Field>
            <Field label="Notes for the coach"><textarea className="input min-h-[70px]" value={p.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
          </div>
        </Card>

        <Card accent="nutri" hover={false}>
          <CardHeader label="Targets" accent="nutri" />
          <div className="grid grid-cols-3 gap-3">
            <Field label="kcal target"><input className="input" inputMode="numeric" value={p.kcalTarget} onChange={num("kcalTarget")} /></Field>
            <Field label="Range min"><input className="input" inputMode="numeric" value={p.kcalMin} onChange={num("kcalMin")} /></Field>
            <Field label="Range max"><input className="input" inputMode="numeric" value={p.kcalMax} onChange={num("kcalMax")} /></Field>
            <Field label="Protein g"><input className="input" inputMode="numeric" value={p.proteinTarget} onChange={num("proteinTarget")} /></Field>
            <Field label="Calorie floor" hint="Never suggested below"><input className="input" inputMode="numeric" value={p.kcalFloor ?? 2100} onChange={num("kcalFloor")} /></Field>
            <Field label="Fat floor g"><input className="input" inputMode="numeric" value={p.fatMin} onChange={num("fatMin")} /></Field>
            <Field label="Start TDEE"><input className="input" inputMode="numeric" value={p.initialTdee} onChange={num("initialTdee")} /></Field>
            <Field label="Loss min kg/wk"><input className="input" inputMode="decimal" value={p.rateMinKg} onChange={num("rateMinKg")} /></Field>
            <Field label="Loss max kg/wk"><input className="input" inputMode="decimal" value={p.rateMaxKg} onChange={num("rateMaxKg")} /></Field>
            <Field label="Steps goal"><input className="input" inputMode="numeric" value={p.stepsGoal} onChange={num("stepsGoal")} /></Field>
            <Field label="Water L"><input className="input" inputMode="decimal" value={p.waterGoalL} onChange={num("waterGoalL")} /></Field>
          </div>
          <label className="mt-4 flex items-center gap-2 text-[14px] t2"><input type="checkbox" checked={p.carbCycling} onChange={(e) => set("carbCycling", e.target.checked)} /> Training-day fuelling: more carbs on long-run / leg days, fewer on rest days</label>
          <div className="mt-2 text-[12px] t3">Carbs fill whatever is left after protein and the fat floor.</div>
        </Card>
      </div>
      <div className="sticky bottom-[calc(96px+env(safe-area-inset-bottom))] z-20 mt-4 flex justify-end md:bottom-6">
        <button className="btn btn-primary shadow-2xl" onClick={save}>Save settings</button>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card accent="neutral" hover={false}>
          <CardHeader label="Your data" right={<span className="text-[12px] t3">{sync.message ?? sync.status}</span>} />
          <div className="grid gap-2 sm:grid-cols-2">
            <button className="btn" onClick={exportAll}><Download size={16} /> Export everything (JSON)</button>
            <label className="btn cursor-pointer"><Upload size={16} /> Import JSON<input type="file" accept="application/json,.json" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; if (!confirm("Importing replaces all data on this device with the file's data. Continue?")) return; try { await importFile(f); toast("Data imported"); setP(null); } catch (err: any) { toast(err.message); } }} /></label>
            <button className="btn" onClick={async () => { try { const r = await backupNow(); toast(`Saved ${r.file}`); } catch { toast("Backup needs the Mac server running"); } }}><HardDriveDownload size={16} /> Backup to Mac now</button>
            <button className="btn" onClick={() => syncNow()}><RefreshCw size={16} /> Sync now</button>
          </div>
          <p className="mt-3 text-[12.5px] leading-relaxed t3">A backup file is written automatically once a week to <code className="text-white/70">{ai?.backupsDir ?? "backups/"}</code>.{ai?.backups?.length ? ` Latest: ${ai.backups[0].file}.` : ""} Your iPhone and Mac stay in sync through the Mac while the app is running.</p>
          <div className="divider my-4" />
          {examples ? (
            <button className="btn w-full" onClick={async () => { if (confirm("Remove all example data? Your profile and anything you entered yourself stay.")) { await clearExamples(); setExamples(false); toast("Example data cleared"); } }}><Eraser size={16} /> Clear example data</button>
          ) : (
            <button className="btn w-full" onClick={async () => { await seedExamples(); setExamples(true); toast("Example days added"); }}>Add example days again</button>
          )}
        </Card>

        <Card accent="neutral" hover={false}>
          <CardHeader label="Open on your iPhone" icon={<Smartphone size={14} className="text-white/50" />} />
          {ai?.phone && (
            <div className="mb-4 rounded-2xl bg-white/[.05] p-4">
              <div className="label mb-1">Address for your iPhone</div>
              <div className="break-all text-[17px] font-medium">{ai.phone.named ?? ai.phone.ips[0] ?? "–"}</div>
              {ai.phone.named && ai.phone.ips.length > 0 && <div className="mt-1 break-all text-[12.5px] t3">If that doesn't open: {ai.phone.ips.join(" or ")}</div>}
              <button className="btn btn-sm mt-3" onClick={() => { navigator.clipboard?.writeText(ai.phone!.named ?? ai.phone!.ips[0]); toast("Address copied"); }}>Copy address</button>
            </div>
          )}
          <ol className="space-y-2 text-[14px] leading-relaxed text-white/85">
            <li>1. Put the iPhone on the same Wi-Fi as the Mac. The Mac must be awake with Athlete OS running.</li>
            <li>2. Type the address above into Safari on the iPhone.{!/localhost|127\.0\.0\.1/.test(host) && <> You're on <code>{host}</code> right now.</>}</li>
            <li>3. Tap Share › <b>Add to Home Screen</b>, keeping "Open as Web App" on.</li>
          </ol>
          <p className="mt-3 text-[12.5px] t3">Phone and Mac merge their changes, so log on either. Entries made away from home sync as soon as the phone is back on the Mac's Wi-Fi.</p>
          <p className="mt-3 text-[12.5px] t3">For live barcode scanning and offline use on the phone, run the one-time HTTPS setup in the README. Without it, scanning works by taking a photo of the barcode.</p>
        </Card>
      </div>
    </div>
  );
}
