import { storageKey } from "../mode";
import { local, readJson, tabStorage, writeJson, writeText } from "../storage";
import type { DesignEvent, RenderReport } from "./api";
/** Design conversation state, shown by DesignChat and saved with part versions. */

export interface RenderStep {
  attempt: number;
  ok: boolean;
  size?: [number, number, number];
  errors: string[];
}

export type Entry =
  | { role: "user"; text: string; measurements?: Measurement[]; /** Thumbnails of attached photos. */ photos?: string[] }
  | { role: "assistant"; text: string; renders: RenderStep[]; costUsd?: number; model?: string; error?: string; errorDetail?: string; pending?: boolean; awaitRender?: boolean; /** The user took the code from the text. */ taken?: boolean };

export interface Measurement {
  label: string;
  value: number;
}

export interface ChatState {
  history: unknown[];
  entries: Entry[];
  totalCostUsd: number;
  /** A turn running on the server and how many of its events were applied, so it can be resumed after a reload. */
  job?: { id: string; seen: number };
  /**
   * Whether the conversation is about the code in the editor: false while a conversation that started from scratch
   * has not produced a part yet (Claude may first ask for measurements). Missing in older saved chats: treat as true.
   */
  hasPart?: boolean;
  /** Copy mode: the conversation runs in the AI chat; Partailor builds the prompts and takes the answers. */
  manual?: ManualState;
}

export interface ManualState {
  /** The instructions were already sent in this AI chat conversation. */
  started: boolean;
  /** Prompt waiting to be copied to the AI chat; afterwards Partailor waits for the pasted answer. */
  prompt?: string;
  /** Code taken from the last pasted answer, to tell the user's own edits apart. */
  lastCode?: string;
  /** Photos (data URLs) the user still has to attach in the AI chat. */
  photos?: string[];
}

/**
 * Splits a reply pasted from the AI chat into the OpenSCAD code and the text around it. Takes the last
 * openscad/scad block that is more than a snippet, else the last block that looks like OpenSCAD (unlabelled, or
 * mislabelled as c, cpp, text … by some chats); a paste that is only code counts as code too. Fences may be ``` or
 * ~~~, need not stand on lines of their own (copying drops line breaks), and the last one may be missing when the answer was copied incompletely.
 */
export function extractScad(reply: string): { code?: string; text: string } {
  const blocks = [...reply.matchAll(/(```+|~~~+)[ \t]*([\w+-]*)[^\n`]*\r?\n([\s\S]*?)(?:\1|(?![\s\S]))/g)].map((m) => ({
    all: m[0],
    scad: /^(open)?scad$/i.test(m[2]!),
    label: m[2]!,
    code: m[3]!,
  }));
  const last = (fits: (b: (typeof blocks)[number]) => boolean) => blocks.filter(fits).at(-1);
  const pick =
    last((b) => b.scad && looksLikeScad(b.code)) ??
    last((b) => !b.label && looksLikeScad(b.code)) ??
    last((b) => looksLikeScad(b.code)) ??
    last((b) => b.scad);
  if (pick) {
    const text = reply.replace(pick.all, () => "").replace(/\n{3,}/g, "\n\n").trim();
    return { code: pick.code.trimEnd() + "\n", text };
  }
  // Copied from the rendered answer: the block's label ends up as the first line.
  const bare = reply.trim().replace(/^(open)?scad[ \t]*\r?\n/i, "");
  if (blocks.length === 0 && looksLikeScad(bare) && /;\s*$/m.test(bare) && !/^[A-ZÄÖÜ][^;{}\n]{60,}$/m.test(bare)) {
    return { code: bare.trim() + "\n", text: "" };
  }
  return { text: reply.trim() };
}

export function looksLikeScad(s: string): boolean {
  return /include\s*<|use\s*<|\bmodule\s+\w+\s*\(|\b(cube|cylinder|sphere|difference|union|linear_extrude|rotate_extrude)\s*\(/.test(s);
}

/**
 * Code an answer only shows in its text, to be taken with a button: small models often write a code block instead of
 * using the render tool. Undefined when the editor (`code`) has it already or the answer brought a part itself. In copy
 * mode, pasted answers are taken at once.
 */
export function offeredCode(chat: ChatState, index: number, code: string): string | undefined {
  const e = chat.entries[index];
  if (chat.manual || e?.role !== "assistant" || e.pending || e.error || (!e.taken && e.renders.some((r) => r.ok))) return undefined;
  const offered = extractScad(e.text).code;
  return offered?.trim() === code.trim() ? undefined : offered;
}

/** The user took the code of an answer: from now on the conversation is about it, and the answer shows how it renders. */
export function takeOffer(chat: ChatState, index: number): ChatState {
  return { ...chat, hasPart: true, entries: chat.entries.map((e, i) => (i === index && e.role === "assistant" ? { ...e, taken: true, awaitRender: true } : e)) };
}

/** Notes the editor's render on the answer the code was taken from; the same chat when no answer waits for it. */
export function showRender(chat: ChatState, render: RenderReport & { code: string }): ChatState {
  const waits = (e: Entry) =>
    e.role === "assistant" && !!e.awaitRender && (chat.manual ? chat.manual.lastCode : extractScad(e.text).code) === render.code;
  const index = chat.entries.map(waits).lastIndexOf(true);
  const e = chat.entries[index];
  if (e?.role !== "assistant") return chat;
  const step = { attempt: e.renders.length + 1, ok: render.ok, errors: [...render.errors, ...render.warnings], ...(render.size ? { size: render.size } : {}) };
  return { ...chat, entries: chat.entries.map((x, i) => (i === index ? { ...e, awaitRender: false, renders: [...e.renders, step] } : x)) };
}

const CHAT_KEY = storageKey("chat");
export const EMPTY_CHAT: ChatState = { history: [], entries: [], totalCostUsd: 0 };

export function loadChat(stores = [tabStorage(), local()]): ChatState {
  // Like the draft: this tab's own conversation first, else the last one used.
  const s = stores.reduce<ChatState | null>((found, store) => found ?? (store ? readJson<ChatState | null>(CHAT_KEY, null, store) : null), null);
  // A running turn is resumed from the server; without one, a pending entry can't finish anymore.
  return s ? (s.job ? s : settledChat(s)) : EMPTY_CHAT;
}

/**
 * Keeps the conversation across reloads. Photos and render previews make it large; when the browser's
 * quota is hit they are left out of the saved copy (Claude then sees a note instead), and if even that
 * does not fit the chat is only kept in memory.
 */
export function saveChat(chat: ChatState, stores = [tabStorage(), local()]): void {
  for (const store of stores) {
    if (!store || writeJson(CHAT_KEY, chat, store)) continue;
    const entries = chat.entries.map((e) => (e.role === "user" && e.photos ? { ...e, photos: undefined } : e));
    // Rather no copy than an older conversation next to a newer part.
    if (!writeJson(CHAT_KEY, { ...chat, history: withoutImages(chat.history), entries }, store)) writeText(CHAT_KEY, null, store);
  }
}

/** Replaces image blocks of a Claude message history (also inside tool results) with a short note. */
export function withoutImages(value: unknown): unknown[] {
  const strip = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(strip);
    if (!v || typeof v !== "object") return v;
    if ((v as { type?: unknown }).type === "image") return { type: "text", text: "(image left out to save space)" };
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, strip(x)]));
  };
  return Array.isArray(value) ? (strip(value) as unknown[]) : [];
}

/** Drops entries of a turn that can no longer finish (e.g. saved mid-turn). */
export function settledChat(chat: ChatState): ChatState {
  const { job: _job, ...rest } = chat;
  return { ...rest, entries: chat.entries.filter((e) => !(e.role === "assistant" && e.pending)) };
}

/** Applies one event of the running turn to the conversation (pure, so a replay gives the same result). */
export function applyEvent(c: ChatState, e: DesignEvent): ChatState {
  const entries = [...c.entries];
  const i = entries.length - 1;
  const last = entries[i];
  const job = c.job ? { ...c.job, seen: c.job.seen + 1 } : undefined;
  const next: ChatState = { ...c, entries, ...(job ? { job } : {}) };
  if (last?.role !== "assistant") return next;
  switch (e.type) {
    case "text":
      entries[i] = { ...last, text: last.text + e.delta };
      return next;
    case "render":
      entries[i] = { ...last, renders: [...last.renders, { attempt: e.attempt, ok: e.ok, errors: e.errors, ...(e.size ? { size: e.size } : {}) }] };
      return next;
    case "code":
      return { ...next, hasPart: true };
    case "done": {
      // The final reply replaces streamed text from intermediate steps.
      // Only Claude answers are priced; other providers bill their own way.
      const priced = e.model.startsWith("claude-");
      entries[i] = { ...last, text: e.reply || last.text, ...(priced ? { costUsd: e.usage.costUsd } : {}), model: e.model, pending: false };
      const { job: _done, ...rest } = next;
      return { ...rest, history: e.history, totalCostUsd: c.totalCostUsd + e.usage.costUsd };
    }
    case "error": {
      // Answers before the error (or before "Stop") were billed as well.
      entries[i] = { ...last, pending: false, error: e.code, ...(e.message ? { errorDetail: e.message } : {}), ...(e.costUsd ? { costUsd: e.costUsd } : {}) };
      const { job: _failed, ...rest } = next;
      return { ...rest, totalCostUsd: c.totalCostUsd + (e.costUsd ?? 0) };
    }
  }
}
