import { describe, expect, it } from "vitest";
import { offeredCode, showRender, takeOffer, type ChatState, type Entry } from "../src/design/chat";

const CODE = "include <partailor.scad>\ncube(10);\n";
const answer = (extra: Partial<Extract<Entry, { role: "assistant" }>> = {}): Entry => ({
  role: "assistant",
  text: `Here it is:\n\n\`\`\`openscad\n${CODE}\`\`\`\n\nPrint it flat.`,
  renders: [],
  ...extra,
});
const chat = (...entries: Entry[]): ChatState => ({ history: [], entries: [{ role: "user", text: "a cube" }, ...entries], totalCostUsd: 0, hasPart: false });
const step = { attempt: 1, ok: true, errors: [] };

describe("code the AI only wrote into its answer", () => {
  it("is offered, unless the editor already has it", () => {
    expect(offeredCode(chat(answer()), 1, "sphere(1);")).toBe(CODE);
    expect(offeredCode(chat(answer()), 1, CODE.trim())).toBeUndefined();
  });

  it("is not offered when the answer brought a part itself, is unfinished or failed", () => {
    for (const extra of [{ renders: [step] }, { pending: true }, { error: "max_tokens" }]) {
      expect(offeredCode(chat(answer(extra)), 1, "")).toBeUndefined();
    }
    expect(offeredCode(chat(answer({ renders: [{ ...step, ok: false }] })), 1, "")).toBe(CODE);
  });

  it("is not offered for questions, for what the user wrote, or in copy mode", () => {
    expect(offeredCode(chat({ role: "assistant", text: "How wide is it?", renders: [] }), 1, "")).toBeUndefined();
    expect(offeredCode(chat({ role: "user", text: CODE }), 1, "")).toBeUndefined();
    expect(offeredCode({ ...chat(answer()), manual: { started: true } }, 1, "")).toBeUndefined();
  });

  it("can be taken back to, once another answer was taken", () => {
    const both = chat(answer(), { role: "user", text: "bigger" }, answer({ text: "```openscad\ncube(20);\n```" }));
    expect(offeredCode(both, 1, "cube(20);\n")).toBe(CODE);
    expect(offeredCode(both, 3, "cube(20);\n")).toBeUndefined();
    const taken = showRender(takeOffer(both, 1), { code: CODE, ok: true, errors: [], warnings: [] });
    expect(offeredCode(taken, 1, CODE)).toBeUndefined();
    expect(offeredCode(taken, 1, "cube(20);\n")).toBe(CODE);
  });

  it("makes the conversation about the part and shows how it rendered", () => {
    const taken = takeOffer(chat(answer({ renders: [{ ...step, ok: false }] }), { role: "user", text: "thanks" }), 1);
    expect(taken.hasPart).toBe(true);
    expect(showRender(taken, { code: "other", ok: true, errors: [], warnings: [] })).toBe(taken);
    const shown = showRender(taken, { code: CODE, ok: true, errors: [], warnings: ["thin"], size: [10, 10, 10] });
    expect(shown.entries[1]).toMatchObject({ awaitRender: false, renders: [{ attempt: 1, ok: false }, { attempt: 2, ok: true, errors: ["thin"], size: [10, 10, 10] }] });
    expect(showRender(shown, { code: CODE, ok: true, errors: [], warnings: [] })).toBe(shown);
  });

  it("is offered again after taking code that does not render", () => {
    const failed = showRender(takeOffer(chat(answer()), 1), { code: CODE, ok: false, errors: ["syntax"], warnings: [] });
    expect(offeredCode(failed, 1, "sphere(1);")).toBe(CODE);
  });

  it("shows the render of a pasted answer in copy mode", () => {
    const pasted: ChatState = { ...chat({ role: "assistant", text: "Done", renders: [], awaitRender: true }), manual: { started: true, lastCode: CODE } };
    expect(showRender(pasted, { code: CODE, ok: true, errors: [], warnings: [] }).entries[1]).toMatchObject({ renders: [{ attempt: 1, ok: true }] });
  });
});
