// All calls to the Mac go through here. A paired phone sends its own key; the Mac itself needs none.
const KEY = "ao:key";
type Sub = (needsPairing: boolean) => void;
let needsPairing = false;
const subs = new Set<Sub>();
export const onPairing = (f: Sub) => { subs.add(f); f(needsPairing); return () => { subs.delete(f); }; };
const setPairing = (v: boolean) => { if (v !== needsPairing) { needsPairing = v; subs.forEach((f) => f(v)); } };

export class NotPaired extends Error { constructor() { super("Connect this device to your Mac first."); } }

export async function api(path: string, init: RequestInit = {}): Promise<Response> {
  const key = localStorage.getItem(KEY);
  const headers = new Headers(init.headers);
  if (key) headers.set("Authorization", `Bearer ${key}`);
  const r = await fetch(path, { cache: "no-store", ...init, headers });
  if (r.status === 401) { setPairing(true); throw new NotPaired(); }
  if (r.ok) setPairing(false);
  return r;
}

/** POST JSON, get JSON. Throws with the Mac's own message when it refuses. */
export async function postJson<T = any>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const r = await api(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}), signal });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `The Mac answered ${r.status}`);
  return j as T;
}

const deviceName = () => (/iPhone/.test(navigator.userAgent) ? "iPhone" : /iPad/.test(navigator.userAgent) ? "iPad" : /Android/.test(navigator.userAgent) ? "Android phone" : /Mac/.test(navigator.userAgent) ? "Mac browser" : "Computer");

/** Trade the 6-digit code shown on the Mac for this device's own key. */
export async function pairDevice(code: string) {
  let r: Response;
  try { r = await fetch("/api/pair", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, name: deviceName() }) }); }
  catch { throw new Error("Can't reach the Mac. Put both on the same network, then try again."); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.key) throw new Error(j.error || "That didn't work. Try a new code.");
  localStorage.setItem(KEY, j.key);
  setPairing(false);
}
