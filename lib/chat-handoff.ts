import { MAX_SINGLE_MESSAGE_CHARS } from "@/lib/chat-security";
import { STORAGE_KEYS } from "@/lib/constants";

type Handoff = { message: string; from404: boolean };
let pending: Handoff | null = null;

export function saveChatHandoff(message: string, from404 = false) {
  pending = { message: message.slice(0, MAX_SINGLE_MESSAGE_CHARS), from404 };
  try {
    sessionStorage.setItem(STORAGE_KEYS.CHAT_DRAFT, JSON.stringify(pending));
  } catch {
    // Client navigation can use memory when browser storage is blocked.
  }
}

export function takeChatHandoff(): Handoff | null {
  const fallback = pending;
  pending = null;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEYS.CHAT_DRAFT);
    sessionStorage.removeItem(STORAGE_KEYS.CHAT_DRAFT);
    if (!raw || fallback) return fallback;
    const value = JSON.parse(raw);
    if (typeof value?.message === "string" && value.message.length <= MAX_SINGLE_MESSAGE_CHARS) {
      return { message: value.message, from404: value.from404 === true };
    }
  } catch {
    return fallback;
  }
  return null;
}
