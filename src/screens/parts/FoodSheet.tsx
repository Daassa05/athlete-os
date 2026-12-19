import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, Plus, Search, Sparkles, Star, Trash2, ScanLine, ImageUp, Loader2, Mic } from "lucide-react";
import { db } from "../../db/db";
import type { FoodItem, MealName, Macros } from "../../db/types";
import { Sheet, Tabs, Field, Callout, cx, useToast } from "../../components/ui";
import { parseFoodText, type ParsedItem } from "../../lib/foodbase";
import { aiStatus, askClaude, extractJSON } from "../../lib/ai";
import { today } from "../../lib/dates";

export const MEALS: { id: MealName; label: string }[] = [
  { id: "breakfast", label: "Breakfast" }, { id: "lunch", label: "Lunch" }, { id: "preRun", label: "Pre-run" },
  { id: "postWorkout", label: "Post-workout" }, { id: "dinner", label: "Dinner" }, { id: "snack", label: "Snack" },
];

type Mode = "quick" | "describe" | "scan" | "manual";
const r1 = (v: number) => Math.round(v * 10) / 10;

async function logItems(date: string, meal: MealName, items: (Macros & { name: string; qty: number; serving: string; foodId?: number })[]) {
  const now = Date.now();
  await db.logs.bulkAdd(items.map((i, k) => ({ date, meal, name: i.name, qty: i.qty, serving: i.serving, foodId: i.foodId, kcal: Math.round(i.kcal), p: r1(i.p), c: r1(i.c), f: r1(i.f), createdAt: now + k })));
}
async function bumpFood(id: number) {
  const f = await db.foods.get(id);
  if (f) await db.foods.update(id, { uses: (f.uses || 0) + 1, lastUsed: today() });
}

export function FoodSheet({ open, onClose, date, meal: initialMeal }: { open: boolean; onClose: () => void; date: string; meal: MealName }) {
  const [mode, setMode] = useState<Mode>("quick");
  const [meal, setMeal] = useState<MealName>(initialMeal);
  useEffect(() => { if (open) setMeal(initialMeal); }, [open, initialMeal]);
  const toast = useToast();
  const done = (n: number) => { toast(`Added ${n} item${n > 1 ? "s" : ""} to ${MEALS.find((m) => m.id === meal)!.label.toLowerCase()}`); onClose(); };
  return (
    <Sheet open={open} onClose={onClose} title="Log food" wide>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {MEALS.map((m) => <button key={m.id} className="chip" data-on={meal === m.id} onClick={() => setMeal(m.id)}>{m.label}</button>)}
      </div>
      <Tabs layoutId="food-tabs" value={mode} onChange={setMode} tabs={[{ id: "quick", label: "My foods" }, { id: "describe", label: "Describe" }, { id: "scan", label: "Scan" }, { id: "manual", label: "Manual" }]} />
      {mode === "quick" && <Quick date={date} meal={meal} onDone={done} />}
      {mode === "describe" && <Describe date={date} meal={meal} onDone={done} />}
      {mode === "scan" && <Scan date={date} meal={meal} onDone={done} />}
      {mode === "manual" && <Manual date={date} meal={meal} onDone={done} />}
    </Sheet>
  );
}

/* ---------- Quick: recent, frequent, my foods, saved meals ---------- */
function Quick({ date, meal, onDone }: { date: string; meal: MealName; onDone: (n: number) => void }) {
  const [q, setQ] = useState("");
  const foods = useLiveQuery(() => db.foods.toArray(), []) ?? [];
  const meals = useLiveQuery(() => db.savedMeals.toArray(), []) ?? [];
  const [qty, setQty] = useState<Record<number, number>>({});
  const list = useMemo(() => {
    const s = q.toLowerCase();
    return foods
      .filter((f) => !s || f.name.toLowerCase().includes(s) || f.brand?.toLowerCase().includes(s))
      .sort((a, b) => (b.lastUsed || "").localeCompare(a.lastUsed || "") || (b.uses || 0) - (a.uses || 0));
  }, [foods, q]);
  const recent = list.filter((f) => f.lastUsed).slice(0, 5);
  const rest = list.filter((f) => !recent.includes(f)).sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || b.uses - a.uses);
  const add = async (f: FoodItem) => {
    const n = qty[f.id!] ?? 1;
    await logItems(date, meal, [{ name: f.name, qty: n, serving: f.serving, foodId: f.id, kcal: f.kcal * n, p: f.p * n, c: f.c * n, f: f.f * n }]);
    await bumpFood(f.id!);
    onDone(1);
  };
  const Row = ({ f }: { f: FoodItem }) => (
    <div className="flex items-center gap-3 rounded-2xl px-2 py-2 hover:bg-white/5">
      <button onClick={() => db.foods.update(f.id!, { favorite: !f.favorite })} aria-label="Favourite" className="flex-none"><Star size={16} className={f.favorite ? "fill-amber-300 text-amber-300" : "text-white/25"} /></button>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px]">{f.name}{f.brand && <span className="t3"> · {f.brand}</span>}</div>
        <div className="text-[12px] t3">{f.serving} · {Math.round(f.kcal)} kcal · P {f.p} · C {f.c} · F {f.f}</div>
      </div>
      <input className="input input-num w-14 min-h-[36px] py-1 text-[14px]" inputMode="decimal" value={qty[f.id!] ?? 1} onChange={(e) => setQty({ ...qty, [f.id!]: Number(e.target.value.replace(",", ".")) || 0 })} aria-label="Servings" />
      <button className="btn btn-sm btn-icon" onClick={() => add(f)} aria-label={`Add ${f.name}`}><Plus size={18} /></button>
    </div>
  );
  return (
    <div>
      <div className="relative mb-4">
        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/35" />
        <input className="input pl-10" placeholder="Search my foods" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!q && meals.length > 0 && (
        <div className="mb-4">
          <div className="label mb-2">Saved meals</div>
          <div className="flex flex-wrap gap-2">
            {meals.map((m) => {
              const k = Math.round(m.items.reduce((s, i) => s + i.kcal, 0));
              return <button key={m.id} className="chip" onClick={async () => { await logItems(date, meal, m.items); await db.savedMeals.update(m.id!, { uses: m.uses + 1, lastUsed: today() }); onDone(m.items.length); }}><Plus size={13} />{m.name} <span className="t3">{k}</span></button>;
            })}
          </div>
        </div>
      )}
      {recent.length > 0 && !q && <><div className="label mb-1">Recent</div>{recent.map((f) => <Row key={f.id} f={f} />)}<div className="divider my-3" /></>}
      <div className="label mb-1">{q ? "Results" : "Favourites & frequent"}</div>
      {rest.map((f) => <Row key={f.id} f={f} />)}
      {!list.length && <p className="py-6 text-center text-[14px] t3">No match. Try Describe, Scan or Manual.</p>}
    </div>
  );
}

/* ---------- Describe: AI or offline parser ---------- */
function Describe({ date, meal, onDone }: { date: string; meal: MealName; onDone: (n: number) => void }) {
  const [text, setText] = useState("");
  const [items, setItems] = useState<ParsedItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [saveMine, setSaveMine] = useState(false);
  const estimate = async () => {
    setBusy(true); setNote("");
    try {
      if ((await aiStatus()).ai) {
        const reply = await askClaude({
          system: "You estimate nutrition for food descriptions. Assume typical French/European portions and products when unspecified. Reply with JSON only.",
          messages: [{ role: "user", content: `Estimate calories and macros for each item in: "${text}". Return JSON array: [{"name": string, "serving": string (e.g. "2 eggs", "150 g"), "kcal": number, "p": number, "c": number, "f": number}]. Grams for macros, one decimal. One entry per food item.` }],
          maxTokens: 2000,
        });
        const arr = extractJSON<any[]>(reply);
        setItems(arr.map((x) => ({ name: x.name, serving: x.serving, qty: 1, kcal: Math.round(x.kcal), p: r1(x.p), c: r1(x.c), f: r1(x.f), matched: true })));
        setNote("Estimated by Claude. Check and edit any value before saving.");
      } else throw new Error("offline");
    } catch (e: any) {
      const parsed = parseFoodText(text);
      setItems(parsed);
      const unk = parsed.filter((p) => !p.matched).length;
      setNote(`${e?.message === "offline" ? "No API key: used the built-in food table." : "AI unavailable, used the built-in food table."}${unk ? ` ${unk} item${unk > 1 ? "s" : ""} not recognised: fill in the numbers.` : ""}`);
    }
    setBusy(false);
  };
  const upd = (i: number, k: keyof ParsedItem, v: string) => setItems((xs) => xs!.map((x, j) => (j === i ? { ...x, [k]: k === "name" || k === "serving" ? v : Number(v.replace(",", ".")) || 0 } : x)));
  const total = items?.reduce((s, i) => s + i.kcal, 0) ?? 0;
  const save = async () => {
    const valid = items!.filter((i) => i.name && i.kcal >= 0);
    await logItems(date, meal, valid.map((i) => ({ ...i, qty: 1 })));
    if (saveMine) await db.foods.bulkAdd(valid.map((i) => ({ name: i.name, serving: i.serving, kcal: i.kcal, p: i.p, c: i.c, f: i.f, uses: 1, lastUsed: today() })));
    onDone(valid.length);
  };
  return (
    <div className="space-y-4">
      <Field label="What did you eat?" hint={<span className="flex items-center gap-1"><Mic size={12} /> Tip: tap the microphone on your iPhone keyboard to dictate.</span>}>
        <textarea className="input min-h-[92px] resize-none" placeholder="2 eggs, 4 egg whites, sourdough toast" value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <button className="btn btn-primary w-full" disabled={!text.trim() || busy} onClick={estimate}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />} Estimate</button>
      {note && <Callout tone="info">{note}</Callout>}
      {items && (
        <>
          <div className="space-y-2">
            <div className="hidden grid-cols-[1fr_110px_64px_52px_52px_52px] gap-2 px-1 md:grid">{["Food", "Serving", "kcal", "P", "C", "F"].map((h) => <span key={h} className="label">{h}</span>)}</div>
            {items.map((it, i) => (
              <div key={i} className={cx("grid grid-cols-4 gap-2 rounded-2xl p-2 md:grid-cols-[1fr_110px_64px_52px_52px_52px] md:p-0", !it.matched && "ring-1 ring-amber-300/40")}>
                <input className="input col-span-4 md:col-span-1" value={it.name} onChange={(e) => upd(i, "name", e.target.value)} />
                <input className="input col-span-4 md:col-span-1" value={it.serving} onChange={(e) => upd(i, "serving", e.target.value)} />
                {(["kcal", "p", "c", "f"] as const).map((k) => <input key={k} className="input input-num" inputMode="decimal" aria-label={k} value={it[k]} onChange={(e) => upd(i, k, e.target.value)} />)}
              </div>
            ))}
          </div>
          <label className="flex items-center gap-2 text-[14px] t2"><input type="checkbox" checked={saveMine} onChange={(e) => setSaveMine(e.target.checked)} /> Also save to My foods</label>
          <button className="btn btn-primary w-full" onClick={save}>Save {items.length} items · {Math.round(total)} kcal</button>
        </>
      )}
    </div>
  );
}

/* ---------- Scan: camera barcode + Open Food Facts ---------- */
interface OffProduct { name: string; brand?: string; code: string; per100: Macros; servingG?: number }
async function lookupBarcode(code: string): Promise<OffProduct | null> {
  const local = await db.foods.where("barcode").equals(code).first();
  if (local) return { name: local.name, brand: local.brand, code, servingG: local.servingG, per100: local.servingG ? { kcal: (local.kcal / local.servingG) * 100, p: (local.p / local.servingG) * 100, c: (local.c / local.servingG) * 100, f: (local.f / local.servingG) * 100 } : local };
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_fr,brands,nutriments,serving_quantity`);
  const j = await r.json();
  if (j.status !== 1 || !j.product) return null;
  const n = j.product.nutriments || {};
  return {
    name: j.product.product_name_fr || j.product.product_name || "Unknown product", brand: j.product.brands?.split(",")[0], code,
    servingG: Number(j.product.serving_quantity) || undefined,
    per100: { kcal: n["energy-kcal_100g"] ?? (n["energy_100g"] ? n["energy_100g"] / 4.184 : 0), p: n.proteins_100g ?? 0, c: n.carbohydrates_100g ?? 0, f: n.fat_100g ?? 0 },
  };
}

function Scan({ date, meal, onDone }: { date: string; meal: MealName; onDone: (n: number) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const ctrl = useRef<{ stop: () => void } | null>(null);
  const [scanning, setScanning] = useState(false);
  const [code, setCode] = useState("");
  const [prod, setProd] = useState<OffProduct | null>(null);
  const [grams, setGrams] = useState("100");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const camOk = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && window.isSecureContext;

  const stop = () => { ctrl.current?.stop(); ctrl.current = null; setScanning(false); };
  useEffect(() => stop, []);
  const found = async (c: string) => {
    stop(); setCode(c); setBusy(true); setErr("");
    try {
      const p = await lookupBarcode(c);
      if (!p) setErr(`Barcode ${c} is not in Open Food Facts. Use Manual to add it.`);
      else { setProd(p); setGrams(String(p.servingG ?? 100)); if ("vibrate" in navigator) navigator.vibrate(60); }
    } catch { setErr("Could not reach Open Food Facts (are you online?)."); }
    setBusy(false);
  };
  const start = async () => {
    setErr(""); setProd(null);
    const { BrowserMultiFormatReader } = await import("@zxing/browser");
    const reader = new BrowserMultiFormatReader();
    setScanning(true);
    try {
      ctrl.current = await reader.decodeFromConstraints({ video: { facingMode: "environment" } }, videoRef.current!, (res) => { if (res) found(res.getText()); });
    } catch (e: any) { setScanning(false); setErr("Camera not available: " + (e?.message || e)); }
  };
  const fromPhoto = async (file: File) => {
    setErr(""); setBusy(true);
    try {
      const { BrowserMultiFormatReader } = await import("@zxing/browser");
      const url = URL.createObjectURL(file);
      const res = await new BrowserMultiFormatReader().decodeFromImageUrl(url);
      URL.revokeObjectURL(url);
      await found(res.getText());
    } catch { setErr("No barcode found in that photo. Get closer, fill the frame, and avoid glare."); setBusy(false); }
  };
  const g = Number(grams) || 0;
  const m = prod ? { kcal: (prod.per100.kcal * g) / 100, p: (prod.per100.p * g) / 100, c: (prod.per100.c * g) / 100, f: (prod.per100.f * g) / 100 } : null;
  const add = async () => {
    if (!prod || !m) return;
    let food = await db.foods.where("barcode").equals(prod.code).first();
    if (!food) {
      const sg = prod.servingG ?? 100;
      const id = await db.foods.add({ name: prod.name, brand: prod.brand, barcode: prod.code, serving: `${sg} g`, servingG: sg, kcal: Math.round((prod.per100.kcal * sg) / 100), p: r1((prod.per100.p * sg) / 100), c: r1((prod.per100.c * sg) / 100), f: r1((prod.per100.f * sg) / 100), uses: 0 });
      food = await db.foods.get(id);
    }
    await logItems(date, meal, [{ name: prod.name, qty: 1, serving: `${g} g`, foodId: food!.id, ...m }]);
    await bumpFood(food!.id!);
    onDone(1);
  };

  return (
    <div className="space-y-4">
      {!prod && (
        <>
          <div className={cx("relative overflow-hidden rounded-3xl border border-white/10 bg-black/40", scanning ? "aspect-[4/3]" : "hidden")}>
            <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />
            <div className="pointer-events-none absolute inset-x-10 top-1/2 h-24 -translate-y-1/2 rounded-2xl border-2 border-white/70 shadow-[0_0_0_9999px_rgba(0,0,0,.35)]" />
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            {camOk ? (
              <button className="btn btn-primary" onClick={scanning ? stop : start}><ScanLine size={17} />{scanning ? "Stop camera" : "Scan with camera"}</button>
            ) : null}
            <label className="btn cursor-pointer"><ImageUp size={17} /> Take a photo of the barcode<input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => e.target.files?.[0] && fromPhoto(e.target.files[0])} /></label>
          </div>
          {!camOk && <Callout tone="info">Live scanning needs HTTPS on the iPhone. The photo option works everywhere: snap the barcode and it is read automatically. See the README to enable HTTPS.</Callout>}
          <div className="flex gap-2">
            <input className="input" inputMode="numeric" placeholder="…or type the barcode digits" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
            <button className="btn" disabled={code.length < 6 || busy} onClick={() => found(code)}>{busy ? <Loader2 size={16} className="animate-spin" /> : "Look up"}</button>
          </div>
        </>
      )}
      {err && <Callout tone="warn">{err}</Callout>}
      {prod && m && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-white/5 p-4">
            <div className="text-[17px] font-semibold">{prod.name}</div>
            <div className="text-[13px] t3">{prod.brand} · {prod.code} · per 100 g: {Math.round(prod.per100.kcal)} kcal, P {r1(prod.per100.p)}, C {r1(prod.per100.c)}, F {r1(prod.per100.f)}</div>
          </div>
          <Field label="Amount (g or ml)"><input className="input" inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value)} /></Field>
          <div className="grid grid-cols-4 gap-2 text-center">
            {[["kcal", m.kcal, 0], ["Protein", m.p, 1], ["Carbs", m.c, 1], ["Fat", m.f, 1]].map(([l, v, d]) => <div key={l as string} className="rounded-2xl bg-white/5 py-3"><div className="num text-[22px]">{(v as number).toFixed(d as number)}</div><div className="label mt-1">{l}</div></div>)}
          </div>
          <div className="flex gap-2"><button className="btn flex-1" onClick={() => { setProd(null); setCode(""); }}>Scan another</button><button className="btn btn-primary flex-1" onClick={add}>Add</button></div>
        </div>
      )}
    </div>
  );
}

/* ---------- Manual ---------- */
function Manual({ date, meal, onDone }: { date: string; meal: MealName; onDone: (n: number) => void }) {
  const [v, setV] = useState({ name: "", serving: "1 serving", kcal: "", p: "", c: "", f: "" });
  const [mine, setMine] = useState(true);
  const n = (s: string) => Number(s.replace(",", ".")) || 0;
  const save = async () => {
    const item = { name: v.name, serving: v.serving, kcal: n(v.kcal), p: n(v.p), c: n(v.c), f: n(v.f) };
    let foodId: number | undefined;
    if (mine) foodId = await db.foods.add({ ...item, uses: 1, lastUsed: today() });
    await logItems(date, meal, [{ ...item, qty: 1, foodId }]);
    onDone(1);
  };
  return (
    <div className="space-y-3">
      <Field label="Name"><input className="input" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="e.g. Tarte flambée" /></Field>
      <Field label="Serving"><input className="input" value={v.serving} onChange={(e) => setV({ ...v, serving: e.target.value })} /></Field>
      <div className="grid grid-cols-4 gap-2">
        {(["kcal", "p", "c", "f"] as const).map((k) => <Field key={k} label={{ kcal: "kcal", p: "Protein", c: "Carbs", f: "Fat" }[k]}><input className="input input-num" inputMode="decimal" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Field>)}
      </div>
      {v.kcal === "" && (v.p || v.c || v.f) && <button className="text-[13px] text-sky-300" onClick={() => setV({ ...v, kcal: String(Math.round(n(v.p) * 4 + n(v.c) * 4 + n(v.f) * 9)) })}>Calculate kcal from macros</button>}
      <label className="flex items-center gap-2 text-[14px] t2"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Save to My foods for one-tap logging</label>
      <button className="btn btn-primary w-full" disabled={!v.name || v.kcal === ""} onClick={save}><Plus size={16} /> Add</button>
    </div>
  );
}

export const _icons = { Camera, Trash2 };
