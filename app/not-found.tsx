"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { saveChatHandoff } from "@/lib/chat-handoff";
import { PERSONAL_INFO } from "@/lib/constants";

export default function NotFound() {
  const pathname = usePathname();
  return <MissingPage key={pathname} pathname={pathname} />;
}

function MissingPage({ pathname }: { pathname: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [userInput, setUserInput] = useState("");
  const [lines, setLines] = useState<{ id: string; text: string }[]>([]);
  const [promptReady, setPromptReady] = useState(false);

  // Typewriter-style line reveal
  useEffect(() => {
    const output = [
      `> GET ${pathname}`,
      "HTTP/1.1 404 Not Found",
      "",
      `Error: No route matches "${pathname}"`,
      "",
      "Looks like this page doesn't exist.",
      "Type a question below to ask the AI about it — or just hit Enter.",
    ].map((text, index) => ({ id: `${pathname}-${index}`, text }));

    let i = 0;
    let focusTimeout: ReturnType<typeof setTimeout> | null = null;
    const interval = setInterval(() => {
      if (i < output.length) {
        const line = output[i];
        setLines((prev) => [...prev, line]);
        i++;
      } else {
        clearInterval(interval);
        setPromptReady(true);
        focusTimeout = setTimeout(() => inputRef.current?.focus(), 50);
      }
    }, 120);

    return () => {
      clearInterval(interval);
      if (focusTimeout) clearTimeout(focusTimeout);
    };
  }, [pathname]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    saveChatHandoff(userInput.trim() || `I was looking for ${pathname} but it doesn't exist. Can you help?`, true);
    router.push("/chat");
  };

  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4 py-16">
      <div className="w-full max-w-xl rounded-lg border border-gray-200 bg-gray-950 shadow-2xl dark:border-gray-800">
        {/* Title bar */}
        <div className="flex items-center gap-2 border-b border-gray-800 px-4 py-2.5">
          <span className="h-3 w-3 rounded-full bg-brand" />
          <span className="h-3 w-3 rounded-full bg-yellow-500" />
          <span className="h-3 w-3 rounded-full bg-green-500" />
          <span className="ml-3 font-mono text-xs text-gray-500 select-none">
            404 — {PERSONAL_INFO.domain}
          </span>
        </div>

        {/* Terminal body */}
        <div className="space-y-0 p-5 font-mono text-sm leading-relaxed">
          {lines.map((line) => (
            <p
              key={line.id}
              className={
                line.text.startsWith(">")
                  ? "text-brand-text"
                  : line.text.startsWith("HTTP")
                    ? "text-yellow-400"
                    : line.text.startsWith("Error")
                      ? "text-red-400"
                      : "text-gray-400"
              }
            >
              {line.text || "\u00A0"}
            </p>
          ))}

          {/* Interactive prompt */}
          {promptReady && (
            <form onSubmit={handleSubmit} className="mt-3 flex items-center">
              <span className="text-green-400 select-none">visitor@{PERSONAL_INFO.initials.toLowerCase()} ~$ </span>
              <input
                ref={inputRef}
                type="text"
                value={userInput}
                onChange={(e) => setUserInput(e.target.value)}
                placeholder="ask me anything..."
                className="flex-1 border-none bg-transparent text-gray-100 outline-none placeholder:text-gray-600"
                aria-label="Ask the AI"
              />
              <span className="ml-1 inline-block h-4 w-2 animate-pulse bg-gray-400" />
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
