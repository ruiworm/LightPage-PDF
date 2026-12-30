import { IDBFactory } from "fake-indexeddb";
import {
  localFolder,
  restoreLocal,
} from "@app/services/fileRedaction/recoveryVault";
import { afterEach, expect, it, vi } from "vitest";
import { File as NativeFile } from "node:buffer";
import { webcrypto } from "node:crypto";
import { createCanvas, DOMMatrix, Path2D, ImageData } from "@napi-rs/canvas";
import { paintRedactions } from "@app/services/fileRedaction/documents";
import {
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFString,
  rgb,
} from "@cantoo/pdf-lib";
import {
  BlackoutArchive,
  restoreBlackout,
} from "@app/services/fileRedaction/blackout";
import type { RestoreFolder } from "@app/services/fileRedaction/restoreFolder";

vi.mock("@app/services/pdfWorkerManager", () => ({
  pdfWorkerManager: {
    createDocument: async (data: ArrayBuffer) =>
      (await import("pdfjs-dist/legacy/build/pdf.mjs")).getDocument({
        data: new Uint8Array(data),
      }).promise,
    destroyDocument: async (doc: { destroy: () => Promise<void> }) =>
      doc.destroy(),
  },
}));
afterEach(() => vi.unstubAllGlobals());

it("restores only the original crop after insertion and edits, and rejects changed masks or damaged archives", async () => {
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("File", NativeFile);
  vi.stubGlobal("DOMMatrix", DOMMatrix);
  vi.stubGlobal("Path2D", Path2D);
  vi.stubGlobal("ImageData", ImageData);
  vi.stubGlobal("document", { createElement: () => createCanvas(1, 1) });
  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  const folder: RestoreFolder = {
    name: "archive",
    authorize: async () => {},
    write: async (name, data) => {
      files.set(name, data);
    },
    read: async (name) => files.get(name)!,
  };
  const doc = await PDFDocument.create();
  const page = doc.addPage([200, 100]);
  const archive = new BlackoutArchive();
  const source = createCanvas(400, 200);
  const ctx = source.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 400, 200);
  ctx.fillStyle = "red";
  ctx.fillRect(20, 20, 60, 40);
  const surface = source as unknown as HTMLCanvasElement;
  paintRedactions(
    surface,
    { index: 0, width: 200, height: 100, source: "text", text: "", spans: [] },
    [
      {
        id: "hit",
        documentId: "pdf",
        category: "region",
        pageIndex: 0,
        original: "",
        start: 0,
        end: 0,
        selected: true,
        review: false,
        rects: [
          { x: 10, y: 10, width: 30, height: 20 },
          { x: 30, y: 20, width: 20, height: 20 },
        ],
      },
    ],
    new Map(),
    "reversible",
    archive.capture(surface, page),
  );
  expect([...ctx.getImageData(45, 40, 1, 1).data]).toEqual([0, 0, 0, 255]);
  page.drawImage(await doc.embedPng(source.toDataURL("image/png")), {
    x: 0,
    y: 0,
    width: 200,
    height: 100,
  });
  await expect(
    archive.save({
      ...folder,
      write: async (name) => {
        if (name.endsWith(".lp-restore")) throw Error("disk full");
      },
    }),
  ).rejects.toThrow("BLACKOUT_WRITE");
  await archive.save(folder);
  const edit = await PDFDocument.load(await doc.save());
  edit.insertPage(0, [100, 100]);
  const edited = edit.getPage(1);
  edited.drawRectangle({
    x: 120,
    y: 20,
    width: 50,
    height: 40,
    color: rgb(0, 0, 1),
  });
  const asFile = async () =>
    new File([new Uint8Array(await edit.save()).buffer], "renamed.pdf");
  const input = await asFile();
  vi.stubGlobal("indexedDB", new IDBFactory());
  await archive.save(localFolder(), "output.pdf");
  const result = await restoreLocal(input);
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const restored = await getDocument({
    data: new Uint8Array(await result.arrayBuffer()),
  }).promise;
  try {
    expect(restored.numPages).toBe(2);
    const view = await restored.getPage(2);
    const canvas = createCanvas(400, 200) as unknown as HTMLCanvasElement;
    const context = canvas.getContext("2d")!;
    await view.render({
      canvas,
      canvasContext: context,
      viewport: view.getViewport({ scale: 2 }),
    }).promise;
    expect([...context.getImageData(45, 40, 1, 1).data]).toEqual([
      255, 0, 0, 255,
    ]);
    expect([...context.getImageData(70, 50, 1, 1).data]).toEqual([
      255, 0, 0, 255,
    ]);
    expect([...context.getImageData(270, 120, 1, 1).data]).toEqual([
      0, 0, 255, 255,
    ]);
  } finally {
    await restored.destroy();
  }
  const tag = PDFName.of("LightPageBlackoutV1");
  const id = edited.node.lookup(tag, PDFString).decodeText();
  for (const encoded of [
    PDFString.of(id.replaceAll("-", "\\055").replace("/", "\\057")),
    PDFHexString.fromText(id),
  ]) {
    edited.node.set(tag, encoded);
    const recovered = await restoreBlackout(await asFile(), folder);
    const reopened = await PDFDocument.load(
      new Uint8Array(await recovered.arrayBuffer()),
    );
    expect(reopened.getPage(1).node.has(tag)).toBe(false);
  }
  edited.node.set(tag, PDFString.of("invalid"));
  await expect(restoreBlackout(await asFile(), folder)).rejects.toThrow(
    "BLACKOUT_CONFLICT",
  );
  const changed = await PDFDocument.load(
    new Uint8Array(await input.arrayBuffer()),
  );
  changed.getPage(1).drawRectangle({
    x: 15,
    y: 72,
    width: 10,
    height: 10,
    color: rgb(1, 1, 1),
  });
  await expect(
    restoreBlackout(
      new File([new Uint8Array(await changed.save()).buffer], "changed.pdf"),
      folder,
    ),
  ).rejects.toThrow("BLACKOUT_CONFLICT");
  const payload = [...files.keys()].find((name) =>
    name.endsWith(".lp-restore"),
  )!;
  files.get(payload)![20] ^= 1;
  await expect(restoreBlackout(input, folder)).rejects.toThrow();
});
