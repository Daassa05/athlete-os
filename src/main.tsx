import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { db } from "./db/db";
import { syncNow } from "./lib/sync";
import "./index.css";

// Service worker (offline + installable). Only registers in production builds over HTTPS or localhost.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  import("virtual:pwa-register").then(({ registerSW }) => registerSW({ immediate: true })).catch(() => {});
}

// After an update, a screen's code file from the old version may be gone: reload once to get the new version.
window.addEventListener("vite:preloadError", (e) => {
  e.preventDefault();
  const k = "ao:reloaded";
  if (Date.now() - Number(sessionStorage.getItem(k) || 0) > 30000) { 
    // Only when the Mac answers: reloading while it's off would leave a blank page on phones without the HTTPS setup.
    fetch("/", { method: "HEAD", cache: "no-store" }).then((r) => { if (r.ok) { sessionStorage.setItem(k, String(Date.now())); location.reload(); } }).catch(() => {});
  }
});

// Safari (Mac + every iPhone browser) re-blurs each glass card whenever the background moves.
// On long screens that exhausts its graphics memory and the page turns black, so keep the glow still there.
const ua = navigator.userAgent;
if (/iPhone|iPad/.test(ua) || (/AppleWebKit/.test(ua) && !/Chrome|Chromium|Edg|OPR/.test(ua))) document.documentElement.dataset.webkit = "1";

// Handy for troubleshooting from the browser console.
(window as any).athleteOS = { db, syncNow };

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
