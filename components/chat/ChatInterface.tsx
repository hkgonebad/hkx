"use client";

import "./validation";
import { ArrowDown } from "lucide-react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { AI_CONFIG } from "@/lib/constants";
import { experienceQuestions } from "@/lib/chat-followups";
import { replyError } from "@/lib/chat-messages";
import { MAX_SINGLE_MESSAGE_CHARS } from "@/lib/chat-security";
import Logo from "@/components/Logo";
import {
  createConversation,
  getConversation,
  getSessionId,
  replyMetadata,
  saveConversation,
  updateConversationTitle,
} from "@/lib/storage/conversation-storage";
import type { Conversation, Message as StoredMessage } from "@/types/conversation";
import {
  getExperienceWelcomeMessage,
  getSuggestions,
  getReferrerWelcomeMessage,
  getWelcomeMessage,
} from "@/lib/chat-welcome";
import { trackChatMessage, trackChatStarted } from "@/lib/analytics";
import { getCommandFollowUps, processSlashCommand } from "@/lib/slash-commands";
import CommandPalette from "./CommandPalette";
import SlashCommandPills from "./SlashCommandPills";
import ChatMessage from "./ChatMessage";
import ChatInput from "./ChatInput";
import ChatWelcome from "./ChatWelcome";
import { useChatScroll } from "@/hooks/useChatScroll";
import type { Experience } from "@/types/experience";
import { useEasterEggs } from "@/contexts/EasterEggContext";
import type { ContactDraft } from "./Contact";

const ExperienceDialog = dynamic(() => import("../Experience/ExperienceDialog"));

function isContactDraftOutput(output: unknown, draftId: string): output is Record<string, unknown> & { draftId: string } {
  return typeof output === "object" && output !== null && "draftId" in output && output.draftId === draftId;
}

interface ChatInterfaceProps {
  initialMessage?: string;
  initialDraft?: string;
  conversationId?: string;
  experienceData?: Experience | null;
  referrer?: string;
}

function newMessageId() {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export default function ChatInterface({
  initialMessage,
  initialDraft,
  conversationId,
  experienceData,
  referrer,
}: ChatInterfaceProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const routeContext = searchParams?.get("context") || undefined;
  const composer = useRef<HTMLTextAreaElement>(null);
  const [input, setInput] = useState(initialDraft ?? "");
  const [currentConversation, setCurrentConversation] = useState<Conversation | null>(null);
  const conversationRef = useRef<Conversation | null>(null);
  const conversationIdRef = useRef("");
  const sessionIdRef = useRef("");
  const contextRef = useRef<string | undefined>(routeContext);
  const suggestionClicksRef = useRef(0);
  const loadedRouteRef = useRef<string | null>(null);
  const skipSaveRef = useRef(false);
  const [conversationReady, setConversationReady] = useState(false);
  const [storageWarning, setStorageWarning] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showCommands, setShowCommands] = useState(false);
  const [showExperienceDialog, setShowExperienceDialog] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [requestError, setRequestError] = useState(false);
  const { completeEgg } = useEasterEggs();
  const hasSentInitialMessage = useRef(false);
  const realRequestPending = useRef(false);
  const requestGenerationRef = useRef(0);
  const copyGenerationRef = useRef(0);
  const copiedTimeoutRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const context = conversationId
    ? currentConversation?.context
    : routeContext || currentConversation?.context;
  useEffect(() => {
    contextRef.current = context;
  }, [context]);

  const welcomeMsg = useMemo(() => {
    if (experienceData) {
      return getExperienceWelcomeMessage(experienceData.company, experienceData.role);
    }
    if (context === "resume") return getReferrerWelcomeMessage("resume") || getWelcomeMessage();
    if (referrer) return getReferrerWelcomeMessage(referrer) || getWelcomeMessage();
    return getWelcomeMessage();
  }, [context, experienceData, referrer]);

  const contextPrompts = !context
    ? AI_CONFIG.interface.suggestedPrompts
    : context === "resume"
      ? ["Tell me about your work history", "How many years of experience do you have?"]
      : context.startsWith("experience:") && experienceData
        ? experienceQuestions(experienceData)
        : [];
  const suggestions = getSuggestions(contextPrompts);

  const {
    messages,
    status,
    sendMessage,
    setMessages,
    stop,
    regenerate,
    clearError,
    error,
  } = useChat({
    /* eslint-disable react-hooks/refs -- transport callbacks run when a request starts */
    transport: new DefaultChatTransport({
      api: "/api/chat",
      headers: {
        "x-real-ua": typeof navigator === "undefined" ? "" : navigator.userAgent,
      },
      body: () => ({
        sessionId: sessionIdRef.current,
        conversationId: conversationIdRef.current,
        context: contextRef.current,
        referrer,
        suggestionClicks: suggestionClicksRef.current,
      }),
      prepareSendMessagesRequest: ({ messages, body, trigger }) => ({
        body: {
          ...body,
          ...(trigger === "regenerate-message" ? { regenerate: true } : {}),
          messages: messages.filter((message) => message.role === "user").slice(-1),
        },
      }),
    }),
    onFinish: ({ message, isAbort, isDisconnect, isError, finishReason }) => {
      if (!realRequestPending.current || isAbort || !mountedRef.current) return;
      if (isDisconnect || isError || (finishReason !== "stop" && finishReason !== "tool-calls")) {
        setRequestError(true);
        return;
      }
      const hasText = message.parts.some((part) => part.type === "text" && part.text.trim());
      if (!hasText && !message.parts.some((part) => part.type === "tool-submitContactForm")) {
        setRequestError(true);
      } else if (hasText && replyMetadata(message.metadata)?.aiGenerated) {
        completeEgg("conversationalist");
      }
    },
    /* eslint-enable react-hooks/refs */
  });

  const isLoading = status === "streaming" || status === "submitted";
  const routeKey = conversationId
    ? `conversation:${conversationId}`
    : `new:${routeContext || ""}`;
  const latestMessage = messages.at(-1);
  const lastQuestion = latestMessage?.role === "user" ? latestMessage : messages.at(-2);
  const lastCommand = replyMetadata(latestMessage?.metadata)?.command;
  const commandLinks = lastCommand ? getCommandFollowUps(lastCommand) : [];
  const showLoadingIndicator =
    status === "submitted" ||
    (status === "streaming" &&
      latestMessage?.role === "assistant" &&
      !latestMessage.parts.some((part) => (part.type === "text" && part.text.trim()) || part.type === "tool-submitContactForm"));

  const petPhase = requestError || error ? "error" : showLoadingIndicator ? "thinking" : isLoading ? "talking" : "idle";
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("portfolio:chat", { detail: petPhase }));
  }, [petPhase]);
  useEffect(() => () => {
    window.dispatchEvent(new CustomEvent("portfolio:chat", { detail: "idle" }));
  }, []);

  function startRequest(request: () => Promise<void>) {
    const generation = ++requestGenerationRef.current;
    realRequestPending.current = true;
    void request()
      .catch(() => {
        if (mountedRef.current && generation === requestGenerationRef.current) {
          setRequestError(true);
        }
      })
      .finally(() => {
        if (generation === requestGenerationRef.current) realRequestPending.current = false;
      });
  }

  function submitMessage(rawMessage: string, isSuggestion = false) {
    const text = rawMessage.trim();
    if (!text || isLoading || realRequestPending.current || !conversationIdRef.current) return;
    if ((stopped || requestError || error) && latestMessage?.role === "assistant") {
      setMessages((current) => current.slice(0, -1));
    }
    clearError();
    setStopped(false);
    setRequestError(false);
    setShowCommands(false);
    trackChatMessage(text.length);
    const response = processSlashCommand(text);
    if (response?.type === "command") {
      const typedCommand = text.toLowerCase().split(/\s+/)[0];
      const canonical = AI_CONFIG.commands.find(
        (command) =>
          command.command === typedCommand || command.aliases?.includes(typedCommand)
      )?.command || typedCommand;
      const user: UIMessage = {
        id: newMessageId(),
        role: "user",
        parts: [{ type: "text", text }],
      };
      const assistant: UIMessage = {
        id: newMessageId(),
        role: "assistant",
        metadata: { command: canonical },
        parts: [{ type: "text", text: response.content, state: "done" }],
      };
      setMessages((current) => [...current, user, assistant]);
      completeEgg("power_user", canonical);
      return;
    }
    if (isSuggestion) suggestionClicksRef.current = Math.min(99, suggestionClicksRef.current + 1);
    startRequest(() => sendMessage({ text }));
  }

  function retryRequest() {
    if (isLoading || realRequestPending.current) return;
    setRequestError(false);
    setStopped(false);
    startRequest(() => regenerate());
  }

  // Restore or create a conversation whenever its route ID changes.
  useEffect(() => {
    if (loadedRouteRef.current === routeKey) return;
    loadedRouteRef.current = routeKey;
    if (realRequestPending.current || isLoading) stop();
    requestGenerationRef.current += 1;
    realRequestPending.current = false;
    copyGenerationRef.current += 1;
    if (copiedTimeoutRef.current !== null) window.clearTimeout(copiedTimeoutRef.current);
    setConversationReady(false);
    skipSaveRef.current = true;
    setMessages([]);
    setRequestError(false);
    setCopiedId(null);
    setCopyError(false);
    clearError();
    setStopped(false);
    hasSentInitialMessage.current = false;
    suggestionClicksRef.current = 0;

    const conversation = conversationId
      ? getConversation(conversationId)
      : createConversation(routeContext);
    if (!conversation) {
      conversationRef.current = null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Clear the previous route when browser history is missing.
      setCurrentConversation(null);
      conversationIdRef.current = "";
      sessionIdRef.current = getSessionId();
      setStorageWarning(true);
      setConversationReady(true);
      return;
    }

    const restored = conversation;
    suggestionClicksRef.current = restored.suggestionClicks ?? 0;
    conversationRef.current = restored;
    conversationIdRef.current = restored.id;
    sessionIdRef.current = restored.sessionId || getSessionId();
    contextRef.current = restored.context;
    setCurrentConversation(restored);
    setMessages(
      restored.messages.map((message) => ({
        id: message.id,
        role: message.role,
        metadata: message.metadata,
        parts:
          message.parts?.length
            ? message.parts
            : [{ type: "text" as const, text: message.content, state: "done" as const }],
      }))
    );
    setStorageWarning(false);
    if (!conversationId) trackChatStarted();
    setConversationReady(true);
  }, [clearError, conversationId, isLoading, routeContext, routeKey, setMessages, stop]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestGenerationRef.current += 1;
      realRequestPending.current = false;
      stop();
      if (copiedTimeoutRef.current !== null) window.clearTimeout(copiedTimeoutRef.current);
    };
  }, [stop]);

  const sendInitialMessage = useEffectEvent((message: string) => submitMessage(message));

  useEffect(() => {
    if (
      conversationReady &&
      initialMessage &&
      !hasSentInitialMessage.current &&
      messages.length === 0
    ) {
      hasSentInitialMessage.current = true;
      sendInitialMessage(initialMessage);
    }
  }, [conversationReady, initialMessage, messages.length]);

  const { contentRef, scrollContainerRef, handleScroll, showJump, scrollToBottom } =
    useChatScroll(messages.length > 0, status === "submitted");
  // Replacing the route remounts the composer. Keep the page while typing or reading back.
  const canChangeRoute = useEffectEvent(() => !input && !showJump);

  // Persist all UI parts so contact draft cards survive reloads.
  useEffect(() => {
    if (skipSaveRef.current) {
      skipSaveRef.current = false;
      return;
    }
    const conversation = conversationRef.current;
    if (
      !conversationReady ||
      !conversation ||
      conversation.id !== conversationIdRef.current ||
      (conversationId && conversation.id !== conversationId) ||
      messages.length === 0 ||
      status === "streaming"
    ) return;

    const timestamps = new Map(
      conversation.messages.map((message) => [message.id, message.timestamp])
    );
    const completedMessages = status === "error" || requestError || stopped
      ? messages.filter((message) => message.role === "user" || timestamps.has(message.id))
      : messages;
    const savedMessages: StoredMessage[] = completedMessages.map((message) => ({
      id: message.id,
      role: message.role as "user" | "assistant",
      content: message.parts
        .filter((part) => part.type === "text")
        .map((part) => (part.type === "text" ? part.text : ""))
        .join(""),
      timestamp: timestamps.get(message.id) || new Date().toISOString(),
      parts: message.parts,
      metadata: replyMetadata(message.metadata),
    }));
    const updated = updateConversationTitle({
      ...conversation,
      context: conversationId ? conversation.context : context,
      messages: savedMessages,
      suggestionClicks: suggestionClicksRef.current,
      updatedAt: new Date().toISOString(),
    });
    conversationRef.current = updated;
    setCurrentConversation(updated);
    const saved = saveConversation(updated);
    setStorageWarning(!saved);

    if (
      !conversationId &&
      pathname === "/chat" &&
      saved && status === "ready" && !stopped && !requestError &&
      messages.at(-1)?.role === "assistant" && canChangeRoute()
    ) {
      const query = new URLSearchParams();
      if (updated.context) query.set("context", updated.context);
      router.replace(`/chat/c/${updated.id}${query.size ? `?${query}` : ""}`, { scroll: false });
    }
  }, [conversationId, context, messages, pathname, router, status, conversationReady, stopped, requestError]);

  const copyMessage = async (text: string, id: string) => {
    const generation = ++copyGenerationRef.current;
    setCopyError(false);
    try {
      await navigator.clipboard.writeText(text);
      if (!mountedRef.current || generation !== copyGenerationRef.current) return;
      setCopiedId(id);
      if (copiedTimeoutRef.current !== null) window.clearTimeout(copiedTimeoutRef.current);
      copiedTimeoutRef.current = window.setTimeout(() => {
        if (mountedRef.current && generation === copyGenerationRef.current) setCopiedId(null);
      }, 2000);
    } catch {
      if (!mountedRef.current || generation !== copyGenerationRef.current) return;
      setCopyError(true);
    }
  };

  const handleContactConfirmed = (
    draft: ContactDraft,
    result: { saved: boolean; notificationStatus?: string }
  ) => {
    if (!result.saved) return;
    setMessages((current) =>
      current.map((message) => ({
        ...message,
        parts: message.parts.map((part) => {
          if (part.type !== "tool-submitContactForm" || part.state !== "output-available" || !isContactDraftOutput(part.output, draft.draftId)) {
            return part;
          }
          return {
            ...part,
            output: {
              ...part.output,
              confirmed: true,
              notificationStatus: result.notificationStatus,
            },
          };
        }),
      }))
    );
    completeEgg("lets_connect");
  };

  const handleContactDraft = (messageId: string, draft: ContactDraft) => {
    setMessages((current) => current.map((message) => {
      if (message.id !== messageId) return message;
      const failedPart = message.parts.find(
        (part) => part.type === "tool-submitContactForm" && part.state === "output-error"
      );
      const contactPart = {
        type: "tool-submitContactForm" as const,
        toolCallId: failedPart && "toolCallId" in failedPart ? failedPart.toolCallId : newMessageId(),
        state: "output-available" as const,
        input: {},
        output: draft,
      };
      return {
        ...message,
        parts: failedPart
          ? message.parts.map((part) => part === failedPart ? contactPart : part)
          : [...message.parts, contactPart],
      };
    }));
  };

  const reuseQuestion = (text: string) => {
    if (input) return;
    setInput(text.slice(0, MAX_SINGLE_MESSAGE_CHARS));
    setShowCommands(false);
    composer.current?.focus();
  };

  const interrupted = !isLoading && (stopped || error || requestError || latestMessage?.role === "user");

  return (
    <>
      <div className="chat-frame">
        {/* biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard focus lets users scroll the live conversation. */}
        <div tabIndex={0}
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className={`mx-auto min-h-0 w-full max-w-3xl flex-1 overflow-y-auto overscroll-contain px-4 pt-6 ${messages.length > 0 ? "pb-6" : "pb-0"}`}
          style={{ overflowAnchor: "none" }}
          aria-busy={isLoading}
          aria-live="polite"
          aria-relevant="additions text"
          aria-label="Conversation"
          role="log"
        >
          <div ref={contentRef} className="space-y-6">
            {messages.length === 0 && (
              <ChatWelcome
                welcomeMsg={welcomeMsg}
                suggestions={suggestions}
                context={context}
                experienceData={experienceData}
                onSuggestionClick={(text) => submitMessage(text, true)}
                onExperienceClick={() => setShowExperienceDialog(true)}
              />
            )}
            {messages.map((message, index) => (
              <ChatMessage
                key={message.id}
                message={message}
                copiedId={copiedId}
                isLastAssistant={index === messages.length - 1 && !interrupted}
                isStreaming={status === "streaming" && index === messages.length - 1}
                isLoading={isLoading}
                onCopy={copyMessage}
                onRegenerate={retryRequest}
                onReuse={message === lastQuestion && !input ? reuseQuestion : undefined}
                onContactConfirmed={handleContactConfirmed}
                onContactDraft={handleContactDraft}
                showContactForm={index === messages.length - 1 && lastCommand === "/contact"}
                onSuggestionClick={(text) => submitMessage(text, true)}
              />
            ))}
            {!isLoading && commandLinks.length > 0 && (
              <div className="flex flex-wrap gap-2 pl-11">
                {commandLinks.map((suggestion) => (
                  <Button
                    key={suggestion}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="bg-muted/50 dark:bg-muted/30 text-muted-foreground border-border rounded-md border px-2.5 py-1 text-xs transition-all duration-200 hover:border-brand/30 hover:bg-brand/10 hover:text-brand dark:hover:bg-brand/20"
                    onClick={() => submitMessage(suggestion, true)}
                  >
                    {suggestion}
                  </Button>
                ))}
              </div>
            )}
            {showLoadingIndicator && (
              <div className="flex justify-start gap-3" role="status" aria-label="Assistant is replying">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center"><Logo /></div>
                <div className="bg-muted/50 rounded-lg px-4 py-2">
                  <span className="text-muted-foreground text-sm">Thinking…</span>
                </div>
              </div>
            )}
          </div>
        </div>

        <div data-pet-obstacle className="relative mx-auto w-full max-w-3xl shrink-0 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
          {showJump && messages.length > 0 && (
            <Button type="button" variant="outline" size="icon" aria-label="Jump to latest"
              className="absolute -top-9 left-1/2 z-10 size-8 -translate-x-1/2 rounded-full bg-background shadow-sm"
              onClick={scrollToBottom}>
              <ArrowDown className="size-4" />
            </Button>
          )}
          {interrupted && (
            <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2 text-sm text-red-600 dark:text-red-400" role="alert">
              <span>{stopped ? "Reply stopped." : replyError(error)}</span>
              <Button type="button" variant="outline" size="sm" onClick={retryRequest}>
                Try again
              </Button>
            </div>
          )}
          {copyError && <p role="alert" className="mb-2 text-sm text-red-600 dark:text-red-400">Could not copy. Select the answer and copy it instead.</p>}
          {storageWarning && (
            <p role="status" className="mb-2 text-sm text-red-600 dark:text-red-400">
              This browser could not save your history. The current chat will remain until you leave this page.
            </p>
          )}
          <div className="relative">
            <ChatInput
              ref={composer}
              value={input}
              onChange={(value) => {
                setInput(value);
                setShowCommands(/^\/[^\s]*$/.test(value));
              }}
              onSubmit={submitMessage}
              placeholder={AI_CONFIG.interface.placeholders[1]}
              disabled={!conversationReady || !currentConversation}
              isLoading={isLoading}
              onStop={() => {
                realRequestPending.current = false;
                setStopped(true);
                void stop();
              }}
              commandsOpen={showCommands}
            />
            {showCommands && (
              <CommandPalette
                input={input}
                onSelect={(command) => {
                  setInput(`${command} `);
                  setShowCommands(false);
                  composer.current?.focus();
                }}
                onClose={() => setShowCommands(false)}
              />
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SlashCommandPills onSelect={(command) => {
              setInput(command);
              setShowCommands(true);
              composer.current?.focus();
            }} />
          </div>
          {storageWarning && <p className="sr-only">Chat history is not being saved in this browser.</p>}
        </div>
      </div>

      {experienceData && showExperienceDialog && (
        <ExperienceDialog
          experience={experienceData}
          open={showExperienceDialog}
          onOpenChange={setShowExperienceDialog}
        />
      )}
    </>
  );
}
