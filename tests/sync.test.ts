import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Store, type Op } from "../server/store.ts";
import { Backups, toPrune } from "../server/backups.ts";

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), "ao-"));
const snap = (data: any = {}) => ({ app: "athlete-os", version: 1, data: { profile: [{ id: "me", name: "A" }], ...data } });
const T = Date.now() - 100_000;
function fresh(data?: any) { const d = dir(); const s = new Store(d); s.replace(snap(data)); return { d, s, start: s.rev }; }
const put = (t: string, row: any, at: number, f?: Record<string, number>): Op => ({ t, k: row.id ?? row.date, op: "put", row, at, f });
const get = (s: Store, t: string, id: any) => s.rows(t).find((r) => (r.id ?? r.date) === id);

test("the newest edit wins even when the older one syncs last", () => {
  const { s, start } = fresh();
  s.sync(start, [put("logs", { id: 1, kcal: 500 }, T + 50)]);
  const r: any = s.sync(start, [put("logs", { id: 1, kcal: 300 }, T)]);
  assert.equal(get(s, "logs", 1).kcal, 500);
  assert.deepEqual(r.ops, [{ t: "logs", k: 1, op: "put", row: { id: 1, kcal: 500 } }], "the late device gets the winning version");
});

test("edits to different fields of one record are combined", () => {
  const { s } = fresh();
  s.sync(s.rev, [put("checklist", { date: "2026-12-01" }, T)]);
  const r = s.rev;
  s.sync(r, [put("checklist", { date: "2026-12-01", water: true }, T + 20, { water: T + 20 })]);
  const back: any = s.sync(r, [put("checklist", { date: "2026-12-01", creatine: true }, T + 10, { creatine: T + 10 })]);
  assert.deepEqual(get(s, "checklist", "2026-12-01"), { date: "2026-12-01", water: true, creatine: true });
  assert.equal(back.ops.length, 1);
  assert.equal(back.ops[0].row.water, true);
});

test("a whole-record save keeps a field that was changed later elsewhere", () => {
  const { s } = fresh();
  s.sync(s.rev, [put("checklist", { date: "2026-12-01", water: false }, T)]);
  s.sync(s.rev, [put("checklist", { date: "2026-12-01", water: true }, T + 30, { water: T + 30 })]);
  s.sync(s.rev, [put("checklist", { date: "2026-12-01", water: false, creatine: true }, T + 10)]);
  assert.deepEqual(get(s, "checklist", "2026-12-01"), { date: "2026-12-01", water: true, creatine: true });
});

test("clearing a field syncs too", () => {
  const { s } = fresh();
  s.sync(s.rev, [put("runs", { id: 5, km: 8, notes: "x" }, T)]);
  s.sync(s.rev, [put("runs", { id: 5, km: 8 }, T + 5, { notes: T + 5 })]);
  assert.deepEqual(get(s, "runs", 5), { id: 5, km: 8 });
});

test("deletes and edits: whichever happened last wins", () => {
  const { s } = fresh();
  s.sync(s.rev, [put("logs", { id: 1, kcal: 1 }, T), put("logs", { id: 2, kcal: 1 }, T)]);
  s.sync(s.rev, [{ t: "logs", k: 1, op: "del", at: T + 50 }, { t: "logs", k: 2, op: "del", at: T + 50 }]);
  const old: any = s.sync(s.rev, [put("logs", { id: 1, kcal: 9 }, T + 10)]);
  assert.equal(get(s, "logs", 1), undefined, "an older edit doesn't bring it back");
  assert.deepEqual(old.ops, [{ t: "logs", k: 1, op: "del" }]);
  s.sync(s.rev, [put("logs", { id: 2, kcal: 9 }, T + 90)]);
  assert.equal(get(s, "logs", 2).kcal, 9, "a newer edit does");
  s.sync(s.rev, [{ t: "logs", k: 2, op: "del", at: T + 60 }]);
  assert.equal(get(s, "logs", 2).kcal, 9, "an older delete doesn't remove it");
});

test("a device only gets what it missed, and nothing it just sent", () => {
  const { s, start } = fresh();
  const a: any = s.sync(start, [put("logs", { id: 1, kcal: 1 }, T)]);
  assert.deepEqual(a.ops, []);
  const b: any = s.sync(start, []);
  assert.equal(b.ops.length, 1);
  assert.deepEqual((s.sync(b.rev, []) as any).ops, []);
});

test("sending the same change twice (lost reply) changes nothing", () => {
  const { s, start } = fresh();
  s.sync(start, [put("logs", { id: 1, kcal: 1 }, T)]);
  const rev = s.rev;
  assert.deepEqual((s.sync(start, [put("logs", { id: 1, kcal: 1 }, T)]) as any).ops, []);
  assert.equal(s.rev, rev);
});

test("a phone with a wrong clock can't win or lose unfairly", () => {
  const { s } = fresh();
  s.sync(s.rev, [put("logs", { id: 1, kcal: 1 }, Date.now() - 60_000)]);
  const hour = 3600_000, phoneNow = Date.now() - hour; // phone is an hour behind, edited 10 s ago
  s.sync(s.rev, [put("logs", { id: 1, kcal: 2 }, phoneNow - 10_000)], undefined, phoneNow);
  assert.equal(get(s, "logs", 1).kcal, 2);
  s.sync(s.rev, [put("logs", { id: 1, kcal: 3 }, Date.now() + 10 * hour)]); // from the future: counted as now
  s.sync(s.rev, [put("logs", { id: 1, kcal: 4 }, Date.now() + 5)]);
  assert.ok([3, 4].includes(get(s, "logs", 1).kcal));
});

test("rubbish input is ignored", () => {
  const { s } = fresh();
  const n = s.rev;
  s.sync(n, [null, 1, {}, { t: "nope", k: 1, op: "put", row: {} }, { t: "logs", k: {}, op: "put", row: {} }, { t: "logs", k: 1, op: "put", row: "x" }] as any);
  assert.equal(s.rev, n);
  assert.throws(() => s.replace({ app: "athlete-os", data: { logs: "x" } }));
});

test("a damaged data file is kept, restored from backup, and devices refill the rest", () => {
  const { d, s } = fresh({ logs: [{ id: 1, kcal: 100 }] });
  const b = new Backups(path.join(d, "backups"), d, path.join(d, "none"));
  b.write(s.snapshot(), "daily");
  const gen = s.gen;
  s.sync(s.rev, [put("logs", { id: 2, kcal: 200 }, T)]); // logged after the backup
  fs.writeFileSync(path.join(d, "state.json"), '{"v":2,"tab');
  const s2 = new Store(d, () => b.newest());
  assert.equal(get(s2, "logs", 1).kcal, 100);
  assert.ok(s2.recovered && fs.existsSync(path.join(d, s2.recovered.kept)));
  assert.equal((s2.sync(99, [], gen) as any).resend, true);
  const full: any = s2.sync(0, [put("logs", { id: 1, kcal: 150 }, 1), put("logs", { id: 2, kcal: 200 }, 1)], s2.gen);
  assert.equal(get(s2, "logs", 1).kcal, 150);
  assert.equal(full.full.data.logs.length, 2);
  assert.equal(new Store(d).rows("logs").length, 2, "and it is saved");
});

test("a file from the previous version still loads", () => {
  const d = dir();
  fs.writeFileSync(path.join(d, "state.json"), JSON.stringify({ v: 2, rev: 7, logStart: 5, tables: { logs: { "1": { id: 1, kcal: 1 } } }, photos: {}, log: [{ rev: 6, t: "logs", k: 1, op: "put", row: { id: 1, kcal: 1 } }] }));
  const s = new Store(d);
  const r: any = s.sync(5, [{ t: "logs", k: 9, op: "put", row: { id: 9 } }]); // an old phone app: no times, no gen
  assert.equal(r.ops.length, 1);
  assert.equal(s.rows("logs").length, 2);
});

test("backups are tidied but manual ones stay", () => {
  const days = Array.from({ length: 400 }, (_, i) => `athlete-os-${new Date(Date.UTC(2026, 11, 22) - i * 86400_000).toISOString().slice(0, 10)}.json`);
  const manual = "athlete-os-2020-01-01-manual-101010.json";
  const gone = new Set(toPrune([...days, manual, "notes.txt"]));
  const left = days.filter((f) => !gone.has(f));
  assert.ok(!gone.has(manual) && !gone.has("notes.txt"));
  assert.ok(days.slice(0, 14).every((f) => !gone.has(f)));
  assert.equal(new Set(left.map((f) => f.slice(11, 18))).size, 12);
  assert.ok(left.length <= 26);
});

test("a backup name can't point outside the folder", () => {
  const d = dir(); const b = new Backups(d, d, d);
  for (const f of ["../state.json", "athlete-os-../../x.json", "devices.json"]) assert.throws(() => b.read(f), /Unknown/);
});
