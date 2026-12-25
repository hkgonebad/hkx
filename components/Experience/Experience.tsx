"use client";

import { useId, useState } from "react";
import Image from "next/image";
import RevealOnScroll from "@/components/animations/RevealOnScroll";
import type { Experience as IExp } from "@/types/experience";
import { formatDate, animatedUnderline } from "@/lib/utils";
import { sanitizeHtml } from "@/lib/html";

const CollapsibleContent = ({
  content,
  threshold = 300,
}: {
  content: string;
  threshold?: number;
}) => {
  const [expanded, setExpanded] = useState(false);
  const contentId = useId();

  const shouldCollapse = !expanded && content.length > threshold;

  return (
    <div className="text-opacity-80 mt-3 mb-4 text-sm text-gray-400">
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: Stored experience HTML is sanitized with DOMPurify before rendering. */}
      <div id={contentId} dangerouslySetInnerHTML={{ __html: sanitizeHtml(content) }} className={`exp-content text-slate-500 dark:text-gray-400 ${shouldCollapse ? "line-clamp-3" : ""}`} />
      {content.length > threshold && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={contentId}
          onClick={() => setExpanded((value) => !value)}
          className={`${animatedUnderline} cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
        >
          {expanded ? "Show Less" : "Read More"}
        </button>
      )}
    </div>
  );
};

const Experience = ({ experiences }: { experiences: IExp[] }) => {
  return (
    <section className="py-10">
      <div className="container max-w-(--breakpoint-md)">
        <h2 className="mb-4 text-xl font-semibold text-red-800 dark:text-yellow-500">
          Work Experience
        </h2>

        <div className="relative">
          {experiences.map((exp, index) => {
            return (
              <RevealOnScroll key={exp.slug} delay={index * 0.1} direction="up">
                <div className="mb-3 flex flex-col pb-2 lg:flex-row-reverse">
                  <div className="year w-50 min-w-[150px] text-sm font-normal text-red-600 lg:text-right dark:text-red-300">
                    {formatDate(exp.startDate, "short")} -{" "}
                    {formatDate(exp.endDate, "short")}
                  </div>
                  <div className="details flex-1">
                    <h3 className="text-md flex items-center gap-2">
                      {exp.logo && (
                        <Image
                          src={exp.logo}
                          alt={exp.company}
                          width={20}
                          height={20}
                          className="h-5 w-5 rounded object-contain"
                        />
                      )}
                      <span>
                        <span className="font-semibold">{exp.role}</span> at{" "}
                        <span className="font-medium text-slate-600 dark:text-slate-300">
                          {exp.company}
                        </span>
                      </span>
                    </h3>
                    <span className="font-mono text-slate-500 dark:text-slate-400">
                      {exp.location}
                    </span>

                    <CollapsibleContent content={exp.content} />
                  </div>
                </div>
              </RevealOnScroll>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default Experience;
