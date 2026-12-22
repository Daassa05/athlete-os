import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { Auth, hostName } from "../server/auth.ts";

const make = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "ao-")); return { d, a: new Auth(d, () => ["My-Mac.local"]) }; };
const req = (remoteAddress: string, host: string, headers: Record<string, string> = {}) => ({ headers: { host, ...headers }, socket: { remoteAddress } });
const LAN = "192.168.1.20";

test("only the Mac itself is trusted without a key", () => {
  const { a } = make();
  assert.equal(a.check(req("127.0.0.1", "localhost:5173")).ok, true);
  assert.equal(a.check(req("::1", "[::1]:5173")).ok, true);
  assert.equal((a.check(req(LAN, "my-mac.local:5173")) as any).status, 401);
  assert.equal((a.check(req(LAN, "localhost:5173")) as any).status, 401, "a faked Host header doesn't help");
  assert.equal((a.check(req("127.0.0.1", "localhost:5173", { "x-forwarded-for": LAN })) as any).status, 401, "nor does a proxy");
});

test("other websites are refused, even from the Mac's own browser", () => {
  const { a } = make();
  assert.equal((a.check(req("127.0.0.1", "localhost:5173", { origin: "https://evil.example" })) as any).status, 403);
  assert.equal((a.check(req("127.0.0.1", "localhost:5173", { origin: "null" })) as any).status, 403);
  assert.equal((a.check(req("127.0.0.1", "evil.example:5173")) as any).status, 403, "DNS rebinding");
  assert.equal(a.check(req("127.0.0.1", "localhost:5173", { origin: "https://localhost:5173" })).ok, true);
});

test("pairing gives a device its own key, once per code", () => {
  const { d, a } = make();
  const { code } = a.newCode();
  const r: any = a.pair(code, "iPhone <b>");
  assert.ok(r.key.length > 40);
  assert.match((a.pair(code, "again") as any).error, /no active code/);
  const h = { authorization: `Bearer ${r.key}` };
  assert.equal(a.check(req(LAN, "my-mac.local:5173", h)).ok, true);
  assert.equal(new Auth(d, () => ["My-Mac.local"]).check(req(LAN, "my-mac.local:5173", h)).ok, true, "still paired after a restart");
  assert.ok(!fs.readFileSync(path.join(d, "devices.json"), "utf8").includes(r.key), "the key itself isn't stored");
  a.remove(a.list()[0].id);
  assert.equal(a.check(req(LAN, "my-mac.local:5173", h)).ok, false);
});

test("guessing the code stops after 5 tries", () => {
  const { a } = make();
  const { code } = a.newCode();
  const wrong = code === "000000" ? "111111" : "000000";
  for (let i = 0; i < 5; i++) assert.ok("error" in a.pair(wrong, "x"));
  assert.ok("error" in a.pair(code, "x"));
  for (const bad of [undefined, null, {}, "12", "1234567"]) { a.newCode(); assert.ok("error" in a.pair(bad, "x")); }
});

test("host names", () => {
  assert.equal(hostName("My-Mac.local.:5173"), "my-mac.local");
  assert.equal(hostName("[fe80::1]:80"), "fe80::1");
  assert.equal(hostName(undefined), "");
});

test("HTTPS (HTTP/2) requests, which carry :authority instead of host", () => {
  const { a } = make();
  const h2 = (remoteAddress: string, authority: string, headers: Record<string, string> = {}) => ({ headers: { ":authority": authority, ...headers }, socket: { remoteAddress } });
  assert.equal(a.check(h2("127.0.0.1", "localhost:5173", { origin: "https://localhost:5173" })).ok, true);
  assert.equal((a.check(h2("127.0.0.1", "evil.example:5173")) as any).status, 403);
  assert.equal((a.check(h2(LAN, "192.168.1.10:5173")) as any).status, 401);
  assert.equal((a.check(h2("127.0.0.1", "localhost:5173", { origin: "https://evil.example" })) as any).status, 403);
});
