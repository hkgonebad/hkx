"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import Image from "next/image";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  BrandTooltip,
  BrandTooltipContent,
  BrandTooltipProvider,
  BrandTooltipTrigger,
} from "./BrandTooltip";

export function SidebarLabel({ label, active }: { label: string; active?: boolean }) {
  return (
    <span
      className={cn(
        "relative truncate font-mono text-xs transition-opacity duration-200",
        "after:absolute after:bottom-0 after:left-0 after:h-px after:w-full",
        "after:origin-bottom-right after:scale-x-0 after:bg-red-500 after:transition-transform after:duration-300",
        active
          ? "after:origin-bottom-left after:scale-x-100"
          : "group-hover:after:origin-bottom-left group-hover:after:scale-x-100 group-focus-visible:after:scale-x-100"
      )}
    >
      {label}
    </span>
  );
}

interface SidebarButtonProps {
  icon: LucideIcon;
  label: string;
  isOpen: boolean;
  onClick?: () => void;
  href?: string;
  variant?: "ghost" | "outline" | "default";
  className?: string;
  showWhenCollapsed?: boolean;
  logoUrl?: string;
}

export default function SidebarButton({
  icon: Icon,
  label,
  isOpen,
  onClick,
  href,
  variant = "ghost",
  className,
  showWhenCollapsed = true,
  logoUrl,
}: SidebarButtonProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const target = href ? new URL(href, "https://local.invalid") : null;
  const isActive = !!target && pathname === target.pathname &&
    [...target.searchParams].every(([key, value]) => searchParams?.get(key) === value);

  const buttonClasses = cn(
    "w-full group relative transition-all duration-300",
    isOpen ? "justify-start" : "justify-center px-0",
    // Force px-3 for logo buttons (matching has-[>svg]:px-3 that icon buttons get automatically)
    isOpen && logoUrl && "px-3",
    // Brand hover effect - opacity based
    isActive ? "opacity-100" : "opacity-60 hover:opacity-100",
    className
  );

  const buttonContent = (
    <>
      {logoUrl ? (
        <Image
          src={logoUrl}
          alt={label}
          width={16}
          height={16}
          className={cn(
            "h-4 w-4 shrink-0 rounded object-contain transition-all duration-300",
            isOpen && "mr-2"
          )}
        />
      ) : (
        <Icon
          className={cn(
            "h-4 w-4 shrink-0 transition-all duration-300",
            isOpen && "mr-2"
          )}
        />
      )}
      {isOpen && <SidebarLabel label={label} active={isActive} />}
    </>
  );

  const button = (
    <Button
      variant={variant}
      className={buttonClasses}
      size={isOpen ? "default" : "icon"}
      onClick={onClick}
      aria-label={label}
      aria-current={isActive ? "page" : undefined}
      asChild={!!href}
    >
      {href ? <Link href={href} prefetch={target?.pathname.startsWith("/chat") ? false : undefined}>{buttonContent}</Link> : buttonContent}
    </Button>
  );

  // Show tooltip only when collapsed and button should be visible
  if (!isOpen && showWhenCollapsed) {
    return (
      <BrandTooltipProvider delayDuration={300}>
        <BrandTooltip>
          <BrandTooltipTrigger asChild>{button}</BrandTooltipTrigger>
          <BrandTooltipContent side="right">{label}</BrandTooltipContent>
        </BrandTooltip>
      </BrandTooltipProvider>
    );
  }

  return button;
}
