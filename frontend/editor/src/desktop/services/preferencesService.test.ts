import { afterEach, describe, expect, it } from "vitest";
import { preferencesService } from "@app/services/preferencesService";

describe("desktop startup", () => {
  afterEach(() => preferencesService.clearAllPreferences());

  it("starts in the editor on a clean launch", () => {
    expect(preferencesService.getAllPreferences().defaultStartupView).toBe(
      "tools",
    );
  });

  it("keeps the editor when an older installation saved reader mode", () => {
    localStorage.setItem(
      "stirlingpdf_preferences",
      JSON.stringify({ defaultStartupView: "read", defaultViewerZoom: "125" }),
    );
    expect(preferencesService.getAllPreferences()).toMatchObject({
      defaultStartupView: "tools",
      defaultViewerZoom: "125",
    });
  });
});
