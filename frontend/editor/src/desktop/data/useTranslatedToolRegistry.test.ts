import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { useTranslatedToolCatalog } from "@app/data/useTranslatedToolRegistry";
import { useTranslatedToolCatalog as useCoreCatalog } from "@core/data/useTranslatedToolRegistry";

vi.mock("@app/constants/desktopEdition", () => ({ isDesktopLite: true }));

describe("PageWing PDF Lite", () => {
  it("lists local tools and on-demand document tools without changing the core registry", () => {
    const { result } = renderHook(() => ({
      lite: useTranslatedToolCatalog(),
      core: useCoreCatalog(),
    }));
    const { lite, core } = result.current;
    for (const id of [
      "redact",
      "merge",
      "rotate",
      "removePages",
      "split",
      "annotate",
      "addImage",
      "addText",
      "sign",
      "ocr",
      "convert",
      "compare",
      "crop",
      "extractPages",
      "compress",
      "watermark",
      "addPassword",
      "removePassword",
      "multiTool",
      "pdfTextEditor",
    ] as const) {
      expect(lite.allTools[id], id).toBeDefined();
      expect(lite.allTools[id].hiddenFromToolList, id).not.toBe(true);
    }
    expect(lite.regularTools.redact.supportedFormats).toContain("doc");
    expect(lite.regularTools.ocr.endpoints).toContain("ocr-pdf");
    expect(lite.regularTools.sign.endpoints).toEqual([]);
    expect(core.regularTools.sign.endpoints).toEqual(["sign"]);
    expect(core.regularTools.extractPages.hiddenFromToolList).toBe(true);
    expect(lite.allTools).not.toHaveProperty("sharedSign");
    expect(lite.allTools).not.toHaveProperty("devSsoGuide");
  });
});
