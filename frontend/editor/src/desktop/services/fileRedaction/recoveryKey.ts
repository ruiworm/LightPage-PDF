import { invoke } from "@tauri-apps/api/core";

export async function systemKey(): Promise<CryptoKey | undefined> {
  const secret = await invoke<number[] | null>("recovery_key");
  if (!secret) return undefined;
  return crypto.subtle.importKey(
    "raw",
    new Uint8Array(secret),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
}
