import { describe, expect, it } from "vitest";
import { JobStore, type JobEvent } from "../src/design/jobs.js";

const tick = () => new Promise((r) => setTimeout(r, 5));

describe("JobStore", () => {
  it("replays recorded events and follows new ones until a terminal event", async () => {
    const store = new JobStore();
    let emit!: (e: JobEvent) => void;
    let finish!: () => void;
    const id = store.start(
      (e) =>
        new Promise<void>((resolve) => {
          emit = e;
          finish = resolve;
        }),
    );
    emit({ type: "text", delta: "a" });
    emit({ type: "text", delta: "b" });
    const seen: [string, number][] = [];
    const stop = store.follow(id, 1, (e, i) => seen.push([e.type + (e.delta ?? ""), i]))!;
    emit({ type: "done" });
    emit({ type: "text", delta: "late" }); // ignored after the end
    finish();
    await tick();
    expect(seen).toEqual([["textb", 1], ["done", 2]]);
    expect(store.get(id)!.finished).toBe(true);
    stop();
  });

  it("keeps running when a follower leaves", async () => {
    const store = new JobStore();
    let emit!: (e: JobEvent) => void;
    const id = store.start((e) => new Promise<void>((resolve) => ((emit = e), setTimeout(resolve, 20))));
    const first: string[] = [];
    const stop = store.follow(id, 0, (e) => first.push(e.type))!;
    emit({ type: "render" });
    stop(); // e.g. the phone locked its screen
    emit({ type: "code" });
    emit({ type: "done" });
    const later: string[] = [];
    store.follow(id, first.length, (e) => later.push(e.type));
    expect(first).toEqual(["render"]);
    expect(later).toEqual(["code", "done"]);
  });

  it("cancels through the abort signal and reports failures and missing results", async () => {
    const store = new JobStore();
    const cancelled = store.start(
      (emit, signal) => new Promise<void>((resolve) => signal.addEventListener("abort", () => (emit({ type: "error", code: "aborted" }), resolve()))),
    );
    expect(store.running()).toBe(1);
    expect(store.cancel(cancelled)).toBe(true);
    expect(store.get(cancelled)!.events).toEqual([{ type: "error", code: "aborted" }]);

    const failing = store.start(async () => {
      throw new Error("boom");
    });
    const silent = store.start(async () => {});
    await tick();
    expect(store.get(failing)!.events).toMatchObject([{ type: "error", code: "internal", message: "boom" }]);
    expect(store.get(silent)!.events).toMatchObject([{ type: "error", code: "internal" }]);
    expect(store.cancel("nope")).toBe(false);
    expect(store.follow("nope", 0, () => {})).toBeUndefined();
  });

  it("drops finished jobs after the retention time", async () => {
    const store = new JobStore(0);
    const id = store.start(async (emit) => emit({ type: "done" }));
    await tick();
    store.start(async (emit) => emit({ type: "done" })); // sweeps
    expect(store.get(id)).toBeUndefined();
  });
});
