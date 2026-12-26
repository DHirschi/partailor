import { describe, expect, it, vi } from "vitest";
import { dueReminder, EXPIRE, MAX_WAIT, REMIND_AFTER, type PrintReminder } from "./reminders";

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
