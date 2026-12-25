"use client";

import RevealOnScroll from "@/components/animations/RevealOnScroll";
import { PAGE_SIZE, pageHref } from "@/lib/pagination";
import ProjectCard from "./ProjectCard";
import type { IProject } from "@/types/project";
import { useInView } from "react-intersection-observer";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { animatedUnderline } from "@/lib/utils";

type ProjectsPage = {
  projects: IProject[];
  hasNextPage: boolean;
  endCursor: string | null;
};

function isProject(value: unknown): value is IProject {
  if (!value || typeof value !== "object") return false;
  const project = value as IProject;
  return (
    typeof project.id === "string" && project.id.length > 0 &&
    typeof project.title === "string" && project.title.length > 0 &&
    typeof project.slug === "string" && project.slug.length > 0 &&
    project.project?.show === true &&
    typeof project.project.github === "string" &&
    typeof project.project.live === "string" &&
    typeof project.project.staging === "string" &&
    Array.isArray(project.portfolioCategories?.edges) &&
    project.portfolioCategories.edges.every(
      (edge) =>
        typeof edge?.node?.id === "string" &&
        typeof edge.node.name === "string"
    )
  );
}

async function fetchMoreProjects(
  cursor: string | null,
  signal: AbortSignal
): Promise<ProjectsPage> {
  const res = await fetch("/api/projects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ after: cursor, first: PAGE_SIZE }),
    signal,
  });
  if (!res.ok) throw new Error("Failed to fetch projects");

  const value: unknown = await res.json();
  if (!value || typeof value !== "object") throw new Error("Invalid projects response");
  const page = value as ProjectsPage;
  const offset = cursor === null ? 0 : Number(cursor);
  if (
    !Array.isArray(page.projects) ||
    page.projects.length > PAGE_SIZE ||
    !page.projects.every(isProject) ||
    typeof page.hasNextPage !== "boolean" ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    (cursor !== null && !/^\d+$/.test(cursor)) ||
    (page.hasNextPage && page.projects.length !== PAGE_SIZE) ||
    (page.hasNextPage
      ? page.endCursor !== String(offset + PAGE_SIZE)
      : page.endCursor !== null)
  ) {
    throw new Error("Invalid projects response");
  }
  return page;
}

const Projects = ({
  count,
  showViewAll,
  portfolios = [],
  endCursor,
  hasMore = false,
  filterByShow = true,
  totalCount,
  page = 1,
}: {
  count: number;
  showViewAll: boolean;
  portfolios?: IProject[];
  endCursor?: string;
  hasMore?: boolean;
  filterByShow?: boolean;
  totalCount?: number;
  page?: number;
}) => {
  const Heading = showViewAll ? "h2" : "h1";
  const initialProjects = filterByShow
    ? portfolios.filter((project) => project.project.show)
    : portfolios;
  const [allProjects, setAllProjects] = useState<IProject[]>(
    showViewAll ? initialProjects.slice(0, count) : initialProjects
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMoreProjects, setHasMoreProjects] = useState(hasMore);
  const [currentCursor, setCurrentCursor] = useState<string | null>(
    endCursor ?? null
  );
  const requestActive = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const { ref, inView } = useInView({ threshold: 0, rootMargin: "200px" });

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      controller.current?.abort();
      controller.current = null;
      requestActive.current = false;
    };
  }, []);

  const loadMore = useCallback(async (retry = false) => {
    if (requestActive.current || !hasMoreProjects || showViewAll || (error && !retry)) return;
    requestActive.current = true;
    const request = new AbortController();
    controller.current = request;
    setLoading(true);
    setError(null);

    try {
      const page = await fetchMoreProjects(currentCursor, request.signal);
      if (
        !mounted.current ||
        request.signal.aborted ||
        controller.current !== request
      ) return;
      setAllProjects((previous) => {
        const ids = new Set(previous.map((project) => project.id));
        return [
          ...previous,
          ...page.projects.filter((project) => {
            if (ids.has(project.id)) return false;
            ids.add(project.id);
            return true;
          }),
        ];
      });
      setHasMoreProjects(page.hasNextPage);
      setCurrentCursor(page.endCursor);
    } catch {
      if (
        mounted.current &&
        !request.signal.aborted &&
        controller.current === request
      ) {
        setError("Failed to load more projects. Please try again.");
      }
    } finally {
      if (controller.current === request) {
        if (mounted.current) setLoading(false);
        requestActive.current = false;
        controller.current = null;
      }
    }
  }, [currentCursor, error, hasMoreProjects, showViewAll]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- The intersection observer requests the next page.
    if (inView && hasMoreProjects && !loading && !error) void loadMore();
  }, [inView, hasMoreProjects, loading, error, loadMore]);

  return (
    <section className="py-10">
      <div className="container max-w-(--breakpoint-md)">
        <Heading className="mb-4 flex items-center justify-between text-xl font-semibold text-section-title">
          <span>
            Projects
            {!showViewAll && totalCount && ` (${totalCount})`}
          </span>
          {showViewAll && totalCount && (
            <span className="text-sm font-normal">Total Projects: {totalCount}</span>
          )}
          {showViewAll && (
            <Link
              href="/projects"
              className={`${animatedUnderline} font-light`}
              aria-label="View all projects"
            >
              View all
            </Link>
          )}
        </Heading>

        <div className="projects mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2 md:gap-6">
          {allProjects.map((project, index) => (
            <RevealOnScroll
              key={project.id}
              direction={index % 2 === 0 ? "left" : "right"}
            >
              <ProjectCard project={project} heading={showViewAll ? "h3" : "h2"} />
            </RevealOnScroll>
          ))}
        </div>

        {allProjects.length === 0 && !loading && !error && (
          <p className="text-muted-foreground py-6 text-center">No projects to show right now.</p>
        )}

        {!showViewAll && hasMoreProjects && (
          <div ref={ref} className="flex flex-col items-center gap-3 py-4">
            {loading && <p role="status" className="text-sm text-muted-foreground">Loading projects…</p>}
            {error && (
              <div role="alert" className="text-center text-destructive">
                <p>{error}</p>
                <button
                  type="button"
                  onClick={() => void loadMore(true)}
                  className="mt-2 min-h-11 rounded-sm px-3 text-brand-text underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Retry
                </button>
              </div>
            )}
            {!error && (
              <a
                href={pageHref("/projects", Number(currentCursor) / PAGE_SIZE + 1)}
                aria-disabled={loading}
                rel="next"
                onClick={(event) => {
                  if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                    event.preventDefault();
                    void loadMore();
                  }
                }}
                className="inline-flex min-h-11 items-center rounded-sm border px-4 text-sm font-medium hover:bg-muted aria-disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {loading ? "Loading…" : "Load more projects"}
              </a>
            )}
          </div>
        )}
        {!showViewAll && page > 1 && <Link href={pageHref("/projects", page - 1)} rel="prev" className="underline">Previous projects</Link>}
      </div>
    </section>
  );
};

export default Projects;
