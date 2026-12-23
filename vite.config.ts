import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  define: { __BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
  // Libraries in their own files: they rarely change, so an update to the app downloads only the app's own small part.
  build: {
    rollupOptions: {
      output: {
        manualChunks: (id: string) =>
          /node_modules\/(@firebase|firebase|idb)\//.test(id) ? "firebase"
          : /node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id) ? "react"
          : undefined,
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: "prompt",
      includeAssets: ["icons/apple-touch-icon.png", "icons/favicon.svg"],
      manifest: {
        name: "X3 Padel",
        short_name: "X3 Padel",
        description: "Run friendly padel tournaments: teams, schedule, live scores and standings.",
        theme_color: "#0B1426",
        background_color: "#0B1426",
        display: "standalone",
        orientation: "portrait",
        start_url: "/",
        scope: "/",
        icons: [
          { src: "icons/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icons/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }
        ]
      },
      workbox: {
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/__\//],
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        // Only WhatsApp and the like fetch the link preview card.
        globIgnores: ["brand/share.png"]
      }
    })
  ],
  test: { environment: "node", include: ["src/**/*.test.ts"] }
} as any);
