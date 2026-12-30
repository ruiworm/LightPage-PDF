import {
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFString,
  type PDFPage,
} from "@cantoo/pdf-lib";
import type { RestoreFolder } from "@app/services/fileRedaction/restoreFolder";
import type { RedactionRect } from "@app/types/fileRedaction";

interface Patch extends RedactionRect {
  png: string;
}
interface PageData {
  width: number;
  height: number;
  pixelsWide: number;
  pixelsHigh: number;
  patches: Patch[];
}
const tag = PDFName.of("LightPageBlackoutV1");
const encoder = new TextEncoder();

/** Capture only the pixels about to be painted. Overlapping patches are undone in reverse order. */
export class BlackoutArchive {
  private readonly id = crypto.randomUUID();
  private readonly pages: PageData[] = [];

  capture(canvas: HTMLCanvasElement, page: PDFPage) {
    const data: PageData = {
      ...page.getSize(),
      pixelsWide: canvas.width,
      pixelsHigh: canvas.height,
      patches: [],
    };
    return (rect: RedactionRect) => {
      if (!data.patches.length) {
        page.node.set(tag, PDFString.of(this.id + "/" + this.pages.length));
        this.pages.push(data);
      }
      const crop = document.createElement("canvas");
      crop.width = rect.width;
      crop.height = rect.height;
      crop.getContext("2d")!.drawImage(canvas, -rect.x, -rect.y);
      data.patches.push({ ...rect, png: crop.toDataURL("image/png") });
      crop.width = 0;
    };
  }

  async save(folder: RestoreFolder, label?: string) {
    if (!this.pages.length) throw Error("BLACKOUT_EMPTY");
    try {
      const secret = crypto.getRandomValues(new Uint8Array(32));
      const key = await crypto.subtle.importKey(
        "raw",
        secret,
        "AES-GCM",
        false,
        ["encrypt"],
      );
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const cipher = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: encoder.encode(this.id) },
        key,
        encoder.encode(JSON.stringify(this.pages)),
      );
      const bytes = new Uint8Array(12 + cipher.byteLength);
      bytes.set(iv);
      bytes.set(new Uint8Array(cipher), 12);
      await folder.write(this.id + ".lp-key", secret);
      await folder.write(this.id + ".lp-restore", bytes, label);
    } catch {
      throw Error("BLACKOUT_WRITE");
    }
  }
}

async function readPages(
  folder: RestoreFolder,
  id: string,
): Promise<PageData[]> {
  const bytes = await folder.read(id + ".lp-restore");
  const key = await crypto.subtle.importKey(
    "raw",
    await folder.read(id + ".lp-key"),
    "AES-GCM",
    false,
    ["decrypt"],
  );
  const plain = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: bytes.subarray(0, 12),
      additionalData: encoder.encode(id),
    },
    key,
    bytes.subarray(12),
  );
  return JSON.parse(new TextDecoder().decode(plain));
}

function verifyBlack(canvas: HTMLCanvasElement, patch: Patch) {
  // PDF renderers interpolate the boundary between the page image and its neighbours.
  const inset = Math.min(patch.width, patch.height) >= 5 ? 1 : 0;
  const pixels = canvas
    .getContext("2d")!
    .getImageData(
      patch.x + inset,
      patch.y + inset,
      patch.width - inset * 2,
      patch.height - inset * 2,
    ).data;
  for (let i = 0; i < pixels.length; i += 4) {
    if (
      pixels[i] > 16 ||
      pixels[i + 1] > 16 ||
      pixels[i + 2] > 16 ||
      pixels[i + 3] !== 255
    )
      throw Error("BLACKOUT_CONFLICT");
  }
}

/** Only explicit page identities can trigger recovery. Never guess by name or page number. */
export async function restoreBlackout(
  file: File,
  folder: RestoreFolder,
): Promise<File> {
  const bytes = await file.arrayBuffer();
  const output = await PDFDocument.load(new Uint8Array(bytes));
  const marked = output.getPages().flatMap((page, index) => {
    const marker = page.node.lookup(tag);
    if (!marker) return [];
    // Editors may reserialize the same page identity with octal escapes or hex.
    const match =
      (marker instanceof PDFString || marker instanceof PDFHexString) &&
      /^([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})\/(\d+)$/.exec(
        marker.decodeText(),
      );
    if (!match) throw Error("BLACKOUT_CONFLICT");
    return [{ page, index, id: match[1], slot: Number(match[2]) }];
  });
  const id = marked[0]?.id;
  if (
    !id ||
    marked.some((m) => m.id !== id) ||
    new Set(marked.map((m) => m.slot)).size !== marked.length
  )
    throw Error("BLACKOUT_CONFLICT");
  const pages = await readPages(folder, id);
  if (pages.length !== marked.length) throw Error("BLACKOUT_CONFLICT");
  const { pdfWorkerManager } = await import("@app/services/pdfWorkerManager");
  const pdf = await pdfWorkerManager.createDocument(bytes.slice(0), {
    openTimeoutMs: 30000,
  });
  try {
    for (const { page, index, slot } of marked) {
      const data = pages[slot];
      const box = page.getCropBox();
      if (
        !data ||
        page.getRotation().angle !== 0 ||
        box.x ||
        box.y ||
        box.width !== data.width ||
        box.height !== data.height ||
        page.getWidth() !== data.width ||
        page.getHeight() !== data.height
      )
        throw Error("BLACKOUT_CONFLICT");
      const view = await pdf.getPage(index + 1);
      const viewport = view.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      if (
        Math.ceil(viewport.width) !== data.pixelsWide ||
        Math.ceil(viewport.height) !== data.pixelsHigh
      )
        throw Error("BLACKOUT_CONFLICT");
      canvas.width = data.pixelsWide;
      canvas.height = data.pixelsHigh;
      await view.render({
        canvas,
        canvasContext: canvas.getContext("2d")!,
        viewport,
      }).promise;
      for (const patch of data.patches) verifyBlack(canvas, patch);
      canvas.width = 0;
      const sx = data.width / data.pixelsWide,
        sy = data.height / data.pixelsHigh;
      for (const patch of data.patches.reverse()) {
        const image = await output.embedPng(patch.png);
        page.drawImage(image, {
          x: patch.x * sx,
          y: data.height - (patch.y + patch.height) * sy,
          width: patch.width * sx,
          height: patch.height * sy,
        });
      }
      page.node.delete(tag);
    }
    return new File(
      [new Uint8Array(await output.save()).buffer],
      file.name.replace(/\.pdf$/i, "") + "_还原.pdf",
      {
        type: "application/pdf",
      },
    );
  } finally {
    await pdfWorkerManager.destroyDocument(pdf);
  }
}
