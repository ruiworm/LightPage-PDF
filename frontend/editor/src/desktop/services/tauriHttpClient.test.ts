import { describe, expect, test, vi, beforeEach, afterEach } from "vitest";

// Regression: a caller-set "Content-Type: multipart/form-data" (no boundary) on a
// FormData POST must NOT reach the server, or Jetty rejects it with
// "No multipart boundary parameter in Content-Type". The client must drop it so the
// native fetch generates the boundary (axios does this for FormData).

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }));
vi.mock("@tauri-apps/plugin-http", () => ({ fetch: fetchMock }));

import { create } from "@app/services/tauriHttpClient";

function okJson() {
  return {
    ok: true,
    status: 200,
    statusText: "OK",
    headers: new Headers({ "content-type": "application/json" }),
    text: async () => "{}",
  };
}

function lastFetchHeaders(): Record<string, string> {
  const opts = fetchMock.mock.calls[0]?.[1] ?? {};
  return (opts.headers ?? {}) as Record<string, string>;
}

describe("tauriHttpClient — local request origin", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(okJson());
  });

  afterEach(() => vi.unstubAllEnvs());

  test.each([true, false])(
    "does not spoof the webview origin (DEV=%s)",
    async (dev) => {
      vi.stubEnv("DEV", dev);
      const client = create({ baseURL: "http://127.0.0.1:12345" });
      await client.get("/api/v1/config/app-config");
      expect(fetchMock).toHaveBeenCalledOnce();
      expect(
        new Headers(fetchMock.mock.calls[0][1].headers).has("Origin"),
      ).toBe(false);
    },
  );
});

describe("tauriHttpClient — Content-Type handling", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(okJson());
  });

  test("sends URLSearchParams as an encoded form with repeated and empty values", async () => {
    const client = create({ baseURL: "https://api.test" });
    const params = new URLSearchParams([
      ["username", "Jörg + admin&"],
      ["role", "ROLE_USER"],
      ["role", "ROLE_ADMIN"],
      ["empty", ""],
    ]);

    await client.post("/api/v1/user/admin/saveUser", params);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.test/api/v1/user/admin/saveUser",
      expect.objectContaining({
        body: "username=J%C3%B6rg+%2B+admin%26&role=ROLE_USER&role=ROLE_ADMIN&empty=",
        headers: expect.objectContaining({
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
        }),
      }),
    );
  });

  test.each(["Content-Type", "content-type", "CONTENT-TYPE"])(
    "preserves an explicit %s header for URLSearchParams",
    async (header) => {
      const client = create({ baseURL: "https://api.test" });
      const contentType = "application/x-www-form-urlencoded";

      await client.post(
        "/api/v1/team/rename",
        new URLSearchParams({ name: "A B" }),
        {
          headers: { [header]: contentType },
        },
      );

      expect(fetchMock.mock.calls[0][1].body).toBe("name=A+B");
      expect(
        Object.entries(lastFetchHeaders()).filter(
          ([key]) => key.toLowerCase() === "content-type",
        ),
      ).toEqual([[header, contentType]]);
    },
  );

  test("strips a caller-set Content-Type on FormData so the boundary is generated", async () => {
    const client = create({ baseURL: "https://api.test" });
    const form = new FormData();
    form.append("fileInput", new Blob(["x"]), "f.pdf");

    await client.post("/api/v1/policies/abc/run", form, {
      headers: { "Content-Type": "multipart/form-data" },
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const keys = Object.keys(lastFetchHeaders()).map((k) => k.toLowerCase());
    expect(keys).not.toContain("content-type");
    expect(fetchMock.mock.calls[0][1].body).toBeInstanceOf(FormData);
  });

  test("keeps application/json for plain object bodies", async () => {
    const client = create({ baseURL: "https://api.test" });
    await client.post("/api/v1/x", { a: 1 });

    const ct = Object.entries(lastFetchHeaders()).find(
      ([k]) => k.toLowerCase() === "content-type",
    )?.[1];
    expect(ct).toBe("application/json");
  });
});
