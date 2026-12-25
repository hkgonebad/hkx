import type React from "react";
import {
  RiGithubFill,
  RiLinkedinFill,
  RiFacebookFill,
  RiInstagramLine,
} from "react-icons/ri";
import { SITE_CONFIG } from "@/lib/constants";

interface ISocials {
  socialName: "github" | "linkedin" | "facebook" | "instagram";
  url: string;
  iconComponent: React.ReactNode;
  hoverColor: string;
}

const Socials = () => {
  const { author } = SITE_CONFIG;

  const socials: ISocials[] = [
    {
      socialName: "github",
      url: `https://github.com/${author.github}`,
      iconComponent: <RiGithubFill />,
      hoverColor: "hover:text-gray-800 dark:hover:text-white",
    },
    {
      socialName: "linkedin",
      url: `https://linkedin.com/in/${author.linkedin}`,
      iconComponent: <RiLinkedinFill />,
      hoverColor: "hover:text-blue-600",
    },
    {
      socialName: "facebook",
      url: `https://facebook.com/${author.facebook}`,
      iconComponent: <RiFacebookFill />,
      hoverColor: "hover:text-blue-500",
    },
    {
      socialName: "instagram",
      url: `https://instagram.com/${author.instagram}`,
      iconComponent: <RiInstagramLine />,
      hoverColor: "hover:text-pink-500",
    },
  ];

  return (
    <div className="socials flex items-center justify-center gap-1 md:ml-auto">
      {socials.filter(({ socialName }) => author[socialName]).map((social) => {
        return (
          <a
            key={social.socialName}
            href={social.url}
            aria-label={`Follow on ${social.socialName}`}
            className={`group inline-flex rounded-sm p-1 text-lg opacity-60 transition-all duration-300 hover:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${social.hoverColor}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span className="transform transition-transform duration-300 group-hover:scale-110">
              {social.iconComponent}
            </span>
          </a>
        );
      })}
    </div>
  );
};

export default Socials;
