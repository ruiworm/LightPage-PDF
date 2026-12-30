import { it, vi, expect } from "vitest";
import { convertLocalWordToPdf } from "@app/services/localWordConversion";
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), start: vi.fn() }));
vi.mock("@tauri-apps/plugin-http", () => ({ fetch: mocks.fetch }));
vi.mock("@app/services/tauriBackendService", () => ({
  tauriBackendService: {
    startBackend: mocks.start,
    getBackendUrl: () => "http://127.0.0.1:52123",
  },
}));
it("starts the bundled converter only for a live request and keeps DOC local", async () => {
  const file = new File(["word"], "test.doc");
  const abort = new AbortController();
  abort.abort();
  await expect(convertLocalWordToPdf(file, abort.signal)).rejects.toThrow();
  expect(mocks.start).not.toHaveBeenCalled();
  mocks.fetch.mockResolvedValue({
    ok: true,
    headers: new Headers({ "content-type": "application/pdf" }),
    blob: async () => new Blob(["data"]),
  });
  const result = await convertLocalWordToPdf(file);
  expect(mocks.start).toHaveBeenCalledOnce();
  expect(mocks.fetch.mock.calls[0][0]).toBe(
    "http://127.0.0.1:52123/api/v1/convert/file/pdf",
  );
  expect(result.name).toBe("test.pdf");
});
