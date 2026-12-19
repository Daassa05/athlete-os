// Reads .env fresh whenever it changes, so adding a key (AI or Strava) works without restarting the server.
import fs from "node:fs";
import path from "node:path";

const FILE = path.join(process.cwd(), ".env");
let cache: { mtime: number; vars: Record<string, string> } = { mtime: -1, vars: {} };

export function env(name: string, fallback: Record<string, string> = {}): string | undefined {
  let mtime = 0;
  try { mtime = fs.statSync(FILE).mtimeMs; } catch { /* no .env */ }
  if (mtime !== cache.mtime) {
    const vars: Record<string, string> = {};
    if (mtime) {
      for (const line of fs.readFileSync(FILE, "utf8").split(/\r?\n/)) {
        const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
        if (!m) continue;
        let v = m[2].trim();
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
        else v = v.replace(/\s+#.*$/, "");
        vars[m[1]] = v;
      }
    }
    cache = { mtime, vars };
  }
  const v = cache.vars[name] ?? process.env[name] ?? fallback[name];
  return v?.trim() || undefined;
}
