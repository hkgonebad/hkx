// app/blogs/[slug]/page.tsx
import { getPostBySlug } from "@/lib/content-service";
import { cache } from "react";
import { getBlogPreviewDates } from "@/lib/blog-preview";
import { pageHref, readPage } from "@/lib/pagination";
import PageVisit from "@/components/easter-eggs/Visit";
import PageTransition from "@/components/animations/PageTransition";
import Link from "next/link";
import Image from "next/image";
import { headers } from "next/headers";
import type { Metadata } from "next";
import { SITE_CONFIG } from "@/lib/constants";
import { SITE_ORIGIN } from "@/lib/site";
import { absoluteUrl, safeJsonLd } from "@/lib/site-metadata";
import { sanitizeHtml } from "@/lib/html";
import parse, { Element, Text, type DOMNode } from "html-react-parser";
import { notFound } from "next/navigation";
import {
  formatBlogDate,
  stripHtml,
  animatedUnderline,
} from "@/lib/utils";

const readPost = cache(async (slug: string) => getPostBySlug(slug, await getBlogPreviewDates()));
const cleanDescription = (value: string) =>
  stripHtml(sanitizeHtml(value)).replace(/\s+/g, " ").trim().slice(0, 160);
const cleanTitle = (value: string) => stripHtml(sanitizeHtml(value)).replace(/\s+/g, " ").trim();
export const dynamic = "force-dynamic";

// Generate dynamic metadata for each blog post
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = await readPost(slug);

  if (!post) {
    return {
      title: "Post Not Found",
      description: "The requested blog post could not be found.",
      robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
    };
  }

  const plainTextExcerpt = cleanDescription(
    post.seoDescription || post.excerpt || post.content
  );
  const seoTitle = cleanTitle(post.seoTitle || post.title) || post.title;
  if (post.draft) return { title: seoTitle, description: plainTextExcerpt, alternates: { canonical: null }, robots: { index: false, follow: false, googleBot: { index: false, follow: false } } };

  return {
    title: seoTitle,
    description: plainTextExcerpt,
    alternates: {
      canonical: `/blogs/${slug}`,
    },
    openGraph: {
      title: `${seoTitle} | ${SITE_CONFIG.author.name}`,
      description: plainTextExcerpt,
      url: `${SITE_ORIGIN}/blogs/${slug}`,
      type: "article",
      publishedTime: post.date,
      authors: [post.author?.node.name || SITE_CONFIG.author.name],
      images: post.featuredImage
        ? [
            {
              url: absoluteUrl(post.featuredImage.node.sourceUrl),
              width: 1200,
              height: 630,
              alt: post.featuredImage.node.altText || post.title,
            },
          ]
        : [{ url: new URL(SITE_CONFIG.ogImage.url, SITE_ORIGIN).toString(), width: SITE_CONFIG.ogImage.width, height: SITE_CONFIG.ogImage.height, alt: SITE_CONFIG.ogImage.alt }],
    },
    twitter: {
      card: "summary_large_image",
      title: seoTitle,
      description: plainTextExcerpt,
      images: [absoluteUrl(post.featuredImage?.node.sourceUrl || SITE_CONFIG.ogImage.url)],
    },
  };
}

export default async function BlogPost({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const { slug } = await params;
  const page = readPage((await searchParams).page);
  const post = await readPost(slug);

  if (!post) {
    notFound();
  }

  const plainTextExcerpt = cleanDescription(
    post.seoDescription || post.excerpt || post.content
  );
  const nonce = (await headers()).get("x-nonce") || undefined;

  const processedContent = post.content;

  // Create structured data for the blog post
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: plainTextExcerpt,
    image: post.featuredImage
      ? absoluteUrl(post.featuredImage.node.sourceUrl)
      : new URL(SITE_CONFIG.ogImage.url, SITE_ORIGIN).toString(),
    datePublished: post.date,
    dateModified: post.modified || post.date,
    author: {
      "@type": "Person",
      name: post.author?.node.name || SITE_CONFIG.author.name,
      url: `${SITE_ORIGIN}/about`,
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": `${SITE_ORIGIN}/blogs/${slug}`,
    },
  };

  // Options for html-react-parser to handle Next.js Link components
  const options = {
    replace: (domNode: DOMNode) => {
      if (domNode instanceof Element && domNode.attribs.class === "next-link") {
        const { href, ...props } = domNode.attribs;
        const child = domNode.children[0];
        if (typeof href !== "string" || !(child instanceof Text)) return;
        return (
          <Link href={href} {...props}>
            {child.data}
          </Link>
        );
      }
      return domNode;
    },
  };

  return (
    <PageTransition>
      {!post.draft && <PageVisit section="/blogs/*" />}
      <div className="container mx-auto py-10">
        <article className="mx-auto max-w-(--breakpoint-md)">
          {/* biome-ignore lint/security/noDangerouslySetInnerHtml: JSON is serialized and '<' is escaped before it enters the script element. */}
          {!post.draft && <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />}
          <div className="mb-6">
            <Link href={pageHref("/blogs", page ?? 1)} className={animatedUnderline}>
              ← Back to blogs
            </Link>
          </div>

          <h1 className="mb-4 text-4xl font-bold">{post.title}</h1>
          <span className="mb-6 block text-xs font-normal dark:text-gray-300">
            {post.draft && "Draft · "}{formatBlogDate(post.date)} | By{" "}
            {post.author?.node?.name || SITE_CONFIG.author.name}
          </span>

          {post.featuredImage && (
            <div className="relative mb-8 aspect-video overflow-hidden rounded-lg">
              <Image
                src={post.featuredImage.node.sourceUrl}
                alt={post.featuredImage.node.altText || post.title}
                fill
                className="object-cover transition-transform duration-500 hover:scale-105"
                sizes="(max-width: 768px) 100vw, 720px"
                priority
              />
            </div>
          )}
          <div className="article-content prose prose-lg dark:prose-invert prose-headings:font-semibold max-w-none">
            {parse(sanitizeHtml(processedContent), options)}
          </div>
        </article>
      </div>
    </PageTransition>
  );
}
