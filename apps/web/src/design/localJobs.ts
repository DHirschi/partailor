/**
 * Partailor Online runs design turns in the page itself. They are kept as jobs with the same events the server
 * streams, so the chat follows a local turn exactly like a server one. Jobs live only as long as the page.
 */
import { randomId } from "@partailor/core";
import { LOCAL_JOB_PREFIX } from "./localIds";

export interface JobEvent {
  type: string;
  [key: string]: unknown;
}

type Listener = (event: JobEvent) => void;

interface Job {
  events: JobEvent[];
  finished: boolean;
  abort: AbortController;
  listeners: Set<Listener>;
}

const isTerminal = (e: JobEvent) => e.type === "done" || e.type === "error";

export class LocalJobs {
  private jobs = new Map<string, Job>();

  /** Starts work; `run` must emit "done" or "error" (a throw or a silent end becomes an error). */
  start(run: (emit: (e: JobEvent) => void, signal: AbortSignal) => Promise<void>): string {
    const id = `${LOCAL_JOB_PREFIX}${randomId()}`;
    const job: Job = { events: [], finished: false, abort: new AbortController(), listeners: new Set() };
    this.jobs.set(id, job);
    const emit = (e: JobEvent) => {
      if (job.finished) return;
      job.events.push(e);
      if (isTerminal(e)) job.finished = true;
      for (const l of job.listeners) l(e);
      if (job.finished) job.listeners.clear();
    };
    void run(emit, job.abort.signal)
      .catch((err: unknown) => emit({ type: "error", code: "internal", message: (err as Error).message }))
      .finally(() => {
        if (!job.finished) emit({ type: "error", code: "internal", message: "The design turn ended without a result." });
      });
    return id;
  }

  has(id: string): boolean {
    return this.jobs.has(id);
  }

  /** Replays events from `from` on, then follows new ones. Resolves after the final event. */
  follow(id: string, from: number, onEvent: Listener): Promise<void> | undefined {
    const job = this.jobs.get(id);
    if (!job) return undefined;
    for (let i = Math.max(0, from); i < job.events.length; i++) onEvent(job.events[i]!);
    if (job.finished) return Promise.resolve();
    return new Promise((resolve) => {
      job.listeners.add((e) => {
        onEvent(e);
        if (isTerminal(e)) resolve();
      });
    });
  }

  cancel(id: string): boolean {
    const job = this.jobs.get(id);
    if (!job) return false;
    if (!job.finished) job.abort.abort();
    return true;
  }
}
