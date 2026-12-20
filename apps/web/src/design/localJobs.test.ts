import { describe, expect, it } from "vitest";
import { LocalJobs } from "./localJobs";

describe("local design jobs", () => {
  it("replays recorded events and follows new ones until done", async () => {
    const jobs = new LocalJobs();
    let emit!: (e: { type: string }) => void;
    let finish!: () => void;
    const id = jobs.start((e) => {
      emit = e;
      return new Promise<void>((r) => (finish = r));
    });
    emit({ type: "text" });
    emit({ type: "code" });
    const seen: string[] = [];
    const followed = jobs.follow(id, 1, (e) => seen.push(e.type))!;
    emit({ type: "done" });
    emit({ type: "text" }); // after the end: ignored
    finish();
    await followed;
    expect(seen).toEqual(["code", "done"]);
  });

  it("turns a throw or a silent end into an error, and cancels through the signal", async () => {
    const jobs = new LocalJobs();
    const thrown = jobs.start(async () => {
      throw new Error("boom");
    });
    const silent = jobs.start(async () => {});
    const types = async (id: string) => {
      const out: unknown[] = [];
      await jobs.follow(id, 0, (e) => out.push([e.type, e.code]));
      return out;
    };
    expect(await types(thrown)).toEqual([["error", "internal"]]);
    expect(await types(silent)).toEqual([["error", "internal"]]);

    const cancelled = jobs.start((emit, signal) => new Promise<void>((r) => signal.addEventListener("abort", () => { emit({ type: "error", code: "aborted" }); r(); })));
    expect(jobs.cancel(cancelled)).toBe(true);
    expect(await types(cancelled)).toEqual([["error", "aborted"]]);
    expect(jobs.follow("nope", 0, () => {})).toBeUndefined();
    expect(jobs.cancel("nope")).toBe(false);
  });
});
