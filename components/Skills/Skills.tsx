import {
  SiHtml5,
  SiCss,
  SiJavascript,
  SiTypescript,
  SiReact,
  SiAngular,
  SiNodedotjs,
  SiMysql,
  SiJquery,
  SiTailwindcss,
  SiNextdotjs,
  SiGit,
  SiFigma,
  SiCloudflare,
  SiSass,
  SiPostgresql,
  SiMongodb,
  SiBootstrap,
  SiVite,
  SiSupabase,
  SiWebpack,
  SiGraphql,
  SiWordpress,
} from "react-icons/si";
import { Fragment } from "react";
import { Bot } from "lucide-react";
import { CircleHelp } from "@/components/ui/icons";
import { BiLogoAws } from "react-icons/bi";
import { VscAzureDevops } from "react-icons/vsc";
import RevealOnScroll from "@/components/animations/RevealOnScroll";
import type { Skill } from "@/lib/content-service";

/** Maps skill name (case-insensitive) → icon component */
const ICON_MAP: Record<string, React.ReactNode> = {
  html5: <SiHtml5 />,
  html: <SiHtml5 />,
  css3: <SiCss />,
  css: <SiCss />,
  sass: <SiSass />,
  scss: <SiSass />,
  javascript: <SiJavascript />,
  typescript: <SiTypescript />,
  react: <SiReact />,
  angular: <SiAngular />,
  "next js": <SiNextdotjs />,
  "next.js": <SiNextdotjs />,
  nextjs: <SiNextdotjs />,
  jquery: <SiJquery />,
  "node.js": <SiNodedotjs />,
  nodejs: <SiNodedotjs />,
  graphql: <SiGraphql />,
  mysql: <SiMysql />,
  postgresql: <SiPostgresql />,
  postgres: <SiPostgresql />,
  mongodb: <SiMongodb />,
  supabase: <SiSupabase />,
  tailwind: <SiTailwindcss />,
  "tailwind css": <SiTailwindcss />,
  tailwindcss: <SiTailwindcss />,
  bootstrap: <SiBootstrap />,
  webpack: <SiWebpack />,
  vite: <SiVite />,
  git: <SiGit />,
  wordpress: <SiWordpress />,
  aws: <BiLogoAws />,
  azure: <VscAzureDevops />,
  cloudflare: <SiCloudflare />,
  figma: <SiFigma />,
  openai: <Bot />,
};

function getIcon(name: string): React.ReactNode | null {
  return ICON_MAP[name.toLowerCase()] ?? null;
}

interface SkillsProps {
  skills?: Skill[];
}

const Skills = ({ skills }: SkillsProps) => {
  const skillNames = skills?.map((skill) => skill.name) ?? [];

  return (
    <section className="py-10">
      <div className="container max-w-(--breakpoint-md)">
        <h2 className="mb-4 text-xl font-semibold text-section-title">
          Skills
        </h2>

        <RevealOnScroll>
          {skills === undefined ? (
            <p role="status" className="text-sm text-muted-foreground">
              Skills are unavailable right now.
            </p>
          ) : skillNames.length === 0 ? (
            <p className="text-sm text-muted-foreground">No skills are listed right now.</p>
          ) : (
            <div className="flex flex-wrap gap-4">
              {skillNames.map((name) => {
                const icon = getIcon(name) ?? <CircleHelp />;
                return (
                  <Fragment key={name}>
                    <span
                      // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard focus reveals the skill name tooltip.
                      tabIndex={0}
                      role="img"
                      aria-label={name}
                      className="group relative inline-flex rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      <span aria-hidden="true" className="relative top-0 inline-flex size-skill transition-all duration-300 group-hover:-top-1 motion-reduce:transition-none [&_svg]:size-skill">{icon}</span>
                      <span className="pointer-events-none absolute -bottom-6 left-1/2 z-10 w-auto min-w-max -translate-x-1/2 rounded-md bg-skill-tooltip px-2 py-1 text-xs text-white opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none">
                        {name}
                      </span>
                    </span>
                  </Fragment>
                );
              })}
            </div>
          )}
        </RevealOnScroll>
      </div>
    </section>
  );
};

export default Skills;
