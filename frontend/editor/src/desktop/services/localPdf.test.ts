import { afterEach, expect, it, vi } from "vitest";
import { PDFDocument, degrees } from "@cantoo/pdf-lib";
import JSZip from "jszip";
import { processPages } from "@app/services/processPages";
import { tryLocalPdf, type PageJob } from "@app/services/localPdf";
import { create } from "@app/services/tauriHttpClient";

afterEach(() => vi.unstubAllGlobals());

async function sample(widths: number[], form = false) {
  const pdf = await PDFDocument.create();
  for (const width of widths) pdf.addPage([width, 500]);
  pdf.getPage(0).setRotation(degrees(270));
  if (form) pdf.getForm().createTextField("name").addToPage(pdf.getPage(0));
  const bytes = await pdf.save();
  return Object.assign(new File([new Uint8Array(bytes)], "文件.pdf"), {
    arrayBuffer: async () => bytes.buffer,
  });
}

async function read(blob: Blob | null) {
  expect(blob).toBeTruthy();
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob!);
  });
}

async function widths(bytes: ArrayBuffer) {
  return (await PDFDocument.load(bytes))
    .getPages()
    .map((page) => page.getWidth());
}

it("adds rotations relative to each existing page angle", async () => {
  const blob = await processPages({
    operation: "rotate",
    files: [await sample([200, 300])],
    options: { angle: "90" },
  });
  const pdf = await PDFDocument.load(await read(blob));
  expect(pdf.getPages().map((p) => p.getRotation().angle)).toEqual([0, 90]);
});

it("keeps input order and page sizes when merging", async () => {
  const files = [await sample([300, 200]), await sample([400])];
  const blob = await processPages({ operation: "merge", files, options: {} });
  expect(await widths(await read(blob))).toEqual([300, 200, 400]);
});

it("removes a range and repeated selections without shifting later indices", async () => {
  const blob = await processPages({
    operation: "remove",
    files: [await sample([101, 102, 103, 104, 105])],
    options: { pageNumbers: "2-3,2,5-" },
  });
  expect(await widths(await read(blob))).toEqual([101, 104]);
});

const cases: [PageJob["operation"], PageJob["options"], number[][]][] = [
  ["split", { pageNumbers: "1,3" }, [[101], [102, 103], [104, 105]]],
  ["split", { pageNumbers: "all" }, [[101], [102], [103], [104], [105]]],
  [
    "count",
    { splitType: "1", splitValue: "2" },
    [[101, 102], [103, 104], [105]],
  ],
  [
    "count",
    { splitType: "2", splitValue: "2" },
    [
      [101, 102, 103],
      [104, 105],
    ],
  ],
];
it.each(cases)("splits using %s %j", async (operation, options, expected) => {
  const blob = await processPages({
    operation,
    files: [await sample([101, 102, 103, 104, 105])],
    options,
  });
  const zip = await JSZip.loadAsync(await read(blob));
  expect(Object.keys(zip.files)).toEqual(
    expected.map((_, i) => `文件_${i + 1}.pdf`),
  );
  expect(
    await Promise.all(
      Object.values(zip.files).map(async (f) =>
        widths(await f.async("arraybuffer")),
      ),
    ),
  ).toEqual(expected);
});

it.each(["all", "0", "3", "2-1", "2n"])(
  "delegates unsupported or empty deletions (%s)",
  async (pageNumbers) => {
    expect(
      await processPages({
        operation: "remove",
        files: [await sample([101, 102])],
        options: { pageNumbers },
      }),
    ).toBeNull();
  },
);

it("leaves forms intact for the embedded backend", async () => {
  expect(
    await processPages({
      operation: "split",
      files: [await sample([101, 102], true)],
      options: { pageNumbers: "1" },
    }),
  ).toBeNull();
});

it("bypasses HTTP on success and terminates the worker", async () => {
  const terminate = vi.fn();
  vi.stubGlobal(
    "Worker",
    class {
      terminate = terminate;
      onmessage!: (event: { data: Blob }) => void;
      postMessage() {
        this.onmessage({
          data: new Blob(["pdf"], { type: "application/pdf" }),
        });
      }
    },
  );
  const client = create({}, tryLocalPdf);
  const intercept = vi.fn(() => {
    throw Error("Unexpected HTTP");
  });
  client.interceptors.request.use(intercept);
  const form = new FormData();
  form.append("fileInput", await sample([101]));
  form.append("angle", "90");
  const response = await client.post("/api/v1/general/rotate-pdf", form, {
    responseType: "blob",
  });
  expect(response.headers["content-type"]).toBe("application/pdf");
  expect(intercept).not.toHaveBeenCalled();
  expect(terminate).toHaveBeenCalledOnce();
});

it("stops on cancellation without trying Java", async () => {
  const terminate = vi.fn();
  vi.stubGlobal(
    "Worker",
    class {
      terminate = terminate;
      postMessage() {}
    },
  );
  const controller = new AbortController();
  const data = new FormData();
  data.append("fileInput", await sample([101]));
  data.append("angle", "90");
  const result = tryLocalPdf({
    method: "POST",
    url: "/api/v1/general/rotate-pdf",
    data,
    responseType: "blob",
    signal: controller.signal,
  });
  controller.abort();
  await expect(result).rejects.toMatchObject({ name: "AbortError" });
  expect(terminate).toHaveBeenCalledOnce();
});
