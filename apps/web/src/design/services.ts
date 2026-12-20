/**
 * Copy mode works with any AI chat: the prompt is plain text and the answer comes back as an OpenSCAD code block.
 * The chosen chat names the texts ({{ai}}, {{site}}) and the "copy & open" link.
 */
import { useState } from "react";
import i18n from "../i18n";
import { storageKey } from "../mode";
import { readText, writeText } from "../storage";

export interface ChatService {
  id: string;
  /** Shown in the picker. */
  label: string;
  /** Who answers, e.g. "the answer from {{ai}}". */
  ai: string;
  /** Where the user pastes, e.g. "in {{site}}". */
  site: string;
  /** Opens a new chat; none for "other". */
  url?: string;
}

export const CHAT_SERVICES: ChatService[] = [
  { id: "claude", label: "Claude (claude.ai)", ai: "Claude", site: "claude.ai", url: "https://claude.ai/new" },
  { id: "chatgpt", label: "ChatGPT", ai: "ChatGPT", site: "ChatGPT", url: "https://chatgpt.com/" },
  { id: "gemini", label: "Gemini", ai: "Gemini", site: "Gemini", url: "https://gemini.google.com/app" },
  { id: "mistral", label: "Le Chat (Mistral)", ai: "Le Chat", site: "Le Chat", url: "https://chat.mistral.ai/chat" },
];

const KEY = storageKey("chatService");
export const OTHER = "other";

export function chatService(id: string | null): ChatService {
  const known = CHAT_SERVICES.find((s) => s.id === id);
  if (known) return known;
  if (id === OTHER) {
    return { id: OTHER, label: i18n.t("manual.serviceOther"), ai: i18n.t("manual.otherAi"), site: i18n.t("manual.otherSite") };
  }
  return CHAT_SERVICES[0]!;
}

/** Makes {{ai}} and {{site}} available to every text, in the current language. */
function apply(id: string) {
  const s = chatService(id);
  i18n.options.interpolation = { ...i18n.options.interpolation, defaultVariables: { ai: s.ai, site: s.site } };
}

let current = readText(KEY) ?? CHAT_SERVICES[0]!.id;
apply(current);
i18n.on("languageChanged", () => apply(current));

export function useChatService() {
  const [id, setId] = useState(current);
  // Set before the re-render, so the texts already use the new name.
  const setService = (next: string) => {
    current = next;
    writeText(KEY, next);
    apply(next);
    setId(next);
  };
  return { service: chatService(id), setService };
}
