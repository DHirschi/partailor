/**
 * Writes .br and .gz next to the large text and WebAssembly files of a web build. Partailor Server sends them to
 * browsers that take them (`preCompressed` in apps/server/src/app.ts); gzip matters most, as browsers ask for Brotli
 * only over HTTPS. Not for Partailor Online on Cloudflare, which compresses by itself.
 *
 *   node scripts/compress.mjs <folder>
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import zlib from "node:zlib";

const TYPES = /\.(js|css|wasm|json|svg|txt)$/;
/** Smaller files gain nothing worth a second copy. */
const MIN_BYTES = 2048;
const gzip = promisify(zlib.gzip);
const brotli = promisify(zlib.brotliCompress);

/** Compresses the files below `dir`; returns their paths, relative to it. */
export async function compressDir(dir) {
  const files = fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && TYPES.test(e.name))
    .map((e) => path.join(e.parentPath, e.name))
    .filter((f) => fs.statSync(f).size >= MIN_BYTES);
  await Promise.all(
    files.map(async (file) => {
      const data = fs.readFileSync(file);
      const [gz, br] = await Promise.all([
        gzip(data, { level: 9 }),
        brotli(data, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 10, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: data.length } }),
      ]);
      fs.writeFileSync(`${file}.gz`, gz);
      fs.writeFileSync(`${file}.br`, br);
    }),
  );
  return files.map((f) => path.relative(dir, f));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2];
  if (!dir) throw new Error("usage: node scripts/compress.mjs <folder>");
  console.log(`compressed ${(await compressDir(dir)).length} files in ${dir}`);
}
