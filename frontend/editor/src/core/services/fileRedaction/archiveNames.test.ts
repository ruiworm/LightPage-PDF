import { expect, it } from "vitest";
import { archiveNames } from "@app/services/fileRedaction/archiveNames";

it("keeps all files when a generated suffix is already taken", () => {
  expect(archiveNames(["A.pdf", "a_3.pdf", "a.PDF", "A.pdf"])).toEqual([
    "A.pdf",
    "a_3.pdf",
    "a_4.PDF",
    "A_5.pdf",
  ]);
});

it("handles equivalent Unicode names and files without extensions", () => {
  expect(archiveNames(["é.csv", "e\u0301.csv", "notes", "notes"])).toEqual([
    "é.csv",
    "e\u0301_2.csv",
    "notes",
    "notes_4",
  ]);
});
