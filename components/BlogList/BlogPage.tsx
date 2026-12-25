"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { scrollToTop } from "@/components/Scrolltop";
import type { Post } from "@/types/blog";
import BlogList from "./BlogList";
import BlogPagination from "./BlogPagination";

export default function BlogPage({ posts, page, totalPages }: { posts: Post[]; page: number; totalPages: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function goToPage(href: string) {
    scrollToTop();
    startTransition(() => router.push(href, { scroll: false }));
  }

  return (
    <>
      <span role="status" className="sr-only">
        {pending ? "Loading blog posts" : `Blog page ${page}`}
      </span>
      <BlogList posts={posts} page={page} loading={pending} />
      <BlogPagination page={page} totalPages={totalPages} onPageChange={goToPage} />
    </>
  );
}
