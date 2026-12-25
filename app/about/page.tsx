import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import PageVisit from "@/components/easter-eggs/Visit";
import PageTransition from "@/components/animations/PageTransition";
import Socials from "@/components/socials";
import { PAGE_METADATA, PERSONAL_INFO, SITE_CONFIG, calculateExperience } from "@/lib/constants";
import { SITE_ORIGIN } from "@/lib/site";
import { safeJsonLd } from "@/lib/site-metadata";

const { author, ogImage } = SITE_CONFIG;
const { title, description } = PAGE_METADATA.about;
const projectsPath = "/projects";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/about" },
  openGraph: {
    title: `${title} | ${author.name}`,
    description,
    url: "/about",
    type: "profile",
    firstName: author.firstName,
    lastName: author.lastName,
    username: author.github,
    images: [ogImage],
  },
  twitter: { card: "summary_large_image", title: `${title} | ${author.name}`, description, images: [ogImage.url] },
};

export default async function About() {
  const nonce = (await headers()).get("x-nonce") || undefined;
  const profile = {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    url: `${SITE_ORIGIN}/about`,
    mainEntity: { "@type": "Person", "@id": `${SITE_ORIGIN}/#person`, name: author.name },
  };

  return (
    <PageTransition>
      <PageVisit section="/about" />
      <section className="aboutMe py-10">
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: safeJsonLd escapes markup in JSON. */}
        <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: safeJsonLd(profile) }} />
        <div className="container max-w-(--breakpoint-md) md:text-justify">
          <h1 className="mb-4 font-mono text-lg font-normal text-gray-900 dark:text-gray-200">
            <span aria-hidden="true" className="wave inline-flex transition-all">👋</span> Hi
            there! I am {SITE_CONFIG.author.name}, a{" "}
            <b>{SITE_CONFIG.jobTitle}</b> with{" "}
            <b>{calculateExperience()} years</b> of experience crafting
            reliable, user-friendly web interfaces with a keen{" "}
            <b>eye for detail</b>. I like getting the little things right.
          </h1>

          <div className="bio mb-8 space-y-4 leading-relaxed text-gray-700 dark:text-gray-300">
            <p>{PERSONAL_INFO.shortBio}</p>
            <p>
              I like my <em>HTML5</em> semantic and my examples clickable.{" "}
              <Link href={projectsPath} className="bio-link inline-block max-w-full" aria-label="My work — view projects">
                <code><span>&lt;a</span> <b>href</b>=<i>&quot;{projectsPath}&quot;</i><span>&gt;</span>My work<span>&lt;/a&gt;</span></code>
              </Link>
            </p>
            <p>
              My favourite part of a project is following a single click from a <em>React</em> button
              to a row in <em>PostgreSQL</em> and back again. If I do it often enough, I write a{" "}
              <em>Python</em> script to check the result.
            </p>
            <p>
              My unofficial job title? <code><span>Stack</span>&lt;<b>Explorer</b>&gt;</code>.
              I keep the longer answers on the <Link className="bio-link" href="/blogs">blog</Link>.
            </p>
            <p className="font-mono text-lg">
              Have a project in mind? <a className="bio-link" href={`mailto:${author.email}`}>Let’s connect.</a>
            </p>
          </div>
          <div className="social">
            <Socials />
          </div>
        </div>
      </section>
    </PageTransition>
  );
}
