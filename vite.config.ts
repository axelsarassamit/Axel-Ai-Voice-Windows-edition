import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

const isElectronBuild = process.env.ELECTRON_BUILD === "1";

export default defineConfig({
  base: isElectronBuild ? "./" : "/",
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      disable: isElectronBuild,
      registerType: "autoUpdate",
      includeAssets: [
        "assets/favicon.svg",
        "apple-touch-icon.png",
        "assets/bg_hero_banner.webp",
        "assets/img_voice_studio.webp",
      ],
      manifest: {
        id: "/",
        name: "Axel AI Writer",
        short_name: "Axel Writer",
        description:
          "Personal writing assistant and Voice Studio synced via Google Drive across Windows and Android.",
        theme_color: "#070B12",
        background_color: "#070B12",
        display: "standalone",
        start_url: "/",
        scope: "/",
        icons: [
          {
            src: "/pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "/pwa-maskable-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        globPatterns: ["**/*.{js,css,html,ico,png,svg,webp,woff,woff2}"],
        navigateFallbackDenylist: [/^\/api\//],
      },
      devOptions: {
        enabled: true,
        type: "module",
      },
    }),
  ],
  server: {
    host: "0.0.0.0",
    port: 3000,
    allowedHosts: true,
    hmr: false,
  },
});
