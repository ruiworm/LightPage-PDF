import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, copyFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

if (process.platform !== "win32") {
  process.exit(0);
}

// build-thumbnail-handler is invoked from the workspace root (frontend/); resolve
// src-tauri relative to this script so it doesn't depend on cwd.
const scriptDir = dirname(fileURLToPath(import.meta.url));
const editorDir = resolve(scriptDir, "..");
const tauriDir = resolve(editorDir, "src-tauri");
const wixDir = join(tauriDir, "windows", "wix");
mkdirSync(wixDir, { recursive: true });

const thumbManifest = join(tauriDir, "thumbnail-handler", "Cargo.toml");

execFileSync(
  "cargo",
  ["build", "--release", "--manifest-path", thumbManifest],
  { stdio: "inherit" },
);

const thumbDll = join(
  tauriDir,
  "thumbnail-handler",
  "target",
  "release",
  "stirling_thumbnail_handler.dll",
);
if (!existsSync(thumbDll)) {
  throw new Error(`Thumbnail handler DLL not found at ${thumbDll}`);
}

copyFileSync(thumbDll, join(wixDir, "PageWing-ThumbnailHandler.dll"));
