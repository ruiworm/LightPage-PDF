import { File as NativeFile } from "node:buffer";
import { webcrypto } from "node:crypto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  saveAliases,
  restoreLocal,
  deleteRecord,
  exportBackup,
  importBackup,
  listRecords,
  localFolder,
} from "@app/services/fileRedaction/recoveryVault";

beforeEach(() => {
  vi.stubGlobal("File", NativeFile);
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("indexedDB", new IDBFactory());
});
afterEach(() => vi.unstubAllGlobals());
function makeSample() {
  return {
    original: new File(["personal"], "original.csv"),
    redacted: new File(["alias"], "result.csv"),
    aliases: [],
  };
}
it("matches renamed files, rejects changed and ambiguous outputs, and removes records", async () => {
  const sample = makeSample();
  await saveAliases([sample]);
  expect(
    await (await restoreLocal(new File(["alias"], "renamed.csv"))).text(),
  ).toBe("personal");
  await expect(
    restoreLocal(new File(["changed"], "result.csv")),
  ).rejects.toThrow("RECOVERY_MISSING");
  await saveAliases([
    { ...sample, original: new File(["different"], "original.csv") },
  ]);
  await expect(restoreLocal(sample.redacted)).rejects.toThrow(
    "RECOVERY_AMBIGUOUS",
  );
  for (const record of await listRecords()) await deleteRecord(record.id);
  expect(await listRecords()).toEqual([]);
});
it("moves both kinds of records between profiles only with the right password", async () => {
  const sample = makeSample();
  await saveAliases([sample]);
  const folder = localFolder();
  const id = crypto.randomUUID();
  const secret = crypto.getRandomValues(new Uint8Array(32));
  await folder.write(id + ".lp-key", secret);
  expect(await listRecords()).toHaveLength(1);
  await folder.write(id + ".lp-restore", new Uint8Array([4, 5]), "result.pdf");
  const backup = await exportBackup("test-password");
  expect(await backup.text()).not.toContain("result.pdf");
  vi.stubGlobal("indexedDB", new IDBFactory());
  await expect(importBackup(backup, "wrong-password")).rejects.toThrow();
  expect(await listRecords()).toHaveLength(0);
  await importBackup(backup, "test-password");
  await importBackup(backup, "test-password");
  expect(await listRecords()).toHaveLength(2);
  expect(await localFolder().read(id + ".lp-key")).toEqual(secret);
  expect(await localFolder().read(id + ".lp-restore")).toEqual(
    new Uint8Array([4, 5]),
  );
  expect(await (await restoreLocal(sample.redacted)).text()).toBe("personal");
});
