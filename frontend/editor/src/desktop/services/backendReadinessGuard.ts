import { canProcessLocally } from "@app/services/localPdf";
import i18n from "@app/i18n";
import { alert } from "@app/components/toast";
import { tauriBackendService } from "@app/services/tauriBackendService";
const BACKEND_TOAST_COOLDOWN_MS = 4000;
let lastBackendToast = 0;

/** Custom processors acquire the backend through the router only if they make a tool request. */
export async function ensureBackendReady(endpoint?: string): Promise<boolean> {
  if (!endpoint || canProcessLocally(endpoint)) return true;
  try {
    await tauriBackendService.startBackend();
    return true;
  } catch {
    const now = Date.now();
    if (now - lastBackendToast > BACKEND_TOAST_COOLDOWN_MS) {
      lastBackendToast = now;
      alert({
        alertType: "error",
        title: i18n.t("backendHealth.offline", "Backend Offline"),
        body: i18n.t("backendHealth.unavailable", "Backend is unavailable"),
        isPersistentPopup: false,
      });
    }
    return false;
  }
}
