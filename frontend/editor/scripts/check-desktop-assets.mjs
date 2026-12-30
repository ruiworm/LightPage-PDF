/** Run after vite build --mode desktop to verify the offline resources in dist. */
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const dist = new URL(
  process.argv[2] === "dist-lite" ? "../dist-lite/" : "../dist/",
  import.meta.url,
);
const read = (name) => readFile(new URL(name, dist));
const entries = await readdir(dist, { recursive: true });
assert.deepEqual(
  entries.filter((name) => name.endsWith(".html")),
  ["index.html"],
);
assert(!entries.includes("og_images"));
assert.equal(
  entries.filter((name) => /^assets[\\/]localPdf\.worker-[^/]+\.js$/.test(name))
    .length,
  1,
  "Expected one bundled worker for local PDF operations",
);
assert.equal(
  entries.filter((name) => /pdfium[^/]*\.wasm$/.test(name)).length,
  1,
);
for (const kind of ["cmaps", "standard_fonts"]) {
  const source = new URL(
    "../../node_modules/pdfjs-dist/" + kind + "/",
    import.meta.url,
  );
  for (const name of await readdir(source)) {
    const actual = await read("vendor/redaction-pdf/" + kind + "/" + name);
    assert(actual.equals(await readFile(new URL(name, source))), name);
  }
}
for (const variant of ["", "-simd", "-relaxedsimd"]) {
  const name =
    "vendor/redaction-ocr/core/tesseract-core" + variant + "-lstm.wasm";
  const binary = await readFile(new URL("../public/" + name, import.meta.url));
  const loader = await read(name + ".js");
  assert(loader.includes(binary.toString("base64")), name);
  assert(!entries.includes(name));
}
for (const language of ["chi_sim", "eng"]) {
  assert(
    (await read("vendor/redaction-ocr/lang/" + language + ".traineddata"))
      .length > 0,
  );
}
console.log("Desktop offline PDF and OCR assets verified.");
