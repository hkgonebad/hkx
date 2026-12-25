"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function ProjectError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Project error:", error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-4 text-center">
      <h2 className="text-2xl font-semibold">
        Couldn&apos;t load this project
      </h2>
      <p className="max-w-md text-sm text-gray-500 dark:text-gray-400">
        Something went wrong while loading the project. It may have been moved
        or is temporarily unavailable.
      </p>
      <div className="flex gap-3">
        <button
          type="button"
          onClick={reset}
          className="min-h-11 rounded-md bg-brand-action px-4 text-sm font-medium text-white transition-colors hover:bg-brand-hover"
        >
          Try again
        </button>
        <Link
          href="/projects"
          className="inline-flex min-h-11 items-center rounded-md border border-gray-300 px-4 text-sm font-medium transition-colors hover:bg-gray-100 dark:border-gray-700 dark:hover:bg-gray-800"
        >
          All projects
        </Link>
      </div>
    </div>
  );
}
