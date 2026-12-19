import { useLiveQuery } from "dexie-react-hooks";
import { createContext, useContext, useMemo } from "react";
import { db } from "../db/db";
import type { Profile } from "../db/types";
import { DEFAULT_PROFILE } from "../db/seed";
import { dayTypeOf, sumMacros, targetsFor } from "./calc";

export const DateCtx = createContext<{ date: string; setDate: (d: string) => void }>({ date: "", setDate: () => {} });
export const useDay = () => useContext(DateCtx);

export function useProfile(): Profile | undefined {
  return useLiveQuery(() => db.profile.get("me"), []);
}
export const useProfileSafe = () => useProfile() ?? DEFAULT_PROFILE;

export function useDayData(date: string) {
  return useLiveQuery(async () => {
    const [logs, checkin, checklist, plan, runs, workouts, hyrox] = await Promise.all([
      db.logs.where("date").equals(date).toArray(),
      db.checkins.get(date),
      db.checklist.get(date),
      db.dayPlans.get(date),
      db.runs.where("date").equals(date).toArray(),
      db.workouts.where("date").equals(date).toArray(),
      db.hyrox.where("date").equals(date).toArray(),
    ]);
    return { logs, checkin, checklist, plan, runs, workouts, hyrox };
  }, [date]);
}

export function useTargets(date: string) {
  const profile = useProfile();
  const d = useDayData(date);
  return useMemo(() => {
    if (!profile || !d) return undefined;
    const dt = dayTypeOf(d.plan, d.runs, d.workouts.map((w) => w.name));
    return { targets: targetsFor(profile, dt), totals: sumMacros(d.logs) };
  }, [profile, d]);
}

export const useAll = <T,>(fn: () => Promise<T>, deps: any[] = []) => useLiveQuery(fn, deps);
