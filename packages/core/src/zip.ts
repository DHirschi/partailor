/** Several files as one download. */
import { zipSync } from "fflate";

/** Names must differ in more than upper and lower case, or some systems overwrite one with the other. */
export function zipFiles(files: readonly { name: string; data: Uint8Array }[]): Uint8Array {
  const used = new Set<string>();
  const entries: Record<string, Uint8Array> = {};
  files.forEach(({ name, data }) => {
    const [, base, ext] = /^(.*?)(\.[^.]*)?$/s.exec(name)!;
    let free = name;
    for (let i = 2; used.has(free.toLowerCase()); i++) free = `${base}_${i}${ext ?? ""}`;
    used.add(free.toLowerCase());
    entries[free] = data;
  });
  // A 3MF is compressed already.
  return zipSync(entries, { level: 0 });
}
