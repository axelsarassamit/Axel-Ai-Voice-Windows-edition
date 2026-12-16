import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const electronDir = path.resolve(__dirname, "..");

const identityName = (process.env.MS_STORE_IDENTITY_NAME || "").trim();
const publisher = (process.env.MS_STORE_PUBLISHER || "").trim();
const publisherDisplayName = (
  process.env.MS_STORE_PUBLISHER_DISPLAY_NAME || ""
).trim();
const targetMode = process.argv[2] || "store"; // "store" | "installer" | "all"

const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
const args = ["electron-builder", "--win"];

if (targetMode === "store") {
  args.push("appx");
} else if (targetMode === "installer") {
  args.push("nsis");
}

args.push("--x64", "--config", "electron-builder.yml");

if (identityName) {
  args.push(`-c.appx.identityName=${identityName}`);
}
if (publisher) {
  args.push(`-c.appx.publisher=${publisher}`);
}
if (publisherDisplayName) {
  args.push(`-c.appx.publisherDisplayName=${publisherDisplayName}`);
}

console.log(
  `[Axel AI Writer] Packaging Windows (${targetMode}) with Microsoft Store identity: ${
    identityName || "AxelAIWriter.Desktop (default)"
  }`
);

execFileSync(npxCmd, args, {
  cwd: electronDir,
  stdio: "inherit",
  env: process.env,
});
