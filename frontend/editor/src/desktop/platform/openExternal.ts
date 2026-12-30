import { open as shellOpen } from "@tauri-apps/plugin-shell";
export async function openExternal(url: string): Promise<void> {
  await shellOpen(url);
}
