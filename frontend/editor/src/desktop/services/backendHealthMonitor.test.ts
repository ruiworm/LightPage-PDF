import { afterEach, expect, it, vi } from "vitest";
import { backendHealthMonitor } from "@app/services/backendHealthMonitor";
import { tauriBackendService } from "@app/services/tauriBackendService";

vi.unmock("@app/services/backendHealthMonitor");
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));
vi.mock("@tauri-apps/plugin-http", () => ({ fetch: mocks.fetch }));
vi.mock("@app/i18n", () => ({ default: { t: (key: string) => key } }));
vi.mock("@app/components/toast", () => ({ alert: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("shares requests during startup and on manual refresh", async () => {
  mocks.invoke.mockResolvedValue(54321);
  mocks.fetch.mockResolvedValue({
    ok: true,
    json: async () => ({ dependenciesReady: true }),
  });
  await tauriBackendService.startBackend();
  await vi.waitFor(() => expect(tauriBackendService.isOnline).toBe(true));
  mocks.fetch.mockClear();
  const results = await Promise.all([
    backendHealthMonitor.checkNow(),
    tauriBackendService.checkBackendHealth(),
  ]);
  expect(results).toEqual([true, true]);
  expect(mocks.fetch).toHaveBeenCalledTimes(1);
  tauriBackendService.reset();
});

it("slows polling when hidden, refreshes on return and stops after unsubscribe", async () => {
  vi.useFakeTimers();
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  const check = vi
    .spyOn(tauriBackendService, "checkBackendHealth")
    .mockResolvedValue(false);
  vi.spyOn(tauriBackendService, "getBackendStatus").mockReturnValue("starting");
  vi.spyOn(tauriBackendService, "getBackendUrl").mockReturnValue(
    "http://127.0.0.1:54321",
  );
  const unsubscribe = backendHealthMonitor.subscribe(vi.fn());
  try {
    await vi.advanceTimersByTimeAsync(5000);
    expect(check).toHaveBeenCalledTimes(1);
    expect(backendHealthMonitor.getSnapshot().status).toBe("starting");
    hidden.mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(30000);
    expect(check).toHaveBeenCalledTimes(2);
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(check).toHaveBeenCalledTimes(3);
  } finally {
    unsubscribe();
  }
  document.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(30000);
  expect(check).toHaveBeenCalledTimes(3);
});

it("does not launch or schedule polling when the app is idle", async () => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  const unsubscribe = backendHealthMonitor.subscribe(vi.fn());
  try {
    await vi.advanceTimersByTimeAsync(60000);
    expect(await backendHealthMonitor.checkNow()).toBe(false);
    expect(mocks.invoke).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    unsubscribe();
  }
});

it("waits for the port and dependency readiness once across concurrent calls", async () => {
  vi.useFakeTimers();
  mocks.invoke
    .mockReset()
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce(null)
    .mockResolvedValue(56789);
  mocks.fetch
    .mockReset()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ dependenciesReady: false }),
    })
    .mockResolvedValue({
      ok: true,
      json: async () => ({ dependenciesReady: true }),
    });
  const first = tauriBackendService.startBackend();
  const second = tauriBackendService.startBackend();
  expect(first).toBe(second);
  await vi.advanceTimersByTimeAsync(260);
  expect(tauriBackendService.getBackendUrl()).toBeNull();
  expect(tauriBackendService.getBackendStatus()).toBe("starting");
  await vi.advanceTimersByTimeAsync(500);
  await Promise.all([first, second]);
  await tauriBackendService.startBackend();
  expect(tauriBackendService.getBackendUrl()).toBe("http://127.0.0.1:56789");
  expect(
    mocks.invoke.mock.calls.filter(([name]) => name === "start_backend"),
  ).toHaveLength(1);
  tauriBackendService.reset();
});

it("allows retry after missing runtime and after a hung native launch", async () => {
  vi.useFakeTimers();
  mocks.invoke
    .mockReset()
    .mockRejectedValueOnce(Error("JRE missing"))
    .mockReturnValueOnce(new Promise(() => {}))
    .mockResolvedValue(56789);
  mocks.fetch.mockResolvedValue({
    ok: true,
    json: async () => ({ dependenciesReady: true }),
  });
  await expect(tauriBackendService.startBackend()).rejects.toThrow(
    "JRE missing",
  );
  expect(tauriBackendService.getBackendStatus()).toBe("unhealthy");
  const timeout = expect(tauriBackendService.startBackend()).rejects.toThrow(
    "timed out",
  );
  await vi.advanceTimersByTimeAsync(120000);
  await timeout;
  await tauriBackendService.startBackend();
  expect(tauriBackendService.isOnline).toBe(true);
  tauriBackendService.reset();
});

it("discards a late reply after a mode change", async () => {
  let resolve!: (value: number) => void;
  const late = new Promise<number>((done) => {
    resolve = done;
  });
  mocks.invoke.mockReset().mockReturnValueOnce(late);
  const pending = tauriBackendService.startBackend();
  tauriBackendService.reset();
  await expect(pending).rejects.toThrow();
  resolve(50123);
  await Promise.resolve();
  expect(tauriBackendService.getBackendStatus()).toBe("stopped");
  expect(tauriBackendService.getBackendUrl()).toBeNull();
  expect(mocks.invoke).toHaveBeenCalledOnce();
});
