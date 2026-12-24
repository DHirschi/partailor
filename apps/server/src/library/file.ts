import fs from "node:fs";
import path from "node:path";
import { dataDir } from "../settings.js";

/** The library database; one from before the rename (print2fit.db) is moved to the new name once. */
export function libraryFile(dir = dataDir()): string {
  const file = path.join(dir, "partailor.db");
  const legacy = path.join(dir, "print2fit.db");
  if (!fs.existsSync(file) && fs.existsSync(legacy)) {
    // The main file last: after a crash in between, the next start still sees it and moves the rest.
    for (const suffix of ["-wal", "-shm", ""]) {
      if (fs.existsSync(legacy + suffix)) fs.renameSync(legacy + suffix, file + suffix);
    }
  }
  return file;
}
