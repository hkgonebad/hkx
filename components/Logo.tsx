"use client";

import Image from "next/image";
import { useTheme } from "next-themes";
import { useMounted } from "@/hooks/useMounted";
import { cn } from "@/lib/utils";
import logoImg from "@/public/img/logo.svg";
import logoImgDark from "@/public/img/logo-dark.svg";

interface LogoProps {
  size?: number;
  className?: string;
  variant?: "light" | "dark" | "auto";
  animated?: boolean;
}

export default function Logo({
  size = 24,
  className,
  variant = "auto",
  animated = false,
}: LogoProps) {
  const { resolvedTheme } = useTheme();
  const mounted = useMounted();

  // Use light logo as default before mount to avoid hydration mismatch
  const logoSrc =
    variant === "auto"
      ? mounted && resolvedTheme === "dark"
        ? logoImgDark
        : logoImg
      : variant === "dark"
        ? logoImgDark
        : logoImg;

  return (
    <span
      role="img"
      aria-label="Portfolio logo"
      className={cn("site-logo", animated && "site-logo--animated", className)}
      style={{ height: size }}
    >
      <Image
        src={logoSrc}
        alt=""
        aria-hidden="true"
        className="site-logo__image"
        priority
      />
      {animated && (
        <span className="site-logo__color" aria-hidden="true" />
      )}
    </span>
  );
}
