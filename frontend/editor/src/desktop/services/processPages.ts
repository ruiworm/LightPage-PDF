import { PDFDocument, PDFName, degrees } from "@cantoo/pdf-lib";
import JSZip from "jszip";
import type { PageJob } from "@app/services/localPdf";

function selectedPages(input: string, total: number) {
  const result = new Set<number>();
  if (/^all$/i.test(input.trim()))
    return new Set(Array.from({ length: total }, (_, i) => i + 1));
  for (const token of input.replace(/\s/g, "").split(",")) {
    const match = /^([1-9]\d*)(?:-([1-9]\d*)?)?$/.exec(token);
    if (!match) return null;
    const start = Number(match[1]);
    const end = token.endsWith("-") ? total : Number(match[2] ?? start);
    if (start > end || end > total) return null;
    for (let n = start; n <= end; n++) result.add(n);
  }
  return result;
}

function splitEnds(job: PageJob, total: number) {
  const { options, operation } = job;
  if (operation === "split") {
    const selection = selectedPages(options.pageNumbers ?? "", total);
    if (!selection) return null;
    return [...selection.add(total)].sort((a, b) => a - b);
  }
  const value = Number(options.splitValue);
  if (!Number.isSafeInteger(value) || value < 1) return null;
  const byPages = options.splitType === "1";
  const parts = byPages ? Math.ceil(total / value) : Math.min(total, value);
  const size = byPages ? value : Math.floor(total / parts);
  return Array.from({ length: parts }, (_, index) => {
    const count = index + 1;
    return byPages
      ? Math.min(count * size, total)
      : count * size + Math.min(count, total % parts);
  });
}

async function appendPages(
  output: PDFDocument,
  source: PDFDocument,
  indices: number[],
) {
  for (const page of await output.copyPages(source, indices))
    output.addPage(page);
}

async function pdfBlob(doc: PDFDocument) {
  return new Blob([new Uint8Array(await doc.save())], {
    type: "application/pdf",
  });
}

export async function processPages(job: PageJob): Promise<Blob | null> {
  const { files, operation, options } = job;
  const sources: PDFDocument[] = [];
  let pages = 0;
  for (const file of files) {
    const doc = await PDFDocument.load(await file.arrayBuffer(), {
      updateMetadata: false,
      throwOnInvalidObject: true,
    });
    pages += doc.getPageCount();
    if (doc.isEncrypted || !doc.getPageCount() || pages > 500) return null;
    // Page copying cannot reliably transfer document-level references.
    const unsupported = ["AcroForm", "Perms", "Collection"];
    if (operation !== "rotate")
      unsupported.push(
        "Outlines",
        "Names",
        "StructTreeRoot",
        "PageLabels",
        "OCProperties",
        "Dests",
        "OpenAction",
      );
    if (unsupported.some((key) => doc.catalog.has(PDFName.of(key))))
      return null;
    if (
      operation !== "rotate" &&
      doc.getPages().some((page) => page.node.Annots()?.size())
    )
      return null;
    sources.push(doc);
  }
  const [source] = sources;
  if (operation === "rotate") {
    if (!/^(0|90|180|270)$/.test(options.angle)) return null;
    for (const page of source.getPages())
      page.setRotation(
        degrees((page.getRotation().angle + Number(options.angle) + 360) % 360),
      );
    return pdfBlob(source);
  }
  if (operation === "merge") {
    const output = await PDFDocument.create();
    for (const doc of sources)
      await appendPages(output, doc, doc.getPageIndices());
    return pdfBlob(output);
  }
  if (operation === "remove") {
    const selection = selectedPages(options.pageNumbers ?? "", pages);
    if (!selection || selection.size === pages) return null;
    // Rebuild from retained pages so removed content isn't serialized as orphan objects.
    const output = await PDFDocument.create();
    await appendPages(
      output,
      source,
      source.getPageIndices().filter((i) => !selection.has(i + 1)),
    );
    return pdfBlob(output);
  }
  const ends = splitEnds(job, pages);
  if (!ends || ends.length > 100) return null;
  const archive = new JSZip();
  const base =
    files[0].name.replace(/\.pdf$/i, "").replace(/[\\/]/g, "_") || "document";
  let start = 0;
  let bytes = 0;
  for (const [index, end] of ends.entries()) {
    const part = await PDFDocument.create();
    await appendPages(part, source, source.getPageIndices().slice(start, end));
    const output = await part.save();
    bytes += output.length;
    if (bytes > 64 * 1024 * 1024) return null;
    archive.file(`${base}_${index + 1}.pdf`, output);
    start = end;
  }
  return archive.generateAsync({ type: "blob" });
}
