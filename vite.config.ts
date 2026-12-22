import fs from "node:fs";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { athleteApi } from "./server/api.ts";

export default defineConfig(({ mode }) => {
  // loadEnv with prefix "" reads ANTHROPIC_API_KEY for the server only. It is never bundled into the app.
  const env = loadEnv(mode, process.cwd(), "");
  const hasCert = fs.existsSync("certs/cert.pem") && fs.existsSync("certs/key.pem");
  const https = hasCert ? { cert: fs.readFileSync("certs/cert.pem"), key: fs.readFileSync("certs/key.pem") } : undefined;

  return {
    plugins: [
      react(),
      athleteApi(env),
      VitePWA({
        registerType: "autoUpdate",
        devOptions: { enabled: false },
        includeAssets: ["bg.jpg", "icons/*.png"],
        manifest: {
          name: "Athlete OS",
          short_name: "Athlete OS",
          description: "Training, nutrition and body composition",
          theme_color: "#0B0D12",
          background_color: "#0B0D12",
          display: "standalone",
          orientation: "any",
          start_url: "/",
          icons: [
            { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
            { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
            { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          ],
        },
        workbox: {
          navigateFallbackDenylist: [/^\/api\//],
          globPatterns: ["**/*.{js,css,html,png,jpg,svg,woff2,wasm}"],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        },
      }),
    ],
    // allowedHosts: lets the iPhone use the Mac's stable "name.local" address. strictPort: never drift to
    // another port, or the iPhone's saved address would stop working.
    server: { host: true, port: 5173, strictPort: true, allowedHosts: true, https },
    preview: { host: true, port: 5173, strictPort: true, allowedHosts: true, https },
  };
});
