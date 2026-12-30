import type {
  TauriHttpRequestConfig,
  TauriHttpResponse,
} from "@app/services/tauriHttpClient";

const routes = {
  "/api/v1/general/rotate-pdf": "rotate",
  "/api/v1/general/remove-pages": "remove",
  "/api/v1/general/merge-pdfs": "merge",
  "/api/v1/general/split-pages": "split",
  "/api/v1/general/split-by-size-or-count": "count",
} as const;

export type PageJob = {
  operation: (typeof routes)[keyof typeof routes];
  files: File[];
  options: Record<string, string>;
};

export function canProcessLocally(
  endpoint: string,
): endpoint is keyof typeof routes {
  return Object.hasOwn(routes, endpoint);
}

function jobFor(config: TauriHttpRequestConfig): PageJob | null {
  const { url, data, method, responseType } = config;
  if (
    !url ||
    !canProcessLocally(url) ||
    method?.toUpperCase() !== "POST" ||
    !(data instanceof FormData) ||
    (responseType !== "blob" && responseType !== "arraybuffer")
  )
    return null;
  const operation = routes[url];
  const files: File[] = [];
  const options: Record<string, string> = {};
  for (const [key, value] of data.entries()) {
    if (key === "fileInput" && value instanceof File) files.push(value);
    else if (typeof value === "string") options[key] = value;
    else return null;
  }
  if (operation === "merge" ? files.length < 2 : files.length !== 1)
    return null;
  if (
    operation === "merge" &&
    (options.sortType !== "orderProvided" ||
      options.generateToc !== "false" ||
      options.removeCertSign !== "false")
  )
    return null;
  if (operation === "count" && !["1", "2"].includes(options.splitType))
    return null;
  // Bound the worker's input before the parser expands streams in memory.
  if (files.reduce((size, file) => size + file.size, 0) > 32 * 1024 * 1024)
    return null;
  return { operation, files, options };
}

function runWorker(
  job: PageJob,
  config: TauriHttpRequestConfig,
): Promise<Blob | null> {
  const { signal, cancelToken } = config;
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL("./localPdf.worker.ts", import.meta.url), {
        type: "module",
      });
    } catch {
      resolve(null);
      return;
    }
    const timeout = setTimeout(() => finish(null), 30000);
    function finish(result: Blob | null, error?: unknown) {
      clearTimeout(timeout);
      worker.terminate();
      signal?.removeEventListener("abort", cancel);
      cancelToken?.unsubscribe?.(cancel);
      if (error) reject(error);
      else resolve(result);
    }
    function cancel() {
      finish(
        null,
        cancelToken?.reason ?? new DOMException("Cancelled", "AbortError"),
      );
    }
    worker.onmessage = (event: MessageEvent<Blob | null>) => finish(event.data);
    worker.onerror = () => finish(null);
    worker.onmessageerror = () => finish(null);
    signal?.addEventListener("abort", cancel, { once: true });
    cancelToken?.subscribe?.(cancel);
    try {
      worker.postMessage(job);
    } catch {
      finish(null);
    }
  });
}

export async function tryLocalPdf(
  config: TauriHttpRequestConfig,
): Promise<TauriHttpResponse<Blob | ArrayBuffer> | null> {
  const job = jobFor(config);
  if (!job) return null;
  config.signal?.throwIfAborted();
  config.cancelToken?.throwIfRequested?.();
  const blob = await runWorker(job, config);
  config.signal?.throwIfAborted();
  config.cancelToken?.throwIfRequested?.();
  if (!blob) return null;
  const data = config.responseType === "blob" ? blob : await blob.arrayBuffer();
  return {
    data,
    config,
    status: 200,
    statusText: "OK",
    headers: { "content-type": blob.type },
  };
}
