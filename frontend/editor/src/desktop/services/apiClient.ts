import { tryLocalPdf } from "@app/services/localPdf";
import type { AxiosInstance } from "axios";
import { create } from "@app/services/tauriHttpClient";
import { handleHttpError } from "@app/services/httpErrorHandler";
import { setupApiInterceptors } from "@app/services/apiClientSetup";

// Create Tauri HTTP client with default config
const apiClient = create(
  {
    baseURL: "",
    responseType: "json",
    withCredentials: false, // Desktop doesn't need credentials
  },
  tryLocalPdf,
);

// Setup interceptors (local backend routing)
// Cast to AxiosInstance - Tauri client has compatible API
setupApiInterceptors(apiClient as unknown as AxiosInstance);

// ---------- Install error interceptor ----------
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    await handleHttpError(error); // Handle error (shows toast unless suppressed)
    return Promise.reject(error);
  },
);

// ---------- Exports ----------
export default apiClient;
