"use client";

import { Globe, Server } from "lucide-react";
import { SiGithub } from "react-icons/si";
import Link from "next/link";
import { useState, useRef } from "react";
import type { IProject } from "@/types/project";

const ProjectCard = ({ project, heading: Heading }: { project: IProject; heading: "h2" | "h3" }) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [startX, setStartX] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    if (scrollRef.current) {
      setStartX(e.pageX - scrollRef.current.offsetLeft);
      setScrollLeft(scrollRef.current.scrollLeft);
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || !scrollRef.current) return;
    const x = e.pageX - scrollRef.current.offsetLeft;
    const walk = (x - startX) * 2; // speed
    scrollRef.current.scrollLeft = scrollLeft - walk;
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  return (
    <div className="project group relative rounded-lg bg-project-surface p-5 transition-all duration-300 hover:-translate-y-1 hover:shadow-md">
      <Link href={`/projects/${project.slug}`} className="block">
        <Heading className="line-clamp-1 pe-12 font-semibold">{project.title}</Heading>
      </Link>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard focus lets users scroll this category list. */}
      <section tabIndex={0}
        ref={scrollRef}
        aria-label={`${project.title} categories`}
        className="stack scrollbar-hide mt-2 flex cursor-grab gap-2 overflow-x-auto font-mono text-xs whitespace-nowrap text-gray-600 dark:text-gray-400 active:cursor-grabbing"
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            scrollRef.current?.scrollBy({
              left: event.key === "ArrowLeft" ? -120 : 120,
              behavior: "smooth",
            });
          }
        }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      >
        {project.portfolioCategories?.edges?.map((item) => {
          return <span key={item.node.id}>{item.node.name}</span>;
        })}
      </section>

      <div className="actions absolute top-5 right-5 flex gap-3">
        {project.project?.github && (
          <a
            href={project.project.github}
            target="_blank"
            rel="noopener noreferrer"
            className="opacity-60 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`View Project: ${project.title} repository`}
          >
            <SiGithub aria-hidden="true" className="transition-transform duration-300 group-hover:scale-110 group-hover:text-stone-950 dark:group-hover:text-white" />
          </a>
        )}

        {project.project?.live && (
          <a
            href={project.project.live}
            target="_blank"
            rel="noopener noreferrer"
            className="opacity-60 transition-opacity hover:text-blue-500 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:text-blue-400"
            aria-label={`Visit Project: ${project.title} live version`}
          >
            <Globe className="h-4 w-4 transition-transform duration-300 group-hover:scale-110 group-hover:text-blue-500 dark:group-hover:text-blue-400" />
          </a>
        )}

        {project.project?.staging && (
          <a
            href={project.project.staging}
            target="_blank"
            rel="noopener noreferrer"
            className="opacity-60 transition-opacity hover:text-red-500 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:text-red-400"
            aria-label={`Visit Project: ${project.title} staging version`}
          >
            <Server className="h-4 w-4 transition-transform duration-300 group-hover:scale-110 group-hover:text-red-500 dark:group-hover:text-red-400" />
          </a>
        )}
      </div>
    </div>
  );
};

export default ProjectCard;
