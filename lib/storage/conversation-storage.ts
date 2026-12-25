// lib/storage/conversation-storage.ts

/**
 * Conversation Storage (localStorage)
 *
 * Stores conversations locally in the browser with automatic expiry.
 */

import type { Conversation, ConversationSummary } from "@/types/conversation";
import { isContactDraft } from "@/lib/contact-draft";

export const CONVERSATIONS_STORAGE_KEY = "portfolio_conversations";
const SESSION_KEY = "portfolio_session_id";
let memorySessionId: string | null = null;
const EXPIRY_DAYS = 30;
// ponytail: cap restore at 5,242,880 UTF-16 chars; keep larger data intact and add export/IndexedDB if real history needs more.
const MAX_STORAGE_CHARS = 5 * 1024 * 1024;
export const CONVERSATIONS_CHANGED = "portfolio-conversations-change";

/**
 * Generate a unique ID using crypto.randomUUID for proper entropy.
 */
function generateId(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  // Fallback for older environments
  return `${Date.now()}-${Math.random().toString(36).substring(2, 11)}`;
}

/**
 * Get or create session ID (persists across browser sessions)
 */
export function getSessionId(): string {
  if (typeof window === "undefined") return "";
  if (memorySessionId) return memorySessionId;
  try {
    let sessionId = localStorage.getItem(SESSION_KEY);
    if (!sessionId) {
      sessionId = generateId();
      localStorage.setItem(SESSION_KEY, sessionId);
    }
    memorySessionId = sessionId;
    return sessionId;
  } catch {
    memorySessionId = generateId();
    return memorySessionId;
  }
}

function isDateString(value: unknown): value is string {
  return typeof value === "string" && value.length <= 100 && Number.isFinite(Date.parse(value));
}

function normalizeParts(value: unknown, content: string): Conversation["messages"][number]["parts"] {
  if (!Array.isArray(value)) return [{ type: "text", text: content, state: "done" }];
  const safe: NonNullable<Conversation["messages"][number]["parts"]> = [];
  let text = "";
  for (const raw of value) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const part = raw as Record<string, unknown>;
    if (part.type === "text" && typeof part.text === "string") {
      const state = part.state === "streaming" || part.state === "done" ? part.state : undefined;
      safe.push({ type: "text", text: part.text, ...(state ? { state } : {}) });
      text += part.text;
      continue;
    }
    if (part.type === "tool-submitContactForm" && typeof part.toolCallId === "string" && part.toolCallId.length <= 100) {
      if (part.state === "output-available" && isContactDraft(part.output)) {
        const draft = part.output;
        safe.push({ type: "tool-submitContactForm", toolCallId: part.toolCallId, state: "output-available", input: {}, output: {
          kind: draft.kind, draftId: draft.draftId, name: draft.name, email: draft.email,
          message: draft.message, expiresAt: draft.expiresAt,
          ...(draft.confirmed ? { confirmed: true } : {}),
          ...(typeof draft.notificationStatus === "string" ? { notificationStatus: draft.notificationStatus.slice(0, 100) } : {}),
        } });
        continue;
      }
      if (part.state === "input-available" || part.state === "input-streaming") {
        safe.push({ type: "tool-submitContactForm", toolCallId: part.toolCallId, state: part.state, input: {} } as NonNullable<typeof safe>[number]);
        continue;
      }
      if (part.state === "output-error" && typeof part.errorText === "string") {
        safe.push({ type: "tool-submitContactForm", toolCallId: part.toolCallId, state: "output-error", input: {}, errorText: part.errorText.slice(0, 1000) });
      }
    }
  }
  if (text !== content) {
    const cards = safe.filter((part) => part.type === "tool-submitContactForm");
    return [{ type: "text", text: content, state: "done" }, ...cards];
  }
  return safe;
}

export function replyMetadata(value: unknown): Conversation["messages"][number]["metadata"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const { context, sources, command, aiGenerated, publicFact, suggestions } = value as Record<string, unknown>;
  const safe: NonNullable<Conversation["messages"][number]["metadata"]> = {};
  if (typeof context === "string" && context.length <= 200) safe.context = context;
  if (Array.isArray(sources) && sources.length <= 20 &&
      sources.every((source) => typeof source === "string" && source.length <= 500)) safe.sources = sources;
  if (typeof command === "string" && /^\/[a-z]{1,30}$/.test(command)) safe.command = command;
  else if (aiGenerated === true || publicFact === true) {
    if (publicFact === true) safe.publicFact = true;
    else safe.aiGenerated = true;
    if (Array.isArray(suggestions)) {
      safe.suggestions = [...new Set(suggestions.slice(0, 3).filter((item): item is string =>
        typeof item === "string" && item.length <= 96 && /^[A-Z][^<>\r\n]+\?$/i.test(item)
      ))];
    }
  }
  return safe;
}

function normalizeConversation(value: unknown): Conversation | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const conv = value as Record<string, unknown>;
  if (typeof conv.id !== "string" || !conv.id || conv.id.length > 100 ||
      typeof conv.sessionId !== "string" || conv.sessionId.length > 100 ||
      typeof conv.title !== "string" || conv.title.length > 200 ||
      !isDateString(conv.createdAt) || !isDateString(conv.updatedAt) ||
      !Array.isArray(conv.messages)) return null;
  const messages: Conversation["messages"] = [];
  for (const raw of conv.messages) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const message = raw as Record<string, unknown>;
    if (typeof message.id !== "string" || !message.id || message.id.length > 100 ||
        (message.role !== "user" && message.role !== "assistant") ||
        typeof message.content !== "string" ||
        !isDateString(message.timestamp)) return null;
    const safeMetadata = replyMetadata(message.metadata);
    messages.push({ id: message.id, role: message.role, content: message.content, timestamp: message.timestamp,
      ...(safeMetadata ? { metadata: safeMetadata } : {}),
      parts: normalizeParts(message.parts, message.content),
    });
  }
  return { id: conv.id, sessionId: conv.sessionId, title: conv.title, messages,
    suggestionClicks: typeof conv.suggestionClicks === "number" && Number.isInteger(conv.suggestionClicks)
      ? Math.min(99, Math.max(0, conv.suggestionClicks)) : 0,
    ...(typeof conv.context === "string" && conv.context.length <= 200 ? { context: conv.context } : {}),
    createdAt: conv.createdAt, updatedAt: conv.updatedAt };
}

function announceChange() {
  window.dispatchEvent(new Event(CONVERSATIONS_CHANGED));
}

/**
 * Get all conversations (auto-removes expired ones)
 */
export function getConversations(): Conversation[] {
  if (typeof window === "undefined") return [];
  try {
    const data = localStorage.getItem(CONVERSATIONS_STORAGE_KEY);
    if (!data) return [];
    if (data.length > MAX_STORAGE_CHARS) return [];
    const parsed: unknown = JSON.parse(data);
    if (!Array.isArray(parsed)) {
      localStorage.removeItem(CONVERSATIONS_STORAGE_KEY);
      announceChange();
      return [];
    }
    const conversations = parsed.map(normalizeConversation).filter((conv): conv is Conversation => conv !== null);

    // Filter out expired conversations (older than EXPIRY_DAYS)
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - EXPIRY_DAYS);

    const active = conversations.filter((conv) => {
      const updatedAt = new Date(conv.updatedAt);
      return Number.isFinite(updatedAt.getTime()) && updatedAt > cutoffDate;
    });

    // Save cleaned list if any were removed
    if (active.length !== parsed.length) {
      try {
        localStorage.setItem(CONVERSATIONS_STORAGE_KEY, JSON.stringify(active));
        announceChange();
      } catch {
        // Expired items will be filtered again on the next read.
      }
    }

    // Sort by most recent first
    return active.sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
  } catch {
    return [];
  }
}

/**
 * Get conversation summaries for sidebar (lighter than full conversations)
 */
export function getConversationSummaries(): ConversationSummary[] {
  const conversations = getConversations();

  return conversations.map((conv) => ({
    id: conv.id,
    title: conv.title,
    preview: (
      [...conv.messages].reverse().find((message) => message.content)?.content ||
      (conv.messages.some((message) => message.parts?.some((part) => part.type === "tool-submitContactForm"))
        ? "Contact message draft"
        : "")
    ).slice(0, 50),
    messageCount: conv.messages.length,
    updatedAt: conv.updatedAt,
    context: conv.context,
  }));
}

/**
 * Get a single conversation by ID
 */
export function getConversation(id: string): Conversation | null {
  const conversations = getConversations();
  return conversations.find((c) => c.id === id) || null;
}

/**
 * Save or update a conversation
 */
export function saveConversation(conversation: Conversation): boolean {
  const safeConversation = normalizeConversation(conversation);
  if (typeof window === "undefined" || !safeConversation) return false;
  try {
    if ((localStorage.getItem(CONVERSATIONS_STORAGE_KEY)?.length || 0) > MAX_STORAGE_CHARS) return false;
  } catch {
    return false;
  }

  const conversations = getConversations();
  const index = conversations.findIndex((c) => c.id === safeConversation.id);

  if (index >= 0) {
    // Update existing
    conversations[index] = safeConversation;
  } else {
    // Add new
    conversations.push(safeConversation);
  }

  try {
    const serialized = JSON.stringify(conversations);
    if (serialized.length > MAX_STORAGE_CHARS) return false;
    localStorage.setItem(CONVERSATIONS_STORAGE_KEY, serialized);
    announceChange();
    return true;
  } catch {
    return false;
  }
}

/**
 * Create a new conversation
 */
export function createConversation(context?: string): Conversation {
  return {
    id: generateId(),
    sessionId: getSessionId(),
    title: "New Conversation",
    messages: [],
    context,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

/**
 * Delete a conversation
 */
export function deleteConversation(id: string): void {
  if (typeof window === "undefined") return;
  try {
    if ((localStorage.getItem(CONVERSATIONS_STORAGE_KEY)?.length || 0) > MAX_STORAGE_CHARS) return;
  } catch {
    return;
  }

  const conversations = getConversations();
  const filtered = conversations.filter((c) => c.id !== id);
  try {
    localStorage.setItem(CONVERSATIONS_STORAGE_KEY, JSON.stringify(filtered));
    announceChange();
  } catch {
    // Keep the existing history when the browser cannot save the change.
  }
}

/**
 * Clear all conversations (for Settings)
 */
export function clearAllConversations(): boolean {
  if (typeof window === "undefined") return false;
  try {
    localStorage.removeItem(CONVERSATIONS_STORAGE_KEY);
    announceChange();
    return true;
  } catch {
    return false;
  }
}

/**
 * Update conversation title (auto-generated from first message)
 */
export function updateConversationTitle(
  conversation: Conversation
): Conversation {
  if (conversation.messages.length === 0) {
    return conversation;
  }

  // Use first user message as title
  const firstUserMessage = conversation.messages.find((m) => m.role === "user");
  if (firstUserMessage && conversation.title === "New Conversation") {
    const title = firstUserMessage.content.slice(0, 50);
    return {
      ...conversation,
      title:
        title.length < firstUserMessage.content.length ? `${title}...` : title,
    };
  }

  return conversation;
}

/**
 * Get storage stats (for Settings)
 */
export function getStorageStats() {
  const conversations = getConversations();
  let available = true;
  if (typeof window !== "undefined") {
    try {
      localStorage.getItem(CONVERSATIONS_STORAGE_KEY);
    } catch {
      available = false;
    }
  }
  const totalMessages = conversations.reduce(
    (sum, conv) => sum + conv.messages.length,
    0
  );

  return {
    available,
    totalConversations: conversations.length,
    totalMessages,
    oldestConversation: conversations.length
      ? conversations[conversations.length - 1].createdAt
      : null,
  };
}
