"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  Command,
  CommandGroup,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { AI_CONFIG } from "@/lib/constants";

export interface SlashCommand {
  command: string;
  description: string;
  icon: string;
  category?: "explore" | "connect" | "utility";
  aliases?: string[];
}

const CATEGORY_LABELS: Record<string, string> = {
  explore: "Explore",
  connect: "Connect",
  utility: "Utility",
};

interface CommandPaletteProps {
  input: string;
  onSelect: (command: string) => void;
  onClose: () => void;
}

// Single source of truth: import commands from constants
const COMMANDS: SlashCommand[] = AI_CONFIG.commands;

export default function CommandPalette({
  input,
  onSelect,
  onClose,
}: CommandPaletteProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const reduceMotion = useReducedMotion();

  // Filter commands based on input
  const searchTerm = input.toLowerCase().slice(1); // Remove '/'
  const filteredCommands = COMMANDS.filter((cmd) => {
    return (
      cmd.command.toLowerCase().includes(searchTerm) ||
      cmd.aliases?.some((alias) => alias.toLowerCase().includes(searchTerm))
    );
  });

  // Handle keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!filteredCommands.length || e.isComposing || e.defaultPrevented || e.shiftKey) return;
      if (!(e.target instanceof HTMLElement) || !e.target.matches("[data-chat-input]")) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) =>
          prev < filteredCommands.length - 1 ? prev + 1 : prev
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : prev));
      } else if (e.key === "Enter" && filteredCommands[selectedIndex]) {
        e.preventDefault();
        onSelect(filteredCommands[selectedIndex].command);
      } else if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [filteredCommands, selectedIndex, onSelect, onClose]);

  // Reset selected index when input changes (React "previous value" pattern)
  const [prevInput, setPrevInput] = useState(input);
  if (input !== prevInput) {
    setPrevInput(input);
    setSelectedIndex(0);
  }

  if (filteredCommands.length === 0) {
    return null;
  }

  return (
    <AnimatePresence>
      <motion.div
        initial={reduceMotion ? false : { opacity: 0, y: 10, scale: 0.95 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 10, scale: 0.95 }}
        transition={{ duration: reduceMotion ? 0 : 0.15 }}
        className="absolute right-0 bottom-full left-0 z-50 mx-auto mb-2 max-w-2xl"
      >
        <Command className="bg-background rounded-lg border shadow-lg">
          <CommandList className="max-h-[300px]">
            {searchTerm ? (
              <CommandGroup>
                {filteredCommands.map((cmd, index) => (
                  <CommandItem
                    key={cmd.command}
                    value={cmd.command}
                    onSelect={() => onSelect(cmd.command)}
                    onMouseEnter={() => setSelectedIndex(index)}
                    className={cn(
                      "cursor-pointer gap-2 px-2 py-1.5",
                      index === selectedIndex &&
                      "bg-brand-tint data-[selected=true]:bg-brand-tint dark:bg-brand/20 dark:data-[selected=true]:bg-brand/20"
                  )}
                >
                  <span className="text-sm">{cmd.icon}</span>
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <span
                      className={cn(
                        "font-mono text-xs font-medium",
                        index === selectedIndex
                          ? "text-brand-text"
                          : "text-foreground"
                      )}
                    >
                      {cmd.command}
                    </span>
                    <span className="text-muted-foreground text-xs">
                      {cmd.description}
                    </span>
                  </div>
                  {index === selectedIndex && (
                    <kbd className="ml-auto rounded bg-brand-tint px-1 py-0.5 font-mono text-[10px] text-brand-text">
                      ↵
                    </kbd>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
            ) : (
              (() => {
                // Group by category with stable flat index
                const groups: Record<string, { cmd: SlashCommand; flatIdx: number }[]> = {};
                filteredCommands.forEach((cmd, idx) => {
                  const cat = cmd.category || "utility";
                  if (!groups[cat]) groups[cat] = [];
                  groups[cat].push({ cmd, flatIdx: idx });
                });
                return Object.entries(groups).map(([cat, items]) => (
                  <CommandGroup key={cat} heading={CATEGORY_LABELS[cat] || cat}>
                    {items.map(({ cmd, flatIdx }) => (
                      <CommandItem
                        key={cmd.command}
                        value={cmd.command}
                        onSelect={() => onSelect(cmd.command)}
                        onMouseEnter={() => setSelectedIndex(flatIdx)}
                        className={cn(
                          "cursor-pointer gap-2 px-2 py-1.5",
                          flatIdx === selectedIndex &&
                            "bg-brand-tint data-[selected=true]:bg-brand-tint dark:bg-brand/20 dark:data-[selected=true]:bg-brand/20"
                        )}
                      >
                        <span className="text-sm">{cmd.icon}</span>
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <span
                            className={cn(
                              "font-mono text-xs font-medium",
                              flatIdx === selectedIndex
                                ? "text-brand-text"
                                : "text-foreground"
                            )}
                          >
                            {cmd.command}
                          </span>
                          <span className="text-muted-foreground text-xs">
                            {cmd.description}
                          </span>
                        </div>
                        {flatIdx === selectedIndex && (
                          <kbd className="ml-auto rounded bg-brand-tint px-1 py-0.5 font-mono text-[10px] text-brand-text">
                            ↵
                          </kbd>
                        )}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                ));
              })()
            )}
          </CommandList>

          <div className="bg-muted/30 flex items-center justify-between border-t px-2 py-1.5">
            <div className="text-muted-foreground flex items-center gap-3 text-[10px]">
              <span className="flex items-center gap-1">
                <kbd className="bg-background rounded border px-1 py-0.5 text-[10px]">
                  ↑↓
                </kbd>
                <span>to navigate</span>
              </span>
              <span className="flex items-center gap-1">
                <kbd className="bg-background rounded border px-1 py-0.5 text-[10px]">
                  ↵
                </kbd>
                <span>to select</span>
              </span>
              <span className="flex items-center gap-1">
                <kbd className="bg-background rounded border px-1 py-0.5 text-[10px]">
                  esc
                </kbd>
                <span>to close</span>
              </span>
            </div>
          </div>
        </Command>
      </motion.div>
    </AnimatePresence>
  );
}
