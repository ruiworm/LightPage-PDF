import { isDesktopLite } from "@app/constants/desktopEdition";
import { type ReactNode, useEffect } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { AppProviders as CoreProviders } from "@core/components/AppProviders";
import { DESKTOP_DEFAULT_APP_CONFIG } from "@app/config/defaultAppConfig";
import { DesktopConfigSync } from "@app/components/DesktopConfigSync";
import { SaveShortcutListener } from "@app/components/SaveShortcutListener";
import { DiskConflictHost } from "@app/components/shared/DiskConflictHost";

export function AppProviders({ children }: { children: ReactNode }) {
  // Files dropped outside a dropzone must never navigate the webview to the
  // file (Linux WebKit renders the PDF fullscreen and orphans the app UI).
  // Dropzone-level handlers run before these window-level listeners, so
  // in-app drag & drop is unaffected.
  useEffect(() => {
    const preventNavigation = (e: DragEvent) => e.preventDefault();
    window.addEventListener("dragover", preventNavigation);
    window.addEventListener("drop", preventNavigation);
    return () => {
      window.removeEventListener("dragover", preventNavigation);
      window.removeEventListener("drop", preventNavigation);
    };
  }, []);

  useEffect(() => {
    if (!isTauri()) return;
    const current = getCurrentWindow();
    if (isDesktopLite && current.label === "main") {
      requestAnimationFrame(() =>
        requestAnimationFrame(() => void current.emit("lite-first-frame", {})),
      );
    }
    void current
      .show()
      .then(() => current.setFocus())
      .catch(console.error);
  }, []);
  return (
    <CoreProviders
      appConfigProviderProps={{
        initialConfig: DESKTOP_DEFAULT_APP_CONFIG,
        bootstrapMode: "non-blocking",
        autoFetch: false,
      }}
    >
      <DesktopConfigSync />
      <SaveShortcutListener />
      <DiskConflictHost />
      {children}
    </CoreProviders>
  );
}
