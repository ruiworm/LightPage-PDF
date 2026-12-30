import { systemKey } from "@app/services/fileRedaction/recoveryKey";
import {
  createAliasRecovery,
  digest,
  restoreAliasFiles,
  type AliasRecoveryInput,
} from "@app/services/fileRedaction/recovery";
import type { RestoreFolder } from "@app/services/fileRedaction/restoreFolder";

type Bytes = Uint8Array<ArrayBuffer>;
interface Info {
  id: string;
  name: string;
  time: number;
  size: number;
}
const encoder = new TextEncoder();
const stores = ["info", "data", "keys"];

async function transaction<T>(
  write: boolean,
  operation: (tx: IDBTransaction) => () => T,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("lightpage-recovery-v1", 1);
    request.onupgradeneeded = () =>
      stores.forEach((name) => request.result.createObjectStore(name));
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(stores, write ? "readwrite" : "readonly");
      db.close();
      tx.onabort = () => reject(tx.error);
      try {
        const result = operation(tx);
        tx.oncomplete = () => resolve(result());
      } catch (error) {
        tx.abort();
        reject(error);
      }
    };
  });
}
function read<T>(store: string, id: string) {
  return transaction<T | undefined>(false, (tx) => {
    const request = tx.objectStore(store).get(id);
    return () => request.result;
  });
}
async function localKey() {
  const native = await systemKey();
  if (native) return native;
  const stored = await read<CryptoKey>("keys", "master");
  if (stored) return stored;
  const candidate = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
  // Another window may win first use. Never replace its key.
  return transaction<CryptoKey>(true, (tx) => {
    const keys = tx.objectStore("keys");
    const current = keys.get("master");
    current.onsuccess = () => {
      if (!current.result) keys.add(candidate, "master");
    };
    return () => current.result ?? candidate;
  });
}

async function seal(key: CryptoKey, id: string, data: Bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(id) },
    key,
    data,
  );
  const result = new Uint8Array(12 + encrypted.byteLength);
  result.set(iv);
  result.set(new Uint8Array(encrypted), 12);
  return result;
}
async function open(key: CryptoKey, id: string, data: Bytes) {
  return new Uint8Array(
    await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: data.subarray(0, 12),
        additionalData: encoder.encode(id),
      },
      key,
      data.subarray(12),
    ),
  );
}
export function listRecords() {
  return transaction<Info[]>(false, (tx) => {
    const request = tx.objectStore("info").getAll();
    return () => request.result.sort((a, b) => b.time - a.time);
  });
}
export function deleteRecord(id: string) {
  return transaction(true, (tx) => {
    tx.objectStore("info").delete(id);
    tx.objectStore("data").delete(id);
    return () => undefined;
  });
}
interface RecordInput {
  id: string;
  name: string;
  time: number;
  data: Bytes;
}
async function save(inputs: RecordInput[], merge = false) {
  const key = await localKey();
  const records = await Promise.all(
    inputs.map(async ({ data, ...info }) => {
      const encrypted = await seal(key, info.id, data);
      return { info: { ...info, size: encrypted.length }, encrypted };
    }),
  );
  await transaction(true, (tx) => {
    for (const { info, encrypted } of records) {
      const store = tx.objectStore("info");
      const write = () => {
        store.put(info, info.id);
        tx.objectStore("data").put(encrypted, info.id);
      };
      if (!merge) write();
      else {
        const present = store.get(info.id);
        present.onsuccess = () => {
          if (!present.result) write();
        };
      }
    }
    return () => undefined;
  });
}
async function load(id: string, key?: CryptoKey) {
  const data = await read<Bytes>("data", id);
  if (!data) throw Error("RECOVERY_MISSING");
  return open(key ?? (await localKey()), id, data);
}
export async function saveAliases(inputs: AliasRecoveryInput[]) {
  const records: RecordInput[] = [];
  for (const input of inputs) {
    const archive = await createAliasRecovery([input]);
    const hash = await digest(await input.redacted.arrayBuffer());
    const original = await digest(await input.original.arrayBuffer());
    records.push({
      id: "alias-" + hash + "-" + original,
      name: input.redacted.name,
      time: Date.now(),
      data: new Uint8Array(await archive.arrayBuffer()),
    });
  }
  await save(records);
}

/** The legacy folder interface writes the secret first. Commit both parts as a single encrypted record. */
export function localFolder(): RestoreFolder {
  const secrets = new Map<string, Bytes>();
  let loaded: { id: string; bytes: Bytes } | undefined;
  return {
    name: "local",
    async authorize() {
      await localKey();
    },
    async write(name, data, label) {
      const id = name.split(".")[0];
      if (name.endsWith(".lp-key")) {
        secrets.set(id, data);
        return;
      }
      const secret = secrets.get(id);
      if (!secret) throw Error("BLACKOUT_WRITE");
      secrets.delete(id);
      const bytes = new Uint8Array(32 + data.length);
      bytes.set(secret);
      bytes.set(data, 32);
      await save([{ id, name: label ?? id, time: Date.now(), data: bytes }]);
    },
    async read(name) {
      const id = name.split(".")[0];
      if (loaded?.id !== id) loaded = { id, bytes: await load(id) };
      return name.endsWith(".lp-key")
        ? loaded.bytes.slice(0, 32)
        : loaded.bytes.slice(32);
    },
  };
}
export async function restoreLocal(file: File) {
  const prefix = "alias-" + (await digest(await file.arrayBuffer())) + "-";
  const matches = (await listRecords()).filter((item) =>
    item.id.startsWith(prefix),
  );
  if (matches.length > 1) throw Error("RECOVERY_AMBIGUOUS");
  if (matches.length) {
    const archive = new File([await load(matches[0].id)], "local.lp-restore");
    return (await restoreAliasFiles(archive, [file]))[0];
  }
  if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf")
    throw Error("RECOVERY_MISSING");
  const { restoreBlackout } =
    await import("@app/services/fileRedaction/blackout");
  return restoreBlackout(file, localFolder());
}

const format = "LightPage-Recovery-1";
async function backupKey(password: string, salt: Bytes) {
  if (password.length < 10) throw Error("PASSWORD");
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt },
    key,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function exportBackup(password: string) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const entries = await listRecords();
  if (!entries.length) throw Error("EMPTY");
  const key = await localKey();
  zip.file("records.json", JSON.stringify(entries));
  for (const entry of entries) zip.file(entry.id, await load(entry.id, key));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const bytes = await zip.generateAsync({ type: "uint8array" });
  return new File(
    [
      salt,
      await seal(
        await backupKey(password, salt),
        format,
        new Uint8Array(bytes),
      ),
    ],
    "PageWing-" + new Date().toISOString().slice(0, 10) + ".lp-backup",
  );
}
export async function importBackup(file: File, password: string) {
  const { default: JSZip } = await import("jszip");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const key = await backupKey(password, bytes.slice(0, 16));
  const zip = await JSZip.loadAsync(
    await open(key, format, bytes.subarray(16)),
  );
  const entries: Info[] = JSON.parse(
    await zip.file("records.json")!.async("string"),
  );
  if (!Array.isArray(entries) || !entries.length) throw Error("INVALID");
  const records: RecordInput[] = [];
  for (const entry of entries) {
    if (
      typeof entry.id !== "string" ||
      !/^(?:alias-[a-f0-9]{64}-[a-f0-9]{64}|[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/.test(
        entry.id,
      ) ||
      typeof entry.name !== "string" ||
      !Number.isSafeInteger(entry.time)
    )
      throw Error("INVALID");
    const data = new Uint8Array(await zip.file(entry.id)!.async("uint8array"));
    if (data.length + 28 !== entry.size) throw Error("INVALID");
    records.push({ id: entry.id, name: entry.name, time: entry.time, data });
  }
  await save(records, true);
}
