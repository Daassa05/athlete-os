import { useEffect, useState } from "react";
import { Link2, Smartphone, Trash2 } from "lucide-react";
import { api, onPairing, pairDevice, postJson } from "../lib/api";
import { syncNow } from "../lib/sync";
import { Callout, Card, CardHeader, Sheet, useToast } from "./ui";

/** Enter the 6-digit code shown on the Mac. */
export function PairForm({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true); setErr("");
    try { await pairDevice(code); onDone(); }
    catch (e: any) { setErr(e.message); setCode(""); }
    setBusy(false);
  };
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (code.length === 6) go(); }}>
      <ol className="space-y-2 text-[15px] leading-relaxed text-white/85">
        <li>1. On the Mac, open Athlete OS and go to <b>Settings › Phones and other devices</b>.</li>
        <li>2. Press <b>Show code</b> and type it here.</li>
      </ol>
      <input className="input h-16 text-center !text-[30px] tracking-[.35em] tabular-nums" inputMode="numeric" autoComplete="one-time-code" aria-label="6-digit code" placeholder="000000" maxLength={7} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} />
      {err && <Callout tone="warn">{err}</Callout>}
      <button className="btn btn-primary w-full" disabled={code.length !== 6 || busy}>{busy ? "Connecting…" : "Connect"}</button>
    </form>
  );
}

/** Shown on a phone the Mac doesn't know yet. Everything keeps working; only syncing waits. */
export function PairBanner() {
  const [need, setNeed] = useState(false);
  const [open, setOpen] = useState(false);
  const toast = useToast();
  useEffect(() => onPairing(setNeed), []);
  if (!need && !open) return null;
  return (
    <>
      {need && (
        <button onClick={() => setOpen(true)} className="mb-4 flex min-h-[56px] w-full items-center gap-3 rounded-2xl border border-sky-300/25 bg-sky-300/10 px-4 py-3 text-left">
          <Link2 size={18} className="flex-none text-sky-300" />
          <span className="flex-1"><span className="block text-[15px] font-semibold">Connect to your Mac to sync</span><span className="block text-[13px] t2">One time, with a code. What you log meanwhile is saved here.</span></span>
        </button>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title="Connect to your Mac">
        <PairForm onDone={() => { setOpen(false); toast("Connected. Syncing…"); syncNow(); }} />
      </Sheet>
    </>
  );
}

type Device = { id: string; name: string; added: number; seen: number };
const when = (t: number) => { const d = Math.floor((Date.now() - t) / 86400_000); return d < 1 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };

/** Settings card: on the Mac it shows codes and connected devices, elsewhere just the state. */
export function DevicesCard({ address }: { address?: string | null }) {
  const [s, setS] = useState<{ devices: Device[]; current?: string; local: boolean } | null>(null);
  const [code, setCode] = useState<{ code: string; expires: number } | null>(null);
  const toast = useToast();
  const load = () => api("/api/devices").then((r) => r.json()).then(setS).catch(() => setS(null));
  useEffect(() => { load(); return onPairing(() => load()); }, []);
  // While a code is on screen, watch for the phone to connect.
  useEffect(() => {
    if (!code) return;
    const before = s?.devices.length ?? 0;
    const t = setInterval(async () => {
      if (Date.now() > code.expires) return setCode(null);
      const j = await api("/api/devices").then((r) => r.json()).catch(() => null);
      if (j && j.devices.length > before) { setS(j); setCode(null); toast(`${j.devices.at(-1).name} connected`); }
    }, 1500);
    return () => clearInterval(t);
  }, [code]); // eslint-disable-line
  return (
    <Card accent="neutral" hover={false} fold="set-devices">
      <CardHeader label="Phones and other devices" icon={<Smartphone size={14} className="text-white/50" />} />
      {!s ? <p className="text-[14px] t2">This device isn't connected to the Mac right now.</p> : s.local ? (
        <>
          {code ? (
            <div className="rounded-2xl bg-white/[.06] p-4 text-center">
              <div className="num text-[44px] tracking-[.18em]" aria-label={`Code ${code.code}`}>{code.code}</div>
              <p className="mt-2 text-[13px] t2">Type this on the phone. Works once, for 5 minutes.</p>
            </div>
          ) : <button className="btn btn-primary w-full" onClick={async () => { try { setCode(await postJson("/api/pair/code")); } catch (e: any) { toast(e.message); } }}>Show code</button>}
          <p className="mt-3 text-[13px] leading-relaxed t3">Only this Mac and devices you connect with a code can read or change your data.</p>
          {s.devices.length > 0 && <div className="mt-3 space-y-1">
            {s.devices.map((d) => (
              <div key={d.id} className="flex min-h-[48px] items-center gap-3 rounded-2xl bg-white/[.04] pl-3">
                <div className="min-w-0 flex-1"><div className="truncate text-[15px]">{d.name}</div><div className="text-[13px] t3">Added {when(d.added)} · last seen {when(d.seen)}</div></div>
                <button className="btn btn-icon btn-ghost" aria-label={`Remove ${d.name}`} onClick={async () => { if (confirm(`Remove ${d.name}? It keeps its own copy but stops syncing until you connect it again.`)) { await postJson("/api/devices/remove", { id: d.id }); load(); } }}><Trash2 size={16} /></button>
              </div>
            ))}
          </div>}
        </>
      ) : <Callout tone="good">This device is connected to your Mac.</Callout>}
      {s?.local && address && (
        <details className="mt-4 text-[14px]">
          <summary className="min-h-[32px] cursor-pointer t2">Put Athlete OS on a new phone</summary>
          <ol className="mt-2 space-y-2 leading-relaxed text-white/85">
            <li>1. Put the phone on the same network as the Mac. Some school, work and public Wi-Fi blocks this; the phone's own hotspot always works.</li>
            <li>2. Open this address in Safari: <b className="break-all">{address}</b></li>
            <li>3. Tap Share › <b>Add to Home Screen</b>, open the new icon and enter a code from here.</li>
          </ol>
          <button className="btn btn-sm mt-3" onClick={() => { navigator.clipboard?.writeText(address); toast("Address copied"); }}>Copy address</button>
          <p className="mt-3 text-[13px] t3">To use the app away from the Mac, do the one-time HTTPS setup in the README first.</p>
        </details>
      )}
    </Card>
  );
}
