import { strFromU8, strToU8, unzipSync } from "fflate";
import { expect, it } from "vitest";
import { zipFiles } from "../src/zip.js";

it("puts files into one zip and keeps files of the same name apart", () => {
  const zip = unzipSync(zipFiles([
    { name: "Box-v1.3mf", data: strToU8("a") },
    { name: "box-v1.3mf", data: strToU8("b") },
    { name: "Box-v1.3mf", data: strToU8("c") },
    { name: "Hook-v2.3mf", data: strToU8("d") },
  ]));
  expect(Object.entries(zip).map(([k, v]) => [k, strFromU8(v)])).toEqual([["Box-v1.3mf", "a"], ["box-v1_2.3mf", "b"], ["Box-v1_3.3mf", "c"], ["Hook-v2.3mf", "d"]]);
});
