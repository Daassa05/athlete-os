import { AnimatePresence, MotionConfig } from "framer-motion";
import { lazy, Suspense, useEffect, useState } from "react";
import { Shell, Page, type Route } from "./components/layout/Shell";
import { PageSkeleton, ToastProvider } from "./components/ui";
import { DateCtx, useProfile } from "./lib/hooks";
import { today } from "./lib/dates";
import { seedIfEmpty } from "./db/seed";
import { serverStatus, syncNow, seedServer, isNewDevice, startAutoSync } from "./lib/sync";
import { aiStatus } from "./lib/ai";
import Today from "./screens/Today";
import { stravaCheck } from "./screens/parts/Strava";

const Nutrition = lazy(() => import("./screens/Nutrition"));
const Training = lazy(() => import("./screens/Training"));
const Body = lazy(() => import("./screens/Body"));
const Plan = lazy(() => import("./screens/Plan"));
const Settings = lazy(() => import("./screens/Settings"));

let initOnce: Promise<void> | null = null;
const ROUTES: Route[] = ["today", "nutrition", "training", "body", "plan", "settings"];
const readRoute = (): Route => { const h = location.hash.replace("#/", "").split("?")[0] as Route; return ROUTES.includes(h) ? h : "today"; };

export default function App() {
  const [ready, setReady] = useState(false);
  const [route, setRoute] = useState<Route>(readRoute());
  const [date, setDate] = useState(today());
  const [aiOn, setAiOn] = useState(false);
  const profile = useProfile();

  useEffect(() => {
    (initOnce ??= (async () => {
      const st = await serverStatus();
      if (st && !st.empty && isNewDevice()) {
        await syncNow(); // new device: load everything from the Mac instead of example data
        await seedIfEmpty(); // no-op unless the Mac's copy was somehow empty
      } else {
        await seedIfEmpty();
        if (st?.empty) await seedServer(); // very first run: give the Mac a copy
        else syncNow(); // normal start: catch up in the background
      }
      startAutoSync();
      stravaCheck(); // new runs from the band, via Strava (the Mac throttles this)
      document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") stravaCheck(); });
    })()).then(async () => { setReady(true); setAiOn((await aiStatus()).ai); });
    const onHash = () => setRoute(readRoute());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => { document.documentElement.dataset.theme = profile?.theme ?? "glass"; }, [profile?.theme]);

  const go = (r: Route) => { location.hash = `#/${r}`; setRoute(r); window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior }); };

  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>
        <DateCtx.Provider value={{ date, setDate }}>
          <Shell route={route} go={go} aiOn={aiOn}>
            {!ready ? <PageSkeleton /> : (
              <Suspense fallback={<PageSkeleton />}>
                <AnimatePresence mode="wait">
                  <Page k={route} key={route}>
                    {route === "today" && <Today go={go} />}
                    {route === "nutrition" && <Nutrition />}
                    {route === "training" && <Training />}
                    {route === "body" && <Body />}
                    {route === "plan" && <Plan />}
                    {route === "settings" && <Settings />}
                  </Page>
                </AnimatePresence>
              </Suspense>
            )}
          </Shell>
        </DateCtx.Provider>
      </ToastProvider>
    </MotionConfig>
  );
}
