"use client";

import { Fragment, useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import RevealOnScroll from "@/components/animations/RevealOnScroll";
import ProfilePic from "./ProfilePic";
import ChatInput from "../chat/ChatInput";
import { PERSONAL_INFO, AI_CONFIG } from "@/lib/constants";
import { trackPageView } from "@/lib/analytics";
import SlashCommandPills from "@/components/chat/SlashCommandPills";
import { saveChatHandoff } from "@/lib/chat-handoff";

const CommandPalette = dynamic(() => import("../chat/CommandPalette"), {
  ssr: false,
});

const IntroWithChat = () => {
  const router = useRouter();
  const [input, setInput] = useState("");
  const [showCommands, setShowCommands] = useState(false);
  const name = useRef<HTMLHeadingElement>(null);
  function wave(direction: number) {
    if (!name.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const letters = [...name.current.querySelectorAll("span > span")];
    if (direction < 0) letters.reverse();
    letters.forEach((letter, index) => {
      if (!letter.animate) return;
      for (const animation of letter.getAnimations?.() ?? []) animation.cancel();
      letter.animate(
        [{ transform: "translateY(0)" }, { transform: "translateY(-.14em)" }, { transform: "translateY(0)" }],
        { delay: index * 21, duration: 260, easing: "ease-in-out" }
      );
    });
  }

  // Track homepage view
  useEffect(() => {
    trackPageView("/");
  }, []);

  const handleSubmit = (message: string) => {
    saveChatHandoff(message);
    router.push("/chat");
  };

  const handleInputChange = (value: string) => {
    setInput(value);
    // Show command palette when user types "/"
    setShowCommands(value.startsWith("/"));
  };

  const handleCommandSelect = (command: string) => {
    setInput(command + " ");
    setShowCommands(false);
  };

  return (
    <section className="py-10">
      <div className="container max-w-(--breakpoint-md)">
        <div className="about text-center md:pt-20">
          <div className="mb-10 flex justify-center">
            <ProfilePic onTurn={wave} />
          </div>

          <div
            className="space-y-4"
            style={{
              contentVisibility: "visible",
              containIntrinsicSize: "0 200px",
              contain: "layout style paint",
            }}
          >
            <h1
              ref={name}
              aria-label={PERSONAL_INFO.name}
              className="mb-0 text-4xl font-semibold"
              style={{
                textRendering: "optimizeLegibility",
              }}
            >
              {PERSONAL_INFO.name.split(" ").map((word, i) => (
                <Fragment key={word}>
                  {i > 0 && " "}
                  <span aria-hidden="true" className="whitespace-nowrap">
                    {[...word].map((letter, index) => (
                      <span key={word.slice(0, index + 1)} className="inline-block">
                        {letter}
                      </span>
                    ))}
                  </span>
                </Fragment>
              ))}
            </h1>
            <span className="font-mono text-sm text-slate-500 dark:text-slate-400">{PERSONAL_INFO.tagline}</span>
            <p className="mt-4 mb-0">{PERSONAL_INFO.shortBio}</p>

            <p className="mb-3 text-sm">{PERSONAL_INFO.longBio}</p>
          </div>

          {/* NEW: Chat Input Box */}
          <RevealOnScroll>
            <div data-pet-obstacle className="mx-auto mt-8 max-w-2xl">
              <div className="relative">
                <ChatInput
                  value={input}
                  onChange={handleInputChange}
                  onSubmit={handleSubmit}
                  placeholder={AI_CONFIG.interface.placeholders[0]}
                  variant="large"
                />

                {/* Command Palette */}
                {showCommands && (
                  <CommandPalette
                    input={input}
                    onSelect={handleCommandSelect}
                    onClose={() => setShowCommands(false)}
                  />
                )}
              </div>

              {/* Suggested Commands */}
              <SlashCommandPills onSelect={handleInputChange} />
            </div>
          </RevealOnScroll>
        </div>
      </div>
    </section>
  );
};

export default IntroWithChat;
