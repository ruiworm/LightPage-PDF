import { fetch } from "@tauri-apps/plugin-http";
import { tauriBackendService } from "@app/services/tauriBackendService";

/** Legacy Word preview and redaction must keep the original on this device, even in server mode. */
export async function convertLocalWordToPdf(
  file: File,
  signal?: AbortSignal,
): Promise<File> {
  signal?.throwIfAborted();
  await tauriBackendService.startBackend();
  signal?.throwIfAborted();
  const origin = tauriBackendService.getBackendUrl();
  if (!origin) throw Error("LEGACY_WORD_UNAVAILABLE");
  const body = new FormData();
  body.append("fileInput", file);
  const response = await fetch(origin + "/api/v1/convert/file/pdf", {
    method: "POST",
    body,
    signal,
  });
  if (!response.ok || !response.headers.get("content-type")?.includes("pdf"))
    throw Error("LEGACY_WORD_UNAVAILABLE");
  return new File(
    [await response.blob()],
    file.name.replace(/\.doc$/i, ".pdf"),
    { type: "application/pdf" },
  );
}
