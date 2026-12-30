/** Keep ZIP entries distinct on case-insensitive and Unicode-normalizing volumes. */
export function archiveNames(names: readonly string[]): string[] {
  const used = new Set<string>();
  const key = (name: string) => name.normalize("NFC").toLowerCase();
  return names.map((name, index) => {
    const dot = name.lastIndexOf(".");
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const extension = dot > 0 ? name.slice(dot) : "";
    let entry = name;
    let suffix = index + 1;
    while (used.has(key(entry))) {
      entry = `${stem}_${suffix++}${extension}`;
    }
    used.add(key(entry));
    return entry;
  });
}
