'use client';

import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

interface SidebarSectionProps {
  title?: string;
  isOpen: boolean;
  children: ReactNode;
  className?: string;
}

export default function SidebarSection({
  title,
  isOpen,
  children,
  className,
}: SidebarSectionProps) {
  return (
    <div className={cn('p-3', !isOpen && 'px-2', className)}>
      {isOpen && title && (
        <h3 className="text-[10px] font-normal text-muted-foreground uppercase tracking-wide mb-2 px-1">
          {title}
        </h3>
      )}
      <nav aria-label={title || "Main"} className="space-y-1">{children}</nav>
    </div>
  );
}
