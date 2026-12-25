"use client";

import { useEasterEggs } from "@/contexts/EasterEggContext";
import { EASTER_EGG_CONFIG } from "@/lib/constants";
import { Sparkles } from "lucide-react";

export default function EasterEggProgress() {
  const { completedCount, allCompleted } = useEasterEggs();
  const size = 24;
  const strokeWidth = 2.5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - completedCount / EASTER_EGG_CONFIG.totalEggs);
  return (
    <span
      aria-hidden="true"
      className="text-brand-action relative inline-flex size-6 items-center justify-center"
    >
      <svg width={size} height={size} className="size-6" aria-hidden="true">
        <circle
          cx={12}
          cy={12}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="opacity-15"
        />
        <circle
          cx={12}
          cy={12}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="transition-all duration-500 motion-reduce:transition-none"
          style={{ transform: "rotate(-90deg)", transformOrigin: "50% 50%" }}
        />
      </svg>
      <Sparkles
        className={`absolute size-3 ${allCompleted ? "text-primary" : "text-muted-foreground"}`}
        strokeWidth={2}
      />
    </span>
  );
}
