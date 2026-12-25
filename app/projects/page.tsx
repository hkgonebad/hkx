import Projects from "@/components/Projects";
import PageVisit from "@/components/easter-eggs/Visit";
import PageTransition from "@/components/animations/PageTransition";
import { getProjectsPage, getPublicProjectCount } from "@/lib/content-service";
import { buildPageMetadata } from "@/lib/utils";
import { PERSONAL_INFO } from "@/lib/constants";
import { notFound } from "next/navigation";
import { pageHref, readPage, PAGE_SIZE } from "@/lib/pagination";
import type { Metadata } from "next";

export const revalidate = 60;

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }): Promise<Metadata> {
  const page = readPage((await searchParams).page);
  return page === null ? { alternates: { canonical: null }, robots: { index: false, follow: true } } : buildPageMetadata("projects", pageHref("/projects", page));
}

const ProjectsPage = async ({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) => {
  const pageNumber = readPage((await searchParams).page);
  if (pageNumber === null) notFound();
  const offset = (pageNumber - 1) * PAGE_SIZE;
  const [page, totalCount] = await Promise.all([
    getProjectsPage(PAGE_SIZE, offset),
    getPublicProjectCount(),
  ]);
  if (pageNumber > 1 && offset >= totalCount) notFound();

  return (
    <PageTransition>
      <PageVisit section="/projects" />
      <Projects
        key={pageNumber}
        count={PAGE_SIZE}
        showViewAll={false}
        portfolios={page.projects}
        endCursor={page.endCursor ?? undefined}
        hasMore={page.hasNextPage}
        filterByShow={false}
        totalCount={totalCount}
        page={pageNumber}
      />
      <div className="container max-w-(--breakpoint-md) space-y-3 pb-10">
        <p className="text-muted-foreground rounded-lg border border-dashed px-4 py-3 text-sm">
          <span className="text-foreground font-medium">Note:</span> Some
          project links may no longer be active. Ownership changed, domains
          expired, or the project just quietly died. If you can&apos;t find a
          working link,{" "}
          <a
            href={`mailto:${PERSONAL_INFO.email}`}
            className="hover:text-foreground underline underline-offset-2 transition-colors"
          >
            shoot me a message
          </a>{" "}
          and I&apos;ll point you to the right place.
        </p>
        <p className="text-muted-foreground px-1 text-sm">
          psst, this isn&apos;t everything.{" "}
          <a
            href="/chat?ref=projects"
            className="text-foreground underline-offset-2 transition-colors hover:underline dark:underline"
          >
            Come talk to me
          </a>
          , there&apos;s a few things I built that never made it here.
        </p>
      </div>
    </PageTransition>
  );
};

export default ProjectsPage;
