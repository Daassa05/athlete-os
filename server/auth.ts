// Who may use the local API.
//  - The Mac itself (http(s)://localhost) is trusted.
//  - Any other device is paired once: the Mac shows a 6-digit code, the device enters it and gets its own key.
// Only a hash of each key is stored, and a device can be removed at any time in Settings.
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";

export interface Device { id: string; name: string; hash: string; added: number; seen: number }
export interface Req { headers: Record<string, string | string[] | undefined>; socket: { remoteAddress?: string } }
export type Access = { ok: true; local: boolean; device?: Device } | { ok: false; status: 401 | 403; error: string; pair?: boolean };

export const CODE_TTL_MS = 5 * 60_000;
const MAX_TRIES = 5;
const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const header = (r: Req, h: string) => { const v = r.headers[h]; return Array.isArray(v) ? v[0] : v; };
/** The address the browser asked for. Over HTTPS browsers use HTTP/2, which sends it as ":authority" instead of "host". */
export const reqHost = (r: Pick<Req, "headers">) => header(r as Req, ":authority") ?? header(r as Req, "host");

/** "name:5173", "[::1]:5173" → "name", "::1" */
export function hostName(host: string | undefined): string {
  if (!host) return "";
  const m = host.match(/^\[([^\]]+)\](?::\d+)?$/);
  return (m ? m[1] : host.replace(/:\d+$/, "")).toLowerCase().replace(/\.$/, "");
}
const isLoopback = (a = "") => a === "::1" || /^(::ffff:)?127\./.test(a);
const LOCAL_NAMES = new Set(["localhost", "127.0.0.1", "::1"]);

export class Auth {
  private file: string;
  private names: () => string[];
  private devices: Device[] = [];
  private code: { value: string; expires: number; tries: number } | null = null;

  /** names: host names this Mac answers to, besides localhost and plain IP addresses. */
  constructor(dataDir: string, names: () => string[]) {
    this.file = path.join(dataDir, "devices.json");
    this.names = names;
    try { const d = JSON.parse(fs.readFileSync(this.file, "utf8")); if (Array.isArray(d)) this.devices = d; } catch { /* none yet */ }
  }

  private save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file + ".tmp", JSON.stringify(this.devices, null, 1), { mode: 0o600 });
    fs.renameSync(this.file + ".tmp", this.file);
  }

  /** Requests must be addressed to this Mac and come from its own pages, so other websites can't reach in. */
  sameSite(req: Req): boolean {
    const host = reqHost(req);
    const name = hostName(host);
    if (!name || !(LOCAL_NAMES.has(name) || net.isIP(name) || this.names().some((n) => n.toLowerCase() === name))) return false;
    const origin = header(req, "origin");
    if (origin) { try { return new URL(origin).host === host!.toLowerCase(); } catch { return false; } }
    return true;
  }

  isLocal(req: Req): boolean {
    return isLoopback(req.socket.remoteAddress) && LOCAL_NAMES.has(hostName(reqHost(req))) && !header(req, "x-forwarded-for") && !header(req, "forwarded");
  }

  check(req: Req): Access {
    if (!this.sameSite(req)) return { ok: false, status: 403, error: "This address isn't allowed." };
    if (this.isLocal(req)) return { ok: true, local: true };
    const key = header(req, "authorization")?.match(/^Bearer (\S+)$/)?.[1];
    const d = key ? this.devices.find((x) => x.hash === sha(key)) : undefined;
    if (!d) return { ok: false, status: 401, error: "This device isn't connected to the Mac yet.", pair: true };
    if (Date.now() - d.seen > 60_000) { d.seen = Date.now(); this.save(); }
    return { ok: true, local: false, device: d };
  }

  newCode() {
    this.code = { value: String(crypto.randomInt(0, 1_000_000)).padStart(6, "0"), expires: Date.now() + CODE_TTL_MS, tries: 0 };
    return { code: this.code.value, expires: this.code.expires };
  }

  /** Exchange the code for this device's own key. A code works once and dies after 5 wrong tries. */
  pair(code: unknown, name: unknown): { key: string } | { error: string } {
    const c = this.code;
    if (!c || Date.now() > c.expires) { this.code = null; return { error: "There's no active code. On the Mac, open Settings and press Show code." }; }
    const given = String(code ?? "").replace(/\D/g, "");
    if (given.length !== 6 || !crypto.timingSafeEqual(Buffer.from(given), Buffer.from(c.value))) {
      if (++c.tries >= MAX_TRIES) { this.code = null; return { error: "Too many wrong tries. Press Show code on the Mac for a new one." }; }
      return { error: "That code isn't right. Check the Mac's screen." };
    }
    this.code = null;
    const key = crypto.randomBytes(32).toString("base64url");
    this.devices.push({ id: crypto.randomUUID(), name: String(name || "Device").replace(/[^\p{L}\p{N} .,'’()-]/gu, "").slice(0, 40) || "Device", hash: sha(key), added: Date.now(), seen: Date.now() });
    this.save();
    return { key };
  }

  list() { return this.devices.map(({ id, name, added, seen }) => ({ id, name, added, seen })); }
  remove(id: unknown) { this.devices = this.devices.filter((d) => d.id !== id); this.save(); }
}
