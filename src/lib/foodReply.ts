// Free photo estimates: you send the photo to the Claude app with this question, then paste its answer here.
// Nothing goes through Athlete OS, so no API key is needed.
export const PHOTO_PROMPT = `Look at the food in my photo and estimate its calories and macros. Judge portions from the plate, cutlery and packaging, and assume typical French/European products when unsure. Count visible oil, butter and sauces.

Answer with only this JSON in a code block, one entry per food, numbers without units:
[{"name": "Grilled chicken", "serving": "150 g", "kcal": 248, "p": 46, "c": 0, "f": 5.4}]
p = protein, c = carbs, f = fat, all in grams.`;

export interface FoodItemEstimate { name: string; serving: string; kcal: number; p: number; c: number; f: number }

const num = (v: unknown) => { const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/(\d)[\s\u00a0\u202f](?=\d{3})/g, "$1").replace(",", ".")); return Number.isFinite(n) && n >= 0 ? n : 0; };
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Find the food list in a pasted answer, whatever text surrounds it. Null when there isn't one. */
export function parseFoodReply(text: string): FoodItemEstimate[] | null {
  const t = text.replace(/[“”„«»]/g, '"').replace(/\u00a0/g, " ");
  for (const [open, close] of [["[", "]"], ["{", "}"]]) {
    for (let a = t.indexOf(open); a >= 0; a = t.indexOf(open, a + 1)) {
      for (let b = t.lastIndexOf(close); b > a; b = t.lastIndexOf(close, b - 1)) {
        let j: any;
        try { j = JSON.parse(t.slice(a, b + 1)); } catch { continue; }
        const list = Array.isArray(j) ? j : Array.isArray(j?.items) ? j.items : [j];
        const items = list.filter((x: any) => x && typeof x === "object" && x.name && x.kcal !== undefined).slice(0, 40).map((x: any) => ({
          name: String(x.name).slice(0, 80), serving: String(x.serving ?? "1 serving").slice(0, 40),
          kcal: Math.round(num(x.kcal)), p: r1(num(x.p ?? x.protein)), c: r1(num(x.c ?? x.carbs)), f: r1(num(x.f ?? x.fat)),
        }));
        if (items.length) return items;
      }
    }
  }
  return null;
}

/** Copy text, also where the modern clipboard isn't available (http addresses). */
export function copyText(text: string): boolean {
  if (navigator.clipboard && window.isSecureContext) { navigator.clipboard.writeText(text).catch(() => {}); return true; }
  const a = document.createElement("textarea");
  a.value = text; a.style.cssText = "position:fixed;opacity:0;font-size:16px"; a.readOnly = true;
  document.body.appendChild(a); a.select(); a.setSelectionRange(0, text.length);
  const ok = document.execCommand("copy");
  a.remove();
  return ok;
}
