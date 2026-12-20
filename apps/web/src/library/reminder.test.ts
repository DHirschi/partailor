import { describe, expect, it } from "vitest";
import { DAYS, noteBackedUp, noteSaved, reminderDue, snooze } from "./reminder";

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

describe("backup reminder", () => {
  it("is due after five saves, again five saves after 'later', and resets with a backup", () => {
    const s = memory();
    for (let i = 0; i < 4; i++) noteSaved(s);
    expect(reminderDue(s)).toBe(0);
    noteSaved(s);
    expect(reminderDue(s)).toBe(5);
    snooze(s);
    expect(reminderDue(s)).toBe(0);
    for (let i = 0; i < 4; i++) noteSaved(s);
    expect(reminderDue(s)).toBe(0);
    noteSaved(s);
    expect(reminderDue(s)).toBe(10);
    noteBackedUp(s);
    expect(reminderDue(s)).toBe(0);
  });

  it("is due when a version waited 30 days, and 30 more days after 'later'", () => {
    const s = memory();
    const day = 24 * 60 * 60 * 1000;
    const t0 = Date.UTC(2026, 0, 1);
    expect(reminderDue(s, t0 + 100 * day)).toBe(0); // nothing saved, nothing to back up
    noteSaved(s, t0);
    noteSaved(s, t0 + 10 * day);
    expect(reminderDue(s, t0 + (DAYS - 1) * day)).toBe(0);
    expect(reminderDue(s, t0 + DAYS * day)).toBe(2);
    snooze(s, t0 + DAYS * day);
    expect(reminderDue(s, t0 + (2 * DAYS - 1) * day)).toBe(0);
    expect(reminderDue(s, t0 + 2 * DAYS * day)).toBe(2);
    noteBackedUp(s);
    expect(reminderDue(s, t0 + 365 * day)).toBe(0);
  });

  it("survives a broken entry", () => {
    const s = memory();
    s.setItem("partailor.backupReminder", "{broken");
    expect(reminderDue(s)).toBe(0);
    noteSaved(s);
    expect(reminderDue(s)).toBe(0);
  });
});
