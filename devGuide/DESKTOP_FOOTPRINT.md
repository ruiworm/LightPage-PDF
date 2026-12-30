# Desktop size and startup checks

Run these commands from `frontend/editor` after installing the frontend dependencies.

```sh
../node_modules/.bin/vite build --mode desktop
node scripts/check-desktop-assets.mjs
../node_modules/.bin/tsc --noEmit --allowImportingTsExtensions -p tsconfig.desktop.vite.json
../node_modules/.bin/vitest run src/core/hooks/tools/rotate src/core/hooks/tools/merge src/core/hooks/tools/split src/core/hooks/tools/shared src/desktop src/core/services/fileRedaction src/core/services/pdfium src/core/components/tools/redact src/core/contexts/FileRedactionContext.test.tsx src/core/components/shared/config/configSections/preferences/PreferencesSection.test.tsx
```

The first pass reduced a clean desktop build from 157,136,947 bytes in 1,066 files to 126,083,496 bytes in 638 files. These numbers sum file lengths under `dist`. Tauri compresses these resources. Measure an installer separately, including the JAR, JRE and optional native tools described in [macOS test packages](MACOS_TEST_PACKAGE.md).

## Offline assets

- Desktop production loads the hashed PDFium binary on first demand. Development still serves the fixed URL used by the precompiler.
- The comparison worker shares local redaction's PDF.js character maps and standard fonts. Check the vendored files against the installed PDF.js version after dependency updates.
- Each Tesseract loader embeds its engine. The asset check verifies the embedded bytes against the standalone WASM files. Keep all three variants and both language packs.
- The public font files and the PDFium fallback fonts include overlapping names. Copy public files first so the production font selection stays stable.

## On-demand Java startup

Opening a window and subscribing to health changes leave the JVM stopped. The first operation that needs the local HTTP service waits for its port and a positive dependenciesReady response. The process stays available until app exit. The package still includes the JAR and JRE.

| Entry point under frontend/editor | Responsibility |
| --- | --- |
| `src-tauri/src/commands/backend.rs` | Reserve a single process across windows, publish its dynamic port and clear the port on exit. |
| `src/desktop/services/tauriBackendService.ts` | Share one startup promise per window, limit startup to 120 seconds, discard late results on reset and allow retries. |
| `src/desktop/services/backendReadinessGuard.ts` and `apiClientSetup.ts` | Defer worker-capable operations until the request body is available. Start Java if the worker declines the request. |
| `src/desktop/components/DesktopConfigSync.tsx` | Use desktop defaults until the local process is ready. |
| `src/core/services/fileRedaction/documents.ts` | PDF processing, local OCR and reversible blackout can run without Java. The desktop legacy DOC converter requires Java and an installed Office converter. Entity recognition uses a separate loopback service. |

## Local page operations

The desktop client runs ordinary rotation, page removal, ordered merging and splitting in a short-lived worker. Split by page boundary, pages per file or desired number of files. The worker returns PDF or ZIP data through the same interface as the embedded service. Cancelling a job terminates its worker.

Worker limits are 32 MiB of combined inputs, 500 pages and 30 seconds. Splits also allow up to 100 outputs and 64 MiB of PDF data. The original request goes to the bundled Java service when a limit is exceeded, a file cannot be parsed, or document features or requested options require it. Test the fallback with a merge that generates a table of contents.

## Native smoke check

Use a separate test profile with synthetic files. Use a distinct Tauri identifier for the test store.

1. Build the native executable with the bundled JAR and JRE present. Restart the executable after Rust changes. A Vite reload alone leaves the running native process intact.
2. Count only Java children of this process. Open two windows, read a PDF, export a reversible blackout, restore it and run local OCR. Expect zero Java children.
3. In each window submit simultaneous 90° and 180° rotations. Verify the returned PDF page angles. Merge three single-page PDFs, remove one page, and split the original merge after page one. Expect two files with one and two pages, and zero Java children. Merge with table of contents enabled in both windows and verify one Java child and a shared loopback port.
4. Exit the test app and verify that the Java child exits. The desktop unit suites also cover startup failure, retry, timeout, credential removal and rejection of remote URLs.

## Desktop module boundaries

Desktop resolves @app imports from desktop and core only. The production build rejects modules from cloud, proprietary, SaaS and portal source directories. The native HTTP plugin accepts loopback requests only. Local license verification, recovery keys, PDF thumbnails and application updates remain available. Existing update preferences still use connection.json.

## Standalone macOS Lite build

From `frontend/editor`, run `bash scripts/package-lite-macos.sh` on a Mac with frontend dependencies, Xcode command line tools and Rust installed. The script produces a native-architecture app, ZIP, DMG and SHA-256 manifest. Use a fresh output directory as the first argument for repeated builds. Stage the core-only JAR, matching Java runtime and document components first, as in the macOS test workflow. The packager checks the bundled tools against synthetic files before archiving. The regular desktop build retains its own packaging configuration.

Lite has its own app identifier `stirling.pdf.lite`, frontend directory `dist-lite`, local activation cache and application data. It does not import a license from the full app. Initial activation needs a network connection. This test build uses ad hoc signing without notarization and disables the upstream update feed.

Lite retains the core PDF catalog including page editing, OCR, conversion, compression, watermarking, password protection and comparison. It also exposes extraction, deletion and permissions in the tool library. Sidebar preferences remain user-controlled. Enterprise features, shared signing and developer links are excluded.

The worker handles ordinary page operations before the embedded Java service starts. A deletion outside the worker limits sends retained page numbers to the rearrangement endpoint because the service disables its separate delete route. OCR for redaction remains local to the WebView. Standalone OCR uses the bundled Tesseract runtime. The optional local entity recognition service is separate.

To measure startup, launch the packaged executable with `LIGHTPAGE_MEASURE_STARTUP=1`. Time from process launch to the `LIGHTPAGE_FIRST_FRAME` marker after two animation frame callbacks following the main React provider mount. Record activation state and distinguish a fresh process from a cold filesystem cache. Sample the app and its WebKit helpers separately after five idle seconds. Summed resident sizes can double-count shared memory.
