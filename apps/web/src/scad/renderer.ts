import type { RenderRequest, RenderResult, WorkerMessage } from "./protocol";

type Job = Omit<RenderRequest, "type" | "id">;
type Done = (r: RenderResult | undefined) => void;

/** A render counts as long after this: it can be stopped, and newer code no longer waits for it. */
export const SLOW_MS = 3000;

/**
 * Serialises renders through one worker. While a render runs, only the most recent request is kept: dragging a
 * slider never queues up stale renders. OpenSCAD cannot be interrupted, so stopping a render ends its worker.
 */
export class ScadRenderer {
  private worker!: Worker;
  private nextId = 1;
  private running: { id: number; resolve: Done; always: boolean; slow: boolean } | undefined;
  private pending: { job: Job; resolve: Done } | undefined;
  private extra: { job: Job; resolve: Done }[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  onStatus?: (status: "loading" | "ready" | "error", message?: string) => void;
  /** True once a render takes long, false when it is over. */
  onSlow?: (slow: boolean) => void;

  constructor() {
    this.spawn();
    queueMicrotask(() => this.onStatus?.("loading"));
  }

  private spawn() {
    this.worker = new Worker(new URL("./render.worker.ts", import.meta.url), { type: "module" });
    this.worker.onmessage = (e: MessageEvent<WorkerMessage>) => this.handle(e.data);
    this.worker.onerror = (e) => this.onStatus?.("error", e.message);
  }

  /** Resolves with the result, or undefined if a newer request superseded this one or it was stopped. */
  render(job: Job): Promise<RenderResult | undefined> {
    return new Promise((resolve) => {
      this.pending?.resolve(undefined);
      this.pending = { job, resolve };
      if (!this.running) this.next();
      else this.dropSlow();
    });
  }

  /** Renders a one-off job (e.g. a test piece) after the running one; never superseded, undefined if stopped. */
  renderAlways(job: Job): Promise<RenderResult | undefined> {
    return new Promise((resolve) => {
      this.extra.push({ job, resolve });
      if (!this.running) this.next();
    });
  }

  /** Drops the one-off jobs, ending one that is running, and goes on with the part. */
  dropExtras() {
    const dropped = this.extra;
    this.extra = [];
    if (this.running?.always) {
      this.abandon();
      this.next();
    }
    for (const d of dropped) d.resolve(undefined);
  }

  /** Ends the running render and drops the waiting ones. */
  stop() {
    const dropped = [this.pending, ...this.extra];
    this.pending = undefined;
    this.extra = [];
    if (this.running) this.abandon();
    for (const d of dropped) d?.resolve(undefined);
  }

  dispose() {
    clearTimeout(this.timer);
    this.worker.terminate();
  }

  private next() {
    const always = this.extra.shift();
    const job = always ?? this.pending;
    if (!job) return;
    if (!always) this.pending = undefined;
    const id = this.nextId++;
    this.running = { id, resolve: job.resolve, always: !!always, slow: false };
    const req: RenderRequest = { type: "render", id, ...job.job };
    this.worker.postMessage(req);
  }

  private finish(result: RenderResult | undefined) {
    clearTimeout(this.timer);
    const done = this.running!;
    this.running = undefined;
    if (done.slow) this.onSlow?.(false);
    done.resolve(result);
  }

  private abandon() {
    this.worker.terminate();
    this.spawn();
    this.finish(undefined);
  }

  /** Newer code does not wait for a long render. */
  private dropSlow() {
    if (!this.running?.slow || this.running.always || !this.pending) return;
    this.abandon();
    this.next();
  }

  private handle(msg: WorkerMessage) {
    if (msg.type === "ready") return this.onStatus?.("ready");
    if (msg.type === "fatal") return this.onStatus?.("error", msg.message);
    if (!this.running || msg.id !== this.running.id) return;
    if (msg.type === "started") {
      // From here on, not from the request: the first render also loads the engine.
      const run = this.running;
      this.timer = setTimeout(() => {
        run.slow = true;
        this.onSlow?.(true);
        this.dropSlow();
      }, SLOW_MS);
      return;
    }
    this.finish(msg);
    this.next();
  }
}
