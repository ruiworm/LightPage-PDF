export interface RestoreFolder {
  name: string;
  read(name: string): Promise<Uint8Array<ArrayBuffer>>;
  write(
    name: string,
    bytes: Uint8Array<ArrayBuffer>,
    label?: string,
  ): Promise<void>;
  authorize(): Promise<void>;
}

function folder(location: FileSystemDirectoryHandle): RestoreFolder {
  return {
    name: location.name,
    async authorize() {
      if (
        location.requestPermission &&
        (await location.requestPermission({ mode: "readwrite" })) !== "granted"
      )
        throw Error();
    },
    async read(name) {
      const handle = await location.getFileHandle(name);
      return new Uint8Array(await (await handle.getFile()).arrayBuffer());
    },
    async write(name, bytes) {
      const handle = await location.getFileHandle(name, { create: true });
      const stream = await handle.createWritable();
      await stream.write(bytes);
      await stream.close();
    },
  };
}

// Directory handles are structured-cloneable but cannot round-trip through JSON.
async function locationStore(
  value?: FileSystemDirectoryHandle,
): Promise<FileSystemDirectoryHandle | undefined> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("lightpage-blackout", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("locations");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("locations", value ? "readwrite" : "readonly");
      const store = tx.objectStore("locations");
      if (value) {
        try {
          store.put(value, "folder");
        } catch (error) {
          db.close();
          reject(error);
          return;
        }
      }
      const read = store.get("folder");
      tx.oncomplete = () => resolve(read.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}

export async function previousFolder() {
  const location = await locationStore().catch(() => undefined);
  return location ? folder(location) : undefined;
}

export async function chooseFolder() {
  if (!window.showDirectoryPicker) throw Error("UNSUPPORTED");
  const location = await window.showDirectoryPicker({ mode: "readwrite" });
  await locationStore(location).catch(() => undefined);
  return folder(location);
}
