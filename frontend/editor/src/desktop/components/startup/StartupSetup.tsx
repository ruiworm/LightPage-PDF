import type { ReactNode } from "react";
import { StartupSetup as CoreStartupSetup } from "@core/components/startup/StartupSetup";
import { useAppConfig } from "@app/contexts/AppConfigContext";

/** DesktopConfigSync owns backend readiness. */
export function StartupSetup({ children }: { children: ReactNode }) {
  const { config } = useAppConfig();
  if (!config?.appVersion) return <>{children}</>;
  return (
    <CoreStartupSetup refreshConfigOnMount={false}>{children}</CoreStartupSetup>
  );
}
