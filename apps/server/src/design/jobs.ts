/**
 * Design turns run as jobs that do not depend on the browser connection: a
 * phone that locks its screen drops the stream, but the turn keeps running and
 * the client replays the events it missed when it reconnects. Jobs live in
 * memory; finished ones are dropped after a while.
 */
import { randomUUID } from "node:crypto";

export interface JobEvent {
  type: string;
  [key: string]: unknown;
}

type Listener = (event: JobEvent, index: number) => void;

export interface Job {
  id: string;
  events: JobEvent[];
  finished: boolean;
  startedAt: number;
  finishedAt?: number;
}

interface RunningJob extends Job {
  abort: AbortController;
  listeners: Set<Listener>;
}

/** done and error end a job. */
const isTerminal = (e: JobEvent) => e.type === "done" || e.type === "error";

export class JobStore {
  private jobs = new Map<string, RunningJob>();

  constructor(private readonly keepFinishedMs = 60 * 60 * 1000) {}

  /** Starts work in the background. `run` must emit a terminal event (done/error) or throw. */
  start(run: (emit: (e: JobEvent) => void, signal: AbortSignal) => Promise<void>): string {
    this.sweep();
    const id = randomUUID();
    const job: RunningJob = { id, events: [], finished: false, startedAt: Date.now(), abort: new AbortController(), listeners: new Set() };
    this.jobs.set(id, job);
    const emit = (e: JobEvent) => {
      if (job.finished) return;
      const index = job.events.push(e) - 1;
      if (isTerminal(e)) {
        job.finished = true;
        job.finishedAt = Date.now();
      }
      for (const l of job.listeners) l(e, index);
      if (job.finished) job.listeners.clear();
    };
    void run(emit, job.abort.signal)
      .catch((err: unknown) => emit({ type: "error", code: "internal", message: (err as Error).message }))
      .finally(() => {
        if (!job.finished) emit({ type: "error", code: "internal", message: "The design turn ended without a result." });
      });
    return id;
  }

  get(id: string): Job | undefined {
    return this.jobs.get(id);
  }

  /**
   * Calls `listener` for every event from index `from` on: first the ones already
   * recorded, then new ones. Returns an unsubscribe function.
   */
  follow(id: string, from: number, listener: Listener): (() => void) | undefined {
    const job = this.jobs.get(id);
    if (!job) return undefined;
    for (let i = Math.max(0, from); i < job.events.length; i++) listener(job.events[i]!, i);
    if (job.finished) return () => {};
    job.listeners.add(listener);
    return () => job.listeners.delete(listener);
  }

  cancel(id: string): boolean {
    const job = this.jobs.get(id);
    if (!job) return false;
    if (!job.finished) job.abort.abort();
    return true;
  }

  running(): number {
    return [...this.jobs.values()].filter((j) => !j.finished).length;
  }

  private sweep() {
    const now = Date.now();
    for (const [id, job] of this.jobs) {
      if (job.finished && job.finishedAt !== undefined && now - job.finishedAt > this.keepFinishedMs) this.jobs.delete(id);
    }
  }
}
