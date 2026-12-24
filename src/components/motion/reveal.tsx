"use client";

import * as React from "react";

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

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

/**
 * Fades its children in when they scroll into view, with a CSS transition and
 * an IntersectionObserver (no animation library: framer-motion cost about
 * 28 KB of compressed JS on every page, all of it before the first paint).
 *
 * The server HTML is always the final, visible state. Content already on the
 * first screen when the page hydrates stays as rendered: hiding it again and
 * fading it back delayed the LCP on mobile. Nothing moves under
 * prefers-reduced-motion, or without IntersectionObserver.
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
  const ref = React.useRef<HTMLDivElement>(null);
  const [state, setState] = React.useState<"static" | "hidden" | "shown">(
    "static",
  );

  useIsomorphicLayoutEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    // Only content below the first screen animates; above it, nothing moves.
    if (node.getBoundingClientRect().top < window.innerHeight) return;
    setState("hidden");
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setState("shown");
            if (once) io.disconnect();
          } else if (!once) {
            setState("hidden");
          }
        }
      },
      { threshold: amount },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [once, amount]);

  let style: React.CSSProperties | undefined;
  if (state !== "static") {
    const { x, y } = getInitialOffset(from, distance);
    style =
      state === "hidden"
        ? {
            opacity: 0,
            transform: `translate3d(${x}px, ${y}px, 0)`,
            filter: "blur(10px)",
          }
        : {
            opacity: 1,
            transform: "none",
            filter: "none",
            transition: ["opacity", "transform", "filter"]
              .map((p) => `${p} ${duration}s ${EASE} ${delay}s`)
              .join(", "),
          };
  }

  return (
    <div ref={ref} className={cn(className)} style={style}>
      {children}
    </div>
  );
}
