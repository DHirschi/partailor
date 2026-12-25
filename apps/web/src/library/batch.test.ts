import "fake-indexeddb/auto";
import { defaultProfile, type FitProfile } from "@partailor/core";
import { TINY_PNG } from "@partailor/core/library-contract";
import { expect, it } from "vitest";
import type { RenderResult } from "../scad/protocol";
import { makePieces, type BatchDeps } from "./batch";
import { BrowserLibrary } from "./browser";

const PLA = defaultProfile("PLA");
const better: FitProfile = { ...PLA, holeComp: PLA.holeComp + 0.1 };
const code = "include <partailor.scad>\n// @print layer=0.2 walls=5\nw = 10;\ncube(w);";
const named = (a: { id: string }, b: { id: string }) => [{ id: a.id, name: "A" }, { id: b.id, name: "B" }];
let dbs = 0;
const lib = () => BrowserLibrary.open(`batch-${++dbs}`);

/** A binary STL with one triangle. */
const stl = new Uint8Array(84 + 50);
new DataView(stl.buffer).setUint32(80, 1, true);
const done = (more: Partial<RenderResult> = {}): RenderResult => ({ type: "result", id: 1, ok: true, stl, log: [], echoes: [], warnings: [], errors: [], ms: 1, ...more });

const deps = (l: BrowserLibrary, more: Partial<BatchDeps> = {}): BatchDeps => ({
  lib: l,
  profileFor: () => PLA,
  render: async () => done(),
  note: "Put on the plate",
  ...more,
});

it("makes the latest version of every part, with its values and print settings", async () => {
  const l = await lib();
  const a = await l.createPart("A", { code, values: {}, profile: PLA });
  await l.addVersion(a.id, { code, values: { w: 25 }, profile: PLA });
  const b = await l.createPart("B", { code: "cube(1);", values: {}, profile: PLA });
  const jobs: { defines: string[]; profileScad: string }[] = [];
  const steps: string[] = [];
  const r = await makePieces(named(a, b), deps(l, {
    render: async (job) => (jobs.push(job), done()),
    onProgress: (i, name) => steps.push(`${i} ${name}`),
  }));
  expect(r!.failed).toEqual([]);
  expect(r!.pieces.map((p) => [p.name, p.n, p.isNew, p.settings.walls, p.values])).toEqual([["A", 2, false, 5, { w: 25 }], ["B", 1, false, 3, {}]]);
  expect(jobs[0]!.defines.join(" ")).toContain("w=25");
  expect(jobs[0]!.profileScad).toContain(`p2f_hole_comp = ${PLA.holeComp};`);
  expect(r!.pieces[0]!.positions).toHaveLength(9);
  expect(steps).toEqual(["0 A", "1 B"]);
});

it("saves a new version only where today's clearances shape the part", async () => {
  const l = await lib();
  const a = await l.createPart("A", { code, values: { w: 12 }, profile: PLA, thumbnail: TINY_PNG, chat: { hello: 1 } });
  const b = await l.createPart("B", { code: "cube(1);", values: {}, profile: PLA });
  const r = await makePieces(named(a, b), deps(l, { profileFor: () => better }));
  expect(r!.pieces.map((p) => [p.n, p.isNew])).toEqual([[2, true], [1, false]]);
  const v = (await l.getVersion(a.id, 2))!;
  expect([v.profile.holeComp, v.values, v.chat, v.note, v.hasThumbnail]).toEqual([better.holeComp, { w: 12 }, { hello: 1 }, "Put on the plate", true]);
  expect((await l.getPart(b.id))!.history).toHaveLength(1);
});

it("goes on when a part is gone or does not render, and saves nothing for it", async () => {
  const l = await lib();
  const bad = await l.createPart("Bad", { code, values: {}, profile: PLA });
  const good = await l.createPart("Good", { code: "cube(1);", values: {}, profile: PLA });
  const r = await makePieces([{ id: "gone", name: "Gone" }, { id: bad.id, name: "Bad" }, { id: good.id, name: "Good" }], deps(l, {
    profileFor: () => better,
    render: async (job) => (job.code === code ? done({ ok: false, errors: ["Parser error"] }) : done({ errors: ["floating"] })),
  }));
  expect(r!.failed).toEqual(["Gone", "Bad"]);
  expect(r!.pieces.map((p) => [p.name, p.doubtful])).toEqual([["Good", true]]);
  expect((await l.getPart(bad.id))!.history).toHaveLength(1);
});

it("leaves no trace when cancelled", async () => {
  const l = await lib();
  const a = await l.createPart("A", { code, values: {}, profile: PLA });
  const b = await l.createPart("B", { code, values: {}, profile: PLA });
  let rendered = 0;
  const r = await makePieces(named(a, b), deps(l, { profileFor: () => better, render: async () => (rendered++, done()), cancelled: () => rendered > 0 }));
  expect(r).toBeUndefined();
  expect(rendered).toBe(1);
  expect((await l.getPart(a.id))!.history).toHaveLength(1);
});
