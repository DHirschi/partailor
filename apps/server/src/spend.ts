/** Partailor Server's record of what the AI design cost per day (<data>/spend.json), see core's design/spend.ts. */
import fs from "node:fs";
import path from "node:path";
import { addSpend, EMPTY_SPEND, type SpendLog } from "@partailor/core/design";
import { dataDir } from "./settings.js";

const file = () => path.join(dataDir(), "spend.json");

export function readSpend(): SpendLog {
  try {
    const log = JSON.parse(fs.readFileSync(file(), "utf8")) as SpendLog;
    return log && typeof log.days === "object" ? log : EMPTY_SPEND;
  } catch {
    return EMPTY_SPEND;
  }
}

export function recordSpend(usd: number): void {
  try {
    fs.mkdirSync(dataDir(), { recursive: true });
    const tmp = `${file()}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(addSpend(readSpend(), usd)));
    fs.renameSync(tmp, file());
  } catch (e) {
    console.error("could not record AI spending", e);
  }
}
