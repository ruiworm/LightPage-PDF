import { readFileSync, existsSync } from "node:fs";
import { basename, resolve } from "node:path";
import { expect, test } from "vitest";
import { brandAssets } from "@app/constants/brandAssets";

const logos = resolve(__dirname, "../assets/brand/modern-logo");
const manifest = JSON.parse(
  readFileSync(resolve(__dirname, "../../../public/manifest.json"), "utf8"),
);

test.each(Object.values(brandAssets.wordmark))(
  "ships a PageWing wordmark at %s",
  (url) => {
    expect(readFileSync(resolve(logos, basename(url)), "utf8")).toContain(
      "<title>PageWing</title>",
    );
  },
);

test("uses the packaged icons in the PageWing manifest", () => {
  expect(manifest.name).toBe("PageWing PDF");
  expect(manifest.short_name).toBe("PageWing");
  const icons = manifest.icons.map(({ src }: { src: string }) => basename(src));
  expect(icons).toContain(basename(brandAssets.favicon));
  expect(icons).toContain(basename(brandAssets.logo192));
  for (const file of icons) expect(existsSync(resolve(logos, file))).toBe(true);
});
