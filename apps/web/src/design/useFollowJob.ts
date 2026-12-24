import { useEffect, useRef } from "react";
import { followDesign, JobLostError } from "./api";
import { applyEvent, type ChatState } from "./chat";

/** Jobs this page is following, across remounts of the chat. */
const following = new Set<string>();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Waits until the page is visible again (a locked phone suspends it). */
function whenVisible(): Promise<void> {
  if (document.visibilityState === "visible") return Promise.resolve();
  return new Promise((resolve) => {
    const on = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", on);
      resolve();
    };
    document.addEventListener("visibilitychange", on);
  });
}

/**
 * Streams the events of the conversation's running turn into it, and new code into the editor.
 * Reconnects after dropped connections (locked phone, flaky Wi-Fi) and resumes after a reload.
 */
export function useFollowJob(job: ChatState["job"], setChat: (update: (c: ChatState) => ChatState) => void, onCode: (code: string) => void) {
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;
  const jobId = job?.id;
  // The conversation's turn right now: after another part was opened (e.g. from a share link), the old turn's code
  // must not replace it.
  const current = useRef(jobId);
  current.current = jobId;
  useEffect(() => {
    if (!jobId || following.has(jobId)) return;
    following.add(jobId);
    void (async () => {
      let seen = job?.seen ?? 0;
      const apply = (e: Parameters<typeof applyEvent>[1]) => setChat((c) => (c.job?.id === jobId ? applyEvent(c, e) : c));
      try {
        for (let attempt = 0; ; attempt++) {
          try {
            await followDesign(jobId, seen, (e) => {
              seen++;
              if (e.type === "code" && current.current === jobId) onCodeRef.current(e.code);
              apply(e);
            });
            return;
          } catch (err) {
            if (err instanceof JobLostError || attempt > 200) {
              apply({ type: "error", code: err instanceof JobLostError ? "lost" : "network", message: "" });
              return;
            }
            await whenVisible();
            await sleep(Math.min(5000, 500 * (attempt + 1)));
          }
        }
      } finally {
        following.delete(jobId);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- start once per job
  }, [jobId]);
}
