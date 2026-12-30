import { pickDirectory } from "@app/services/directoryPicker";
import type { RestoreFolder } from "@core/services/fileRedaction/restoreFolder";
export type { RestoreFolder };
const key = "lightpage.blackout.directory.v1";

function folder(location: string): RestoreFolder {
  const path = (name: string) => location.replace(/[\\/]$/, "") + "/" + name;
  return {
    name: location,
    async authorize() {},
    async read(name) {
      const { readFile } = await import("@tauri-apps/plugin-fs");
      return new Uint8Array(await readFile(path(name)));
    },
    async write(name, bytes) {
      const { writeFile } = await import("@tauri-apps/plugin-fs");
      await writeFile(path(name), bytes, { createNew: true });
    },
  };
}

export async function previousFolder() {
  try {
    const path = localStorage.getItem(key);
    return path ? folder(path) : undefined;
  } catch {
    return undefined;
  }
}

export async function chooseFolder() {
  const selected = await pickDirectory();
  if (!selected) return;
  try {
    localStorage.setItem(key, selected.path);
  } catch {
    // Keep the selected directory available for this session without persistent storage.
  }
  return folder(selected.path);
}
