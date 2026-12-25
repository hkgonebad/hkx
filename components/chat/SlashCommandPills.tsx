"use client";

import { AI_CONFIG } from "@/lib/constants";

interface SlashCommandPillsProps {
  onSelect: (command: string) => void;
}

const featuredCommands = AI_CONFIG.commands.filter((cmd) =>
  AI_CONFIG.featuredCommands.includes(cmd.command)
);

export default function SlashCommandPills({
  onSelect,
}: SlashCommandPillsProps) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
      <span className="text-muted-foreground mr-1 text-[10px]">Try:</span>
      {featuredCommands.map((cmd) => (
        <button
          key={cmd.command}
          type="button"
          onClick={() => onSelect(cmd.command)}
          className="bg-muted/50 dark:bg-muted/30 text-muted-foreground border-border rounded-md border px-2 py-1 font-mono text-command transition-all duration-200 hover:border-brand/30 hover:bg-brand/10 hover:text-brand dark:hover:bg-brand/20"
          title={cmd.description}
          aria-label={`${cmd.command}: ${cmd.description}`}
        >
          {cmd.command}
        </button>
      ))}
    </div>
  );
}
