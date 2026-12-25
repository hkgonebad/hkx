"use client";

import { useEffect, useState } from "react";
import { ChevronUp } from "lucide-react";

const Scrolltop = () => {
  const [showGoToTop, setShowGoToTop] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setShowGoToTop(window.scrollY > 300);
    };

    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });

    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const scrollToTop = () => {
    // Chromium stops scrolling when the focused arrow becomes disabled.
    document.getElementById("main-content")?.focus({ preventScroll: true });
    window.scrollTo({
      top: 0,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
    });
  };

  return (
    <div
      data-pet-obstacle={showGoToTop ? "scrolltop" : undefined}
      className="pointer-events-none fixed right-10 bottom-10 z-50 md:bottom-20"
    >
      <button
        type="button"
        onClick={scrollToTop}
        aria-label="Go to top"
        disabled={!showGoToTop}
        className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-stone-950 shadow-lg transition-all duration-500 ease-in-out motion-reduce:transition-none hover:bg-stone-800 hover:shadow-xl ${
          showGoToTop
            ? "pointer-events-auto translate-y-0 opacity-100"
            : "pointer-events-none translate-y-16 opacity-0"
        } `}
      >
        <ChevronUp className="h-6 w-6 text-red-500 transition-transform duration-300 ease-in-out group-hover:translate-y-[-2px]" />
      </button>
    </div>
  );
};

export default Scrolltop;
