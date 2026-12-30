import type { AxiosInstance } from "axios";
import { tauriBackendService } from "@app/services/tauriBackendService";
import { createBackendNotReadyError } from "@app/constants/backendErrors";

export async function getAuthHeaders(): Promise<Record<string, string>> {
  return {};
}

/** Only relative API paths may reach the bundled Java process. */
export function setupApiInterceptors(client: AxiosInstance) {
  client.interceptors.request.use(async (config) => {
    const path = config.url ?? "";
    if (
      !path.startsWith("/api/") ||
      /^\/api\/v1\/(?:auth|team|payg|policies|processing-folders|automation|storage|ai|user|admin|proprietary|notifications)(?:[/?]|$)/.test(
        path,
      )
    )
      throw Error("Local PDF requests only");
    if (
      !tauriBackendService.isOnline &&
      /^\/api\/v1\/(?:general|convert|misc|security|filter|multi-tool|form|mobile-scanner|docparse|ui-data)\//.test(
        path,
      ) &&
      !path.startsWith("/api/v1/ui-data/footer-info")
    )
      await tauriBackendService.startBackend();
    if (
      path === "/api/v1/general/remove-pages" &&
      config.data instanceof FormData
    ) {
      const { buildRetainedPagesRequest } =
        await import("@app/services/retainedPages");
      config.data = await buildRetainedPagesRequest(config.data);
      config.url = "/api/v1/general/rearrange-pages";
    }
    const origin = tauriBackendService.getBackendUrl();
    if (!origin) throw createBackendNotReadyError();
    for (const key of Object.keys(config.headers ?? {})) {
      if (/^(authorization|cookie|x-api-key)$/i.test(key))
        delete config.headers[key];
    }
    config.baseURL = origin;
    config.withCredentials = false;
    Object.assign(config, { skipAuthRedirect: true });
    return config;
  });
}
