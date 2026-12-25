// app/blogs/page.tsx
import PageVisit from "@/components/easter-eggs/Visit";
import PageTransition from "@/components/animations/PageTransition";
import BlogList from "@/components/BlogList";
import BlogPagination from "@/components/BlogList/BlogPagination";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublishedPostsPage } from "@/lib/content-service";
import { getBlogPreviewDates } from "@/lib/blog-preview";
import { buildPageMetadata } from "@/lib/utils";
import { pageHref, readPage, PAGE_SIZE } from "@/lib/pagination";

export const revalidate = 60;

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }): Promise<Metadata> {
  const page = readPage((await searchParams).page);
  const dates = await getBlogPreviewDates();
  if (dates) return { title: "Blog preview", alternates: { canonical: null }, robots: { index: false, follow: false, googleBot: { index: false, follow: false } } };
  if (page === null) return { alternates: { canonical: null }, robots: { index: false, follow: true } };
  return buildPageMetadata("blog", pageHref("/blogs", page));
}

const Blogs = async ({ searchParams }: { searchParams: Promise<{ page?: string | string[] }> }) => {
  const pageNumber = readPage((await searchParams).page);
  if (pageNumber === null) notFound();
  const dates = await getBlogPreviewDates();
  const offset = (pageNumber - 1) * PAGE_SIZE;
  const page = await getPublishedPostsPage(PAGE_SIZE, offset, dates);
  if (pageNumber > 1 && offset >= page.totalCount) notFound();

  return (
    <PageTransition>
      <PageVisit section="/blogs" />
      <BlogList posts={page.posts} page={pageNumber} />
      <BlogPagination page={pageNumber} totalPages={Math.ceil(page.totalCount / PAGE_SIZE)} />
    </PageTransition>
  );
};

export default Blogs;
