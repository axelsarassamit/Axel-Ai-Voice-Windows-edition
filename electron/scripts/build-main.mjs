import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const electronDir = path.resolve(__dirname, "..");
const require = createRequire(path.join(electronDir, "package.json"));
const esbuild = require("esbuild");

// Optionally inject build-time Desktop OAuth credentials from CI secrets (never committed to git)
const desktopClientId = (process.env.GOOGLE_DESKTOP_CLIENT_ID || "").replace(/[\s"']+/g, "");
const desktopClientSecret = (
  process.env.GOOGLE_DESKTOP_CLIENT_SECRET || ""
).replace(/[\s"']+/g, "");

const define = {};
if (desktopClientId) {
  define["process.env.GOOGLE_DESKTOP_CLIENT_ID"] =
    JSON.stringify(desktopClientId);
}
if (desktopClientSecret) {
  define["process.env.GOOGLE_DESKTOP_CLIENT_SECRET"] =
    JSON.stringify(desktopClientSecret);
}

await esbuild.build({
  entryPoints: [path.join(electronDir, "src", "main.ts")],
  bundle: true,
  platform: "node",
  target: "node20",
  format: "cjs",
  external: ["electron"],
  outfile: path.join(electronDir, "dist-electron", "main.cjs"),
  define,
});

await esbuild.build({
  entryPoints: [path.join(electronDir, "src", "preload.ts")],
  bundle: true,
  platform: "node",
  target: "node20",
  format: "cjs",
  external: ["electron"],
  outfile: path.join(electronDir, "dist-electron", "preload.cjs"),
});
