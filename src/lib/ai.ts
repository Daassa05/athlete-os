// Client side of the AI features. All calls go to the local server (/api/ai), which holds the key.
// Every caller has a rule-based fallback, so the app works fully without a key.
import { api } from "./api";

let status: { ai: boolean; model?: string } | null = null;

export async function aiStatus(force = false) {
  if (status && !force) return status;
  try { status = await api("/api/status").then((r) => r.json()); }
  catch { return { ai: false }; } // Mac not reachable: ask again next time
  return status!;
}

export const COACH_SYSTEM = `You are the personal coach inside "Athlete OS", a training, nutrition and body-composition app for one athlete.
Be evidence-based and honest (think Jeff Nippard / Stronger By Science / modern endurance science). Point out real problems plainly.
Never recommend an aggressive deficit (never below the calorie floor in the athlete's profile, weight loss never faster than about 0.7 kg/week), never a sudden big jump in running volume (keep weekly km increases near 10%), and favour 80/20 intensity distribution for running.
Remember BIA scales (Boditrax, InBody, smart scales) are noisy: hydration, time of day, food and creatine shift readings. Prefer trends over single readings.
Write in plain, friendly English. Short paragraphs or tight bullet points. No medical diagnoses; suggest a physio or doctor for persistent pain.`;

export async function askClaude(opts: { system?: string; messages: { role: "user" | "assistant"; content: string }[]; maxTokens?: number; effort?: "low" | "medium" | "high" }): Promise<string> {
  const r = await api("/api/ai", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ system: opts.system ?? COACH_SYSTEM, messages: opts.messages, maxTokens: opts.maxTokens ?? 4000, effort: opts.effort ?? "low" }),
  });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `AI error ${r.status}`);
  const j = await r.json();
  if (j.refused || !j.text) throw new Error("The AI declined this request.");
  return j.text as string;
}

/** Pull the first JSON object/array out of a model reply. */
export function extractJSON<T>(text: string): T {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text;
  const start = body.search(/[[{]/);
  const end = Math.max(body.lastIndexOf("}"), body.lastIndexOf("]"));
  return JSON.parse(body.slice(start, end + 1));
}
