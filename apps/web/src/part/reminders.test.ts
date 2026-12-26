import { describe, expect, it, vi } from "vitest";
import { dueReminder, EXPIRE, MAX_WAIT, mergeReminders, REMIND_AFTER, type PrintReminder } from "./reminders";

vi.mock("../system/api", () => ({}));

const MIN = 60_000;
const AT = Date.parse("2026-12-26T10:00:00Z");
const x: PrintReminder = { partId: "a", n: 1, name: "Box", at: AT };
const at = (ms: number) => new Date(AT + ms).toISOString();

describe("when to ask about a print", () => {
  it("asks two hours after the export when the printer says nothing", () => {
    expect(dueReminder([x], AT + REMIND_AFTER - 1)).toBeUndefined();
    expect(dueReminder([x], AT + REMIND_AFTER)).toBe(x);
  });

  it("asks right away when the printer has finished since", () => {
    expect(dueReminder([x], AT + 41 * MIN, { state: "finished", since: at(40 * MIN) })).toBe(x);
  });

  it("does not take an older print for this one", () => {
    expect(dueReminder([x], AT + 41 * MIN, { state: "finished", since: at(-MIN) })).toBeUndefined();
    expect(dueReminder([x], AT + 41 * MIN, { state: "finished", since: at(2 * MIN) })).toBeUndefined();
    expect(dueReminder([x], AT + REMIND_AFTER, { state: "finished", since: at(-MIN) })).toBe(x);
  });

  it("waits while the printer prints, but not forever", () => {
    const printing = { state: "printing", since: at(10 * MIN) } as const;
    expect(dueReminder([x], AT + 5 * REMIND_AFTER, printing)).toBeUndefined();
    expect(dueReminder([x], AT + MAX_WAIT, printing)).toBe(x);
  });

  it("keeps “Not yet” and forgets old prints", () => {
    const finished = { state: "finished", since: at(40 * MIN) } as const;
    expect(dueReminder([{ ...x, snoozedUntil: AT + 100 * MIN }], AT + 50 * MIN, finished)).toBeUndefined();
    expect(dueReminder([x], AT + EXPIRE, finished)).toBeUndefined();
  });
});

describe("reminders shared with the server (Home Assistant)", () => {
  const now = 1_800_000_000_000;
  const r = (partId: string, at: number, more: Partial<PrintReminder> = {}): PrintReminder => ({ partId, n: 1, name: partId, at: now - at, ...more });
  const remote = (prints: PrintReminder[], closed: PrintReminder[] = []) => ({ available: true as const, prints, closed });

  it("asks here what was exported elsewhere, and no more what was answered elsewhere", () => {
    const m = mergeReminders([r("a", 100), r("b", 90)], remote([r("b", 90), r("c", 80)], [r("a", 100)]), now);
    expect(m.list.map((x) => x.partId)).toEqual(["b", "c"]);
    expect(m).toMatchObject({ answered: 1, untold: [] });
  });

  it("asks again about an export after the answer, and tells the server what it does not know", () => {
    const again = r("a", 50);
    expect(mergeReminders([again], remote([], [r("a", 100)]), now)).toEqual({ list: [again], answered: 0, untold: [again] });
    // A newer export elsewhere replaces this one.
    expect(mergeReminders([r("a", 100)], remote([r("a", 50, { n: 2 })]), now)).toMatchObject({ list: [{ n: 2 }], untold: [] });
  });

  it("asks at once when the server saw the print end, unless put off here", () => {
    const [x] = mergeReminders([r("a", 100)], remote([r("a", 100, { finished: "2027-01-15T08:00:00Z", rating: "tight" })]), now).list;
    expect(x).toMatchObject({ rating: "tight" });
    expect(dueReminder([x!], now)).toBe(x);
    expect(dueReminder([{ ...x!, snoozedUntil: now + 1 }], now)).toBeUndefined();
  });
});
