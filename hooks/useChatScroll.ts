import { useCallback, useLayoutEffect, useRef, useState } from "react";

export function useChatScroll(hasMessages: boolean, submitted: boolean) {
  const contentRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const reading = useRef(false);
  const [showJump, setShowJump] = useState(false);

  const scrollToBottom = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    reading.current = false;
    el.scrollTop = el.scrollHeight;
    setShowJump(false);
  }, []);

  useLayoutEffect(() => {
    const content = contentRef.current;
    const container = scrollContainerRef.current;
    if (!content || !container || !hasMessages) return;
    scrollToBottom();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (!reading.current) container.scrollTop = container.scrollHeight;
      else if (container.scrollHeight <= container.clientHeight) scrollToBottom();
    });
    observer.observe(content);
    observer.observe(container);
    return () => observer.disconnect();
  }, [hasMessages, scrollToBottom]);

  useLayoutEffect(() => {
    if (submitted) scrollToBottom();
  }, [submitted, scrollToBottom]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    reading.current = el.scrollHeight - el.scrollTop - el.clientHeight > 32;
    setShowJump(reading.current);
  };

  return { contentRef, scrollContainerRef, handleScroll, showJump, scrollToBottom };
}
