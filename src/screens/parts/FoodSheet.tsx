import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useMemo, useRef, useState } from "react";
import { ClipboardPaste, ExternalLink, Flashlight, History, Plus, Search, Sparkles, Star, ScanLine, ImageUp, Loader2, Mic, X } from "lucide-react";
import { db } from "../../db/db";
import type { FoodItem, MealName, Macros } from "../../db/types";
import { Sheet, Tabs, Field, NumInput, Callout, cx, useToast } from "../../components/ui";
import { parseFoodText, type ParsedItem } from "../../lib/foodbase";
import { aiStatus, askClaude, extractJSON } from "../../lib/ai";
import { addDays, today } from "../../lib/dates";
import { barcodeKey, isShopCode, readBarcode, scanCamera } from "../../lib/barcode";
import { bumpFood, copyLogs, logItems, MEALS, per100, r1 } from "../../lib/foodLog";
import { copyText, parseFoodReply, PHOTO_PROMPT } from "../../lib/foodReply";

export { MEALS };
type Mode = "quick" | "photo" | "scan" | "describe" | "manual";
type Props = { date: string; meal: MealName; onDone: (n: number) => void };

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
      <Tabs layoutId="food-tabs" value={mode} onChange={setMode} tabs={[{ id: "quick", label: "My foods" }, { id: "photo", label: "Photo" }, { id: "scan", label: "Scan" }, { id: "describe", label: "Describe" }, { id: "manual", label: "Manual" }]} />
      {mode === "quick" && <Quick date={date} meal={meal} onDone={done} />}
      {mode === "photo" && <Photo date={date} meal={meal} onDone={done} />}
      {mode === "describe" && <Describe date={date} meal={meal} onDone={done} />}
      {mode === "scan" && <Scan date={date} meal={meal} onDone={done} />}
      {mode === "manual" && <Manual date={date} meal={meal} onDone={done} />}
    </Sheet>
  );
}

/* ---------- Quick: recent, frequent, my foods, saved meals ---------- */
function Quick({ date, meal, onDone }: Props) {
  const [q, setQ] = useState("");
  const foods = useLiveQuery(() => db.foods.toArray(), []) ?? [];
  const meals = useLiveQuery(() => db.savedMeals.toArray(), []) ?? [];
  const yesterday = useLiveQuery(async () => (await db.logs.where("date").equals(addDays(date, -1)).toArray()).filter((l) => l.meal === meal), [date, meal]) ?? [];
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
  // A plain function, not a component: otherwise the servings box would lose focus on every key.
  const row = (f: FoodItem) => (
    <div key={f.id} className="flex items-center gap-3 rounded-2xl px-2 py-2 hover:bg-white/5">
      <button onClick={() => db.foods.update(f.id!, { favorite: !f.favorite })} aria-label="Favourite" aria-pressed={!!f.favorite} className="-m-1 flex h-11 w-9 flex-none items-center justify-center"><Star size={16} className={f.favorite ? "fill-amber-300 text-amber-300" : "text-white/25"} /></button>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px]">{f.name}{f.brand && <span className="t3"> · {f.brand}</span>}</div>
        <div className="text-[13px] t3">{f.serving} · {Math.round(f.kcal)} kcal · P {f.p} · C {f.c} · F {f.f}</div>
      </div>
      <NumInput className="input-num w-14 " value={qty[f.id!] ?? 1} onValue={(n) => setQty({ ...qty, [f.id!]: n ?? 0 })} aria-label="Servings" />
      <button className="btn btn-sm btn-icon" onClick={() => add(f)} aria-label={`Add ${f.name}`}><Plus size={18} /></button>
    </div>
  );
  return (
    <div>
      <div className="relative mb-4">
        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/35" />
        <input className="input pl-10" placeholder="Search my foods" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {!q && yesterday.length > 0 && (
        <button className="btn mb-4 h-auto w-full justify-start py-2.5 text-left" onClick={async () => { await copyLogs(date, meal, yesterday); onDone(yesterday.length); }}>
          <History size={18} className="flex-none text-sky-300" />
          <span className="min-w-0"><span className="block">Same as yesterday · {Math.round(yesterday.reduce((s, i) => s + i.kcal, 0))} kcal</span><span className="block truncate text-[13px] font-normal t3">{yesterday.map((i) => i.name).join(", ")}</span></span>
        </button>
      )}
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
      {recent.length > 0 && !q && <><div className="label mb-1">Recent</div>{recent.map(row)}<div className="divider my-3" /></>}
      <div className="label mb-1">{q ? "Results" : "Favourites & frequent"}</div>
      {rest.map(row)}
      {!list.length && <p className="py-6 text-center text-[14px] t3">No match. Try Describe, Scan or Manual.</p>}
    </div>
  );
}

/* ---------- Describe: AI or offline parser ---------- */
function Describe({ date, meal, onDone }: Props) {
  const [text, setText] = useState("");
  const [items, setItems] = useState<ParsedItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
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
      setNote(`${e?.message === "offline" ? "Used the built-in food table." : "AI unavailable, used the built-in food table."}${unk ? ` ${unk} item${unk > 1 ? "s" : ""} not recognised: fill in the numbers.` : ""}`);
    }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <Field label="What did you eat?" hint={<span className="flex items-center gap-1"><Mic size={12} /> Tip: tap the microphone on your iPhone keyboard to dictate.</span>}>
        <textarea className="input min-h-[92px] resize-none" placeholder="2 eggs, 4 egg whites, sourdough toast" value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <button className="btn btn-primary w-full" disabled={!text.trim() || busy} onClick={estimate}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Sparkles size={16} />} Estimate</button>
      {note && <Callout tone="info">{note}</Callout>}
      {items && <ItemsEditor items={items} setItems={setItems} date={date} meal={meal} onDone={onDone} />}
    </div>
  );
}

/** Check and correct estimated items before saving them. */
function ItemsEditor({ items, setItems, date, meal, onDone }: Props & { items: ParsedItem[]; setItems: (x: ParsedItem[]) => void }) {
  const [saveMine, setSaveMine] = useState(false);
  const upd = (i: number, k: "name" | "serving", v: string) => setItems(items.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const total = items.reduce((s, i) => s + i.kcal, 0);
  const save = async () => {
    const valid = items.filter((i) => i.name && i.kcal >= 0);
    await logItems(date, meal, valid.map((i) => ({ ...i, qty: 1 })));
    if (saveMine) await db.foods.bulkAdd(valid.map((i) => ({ name: i.name, serving: i.serving, kcal: i.kcal, p: i.p, c: i.c, f: i.f, uses: 1, lastUsed: today() })));
    onDone(valid.length);
  };
  return (
    <>
      <div className="space-y-3">
        <div className="hidden grid-cols-[1fr_110px_72px_60px_60px_60px_40px] gap-2 px-1 md:grid">{["Food", "Serving", "kcal", "Protein", "Carbs", "Fat"].map((h) => <span key={h} className="label !tracking-normal">{h}</span>)}</div>
        {items.map((it, i) => (
          <div key={`${i}/${items.length}`} className={cx("grid grid-cols-4 gap-2 rounded-2xl bg-white/[.03] p-2 md:grid-cols-[1fr_110px_72px_60px_60px_60px_40px] md:bg-transparent md:p-0", !it.matched && "ring-1 ring-amber-300/40")}>
            <input className="input col-span-4 md:col-span-1" aria-label="Food" value={it.name} onChange={(e) => upd(i, "name", e.target.value)} />
            <input className="input col-span-3 md:col-span-1" aria-label="Serving" value={it.serving} onChange={(e) => upd(i, "serving", e.target.value)} />
            <button className="btn btn-ghost px-0 md:order-last" onClick={() => setItems(items.filter((_, j) => j !== i))} aria-label={`Remove ${it.name || "item"}`}><X size={17} /></button>
            {(["kcal", "p", "c", "f"] as const).map((k) => (
              <label key={k} className="block">
                <NumInput className="input-num" aria-label={k} value={it[k]} onValue={(n) => setItems(items.map((x, j) => (j === i ? { ...x, [k]: n ?? 0 } : x)))} />
                <span className="mt-0.5 block text-center text-[13px] t3 md:hidden">{{ kcal: "kcal", p: "protein", c: "carbs", f: "fat" }[k]}</span>
              </label>
            ))}
          </div>
        ))}
      </div>
      <label className="flex min-h-[44px] items-center gap-2 text-[14px] t2"><input type="checkbox" checked={saveMine} onChange={(e) => setSaveMine(e.target.checked)} /> Also save to My foods</label>
      <button className="btn btn-primary w-full" disabled={!items.length} onClick={save}>Save {items.length} item{items.length === 1 ? "" : "s"} · {Math.round(total)} kcal</button>
    </>
  );
}

/* ---------- Photo: your own Claude app does the looking, for free ---------- */
function Photo({ date, meal, onDone }: Props) {
  const [text, setText] = useState("");
  const [items, setItems] = useState<ParsedItem[] | null>(null);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const canPaste = !!navigator.clipboard?.readText && window.isSecureContext;
  const read = (t: string) => {
    setText(t); setErr("");
    if (!t.trim()) return;
    const found = parseFoodReply(t);
    if (found) setItems(found.map((x) => ({ ...x, qty: 1, matched: true })));
    else setErr("I couldn't find the food list in that text. Copy Claude's whole answer, including the part with the curly brackets.");
  };
  if (items) return (
    <div className="space-y-4">
      <Callout tone="info">These are estimates from a photo, often 20% off or more. Oil, sauces and portion sizes are the usual culprits, so fix what looks wrong.</Callout>
      <ItemsEditor items={items} setItems={setItems} date={date} meal={meal} onDone={onDone} />
      <button className="btn btn-ghost w-full" onClick={() => { setItems(null); setText(""); }}>Start again</button>
    </div>
  );
  return (
    <div className="space-y-4">
      <p className="text-[15px] leading-relaxed t2">Uses your own Claude app instead of a paid key. A free account is enough.</p>
      <div className="rounded-2xl bg-white/5 p-4">
        <div className="mb-3 text-[15px] leading-relaxed"><b>1.</b> Copy the question, paste it into Claude and add your food photo.</div>
        <a className="btn btn-primary w-full" href="https://claude.ai/new" target="_blank" rel="noreferrer" onClick={() => setCopied(copyText(PHOTO_PROMPT))}><ExternalLink size={16} /> Copy question and open Claude</a>
        {copied && <p className="mt-2 text-[13px] text-emerald-300">Question copied. Paste it in Claude.</p>}
      </div>
      <div className="rounded-2xl bg-white/5 p-4">
        <div className="mb-3 text-[15px] leading-relaxed"><b>2.</b> Copy Claude's answer, come back and paste it here.</div>
        {canPaste && <button className="btn mb-2 w-full" onClick={async () => { try { read(await navigator.clipboard.readText()); } catch { setErr("Your browser didn't allow pasting. Hold your finger in the box below and choose Paste."); } }}><ClipboardPaste size={16} /> Paste answer</button>}
        <textarea className="input min-h-[80px] resize-none" aria-label="Claude's answer" placeholder={canPaste ? "…or paste it in this box" : "Paste it in this box"} value={text} onChange={(e) => read(e.target.value)} />
      </div>
      {err && <Callout tone="warn">{err}</Callout>}
      <p className="text-[13px] t3">The photo goes to Claude under your own account, like any chat. Athlete OS never sees it.</p>
    </div>
  );
}

/* ---------- Scan: camera barcode + Open Food Facts ---------- */
interface Product { name: string; brand?: string; code: string; per100: Macros; servingG?: number; saved?: boolean }
type Lookup = { found: Product } | { missing: true; name?: string; brand?: string };

async function lookupBarcode(code: string): Promise<Lookup> {
  const mine = (await db.foods.where("barcode").equals(barcodeKey(code)).first()) ?? (await db.foods.where("barcode").equals(code).first());
  if (mine) return { found: { name: mine.name, brand: mine.brand, code, servingG: mine.servingG, per100: per100(mine), saved: true } };
  if (isShopCode(code.padStart(13, "0"))) return { missing: true }; // printed by the shop: no public database has it
  const ctl = new AbortController(); setTimeout(() => ctl.abort(), 12_000);
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_fr,brands,nutriments,serving_quantity`, { signal: ctl.signal });
  if (!r.ok && r.status !== 404) throw new Error("busy");
  const j = await r.json().catch(() => ({}));
  if (j.status !== 1 || !j.product) return { missing: true };
  const n = j.product.nutriments || {};
  const name = j.product.product_name_fr || j.product.product_name, brand = j.product.brands?.split(",")[0];
  const kcal = n["energy-kcal_100g"] ?? (n["energy_100g"] ? n["energy_100g"] / 4.184 : undefined);
  if (!name || kcal === undefined) return { missing: true, name, brand }; // listed, but without its nutrition values
  return { found: { name, brand, code, servingG: Number(j.product.serving_quantity) || undefined, per100: { kcal, p: n.proteins_100g ?? 0, c: n.carbohydrates_100g ?? 0, f: n.fat_100g ?? 0 } } };
}

function Scan({ date, meal, onDone }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const ctrl = useRef<{ stop: () => void; torch?: (on: boolean) => Promise<void> } | null>(null);
  const gone = useRef(false);
  const [scanning, setScanning] = useState(false);
  const [torch, setTorch] = useState<boolean | null>(null);
  const [code, setCode] = useState("");
  const [prod, setProd] = useState<Product | null>(null);
  const [add1, setAdd1] = useState<{ code: string; name?: string; brand?: string; offline?: boolean } | null>(null);
  const [grams, setGrams] = useState("100");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const camOk = !!navigator.mediaDevices?.getUserMedia && window.isSecureContext;

  const stop = () => { ctrl.current?.stop(); ctrl.current = null; setScanning(false); setTorch(null); };
  useEffect(() => { gone.current = false; return () => { gone.current = true; ctrl.current?.stop(); }; }, []);
  const show = (p: Product) => { setProd(p); setGrams(String(p.servingG ?? 100)); };
  const found = async (c: string) => {
    stop(); setCode(c); setBusy(true); setErr("");
    if ("vibrate" in navigator) navigator.vibrate(60);
    try {
      const r = await lookupBarcode(c);
      if ("found" in r) show(r.found); else setAdd1({ code: c, name: r.name, brand: r.brand });
    } catch { setAdd1({ code: c, offline: true }); }
    setBusy(false);
  };
  const start = async () => {
    setErr(""); setProd(null); setScanning(true);
    try {
      const c = await scanCamera(videoRef.current!, found);
      if (gone.current) return c.stop(); // closed while the camera was starting
      ctrl.current = c;
      setTorch(c.torch ? false : null);
    } catch (e: any) {
      setScanning(false);
      setErr(e?.name === "NotAllowedError" ? "The camera is blocked. Allow it for this app in your phone's settings, or take a photo instead." : "The camera didn't start. Take a photo of the barcode instead.");
    }
  };
  const fromPhoto = async (file: File) => {
    setErr(""); setBusy(true);
    const c = await readBarcode(file).catch(() => null);
    if (c) return found(c);
    setErr("No barcode found in that photo. Hold the phone 15–20 cm away, fill the width with the code and avoid glare."); setBusy(false);
  };
  const g = Number(grams) || 0;
  const m = prod ? { kcal: (prod.per100.kcal * g) / 100, p: (prod.per100.p * g) / 100, c: (prod.per100.c * g) / 100, f: (prod.per100.f * g) / 100 } : null;
  const add = async () => {
    if (!prod || !m) return;
    let food = (await db.foods.where("barcode").equals(barcodeKey(prod.code)).first()) ?? (await db.foods.where("barcode").equals(prod.code).first());
    if (!food) {
      const sg = prod.servingG ?? 100;
      const id = await db.foods.add({ name: prod.name, brand: prod.brand, barcode: barcodeKey(prod.code), serving: `${sg} g`, servingG: sg, kcal: Math.round((prod.per100.kcal * sg) / 100), p: r1((prod.per100.p * sg) / 100), c: r1((prod.per100.c * sg) / 100), f: r1((prod.per100.f * sg) / 100), uses: 0 });
      food = await db.foods.get(id);
    }
    await logItems(date, meal, [{ name: prod.name, qty: 1, serving: `${g} g`, foodId: food!.id, ...m }]);
    await bumpFood(food!.id!);
    onDone(1);
  };

  if (add1 && !prod) return <NewProduct {...add1} onBack={() => { setAdd1(null); setCode(""); }} onSaved={(p) => { setAdd1(null); show(p); }} />;
  return (
    <div className="space-y-4">
      {!prod && (
        <>
          <div className={cx("relative overflow-hidden rounded-3xl border border-white/10 bg-black/40", scanning ? "aspect-[4/3]" : "hidden")}>
            <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />
            <div className="pointer-events-none absolute inset-x-10 top-1/2 h-24 -translate-y-1/2 rounded-2xl border-2 border-white/70 shadow-[0_0_0_9999px_rgba(0,0,0,.35)]" />
            {torch !== null && <button className="btn btn-icon absolute bottom-3 right-3 bg-black/50" aria-label="Torch" aria-pressed={torch} onClick={() => { ctrl.current?.torch?.(!torch).then(() => setTorch(!torch)).catch(() => {}); }}><Flashlight size={18} className={torch ? "text-amber-300" : ""} /></button>}
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            {camOk ? (
              <button className="btn btn-primary" onClick={scanning ? stop : start}><ScanLine size={17} />{scanning ? "Stop camera" : "Scan with camera"}</button>
            ) : null}
            <label className="btn cursor-pointer"><ImageUp size={17} /> Take a photo of the barcode<input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) fromPhoto(f); }} /></label>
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
            <div className="text-[13px] t3">{[prod.brand, prod.saved ? "from My foods" : prod.code].filter(Boolean).join(" · ")} · per 100 g: {Math.round(prod.per100.kcal)} kcal, P {r1(prod.per100.p)}, C {r1(prod.per100.c)}, F {r1(prod.per100.f)}</div>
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

/** A barcode nobody knows: type the label once, and the next scan finds it. */
function NewProduct({ code, name, brand, offline, onBack, onSaved }: { code: string; name?: string; brand?: string; offline?: boolean; onBack: () => void; onSaved: (p: Product) => void }) {
  const [v, setV] = useState({ name: name ?? "", kcal: "", p: "", c: "", f: "", g: "" });
  const n = (s: string) => Number(s.replace(",", ".")) || 0;
  const shop = isShopCode(code.padStart(13, "0"));
  const save = async () => {
    const m = { kcal: n(v.kcal), p: n(v.p), c: n(v.c), f: n(v.f) }, sg = n(v.g) || 100, k = sg / 100;
    await db.foods.add({ name: v.name.trim(), brand, barcode: barcodeKey(code), serving: `${sg} g`, servingG: sg, kcal: Math.round(m.kcal * k), p: r1(m.p * k), c: r1(m.c * k), f: r1(m.f * k), uses: 0 });
    onSaved({ name: v.name.trim(), brand, code, servingG: sg, per100: m, saved: true });
  };
  return (
    <div className="space-y-4">
      <Callout tone="info">{offline ? "Couldn't reach the food database just now." : shop ? "This barcode is printed by the shop, so no food database knows it." : "The food database doesn't have the values for this product."} Copy the values from the label once and the next scan will find it.</Callout>
      <Field label="Name"><input className="input" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="e.g. Baguette tradition" /></Field>
      <div>
        <div className="label mb-1.5">Per 100 g, from the label</div>
        <div className="grid grid-cols-4 gap-2">
          {(["kcal", "p", "c", "f"] as const).map((k) => <Field key={k} label={{ kcal: "kcal", p: "Protein", c: "Carbs", f: "Fat" }[k]}><input className="input input-num" inputMode="decimal" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></Field>)}
        </div>
      </div>
      <Field label="Your usual portion (g)" hint="Optional. You can change it each time."><input className="input" inputMode="decimal" placeholder="100" value={v.g} onChange={(e) => setV({ ...v, g: e.target.value })} /></Field>
      <div className="flex gap-2"><button className="btn flex-1" onClick={onBack}>Back</button><button className="btn btn-primary flex-1" disabled={!v.name.trim() || v.kcal === ""} onClick={save}>Save product</button></div>
    </div>
  );
}

/* ---------- Manual ---------- */
function Manual({ date, meal, onDone }: Props) {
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
