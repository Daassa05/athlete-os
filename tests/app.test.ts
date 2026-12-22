import assert from "node:assert/strict";
import { test } from "node:test";
import { barcodeKey } from "../src/lib/barcode.ts";
import { adaptiveTdee, targetsFor, weightTrend } from "../src/lib/calc.ts";
import { addDays } from "../src/lib/dates.ts";
import { parseFoodText } from "../src/lib/foodbase.ts";
import { parseFoodReply, PHOTO_PROMPT } from "../src/lib/foodReply.ts";
import { fromStravaCsv } from "../src/lib/runImport.ts";

const profile: any = { sex: "male", age: 21, heightCm: 172, kcalTarget: 2600, kcalMin: 2500, kcalMax: 2700, proteinTarget: 170, fatMin: 60, carbCycling: true, initialTdee: 3000, rateMinKg: 0.3, rateMaxKg: 0.6, kcalFloor: 2100 };

test("shop barcodes match whatever the pack's price or weight", () => {
  assert.equal(barcodeKey("2612345001250"), barcodeKey("2612345003998"));
  assert.notEqual(barcodeKey("2612345001250"), barcodeKey("2612346001250"));
  assert.equal(barcodeKey("012345678905"), "0012345678905");
  assert.equal(barcodeKey("3017620422003"), "3017620422003");
});

test("reads the food list from a pasted Claude answer", () => {
  const one = '[{"name":"Rice","serving":"200 g","kcal":260,"p":5.4,"c":56,"f":0.6}]';
  for (const t of [one, "Here you go [estimate]:\n```json\n" + one + "\n```\nPortions [approx].", one.replace(/"/g, "“"), `{"items": ${one}}`]) assert.equal(parseFoodReply(t)?.[0].kcal, 260, t);
  assert.deepEqual(parseFoodReply('{"name":"Pain","kcal":"1 250 kcal","protein":"8,5 g","carbs":50,"fat":-2}'), [{ name: "Pain", serving: "1 serving", kcal: 1250, p: 8.5, c: 50, f: 0 }]);
  for (const t of ["", "About 500 kcal", "[1,2]", "{}", "[{]"]) assert.equal(parseFoodReply(t), null);
  assert.equal(parseFoodReply(PHOTO_PROMPT)?.length, 1);
});

test("the built-in food table understands a simple meal", () => {
  const r = parseFoodText("2 eggs, 150 g chicken breast");
  assert.equal(r.length, 2);
  assert.ok(r.every((x) => x.matched && x.kcal > 100 && x.kcal < 400));
});

test("daily targets keep protein and add up to the calories", () => {
  for (const d of ["high", "normal", "rest"] as const) {
    const t = targetsFor(profile, d);
    assert.equal(t.p, 170);
    assert.ok(t.f >= 60);
    assert.ok(Math.abs(t.p * 4 + t.c * 4 + t.f * 9 - t.kcal) < 30, `${d}: ${JSON.stringify(t)}`);
  }
});

test("the adaptive target learns from intake and weight, and respects the floor", () => {
  const end = "2026-12-20";
  const days = Array.from({ length: 28 }, (_, i) => addDays(end, i - 27));
  const weights: any = days.map((date, i) => ({ date, kg: 80 - i * (0.5 / 7) }));
  const logs: any = days.map((date) => ({ date, meal: "lunch", kcal: 2500, p: 170, c: 250, f: 80 }));
  const e = adaptiveTdee(weights, logs, profile, end);
  assert.ok(e.tdee > 2700 && e.tdee < 3250, String(e.tdee)); // 2500 eaten + 550 a day from 0.5 kg a week
  assert.ok(adaptiveTdee(weights, logs.map((l: any) => ({ ...l, kcal: 1200 })), { ...profile, initialTdee: 1800 }, end).suggestedKcal >= 2100);
  assert.ok(Math.abs(weightTrend(weights, undefined, end).at(-1)!.trend - 78.3) < 0.3);
});

test("imports runs from Strava's file and skips other sports", () => {
  const csv = 'Activity ID,Activity Date,Activity Name,Activity Type,Elapsed Time,Distance,Moving Time\n1,"Dec 1, 2026, 7:00:00 AM",Morning Run,Run,3000,8.00,2950\n2,"Dec 2, 2026, 7:00:00 AM",Ride,Ride,3000,20.00,2950\n';
  const { acts } = fromStravaCsv(csv) as any;
  assert.equal(acts.length, 1);
  assert.equal(Math.round(acts[0].distance), 8000);
});
