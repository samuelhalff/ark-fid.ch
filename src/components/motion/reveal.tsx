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

/**
 * Plain wrapper: content is shown in its final state, with no scroll animation
 * and no client JavaScript (hidden blocks looked blank until scrolled to). The
 * animation props are accepted so that callers keep the same interface.
 */
export default function Reveal({ children, className }: RevealProps) {
  return <div className={cn(className)}>{children}</div>;
}
