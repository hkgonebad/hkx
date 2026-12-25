import { Fragment, type ComponentProps } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { pageHref } from "@/lib/pagination";
import { cn } from "@/lib/utils";

type ChangePage = (href: string) => void;

function PageLink({ page, onPageChange, ...props }: Omit<ComponentProps<typeof Link>, "href"> & {
  page: number;
  onPageChange: ChangePage;
}) {
  const href = pageHref("/blogs", page);
  return (
    <Link {...props} href={href} onNavigate={(event) => {
      event.preventDefault();
      onPageChange(href);
    }} />
  );
}

function PageArrow({ direction, target, onPageChange }: {
  direction: "prev" | "next";
  target?: number;
  onPageChange: ChangePage;
}) {
  const back = direction === "prev";
  const Icon = back ? ArrowLeft : ArrowRight;
  const label = back ? "Previous" : "Next";
  const style = buttonVariants({
    variant: "ghost",
    size: "sm",
    className: cn(
      "w-8 px-0 font-mono text-xs sm:w-20",
      !back && "flex-row-reverse",
      target ? "hover:bg-brand-tint" : "pointer-events-none opacity-35",
    ),
  });
  const content = (
    <>
      <Icon aria-hidden="true" className="size-3.5" />
      <span className="hidden sm:inline">{back ? "Prev" : label}</span>
    </>
  );
  if (!target) return <span aria-hidden="true" className={style}>{content}</span>;
  return (
    <PageLink page={target} onPageChange={onPageChange} rel={direction} aria-label={label} className={style}>
      {content}
    </PageLink>
  );
}

export default function BlogPagination({ page, totalPages, onPageChange }: {
  page: number;
  totalPages: number;
  onPageChange: ChangePage;
}) {
  if (totalPages <= 1) return null;

  const start = Math.max(2, Math.min(page - 1, totalPages - 3));
  const numbers = [1];
  for (let i = start; i < Math.min(start + 3, totalPages); i++) numbers.push(i);
  numbers.push(totalPages);

  const keyStyle = buttonVariants({
    variant: "ghost",
    size: "icon-sm",
    className: "border border-border bg-muted/50 font-mono text-xs tabular-nums dark:bg-muted/30",
  });

  return (
    <nav aria-label="Blog pages" className="container flex max-w-(--breakpoint-md) items-center justify-center gap-1 pb-10 sm:gap-2">
      <span aria-hidden="true" className="h-px flex-1 bg-border" />
      <PageArrow onPageChange={onPageChange} direction="prev" target={page > 1 ? page - 1 : undefined} />
      {numbers.map((number, index) => {
        const digits = String(number).padStart(2, "0");
        return (
          <Fragment key={number}>
            {index > 0 && numbers[index - 1] < number - 1 && <span aria-hidden="true" className="text-xs text-muted-foreground">…</span>}
            {number === page ? (
              <span
                aria-current="page"
                className={cn(keyStyle, "pointer-events-none border-brand/30 bg-brand-tint dark:bg-brand/20")}
              >
                <span className="sr-only">Page {page} of {totalPages}</span>
                <span aria-hidden="true" className="border-b border-brand">{digits}</span>
              </span>
            ) : (
              <PageLink
                page={number}
                onPageChange={onPageChange}
                aria-label={`Page ${number} of ${totalPages}`}
                className={cn(keyStyle, "hover:border-brand/30 hover:bg-brand-tint dark:hover:bg-brand/20")}
              >
                {digits}
              </PageLink>
            )}
          </Fragment>
        );
      })}
      <PageArrow onPageChange={onPageChange} direction="next" target={page < totalPages ? page + 1 : undefined} />
      <span aria-hidden="true" className="h-px flex-1 bg-border" />
    </nav>
  );
}
