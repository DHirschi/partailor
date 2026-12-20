/**
 * Maintains the tolerance atlas (atlas/entries.json and the generated packages/core/src/atlasData.ts).
 *
 *   npx tsx scripts/atlas.ts gen   regenerate atlasData.ts from entries.json
 *   npx tsx scripts/atlas.ts add   add the entry from the issue body in $ISSUE_BODY (untrusted: only parsed, never run)
 *
 * `add` prints the added entry as JSON, or the reason it was refused, and exits 1 on refusal.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { atlasDataModule, checkAtlasEntry, parseAtlasIssue, type AtlasEntry } from "../packages/core/src/atlas.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const entriesFile = `${root}atlas/entries.json`;
const dataFile = `${root}packages/core/src/atlasData.ts`;

function load(): AtlasEntry[] {
  const raw = JSON.parse(readFileSync(entriesFile, "utf8")) as unknown[];
  return raw.map((e, i) => {
    const r = checkAtlasEntry(e);
    if (typeof r === "string") throw new Error(`atlas/entries.json entry ${i}: ${r}`);
    return r;
  });
}

function save(entries: AtlasEntry[]) {
  writeFileSync(entriesFile, `${JSON.stringify(entries, null, 2)}\n`);
  writeFileSync(dataFile, atlasDataModule(entries));
}

const cmd = process.argv[2];
if (cmd === "gen") {
  save(load());
} else if (cmd === "add") {
  const entry = parseAtlasIssue(process.env.ISSUE_BODY ?? "");
  if (typeof entry === "string") {
    console.log(entry);
    process.exit(1);
  }
  save([...load(), entry]);
  console.log(JSON.stringify(entry));
} else {
  console.error("usage: atlas.ts gen | add");
  process.exit(2);
}
