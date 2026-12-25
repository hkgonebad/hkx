"use client";

import { Briefcase } from "lucide-react";
import { Button } from "@/components/ui/button";
import { trackExperienceClick } from "@/lib/analytics";
import { usesSiteMedia } from "@/lib/media-result";
import type { Experience } from "@/types/experience";
import { useEffect, useState } from "react";

interface ChatWelcomeProps {
  welcomeMsg: { greeting: string; description: string };
  suggestions: string[];
  context?: string;
  experienceData?: Experience | null;
  onSuggestionClick: (suggestion: string) => void;
  onExperienceClick: () => void;
}

export default function ChatWelcome({
  welcomeMsg,
  suggestions,
  context,
  experienceData,
  onSuggestionClick,
  onExperienceClick,
}: ChatWelcomeProps) {
  const [resumeUrl, setResumeUrl] = useState<string | null>(null);
  useEffect(() => {
    if (context !== "resume") return;
    let active = true;
    fetch("/api/resume").then((response) => response.ok ? response.json() : null).then((data) => {
      if (!active || typeof data?.url !== "string") return;
      const local = usesSiteMedia() && /^\/api\/local-media\/resume\/resume-[a-f0-9-]+\.pdf$/i.test(data.url);
      if (local || data.url.startsWith("https://")) setResumeUrl(data.url);
    }).catch(() => {});
    return () => { active = false; };
  }, [context]);
  return (
    <div className="pt-12 text-center">
      {/* Experience Context Badge (if applicable) */}
      {context && experienceData && (
        <button
          type="button"
          className="mx-auto mb-6 flex w-fit min-h-11 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => {
            onExperienceClick();
            trackExperienceClick(experienceData.slug, experienceData.company);
          }}
        >
          <div className="bg-muted/50 border-border inline-flex items-center gap-2 rounded-full border px-4 py-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand/10">
              <Briefcase className="h-4 w-4 text-brand" />
            </div>
            <div className="text-left">
              <p className="text-sm font-medium">{experienceData.role}</p>
              <p className="text-muted-foreground text-xs">
                {experienceData.company}
              </p>
            </div>
          </div>
        </button>
      )}

      {/* Dynamic Welcome Message */}
      <h2 data-pet-obstacle className="mb-2 text-xl font-semibold">
        {welcomeMsg.greeting}
      </h2>
      <p
        data-pet-obstacle
        className="text-muted-foreground mx-auto mb-6 max-w-md text-sm"
      >
        {context === "resume" && resumeUrl ? <>{welcomeMsg.description} <a className="underline" href={resumeUrl} target="_blank" rel="noreferrer">Open my resume</a>.</> : welcomeMsg.description}
      </p>

      {/* Suggested Prompts */}
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {suggestions.map((suggestion) => (
          <Button
            key={suggestion}
            variant="outline"
            size="sm"
            onClick={() => onSuggestionClick(suggestion)}
            className="h-auto max-w-full whitespace-normal rounded-md px-3 py-1.5 font-mono text-xs transition-all hover:border-brand/30 hover:bg-brand/5 hover:text-brand"
          >
            {suggestion}
          </Button>
        ))}
      </div>
    </div>
  );
}
