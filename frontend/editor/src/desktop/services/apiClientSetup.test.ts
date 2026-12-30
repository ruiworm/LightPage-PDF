import { beforeEach, expect, it, vi } from "vitest";
import type { AxiosInstance } from "axios";
import { create } from "@app/services/tauriHttpClient";
import { setupApiInterceptors } from "@app/services/apiClientSetup";

const { fetchMock, backend } = vi.hoisted(() => ({
  fetchMock: vi.fn(),
  backend: {
    isOnline: false,
    getBackendUrl: vi.fn(),
    startBackend: vi.fn(),
  },
}));
vi.mock("@tauri-apps/plugin-http", () => ({ fetch: fetchMock }));
vi.mock("@app/services/tauriBackendService", () => ({
  tauriBackendService: backend,
}));

const client = create({ baseURL: "" });
setupApiInterceptors(client as unknown as AxiosInstance);

beforeEach(() => {
  vi.clearAllMocks();
  backend.isOnline = false;
  backend.getBackendUrl.mockReturnValue(null);
  backend.startBackend.mockImplementation(async () => {
    backend.isOnline = true;
    backend.getBackendUrl.mockReturnValue("http://127.0.0.1:12345");
  });
  fetchMock.mockImplementation(async () => Response.json({ ok: true }));
});

it.each([
  "https://example.org/api/v1/general/rotate-pdf",
  "/api/v1/auth/login",
  "/api/v1/team/list",
])("rejects %s without starting Java or sending a request", async (url) => {
  await expect(client.get(url)).rejects.toThrow("Local PDF requests only");
  expect(backend.startBackend).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();
});

it("keeps Java idle for configuration probes", async () => {
  await expect(client.get("/api/v1/config/app-config")).rejects.toThrow();
  expect(backend.startBackend).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();
});

it("uses the bundled backend for tools without forwarding credentials", async () => {
  const url = "/api/v1/general/rotate-pdf";
  await client.post(url, null, {
    baseURL: "https://example.org",
    headers: { Authorization: "Bearer test" },
  });
  await client.post(url);
  expect(backend.startBackend).toHaveBeenCalledTimes(1);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  for (const [target, options] of fetchMock.mock.calls) {
    expect(target).toBe("http://127.0.0.1:12345" + url);
    expect(options.credentials).toBe("omit");
    expect(new Headers(options.headers).has("Authorization")).toBe(false);
  }
});

vi.mock("@app/services/tauriLocalProxy", () => ({
  shouldUseFastLocalTransport: () => false,
}));
vi.mock("@app/services/pdfWorkerManager", () => ({
  pdfWorkerManager: {
    createDocument: async () => ({ numPages: 5 }),
    destroyDocument: vi.fn(),
  },
}));

it("sends retained pages to the local engine when deletion needs a fallback", async () => {
  const data = new FormData();
  const file = new File(["sample"], "pages.pdf");
  Object.assign(file, { arrayBuffer: async () => new ArrayBuffer(0) });
  data.append("fileInput", file);
  data.append("pageNumbers", "1,3");
  await client.post("/api/v1/general/remove-pages", data);
  expect(backend.startBackend).toHaveBeenCalledOnce();
  const [url, options] = fetchMock.mock.calls[0];
  expect(url).toBe("http://127.0.0.1:12345/api/v1/general/rearrange-pages");
  expect(options.body.get("pageNumbers")).toBe("2,4,5");
  expect(data.get("pageNumbers")).toBe("1,3");
});
