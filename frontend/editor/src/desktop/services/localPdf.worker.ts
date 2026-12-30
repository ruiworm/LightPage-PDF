import { processPages } from "@app/services/processPages";
import type { PageJob } from "@app/services/localPdf";

self.onmessage = async ({ data }: MessageEvent<PageJob>) => {
  try {
    self.postMessage(await processPages(data));
  } catch {
    // Parsing failures use the original request and the embedded PDF engine.
    self.postMessage(null);
  }
};
