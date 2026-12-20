import { describe, expect, it } from "vitest";
import { addReminder, dueReminder, EXPIRE, pruneReminders, REMIND_AFTER, removeReminder, SNOOZE, snoozeReminder } from "../src/part/reminders";

const r = (partId: string, at: number, n = 1) => ({ partId, n, name: partId, at });

describe("print reminders", () => {
  it("asks a while after the export, not right away", () => {
    const list = addReminder([], r("a", 0));
    expect(dueReminder(list, REMIND_AFTER - 1)).toBeUndefined();
    expect(dueReminder(list, REMIND_AFTER)?.partId).toBe("a");
  });

  it("keeps one reminder per part, for the latest exported version", () => {
    const list = addReminder(addReminder([], r("a", 0, 1)), r("a", 10, 2));
    expect(list).toEqual([r("a", 10, 2)]);
  });

  it("asks again a day after 'not yet', and forgets on answer or after a month", () => {
    let list = addReminder(addReminder([], r("a", 0)), r("b", 1));
    list = snoozeReminder(list, "a", REMIND_AFTER);
    expect(dueReminder(list, REMIND_AFTER + 1)?.partId).toBe("b");
    list = removeReminder(list, "b");
    expect(dueReminder(list, REMIND_AFTER + 1)).toBeUndefined();
    expect(dueReminder(list, REMIND_AFTER + SNOOZE)?.partId).toBe("a");
    expect(dueReminder(list, EXPIRE)).toBeUndefined();
    expect(pruneReminders(list, EXPIRE)).toEqual([]);
  });
});
