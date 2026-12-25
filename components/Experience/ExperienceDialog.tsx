"use client";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import Image from "next/image";
import { Briefcase, MapPin } from "lucide-react";
import { Calendar } from "@/components/ui/icons";
import ReactMarkdown from "react-markdown";
import parse from "html-react-parser";
import type { Experience } from "@/types/experience";
import { formatDate } from "@/lib/utils";
import { sanitizeHtml } from "@/lib/html";

interface ExperienceDialogProps {
  experience: Experience | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function ExperienceDialog({
  experience,
  open,
  onOpenChange,
}: ExperienceDialogProps) {
  if (!experience) return null;

  const duration = () => {
    const start = new Date(experience.startDate);
    const end = experience.endDate ? new Date(experience.endDate) : new Date();
    const months = Math.floor(
      (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24 * 30)
    );
    const years = Math.floor(months / 12);
    const remainingMonths = months % 12;

    if (years > 0 && remainingMonths > 0) {
      return `${years} yr${years > 1 ? "s" : ""} ${remainingMonths} mo${remainingMonths > 1 ? "s" : ""}`;
    } else if (years > 0) {
      return `${years} yr${years > 1 ? "s" : ""}`;
    } else {
      return `${remainingMonths} mo${remainingMonths > 1 ? "s" : ""}`;
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle className="flex items-start gap-3">
            <div className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand/10">
              {experience.logo ? (
                <Image
                  src={experience.logo}
                  alt={experience.company}
                  width={24}
                  height={24}
                  className="h-6 w-6 rounded object-contain"
                />
              ) : (
                <Briefcase className="h-5 w-5 text-brand" />
              )}
            </div>
            <div className="flex-1">
              <h3 className="text-lg font-semibold">{experience.role}</h3>
              <p className="text-muted-foreground text-sm font-normal">
                {experience.company}
              </p>
            </div>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Meta Information */}
          <div className="text-muted-foreground flex flex-wrap gap-3 text-xs">
            {experience.location && (
              <div className="flex items-center gap-1">
                <MapPin className="h-3 w-3" />
                <span>{experience.location}</span>
              </div>
            )}
            <div className="flex items-center gap-1">
              <Calendar className="h-3 w-3" />
              <span>
                {formatDate(experience.startDate, "short") || "Present"} -{" "}
                {experience.endDate
                  ? formatDate(experience.endDate, "short")
                  : "Present"}
              </span>
              <span className="text-muted-foreground/60">• {duration()}</span>
            </div>
          </div>

          {/* Content */}
          <div className="prose prose-sm dark:prose-invert max-w-none">
            {experience.content.trim().startsWith("<") ? (
              // HTML content — sanitized against XSS
              <>{parse(sanitizeHtml(experience.content))}</>
            ) : (
              // Markdown content
              <ReactMarkdown>{experience.content}</ReactMarkdown>
            )}
          </div>

          {/* Skills */}
          {experience.skills && experience.skills.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {experience.skills.map((skill) => (
                <span
                  key={skill}
                  className="bg-muted rounded-full px-2 py-0.5 text-[11px]"
                >
                  {skill}
                </span>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
