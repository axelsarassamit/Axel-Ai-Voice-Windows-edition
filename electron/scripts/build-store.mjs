import { execFileSync } from "node:child_process";
import fs from "node:fs";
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

const cliPath = path.join(
  electronDir,
  "node_modules",
  "electron-builder",
  "cli.js"
);
if (!fs.existsSync(cliPath)) {
  throw new Error(
    `electron-builder CLI not found at ${cliPath}. Run "npm run desktop:install" first.`
  );
}

const args = [cliPath, "--win"];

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

execFileSync(process.execPath, args, {
  cwd: electronDir,
  stdio: "inherit",
  env: process.env,
});
