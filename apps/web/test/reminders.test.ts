import { describe, expect, it } from "vitest";
import { addReminder, addReminders, dueReminder, EXPIRE, pruneReminders, REMIND_AFTER, removeReminder, SNOOZE, snoozeReminder } from "../src/part/reminders";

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

  it("asks for every part of a plate, also for two versions of one part", () => {
    let list = addReminders([r("a", 0, 1), r("c", 0)], [r("a", 10, 2), r("a", 10, 3), r("b", 10)]);
    expect(list.map((x) => [x.partId, x.n])).toEqual([["c", 1], ["a", 2], ["a", 3], ["b", 1]]);
    list = removeReminder(list, "a", 2);
    expect(list.map((x) => [x.partId, x.n])).toEqual([["c", 1], ["a", 3], ["b", 1]]);
    list = snoozeReminder(list, "a", 0, 3);
    expect(list.filter((x) => x.snoozedUntil).map((x) => x.n)).toEqual([3]);
    // Without a version, e.g. when the part was deleted: all of them.
    expect(removeReminder(list, "a").map((x) => x.partId)).toEqual(["c", "b"]);
  });

  it("has room for a full plate", () => {
    expect(addReminders([], Array.from({ length: 25 }, (_, i) => r(`p${i}`, 0)))).toHaveLength(25);
  });
});
