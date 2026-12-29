/** "Does it still hold?" for the press fits of all profiles, as the part from three months ago may be of another material. */
import { holdQuestions, type FitProfile, type HoldQuestion } from "@partailor/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { library } from "../library/api";
import { storageKey } from "../mode";
import { readJson, writeJson } from "../storage";

export type DueHold = HoldQuestion & { profile: FitProfile };

const DAY = 24 * 60 * 60 * 1000;
/** "Later": the part may be at another place; asking the next day only annoys. */
export const LATER = 14 * DAY;
const KEY = storageKey("holdLater");

type Later = Record<string, number>;
/** The question to show: the longest waiting one that was not put off. */
export const nextHold = <T extends { of: string }>(questions: readonly T[], later: Later, now: number): T | undefined => questions.find((q) => !((later[q.of] ?? 0) > now));
/** Puts one off, and forgets what is over. */
export const putOff = (later: Later, of: string, now: number): Later => ({ ...Object.fromEntries(Object.entries(later).filter(([, until]) => until > now)), [of]: now + LATER });

function readLater(): Later {
  const v = readJson<unknown>(KEY, {});
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Later) : {};
}

/** `active`: the library is there. `revision` looks again after it changed. */
export function useHoldQuestion(profiles: readonly FitProfile[], active: boolean, revision: number) {
  const [questions, setQuestions] = useState<DueHold[]>([]);
  const [later, setLater] = useState(readLater);
  const ids = [...new Set(profiles.map((p) => p.id))].sort().join("\n");
  const byId = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    void Promise.all(
      ids.split("\n").filter(Boolean).map(async (id) => {
        const [parts, pieces] = await Promise.all([library.profileFeedback(id), library.probeRatings(id)]);
        return holdQuestions(parts, pieces, Date.now()).map((q) => ({ ...q, id }));
      }),
    ).then(
      (lists) => !cancelled && setQuestions(lists.flat().sort((a, b) => Date.parse(a.since) - Date.parse(b.since)).flatMap(({ id, ...q }) => (byId.has(id) ? [{ ...q, profile: byId.get(id)! }] : []))),
      () => !cancelled && setQuestions([]),
    );
    return () => {
      cancelled = true;
    };
    // Only which profiles there are matters, not their values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, active, revision]);
  const putLater = useCallback((of: string) => {
    setLater((l) => {
      const next = putOff(l, of, Date.now());
      writeJson(KEY, next);
      return next;
    });
  }, []);
  return { question: nextHold(questions, later, Date.now()), putLater };
}
