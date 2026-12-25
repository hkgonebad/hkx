"use client";

import type { ComponentProps } from "react";
import { TooltipContent } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export {
  Tooltip as BrandTooltip,
  TooltipProvider as BrandTooltipProvider,
  TooltipTrigger as BrandTooltipTrigger,
} from "@/components/ui/tooltip";

export function BrandTooltipContent({ className, sideOffset = 8, ...props }: ComponentProps<typeof TooltipContent>) {
  return <TooltipContent {...props} sideOffset={sideOffset} className={cn("overflow-hidden rounded-md bg-stone-950 px-3 py-1.5 font-mono text-xs text-slate-300 [&>svg]:hidden", className)} />;
}
