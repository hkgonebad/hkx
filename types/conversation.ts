// types/conversation.ts

import type { UIMessage } from "ai";

/**
 * Conversation and Message Types
 * Used for localStorage persistence
 */

export interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  metadata?: {
    context?: string;
    sources?: string[];
    command?: string;
    aiGenerated?: true;
    publicFact?: true;
    suggestions?: string[];
  };
  /** Structured SDK parts, including contact drafts, kept for local history. */
  parts?: UIMessage["parts"];
}

export interface Conversation {
  id: string;
  sessionId: string;
  title: string;
  messages: Message[];
  suggestionClicks?: number;
  context?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  preview: string;
  messageCount: number;
  updatedAt: string;
  context?: string;
}
