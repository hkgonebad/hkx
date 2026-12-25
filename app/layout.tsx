import type { Metadata } from "next";
import { headers } from "next/headers";
import Providers from "@/app/providers";

import { Rubik } from "next/font/google";
import "@/styles/globals.css";
import Topbar from "@/components/topbar";
import Footer from "@/components/footer";
import Scrolltop from "@/components/Scrolltop";
import SiteAnalytics from "@/components/SiteAnalytics";
import Sidebar from "@/components/sidebar/Sidebar";
import { SidebarProvider } from "@/contexts/SidebarContext";
import { SITE_CONFIG } from "@/lib/constants";
import { SITE_ORIGIN, GA_ID, IS_VERCEL_HOSTED } from "@/lib/site";
import { safeJsonLd } from "@/lib/site-metadata";
import { getAllExperiences, getAllSkills } from "@/lib/content-service";
import { buildProfileFacts } from "@/lib/profile";


export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
};

// Metadata
export const metadata: Metadata = {
  title: {
    default: SITE_CONFIG.title,
    template: `%s | ${SITE_CONFIG.author.name}`,
  },
  description: SITE_CONFIG.description,
  keywords: SITE_CONFIG.keywords,
  authors: [{ name: SITE_CONFIG.author.name }],
  creator: SITE_CONFIG.author.name,
  publisher: SITE_CONFIG.author.name,
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  metadataBase: new URL(SITE_ORIGIN),
  openGraph: {
    title: SITE_CONFIG.title,
    description: SITE_CONFIG.description,
    url: SITE_ORIGIN,
    siteName: SITE_CONFIG.title,
    locale: "en_US",
    type: "website",
    images: [
      {
        url: SITE_CONFIG.ogImage.url,
        width: SITE_CONFIG.ogImage.width,
        height: SITE_CONFIG.ogImage.height,
        alt: SITE_CONFIG.ogImage.alt,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_CONFIG.title,
    description: SITE_CONFIG.description,
    images: [SITE_CONFIG.ogImage.url],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large" as const,
      "max-snippet": -1,
    },
  },
  icons: {
    icon: [
      {
        url: SITE_CONFIG.logo.light,
        media: "(prefers-color-scheme: light)",
      },
      {
        url: SITE_CONFIG.logo.dark,
        media: "(prefers-color-scheme: dark)",
      },
    ],
    apple: [{ url: SITE_CONFIG.logo.apple }],
    shortcut: [SITE_CONFIG.logo.light],
  },
  manifest: "/manifest.webmanifest",
};

const rubik = Rubik({
  subsets: ["latin"],
  display: "swap",
  weight: ["300", "400", "500", "600", "700"],
});

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const nonce = (await headers()).get("x-nonce") || undefined;
  const [experienceResult, skillResult] = await Promise.allSettled([getAllExperiences(), getAllSkills()]);
  const contentUnavailable = experienceResult.status === "rejected" || skillResult.status === "rejected";
  const experiences = experienceResult.status === "fulfilled" ? experienceResult.value : [];
  const skills = skillResult.status === "fulfilled" ? skillResult.value : [];
  const facts = contentUnavailable ? null : buildProfileFacts(experiences, skills.map((skill) => skill.name));
  const sameAs = [
    SITE_CONFIG.author.github && `https://github.com/${SITE_CONFIG.author.github}`,
    SITE_CONFIG.author.linkedin && `https://www.linkedin.com/in/${SITE_CONFIG.author.linkedin}`,
    SITE_CONFIG.author.twitter && `https://x.com/${SITE_CONFIG.author.twitter.replace(/^@/, "")}`,
    SITE_CONFIG.author.instagram && `https://www.instagram.com/${SITE_CONFIG.author.instagram}/`,
    SITE_CONFIG.author.facebook && `https://www.facebook.com/${SITE_CONFIG.author.facebook}/`,
  ].filter((url): url is string => !!url);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Person",
    "@id": `${SITE_ORIGIN}/#person`,
    name: SITE_CONFIG.author.name,
    url: SITE_ORIGIN,
    image: new URL(SITE_CONFIG.ogImage.url, SITE_ORIGIN).toString(),
    sameAs,
    ...(!contentUnavailable && facts?.currentRole ? { jobTitle: facts.currentRole } : {}),
    ...(!contentUnavailable && facts?.currentCompany
      ? { worksFor: { "@type": "Organization", name: facts.currentCompany } }
      : {}),
    ...(!contentUnavailable && facts?.skills.length ? { knowsAbout: facts.skills } : {}),
    description: SITE_CONFIG.metaDescription,
  };

  return (
    <html lang="en" suppressHydrationWarning data-scroll-behavior="smooth">
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: JSON is serialized and '<' is escaped before it enters the script element. */}
        <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }} />
      </head>
      <body
        className={`min-h-screen overflow-x-hidden antialiased ${rubik.className}`}
      >
        <Providers nonce={nonce}>
          <SidebarProvider>
            {/* Skip to content link for accessibility */}
            <a
              href="#main-content"
              className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:rounded-md focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:text-black"
            >
              Skip to content
            </a>

            <div className="flex min-h-dvh">
              <Sidebar
                experiences={experiences.map(({ slug, company, role, title, logo }) => ({
                  slug,
                  company,
                  role,
                  title,
                  logo,
                }))}
              />

              {/* Main Content Area */}
              <div className="flex min-h-dvh min-w-0 flex-1 flex-col has-[.chat-frame]:h-dvh">
                <Topbar />

                <main id="main-content" tabIndex={-1} className="flex-1 pt-6 md:pt-8 has-[.chat-frame]:min-h-0">
                  {contentUnavailable && <p role="status" className="mx-auto mb-4 max-w-5xl rounded-md border border-amber-500/40 bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">Portfolio content is temporarily unavailable. Please try again later.</p>}
                  {children}
                </main>

                <Footer />
              </div>
            </div>

            <Scrolltop />
            {process.env.APP_ENV !== "staging" && <SiteAnalytics nonce={nonce} gaId={GA_ID} vercelHosted={IS_VERCEL_HOSTED} />}
          </SidebarProvider>
        </Providers>
      </body>
    </html>
  );
}
