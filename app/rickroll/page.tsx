"use client";

import PageTransition from "@/components/animations/PageTransition";
import Link from "next/link";
import RickrollPlayer from "@/components/easter-eggs/RickrollPlayer";

export default function RickRoll() {
  return (
    <PageTransition>
      <section className="py-5">
        <div className="container max-w-(--breakpoint-lg)">
          <div className="mb-6">
            <Link
              href="/"
              className="relative inline-flex min-h-11 items-center text-sm text-red-600 transition-all duration-300 after:absolute after:bottom-0 after:left-0 after:h-[1px] after:w-0 after:bg-brand-text after:transition-all after:duration-300 hover:after:w-full dark:text-brand-text"
            >
              ← Satisfied? Back to home
            </Link>
          </div>

          <div className="flex items-center justify-center">
            <RickrollPlayer />
          </div>
        </div>
      </section>
    </PageTransition>
  );
}
