import type { RenderRequest, RenderResult, WorkerMessage } from "./protocol";

type Job = Omit<RenderRequest, "type" | "id">;

/**
 * Serialises renders through one worker. While a render runs, only the most
 * recent request is kept: dragging a slider never queues up stale renders.
 */
export class ScadRenderer {
  private worker: Worker;
  private nextId = 1;
  private running: { id: number; resolve: (r: RenderResult) => void } | undefined;
  private pending: { job: Job; resolve: (r: RenderResult | undefined) => void } | undefined;
  private extra: { job: Job; resolve: (r: RenderResult | undefined) => void }[] = [];
  onStatus?: (status: "loading" | "ready" | "error", message?: string) => void;

  constructor() {
    this.worker = new Worker(new URL("./render.worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = (e: MessageEvent<WorkerMessage>) => this.handle(e.data);
    this.worker.onerror = (e) => this.onStatus?.("error", e.message);
    queueMicrotask(() => this.onStatus?.("loading"));
  }

  /** Resolves with the result, or undefined if a newer request superseded this one. */
  render(job: Job): Promise<RenderResult | undefined> {
    return new Promise((resolve) => {
      if (!this.running) {
        this.start(job, resolve);
        return;
      }
      this.pending?.resolve(undefined);
      this.pending = { job, resolve };
    });
  }

  /** Renders a one-off job (e.g. a test piece) after the running one; never superseded. */
  renderAlways(job: Job): Promise<RenderResult> {
    return new Promise((resolve) => {
      const done = (r: RenderResult | undefined) => resolve(r!);
      if (!this.running) this.start(job, done);
      else this.extra.push({ job, resolve: done });
    });
  }

  dispose() {
    this.worker.terminate();
  }

  private start(job: Job, resolve: (r: RenderResult | undefined) => void) {
    const id = this.nextId++;
    this.running = { id, resolve };
    const req: RenderRequest = { type: "render", id, ...job };
    this.worker.postMessage(req);
  }

  private handle(msg: WorkerMessage) {
    if (msg.type === "ready") return this.onStatus?.("ready");
    if (msg.type === "fatal") return this.onStatus?.("error", msg.message);
    if (!this.running || msg.id !== this.running.id) return;
    const { resolve } = this.running;
    this.running = undefined;
    resolve(msg);
    const extra = this.extra.shift();
    if (extra) return this.start(extra.job, extra.resolve);
    const next = this.pending;
    this.pending = undefined;
    if (next) this.start(next.job, next.resolve);
  }
}
