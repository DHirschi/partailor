import { CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { expect, it } from "vitest";
import { completions } from "./complete";

const LIB = "module p2f_cyl(d) {}\nmodule fit_hole(d, h = 10, chamfer = true) {}\nfunction fit_gap(kind) = 1;";
const source = completions({ load: async (p) => (p === "partailor.scad" ? LIB : undefined), files: async (typed) => ["partailor.scad", "Nop/core.scad", ...(typed.startsWith("BOSL2/") ? ["BOSL2/std.scad"] : [])] });

async function ask(code: string, explicit = false) {
  const pos = code.indexOf("|");
  const state = EditorState.create({ doc: code.replace("|", "") });
  return (await source(new CompletionContext(state, pos, explicit))) as CompletionResult | null;
}
const labels = async (code: string, explicit?: boolean) => (await ask(code, explicit))?.options.map((o) => o.label) ?? [];

it("offers from the second letter on, or when asked", async () => {
  expect(await ask("c|")).toBeNull();
  expect(await labels("cy|")).toEqual(expect.arrayContaining(["cylinder"]));
  expect(await labels("|", true)).toContain("cube");
  expect(await ask("// cy|", true)).toBeNull();
});

it("knows the part's names and those of included libraries, not of others", async () => {
  expect(await labels("fi|")).not.toContain("fit_hole");
  const r = await ask("include <partailor.scad>\nwidth = 3;\nmodule clip(a) {}\nfi|");
  expect(r!.options.map((o) => o.label)).toEqual(expect.arrayContaining(["fit_hole", "fit_gap", "width", "clip"]));
  expect(r!.options.find((o) => o.label === "fit_hole")!.detail).toBe("(d, h = 10, chamfer = true)");
});

it("offers the parameters of a call that are not there yet, at once", async () => {
  const code = "include <partailor.scad>\n";
  expect((await labels(`${code}fit_hole(|`))).toEqual(["d", "h", "chamfer"]);
  expect((await labels(`${code}fit_hole(d = 3, |)`))).toEqual(["h", "chamfer"]);
  expect((await labels(`${code}fit_hole(c|, h = 2)`)).slice(0, 2)).toEqual(["d", "chamfer"]);
  expect(await ask(`${code}fit_hole(d = |`)).toBeNull();
  expect(await labels("cylinder(|")).toContain("$fn");
  expect(await ask("sin(|")).toBeNull();
});

it("stays closed once a name is complete, so Enter starts a new line", async () => {
  expect(await ask("width = 3;\nwidth_a = 4;\nb = width|")).toBeNull();
  expect(await ask("if (a) x(); else|")).toBeNull();
  expect(await ask("cube|")).not.toBeNull();
});

it("keeps the list while a name goes on, so a quick Enter still takes it", async () => {
  const goesOn = async (code: string, word: string) => (((await ask(code))!.validFor as (text: string) => boolean)(word));
  expect(await goesOn("cy|", "cyl")).toBe(true);
  expect(await goesOn("width = 1;\nx = wi|", "width")).toBe(false); // complete
  expect(await goesOn("cube(|", "c")).toBe(true);
  expect(await goesOn("cube(|", "ce")).toBe(false); // from here on names, too
  expect(await goesOn("cy|", "cy(")).toBe(false);
});

it("puts the part's own names first and special variables last", async () => {
  const r = await ask("include <partailor.scad>\nwall = 2;\nwa|");
  const boost = (l: string) => r!.options.find((o) => o.label === l)!.boost ?? 0;
  expect(boost("wall")).toBeGreaterThan(boost("fit_hole"));
  expect(boost("fit_hole")).toBeGreaterThan(boost("cube"));
  expect(boost("cube")).toBeGreaterThan(boost("p2f_cyl"));
  expect(boost("p2f_cyl")).toBeGreaterThan(boost("$fn"));
});

it("offers files after include", async () => {
  expect(await labels("include <|")).toEqual(["partailor.scad", "Nop/core.scad"]);
  expect(await labels("use <BOSL2/|")).toContain("BOSL2/std.scad");
});
