import Image from "next/image";
import { cache } from "react";
import PageVisit from "@/components/easter-eggs/Visit";
import PageTransition from "@/components/animations/PageTransition";
import Link from "next/link";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { SITE_CONFIG } from "@/lib/constants";
import { SITE_ORIGIN } from "@/lib/site";
import { absoluteUrl, safeJsonLd } from "@/lib/site-metadata";
import { Globe, Server } from "lucide-react";
import { SiGithub } from "react-icons/si";
import { notFound } from "next/navigation";
import { getProjectBySlug } from "@/lib/content-service";
import { formatDate, animatedUnderline } from "@/lib/utils";
import { sanitizeHtml } from "@/lib/html";

const readProject = cache(getProjectBySlug);
const cleanDescription = (value: string) =>
  sanitizeHtml(value).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const project = await readProject(slug);

  if (!project) {
    return {
      title: "Project Not Found",
      description: "The requested project could not be found.",
      robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
    };
  }

  const description = cleanDescription(project.content || `View details about ${project.title}`);
  return {
    title: project.title,
    description,
    alternates: {
      canonical: `/projects/${slug}`,
    },
    openGraph: {
      title: `${project.title} | ${SITE_CONFIG.author.name}`,
      description,
      url: `${SITE_ORIGIN}/projects/${slug}`,
      type: "website",
      images: [
        {
          url: absoluteUrl(project.featuredImage?.node.mediaItemUrl || SITE_CONFIG.ogImage.url),
          alt: project.title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: project.title,
      description,
      images: [absoluteUrl(project.featuredImage?.node.mediaItemUrl || SITE_CONFIG.ogImage.url)],
    },
  };
}

const ProjectPage = async ({
  params,
}: {
  params: Promise<{ slug: string }>;
}) => {
  const { slug } = await params;
  const project = await readProject(slug);

  if (!project) {
    notFound();
  }

  const nonce = (await headers()).get("x-nonce") || undefined;
  const description = cleanDescription(project.content || `View details about ${project.title}`);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "CreativeWork",
    name: project.title,
    description,
    image: absoluteUrl(project.featuredImage?.node.mediaItemUrl || SITE_CONFIG.ogImage.url),
    ...(project.date ? { dateCreated: project.date } : {}),
    ...(project.modified ? { dateModified: project.modified } : {}),
    creator: {
      "@type": "Person",
      name: SITE_CONFIG.author.name,
      url: `${SITE_ORIGIN}/about`,
    },
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": `${SITE_ORIGIN}/projects/${slug}`,
    },
  };

  return (
    <PageTransition>
      <PageVisit section="/projects/*" />
      <div className="container mx-auto py-10">
        <article className="mx-auto max-w-(--breakpoint-md)">
          {/* biome-ignore lint/security/noDangerouslySetInnerHtml: JSON is serialized and '<' is escaped before it enters the script element. */}
          <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
          <div className="mb-6">
            <Link href="/projects" className={animatedUnderline}>
              ← Back to projects
            </Link>
          </div>

          <h1 className="mb-4 text-4xl font-bold">{project.title}</h1>
          <span className="mb-6 block text-xs font-normal dark:text-gray-300">
            {formatDate(project.date)}
          </span>

          {project.featuredImage && (
            <div className="mb-8 overflow-hidden rounded-lg">
              <Image
                src={project.featuredImage.node.mediaItemUrl}
                alt={project.title}
                width={1000}
                height={400}
                className="w-full object-cover transition-transform duration-500 hover:scale-105"
              />
            </div>
          )}

          <div className="mb-6 flex flex-wrap gap-2">
            {project.portfolioCategories.edges.map((category) => (
              <span
                key={category.node.id}
                className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-300"
              >
                {category.node.name}
              </span>
            ))}
          </div>

          <div className="mb-8 flex gap-4">
            {project.project.github && (
              <a
                href={project.project.github}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 text-sm text-gray-600 transition-colors hover:text-red-500 dark:text-gray-300"
              >
                <SiGithub className="h-5 w-5" />
                View on GitHub
              </a>
            )}
            {project.project.live && (
              <a
                href={project.project.live}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 text-sm text-gray-600 transition-colors hover:text-red-500 dark:text-gray-300"
              >
                <Globe className="h-5 w-5" />
                Live Demo
              </a>
            )}
            {project.project.staging && (
              <a
                href={project.project.staging}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 text-sm text-gray-600 transition-colors hover:text-red-500 dark:text-gray-300"
              >
                <Server className="h-5 w-5" />
                Staging
              </a>
            )}
          </div>

          <div className="article-content prose prose-lg dark:prose-invert prose-headings:font-semibold max-w-none">
            {/* biome-ignore lint/security/noDangerouslySetInnerHtml: Stored project HTML is sanitized with DOMPurify before rendering. */}
            <div dangerouslySetInnerHTML={{ __html: sanitizeHtml(project.content || "") }} />
          </div>
        </article>
      </div>
    </PageTransition>
  );
};

export default ProjectPage;
