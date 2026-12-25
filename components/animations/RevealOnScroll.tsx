"use client";

import { useRef } from "react";
import { useInView } from "framer-motion";

interface RevealOnScrollProps {
  children: React.ReactNode;
  delay?: number;
  direction?: "up" | "down" | "left" | "right";
}

const RevealOnScroll = ({
  children,
  delay = 0,
  direction = "up",
}: RevealOnScrollProps) => {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, amount: 0.2 });

  const slide = {
    up: "motion-safe:slide-in-from-bottom-5",
    down: "motion-safe:slide-in-from-top-5",
    left: "motion-safe:slide-in-from-right-5",
    right: "motion-safe:slide-in-from-left-5",
  };

  // Keep server-rendered content readable even when scripts never run.
  return (
    <div
      ref={ref}
      className={isInView ? `motion-safe:animate-in motion-safe:fill-mode-backwards motion-safe:fade-in motion-safe:duration-500 motion-safe:ease-out ${slide[direction]}` : undefined}
      style={delay && isInView ? { animationDelay: `${delay}s` } : undefined}
    >
      {children}
    </div>
  );
};

export default RevealOnScroll;
