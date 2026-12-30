import { parseSelectionWithDiagnostics } from "@app/utils/bulkselection/parseSelection";

// The embedded service exposes rearrangement but disables its separate deletion route.
export function retainedPages(selection: string, total: number) {
  const expression = selection.replace(/(\d+)-(?=,|$)/g, "$1-" + total);
  const { pages, warning } = parseSelectionWithDiagnostics(expression, total, {
    strict: true,
  });
  const removed = new Set(pages);
  if (warning || !removed.size || removed.size >= total)
    throw new Error("Invalid page selection");
  return Array.from({ length: total }, (_, i) => i + 1)
    .filter((page) => !removed.has(page))
    .join(",");
}

export async function buildRetainedPagesRequest(data: FormData) {
  const file = data.get("fileInput");
  if (!(file instanceof File)) throw new Error("Missing PDF file");
  const { pdfWorkerManager } = await import("@app/services/pdfWorkerManager");
  const doc = await pdfWorkerManager.createDocument(await file.arrayBuffer(), {
    disableAutoFetch: true,
    disableStream: true,
  });
  try {
    const form = new FormData();
    form.append("fileInput", file);
    form.append(
      "pageNumbers",
      retainedPages(String(data.get("pageNumbers") ?? ""), doc.numPages),
    );
    return form;
  } finally {
    pdfWorkerManager.destroyDocument(doc);
  }
}
