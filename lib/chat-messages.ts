import {
  MAX_MESSAGE_COUNT,
  MAX_CONVERSATION_CHARS,
} from "@/lib/chat-security";

export interface ChatTextMessage {
  role: "assistant" | "user";
  content: string;
}

// Older saved answers may end with a hidden list. Never turn that text into buttons.
export function answerText(text: string) {
  const start = text.lastIndexOf("<!--");
  if (start < 0) return text;
  const tail = text.slice(start);
  if (!/^<!--\s*SUGGESTIONS:/i.test(tail) && !"<!-- SUGGESTIONS:".startsWith(tail)) return text;
  if (tail.includes("-->") && !tail.trimEnd().endsWith("-->")) return text;
  const before = text.slice(0, start);
  if ((before.match(/^ {0,3}(?:~~~|```)/gm)?.length ?? 0) % 2) return text;
  return before.trimEnd();
}

export function replyError(error?: Error) {
  // Only map known API codes. Never display raw gateway or model errors.
  if (error?.message.startsWith("{")) {
    try {
      switch (JSON.parse(error.message)?.code) {
        case "rate_limited": return "Too many questions at once. Please wait a minute.";
        case "safety_unavailable": return "The chat safety check is busy. Please try again shortly.";
        case "turn_conflict": return "Another reply is in progress. Please try again shortly.";
        case "context_unavailable": return "This page is no longer available. Start a new chat.";
      }
    } catch {
      // A failed stream may end in the middle of an event.
    }
  }
  return "That reply did not finish.";
}

export function trimMessages(messages: ChatTextMessage[]): ChatTextMessage[] {
  const kept: ChatTextMessage[] = [];
  let chars = 0;
  for (const message of [...messages].reverse()) {
    if (kept.length >= MAX_MESSAGE_COUNT || chars + message.content.length > MAX_CONVERSATION_CHARS) break;
    kept.push(message);
    chars += message.content.length;
  }
  return kept.reverse();
}
