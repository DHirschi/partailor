import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ScadRenderer, SLOW_MS } from "./renderer";

/** A worker that only does what the test tells it. */
class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage?: (e: { data: unknown }) => void;
  onerror?: unknown;
  jobs: { id: number; code: string }[] = [];
  terminated = false;
  constructor() {
    FakeWorker.all.push(this);
  }
  postMessage(m: { id: number; code: string }) {
    this.jobs.push(m);
  }
  terminate() {
    this.terminated = true;
  }
  say(data: unknown) {
    if (!this.terminated) this.onmessage?.({ data });
  }
  begin = () => this.say({ type: "started", id: this.jobs.at(-1)!.id });
  finish = () => this.say({ type: "result", id: this.jobs.at(-1)!.id, ok: true });
}
const worker = () => FakeWorker.all.at(-1)!;
const job = (code: string) => ({ code, defines: [] });

beforeEach(() => {
  FakeWorker.all = [];
  vi.stubGlobal("Worker", FakeWorker);
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("lets a short render finish and then runs only the newest request", async () => {
  const r = new ScadRenderer();
  const a = r.render(job("a"));
  worker().begin();
  const b = r.render(job("b"));
  const c = r.render(job("c"));
  worker().finish();
  worker().finish();
  expect((await a)?.ok).toBe(true);
  expect(await b).toBeUndefined();
  expect((await c)?.ok).toBe(true);
  expect(FakeWorker.all).toHaveLength(1);
});

it("gives up a long render for newer code, also when that came early", async () => {
  const r = new ScadRenderer();
  const endless = r.render(job("endless"));
  worker().begin();
  const next = r.render(job("next"));
  vi.advanceTimersByTime(SLOW_MS + 1);
  expect(await endless).toBeUndefined();
  expect(FakeWorker.all).toHaveLength(2);
  expect(worker().jobs.map((j) => j.code)).toEqual(["next"]);
  worker().begin();
  vi.advanceTimersByTime(SLOW_MS + 1);
  void r.render(job("last"));
  expect(await next).toBeUndefined();
  expect(worker().jobs.map((j) => j.code)).toEqual(["last"]);
});

it("does not count loading the engine as a long render", () => {
  const r = new ScadRenderer();
  const slow = vi.fn();
  r.onSlow = slow;
  void r.render(job("a"));
  void r.render(job("b"));
  vi.advanceTimersByTime(60_000);
  expect(FakeWorker.all).toHaveLength(1);
  expect(slow).not.toHaveBeenCalled();
});

it("tells when a render takes long, and when that is over", () => {
  const r = new ScadRenderer();
  const slow = vi.fn();
  r.onSlow = slow;
  void r.render(job("a"));
  worker().begin();
  vi.advanceTimersByTime(SLOW_MS + 1);
  expect(slow.mock.calls).toEqual([[true]]);
  worker().finish();
  expect(slow.mock.calls).toEqual([[true], [false]]);
});

it("stops everything on request and renders again afterwards", async () => {
  const r = new ScadRenderer();
  const a = r.render(job("a"));
  const extra = r.renderAlways(job("probe"));
  worker().begin();
  r.stop();
  expect(await a).toBeUndefined();
  expect(await extra).toBeUndefined();
  const b = r.render(job("b"));
  worker().finish();
  expect((await b)?.ok).toBe(true);
});

it("does not give up a one-off render for newer code", () => {
  const r = new ScadRenderer();
  void r.renderAlways(job("probe"));
  worker().begin();
  vi.advanceTimersByTime(SLOW_MS + 1);
  void r.render(job("b"));
  expect(FakeWorker.all).toHaveLength(1);
});

it("drops one-off jobs, also a running one, and goes on with the part", async () => {
  const r = new ScadRenderer();
  const one = r.renderAlways(job("one"));
  const two = r.renderAlways(job("two"));
  const part = r.render(job("part"));
  worker().begin();
  r.dropExtras();
  expect(await one).toBeUndefined();
  expect(await two).toBeUndefined();
  expect(worker().jobs.map((j) => j.code)).toEqual(["part"]);
  worker().finish();
  expect((await part)?.ok).toBe(true);
});

it("leaves a render of the part alone when dropping one-off jobs", async () => {
  const r = new ScadRenderer();
  const part = r.render(job("part"));
  const one = r.renderAlways(job("one"));
  r.dropExtras();
  worker().finish();
  expect(await one).toBeUndefined();
  expect((await part)?.ok).toBe(true);
  expect(FakeWorker.all).toHaveLength(1);
});
