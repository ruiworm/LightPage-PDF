import { expect, it } from "vitest";
import { retainedPages } from "@app/services/retainedPages";

it("maps deletion to ordered one-based page numbers for the embedded engine", () => {
  expect(retainedPages("1,3-4,7-", 8)).toBe("2,5,6");
  expect(retainedPages("2n", 6)).toBe("1,3,5");
});
it.each(["all", "", "invalid", "7"])(
  "refuses an invalid or empty result for %s",
  (selection) => {
    expect(() => retainedPages(selection, 4)).toThrow();
  },
);
