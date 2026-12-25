"use client";

import { cn } from "@/lib/utils";
import { getToolName, isToolUIPart, type UIMessage } from "ai";
import Logo from "@/components/Logo";
import { memo } from "react";
import { Streamdown, type Components } from "streamdown";
import { replyMetadata } from "@/lib/storage/conversation-storage";
import { answerText } from "@/lib/chat-messages";
import { Copy, Check, Pencil, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { isContactDraft } from "@/lib/contact-draft";
import { ContactDraftCard, ContactForm, type ContactDraft } from "./Contact";

interface ChatMessageProps {
  message: UIMessage;
  copiedId: string | null;
  isLastAssistant: boolean;
  isLoading: boolean;
  onCopy: (text: string, messageId: string) => void;
  onRegenerate: () => void;
  onReuse?: (text: string) => void;
  onContactConfirmed?: (
    draft: ContactDraft,
    result: { saved: boolean; notificationStatus?: string }
  ) => void;
  onContactDraft?: (messageId: string, draft: ContactDraft) => void;
  showContactForm?: boolean;
  isStreaming?: boolean;
  onSuggestionClick?: (suggestion: string) => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

const markdownComponents: Components = {
  h1: "h2", h2: "h3", h3: "h4", h4: "h5", h5: "h6", h6: "p",
  strong: "strong",
  img: () => null,
  a: ({ href, children }) => {
    if (!href || /[\\\s]/.test(href)) return <span>{children}</span>;
    if (/^(?:\/(?!\/)|#|mailto:)/i.test(href)) return <a href={href}>{children}</a>;
    if (!/^https?:\/\/[^/]/i.test(href)) return <span>{children}</span>;
    return <a href={href} rel="noopener noreferrer" target="_blank">{children}</a>;
  },
};

const Markdown = memo(function Markdown({ text, streaming }: { text: string; streaming: boolean }) {
  return (
    <Streamdown
      mode={streaming ? "streaming" : "static"}
      isAnimating={streaming}
      parseIncompleteMarkdown={streaming}
      lineNumbers={false}
      skipHtml
      components={markdownComponents}
      controls={{ code: { copy: true, download: false }, table: false }}
      className="prose prose-sm max-w-none dark:prose-invert prose-headings:font-semibold [&_a]:break-all"
    >
      {text}
    </Streamdown>
  );
});

export default function ChatMessage({
  message,
  copiedId,
  isLastAssistant,
  isLoading,
  onCopy,
  onRegenerate,
  onReuse,
  onContactConfirmed,
  onContactDraft,
  showContactForm = false,
  isStreaming = false,
  onSuggestionClick,
}: ChatMessageProps) {
  const parts = Array.isArray(message.parts) ? message.parts : [];
  const fullContent = parts
    .filter((part) => part.type === "text")
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("");

  const messageContent = message.role === "assistant" ? answerText(fullContent) : fullContent;
  const metadata = replyMetadata(message.metadata);
  const suggestions = metadata?.suggestions ?? [];

  const contactParts = parts.filter(
    (part) => isToolUIPart(part) && getToolName(part) === "submitContactForm"
  );
  const hasContactDraft = contactParts.some(
    (part) => isToolUIPart(part) && "output" in part && isContactDraft(part.output)
  );
  const hasContactError = contactParts.some(
    (part) => isToolUIPart(part) && part.state === "output-error"
  );

  // Skip rendering empty assistant messages (they'll show as loading indicator)
  if (
    message.role === "assistant" &&
    !messageContent.trim() &&
    contactParts.length === 0
  ) {
    return null;
  }

  return (
    <div
      className={cn(
        "group/msg flex gap-3",
        message.role === "user" ? "justify-end" : "justify-start"
      )}
    >
      {message.role === "assistant" && (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center">
          <Logo />
        </div>
      )}

      <div className="max-w-[80%] min-w-0 [overflow-wrap:anywhere]">
        <div
          className={cn(
            "rounded-lg px-4 py-2",
            message.role === "user"
              ? "bg-red-700 py-1"
              : "bg-muted/50 text-foreground"
          )}
        >
          {/* Tool invocation results */}
          {contactParts.map((part) => {
            if (!isToolUIPart(part) || getToolName(part) !== "submitContactForm") {
              return null;
            }
            const output: Record<string, unknown> | null =
              "output" in part && isRecord(part.output) ? part.output : null;
            if (part.state === "output-available" && isContactDraft(output)) {
              return (
                <ContactDraftCard
                  key={output.draftId}
                  draft={{
                    kind: "contact-draft",
                    draftId: output.draftId,
                    name: output.name,
                    email: output.email,
                    message: output.message,
                    expiresAt: output.expiresAt,
                    confirmed: output.confirmed === true,
                    notificationStatus:
                      typeof output.notificationStatus === "string"
                        ? output.notificationStatus
                        : undefined,
                  }}
                  onConfirmed={onContactConfirmed}
                />
              );
            }
            if (part.state === "input-available" || part.state === "input-streaming") {
              return (
                <p key={part.toolCallId} role="status">
                  Preparing a contact draft…
                </p>
              );
            }
            if (part.state === "output-error") {
              return (
                <p key={part.toolCallId} role="status">
                  I could not prepare a contact draft. You can prepare one here instead.
                </p>
              );
            }
            return null;
          })}

          {(hasContactError || showContactForm) && !isLoading && !hasContactDraft && (
            <ContactForm onDraft={(draft) => onContactDraft?.(message.id, draft)} />
          )}

          {messageContent && (
            message.role === "user" ? (
              <div className="whitespace-pre-wrap break-words text-sm text-gray-100 dark:text-white">{messageContent}</div>
            ) : (
              <div className="min-w-0 max-w-full overflow-x-auto">
                <Markdown text={messageContent} streaming={isStreaming} />
              </div>
            )
          )}
        </div>

        {message.role === "user" && onReuse && (
          <div className="mt-1 flex justify-end opacity-100 transition-opacity md:opacity-0 md:group-hover/msg:opacity-100 md:group-focus-within/msg:opacity-100">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button type="button" size="icon" variant="ghost" className="size-7"
                  aria-label="Reuse question" onClick={() => onReuse(messageContent)}>
                  <Pencil className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Use as a new draft</TooltipContent>
            </Tooltip>
          </div>
        )}

        {message.role === "assistant" && messageContent.trim() && !isStreaming && (
          <div className="mt-1 flex gap-1 pl-1 opacity-100 transition-opacity md:opacity-0 md:group-hover/msg:opacity-100 md:group-focus-within/msg:opacity-100">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => onCopy(messageContent, message.id)}
                  aria-label={
                    copiedId === message.id ? "Answer copied" : "Copy answer"
                  }
                >
                  {copiedId === message.id ? (
                    <Check className="h-3.5 w-3.5 text-green-500" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                {copiedId === message.id ? "Copied!" : "Copy"}
              </TooltipContent>
            </Tooltip>

            {isLastAssistant && !isLoading && !metadata?.command && !contactParts.length && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={onRegenerate}
                    aria-label="Try again"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Regenerate</TooltipContent>
              </Tooltip>
            )}
          </div>
        )}

        {/* Only show questions supplied separately by the server. */}
        {isLastAssistant &&
          !isLoading && !isStreaming &&
          suggestions.length > 0 &&
          onSuggestionClick && (
            <div className="mt-2 flex flex-wrap gap-2">
              {suggestions.map((suggestion) => (
                <Button
                  key={suggestion}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onSuggestionClick(suggestion)}
                  className="h-auto min-h-0 max-w-full whitespace-normal rounded-md border-border bg-muted/50 px-2.5 py-1 text-xs font-normal text-muted-foreground transition-all duration-200 hover:border-brand/30 hover:bg-brand/10 hover:text-brand dark:bg-muted/30 dark:hover:bg-brand/20"
                >
                  {suggestion}
                </Button>
              ))}
            </div>
          )}
      </div>
    </div>
  );
}
