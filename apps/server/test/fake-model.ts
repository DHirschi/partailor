/** A scripted stand-in for the Claude stream: each call returns the next canned message. */
import type Anthropic from "@anthropic-ai/sdk";
import type { MessageStreamLike, StreamFactory } from "@partailor/core/design";

type Block = Anthropic.Beta.BetaContentBlock;

export function message(content: Block[], stop: Anthropic.Beta.BetaMessage["stop_reason"] = "end_turn", model = "claude-opus-5-5"): Anthropic.Beta.BetaMessage {
  return {
    id: `msg_${Math.random().toString(36).slice(2)}`,
    type: "message",
    role: "assistant",
    model,
    content,
    stop_reason: stop,
    stop_sequence: null,
    usage: { input_tokens: 1000, output_tokens: 500, cache_read_input_tokens: 4000, cache_creation_input_tokens: 0 },
  } as unknown as Anthropic.Beta.BetaMessage;
}

export const text = (t: string) => ({ type: "text", text: t, citations: null }) as unknown as Block;
export const renderCall = (code: string, id = `toolu_${Math.random().toString(36).slice(2)}`) =>
  ({ type: "tool_use", id, name: "render_part", input: { code } }) as unknown as Block;

export function fakeModel(script: (Anthropic.Beta.BetaMessage | Error)[]) {
  const requests: Parameters<StreamFactory>[0][] = [];
  const factory: StreamFactory = (params) => {
    // Snapshot: the loop keeps appending to the same array.
    requests.push(JSON.parse(JSON.stringify(params)));
    const next = script.shift();
    const stream: MessageStreamLike = {
      on: (_event, cb) => {
        if (next && !(next instanceof Error)) {
          for (const b of next.content) if (b.type === "text") cb(b.text);
        }
        return stream;
      },
      finalMessage: async () => {
        if (!next) throw new Error("fake model: script exhausted");
        if (next instanceof Error) throw next;
        return next;
      },
    };
    return stream;
  };
  return { factory, requests };
}
