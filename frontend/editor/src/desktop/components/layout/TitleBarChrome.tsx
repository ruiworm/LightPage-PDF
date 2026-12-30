import { useEffect, type ReactNode } from "react";
import { TitleBarStrip } from "@app/components/layout/TitleBarStrip";
import { useQuickNavHost } from "@app/contexts/QuickNavHostContext";
import { useDesktopOs } from "@app/hooks/useDesktopOs";
import styles from "@app/components/layout/TitleBarStrip.module.css";

export function TitleBarChrome({ children }: { children: ReactNode }) {
  const host = useQuickNavHost();
  const os = useDesktopOs();
  const integrated = Boolean(host?.appMounted && !host.chromeless);

  // Keep document controls inside the retained editor so they hide with it.
  // Warm the bundled library code without mounting a hidden file browser.
  useEffect(() => {
    if (!integrated) return;
    const timer = window.setTimeout(() => {
      void import("@app/components/filesPage/FileManagerView").catch(() => {
        // The workbench retries the import through its lazy boundary on demand.
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [integrated]);

  return (
    <div
      className={styles.column}
      data-integrated-caption={integrated}
      data-os={os}
    >
      {!integrated && <TitleBarStrip />}
      {children}
    </div>
  );
}
