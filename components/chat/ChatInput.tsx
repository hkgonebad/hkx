"use client";

import { useRef, useLayoutEffect, type KeyboardEvent, type RefObject } from "react";
import { Square } from "lucide-react";
import { Send } from "@/components/ui/icons";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { MAX_SINGLE_MESSAGE_CHARS } from "@/lib/chat-security";

interface ChatInputProps {
  ref?: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  onSubmit: (message: string) => void;
  placeholder?: string;
  variant?: "large" | "normal";
  disabled?: boolean;
  className?: string;
  isLoading?: boolean;
  onStop?: () => void;
  commandsOpen?: boolean;
}

export default function ChatInput({
  ref,
  value,
  onChange,
  onSubmit,
  placeholder = "Type a message...",
  variant = "normal",
  disabled = false,
  className,
  isLoading = false,
  onStop,
  commandsOpen = false,
}: ChatInputProps) {
  const fallback = useRef<HTMLTextAreaElement>(null);
  const textareaRef = ref ?? fallback;
  useLayoutEffect(() => {
    const node = textareaRef.current;
    if (!node || globalThis.CSS?.supports?.("field-sizing", "content")) return;
    node.style.height = "auto";
    if (!value) {
      node.style.overflowY = "auto";
      return;
    }
    node.style.height = `${Math.min(node.scrollHeight, 200)}px`;
    node.style.overflowY = node.scrollHeight > 200 ? "auto" : "hidden";
  }, [textareaRef, value]);

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      e.nativeEvent.isComposing ||
      e.defaultPrevented ||
      (commandsOpen && e.key === "Enter" && !/\s/.test(value))
    ) {
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleSubmit = () => {
    if (value.trim() && !disabled && !isLoading) {
      onSubmit(value.trim());
      onChange("");
    }
  };

  const handleSendClick = () => {
    handleSubmit();
    textareaRef.current?.focus();
  };

  const isLarge = variant === "large";

  return (
    <div
      className={cn(
        "border-input relative flex items-end gap-2 rounded-2xl border",
        "bg-input-surface focus-within:border-brand",
        "shadow-sm transition-all duration-200 hover:shadow-md",
        isLarge ? "p-4" : "p-3",
        className
      )}
    >
      <Textarea
        ref={textareaRef}
        data-chat-input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        aria-label="Ask about my work"
        disabled={disabled}
        maxLength={MAX_SINGLE_MESSAGE_CHARS}
        rows={1}
        className={cn(
          "flex-1 resize-none border-0 !bg-transparent shadow-none",
          "focus-visible:ring-0 focus-visible:ring-offset-0",
          "min-h-0",
          isLarge
            ? "min-h-[56px] text-base"
            : "min-h-[40px] text-base md:text-sm",
          "max-h-[200px] p-0",
          "dark:!bg-transparent"
        )}
      />

      {isLoading && onStop ? (
        <Button
          onClick={onStop}
          size={isLarge ? "icon-lg" : "icon"}
          variant="outline"
          className="border-brand/50 text-brand hover:bg-brand/10"
          aria-label="Stop generating"
        >
          <Square className={isLarge ? "text-lg" : "h-4 w-4"} />
        </Button>
      ) : (
        <Button
          onClick={handleSendClick}
          disabled={!value.trim() || disabled}
          size={isLarge ? "icon-lg" : "icon"}
          className={cn(
            "bg-brand text-white hover:bg-brand-hover",
            "disabled:bg-muted disabled:text-muted-foreground"
          )}
          aria-label="Send message"
        >
          <Send className={isLarge ? "size-5" : "size-4"} />
        </Button>
      )}
    </div>
  );
}
