// components/BlogList/BlogList.tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import type { Post } from "@/types/blog";
import RevealOnScroll from "@/components/animations/RevealOnScroll";
import Skeleton from "@/components/ui/skeleton";
import { PAGE_SIZE } from "@/lib/pagination";
import { SITE_CONFIG } from "@/lib/constants";
import { cn, formatBlogDate, animatedUnderline } from "@/lib/utils";

function BlogImage({ src, alt, eager }: { src: string; alt: string; eager: boolean }) {
  const [error, setError] = useState(false);
  if (error) return null;
  return (
    <Image
      src={src}
      alt={alt}
      width={400}
      height={120}
      sizes="(min-width: 1024px) 224px, (min-width: 768px) 352px, calc(100vw - 2rem)"
      loading={eager ? "eager" : "lazy"}
      className="mb-4 h-30 w-full rounded-lg object-cover"
      onError={() => setError(true)}
    />
  );
}

function BlogSkeletons() {
  return Array.from({ length: PAGE_SIZE }, (_, index) => (
    <div key={index} aria-hidden="true">
      <Skeleton className="mb-4 h-30 rounded-lg" />
      <Skeleton className="mb-2 h-6 w-5/6" />
      <Skeleton className="mb-2 h-4 w-3/5" />
      <Skeleton className="h-4 w-1/3" />
    </div>
  ));
}

const BlogList = ({
  posts,
  page,
  title = true,
  loading = false,
}: {
  posts: Post[];
  page?: number;
  title?: boolean;
  loading?: boolean;
}) => {
  const Heading = page ? "h1" : "h2";
  const PostHeading = page ? "h2" : "h3";
  const displayedPosts = page ? posts : posts.slice(0, 3);

  return (
    <section className="py-10">
      <div className="container max-w-(--breakpoint-md)">
        {title && (
          <Heading className="mb-4 flex items-center justify-between text-xl font-semibold text-section-title">
            <span>Blogs</span>

            {!page && (
              <Link
                href="/blogs"
                className={`${animatedUnderline} font-normal`}
                aria-label="View all blog posts"
              >
                View all
              </Link>
            )}
          </Heading>
        )}

        <div
          key={loading ? "loading" : page}
          aria-busy={loading || undefined}
          className={cn(
            "grid grid-cols-1 gap-8 md:grid-cols-2 lg:grid-cols-3",
            page && "motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200"
          )}
        >
          {loading ? <BlogSkeletons /> : displayedPosts.map((post, index) => {
            const card = (
              <article key={post.slug} className="relative flex h-full flex-col">
                {post.featuredImage && (
                  <BlogImage
                    src={post.featuredImage.node.sourceUrl}
                    alt={post.featuredImage.node.altText || post.title}
                    eager={!!page && index < 3}
                  />
                )}
                <div className="details">
                  <PostHeading className="mb-2 line-clamp-2 text-lg font-medium">
                    {post.title}
                  </PostHeading>
                  {post.featured && (
                    <span className={`text-xs font-medium ${post.featuredImage ? "absolute top-2 left-2 rounded bg-background px-2 py-1 text-foreground" : "mb-2 block"}`}>
                      <span aria-hidden="true">★ </span>Featured
                    </span>
                  )}
                  <span className="mb-2 block text-xs font-normal dark:text-gray-300">
                    {post.draft && "Draft · "}{formatBlogDate(post.date)} | By{" "}
                    {post.author?.node?.name || SITE_CONFIG.author.name}
                  </span>
                  <Link
                    href={`/blogs/${post.slug}${page && page > 1 ? `?page=${page}` : ""}`}
                    className="before:absolute before:inset-0"
                    aria-label={`Read more about ${post.title}`}
                  >
                    <span className={animatedUnderline}>Read More →</span>
                  </Link>
                </div>
              </article>
            );
            if (page) return card;
            return (
              <RevealOnScroll key={post.slug} delay={index * 0.1} direction={index === 0 ? "left" : index === 1 ? "up" : "right"}>
                {card}
              </RevealOnScroll>
            );
          })}
        </div>
      </div>
    </section>
  );
};

export default BlogList;
