import { AnimatePresence, MotionConfig } from "framer-motion";
import { lazy, Suspense, useEffect, useState } from "react";
import { Shell, Page, type Route } from "./components/layout/Shell";
import { Card, PageHead, PageSkeleton, ToastProvider } from "./components/ui";
import { DateCtx, useProfile } from "./lib/hooks";
import { today } from "./lib/dates";
import { seedIfEmpty } from "./db/seed";
import { db } from "./db/db";
import { PairForm } from "./components/Pairing";
import { QuickAdd } from "./components/QuickAdd";
import { serverStatus, syncNow, isNewDevice, startAutoSync } from "./lib/sync";
import { aiStatus } from "./lib/ai";
import Today from "./screens/Today";
import { stravaCheck } from "./screens/parts/Strava";

const load = {
  nutrition: () => import("./screens/Nutrition"), training: () => import("./screens/Training"), body: () => import("./screens/Body"),
  plan: () => import("./screens/Plan"), settings: () => import("./screens/Settings"),
};
const Nutrition = lazy(load.nutrition), Training = lazy(load.training), Body = lazy(load.body), Plan = lazy(load.plan), Settings = lazy(load.settings);

let started: Promise<"pair" | "ok"> | null = null;
/** Open with this device's own data right away; the Mac is only waited for when there's nothing here yet. */
const boot = () => (started ??= (async () => {
  if (!isNewDevice() || (await db.profile.get("me"))) { await begin(); return "ok"; }
  const st = await serverStatus();
  if (st === "pair") return "pair";
  if (st && !st.empty) await syncNow(); // new device: load everything from the Mac instead of example data
  await begin(); // adds the example athlete only if there's still nothing
  return "ok";
})());

async function begin() {
  await seedIfEmpty();
  syncNow().then(() => stravaCheck()); // in the background. On the very first run this also gives the Mac its copy.
  startAutoSync();
  // Fetch the other screens quietly, so they open at once and still work if the Mac goes away.
  setTimeout(() => Object.values(load).forEach((f) => f().catch(() => {})), 1000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") stravaCheck(); });
}

const ROUTES: Route[] = ["today", "nutrition", "training", "body", "plan", "settings"];
const readRoute = (): Route => { const h = location.hash.replace("#/", "").split("?")[0] as Route; return ROUTES.includes(h) ? h : "today"; };

export default function App() {
  const [stage, setStage] = useState<"loading" | "pair" | "ready">("loading");
  const [route, setRoute] = useState<Route>(readRoute());
  const [date, setDate] = useState(today());
  const [aiOn, setAiOn] = useState(false);
  const profile = useProfile();
  const ready = async () => { setStage("ready"); setAiOn((await aiStatus()).ai); };

  useEffect(() => {
    boot().then((r) => { if (r === "pair") setStage("pair"); else ready(); });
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
            {stage === "pair" ? <Welcome onDone={async (paired) => { setStage("loading"); if (paired) await syncNow(); await begin(); ready(); }} /> : stage === "loading" ? <PageSkeleton /> : (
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
          {stage === "ready" && <QuickAdd route={route} go={go} />}
        </DateCtx.Provider>
      </ToastProvider>
    </MotionConfig>
  );
}

/** First open on a phone: connect it to the Mac before showing anything. */
function Welcome({ onDone }: { onDone: (paired: boolean) => void }) {
  return (
    <div className="mx-auto max-w-md">
      <PageHead eyebrow="Welcome" title="Connect to your Mac." sub="Your data lives on your Mac. A code makes sure only your devices can see it." />
      <Card hover={false}><PairForm onDone={() => onDone(true)} /></Card>
      <button className="btn btn-ghost mt-3 w-full t2" onClick={() => onDone(false)}>Try it with example data first</button>
    </div>
  );
}
