"use client";

import * as React from "react";
import { LazyMotion, domAnimation, m, useReducedMotion } from "framer-motion";

import { cn } from "@/src/lib/utils";

type RevealOrigin = "bottom" | "top" | "left" | "right";

type RevealProps = {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  duration?: number;
  distance?: number;
  once?: boolean;
  amount?: number;
  from?: RevealOrigin;
};

function getInitialOffset(from: RevealOrigin, distance: number) {
  switch (from) {
    case "top":
      return { x: 0, y: -distance };
    case "left":
      return { x: -distance, y: 0 };
    case "right":
      return { x: distance, y: 0 };
    case "bottom":
    default:
      return { x: 0, y: distance };
  }
}

// Before paint on the client, after hydration; a no-op on the server.
const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

/**
 * Fades its children in when they scroll into view. Content already on the first
 * screen when the page hydrates stays as rendered by the server: hiding it again
 * (opacity 0 + blur) and fading it back delayed the LCP on mobile.
 */
export default function Reveal({
  children,
  className,
  delay = 0,
  duration = 0.6,
  distance = 26,
  once = true,
  amount = 0.22,
  from = "bottom",
}: RevealProps) {
  const shouldReduceMotion = useReducedMotion();
  const ref = React.useRef<HTMLDivElement>(null);
  const [animate, setAnimate] = React.useState(false);

  useIsomorphicLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    // Only content below the first screen animates; above it, nothing moves.
    if (node.getBoundingClientRect().top >= window.innerHeight) setAnimate(true);
  }, []);

  if (shouldReduceMotion || !animate) {
    return (
      <div ref={ref} className={className}>
        {children}
      </div>
    );
  }

  const { x, y } = getInitialOffset(from, distance);

  return (
    <LazyMotion features={domAnimation}>
      <m.div
        className={cn(className)}
        initial={{ opacity: 0, x, y, filter: "blur(10px)" }}
        whileInView={{
          opacity: 1,
          x: 0,
          y: 0,
          filter: "blur(0px)",
        }}
        viewport={{ once, amount }}
        transition={{
          duration,
          delay,
          ease: [0.22, 1, 0.36, 1],
        }}
      >
        {children}
      </m.div>
    </LazyMotion>
  );
}
