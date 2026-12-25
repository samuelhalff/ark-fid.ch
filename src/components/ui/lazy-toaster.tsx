"use client";

import React from "react";
import type { ToasterProps } from "sonner";

// Toasts are only needed once a form is sent: sonner (about 9 KB) is fetched
// when the visitor starts filling the form (preload) or at the latest when a
// toast is due, not with the page's first JS.
type Sonner = typeof import("sonner");

let sonnerPromise: Promise<Sonner> | null = null;
const loadSonner = () => {
  sonnerPromise ??= import("sonner").catch((error) => {
    sonnerPromise = null; // let a later attempt retry
    throw error;
  });
  return sonnerPromise;
};

function MountedToaster({
  sonner,
  onMounted,
  ...props
}: ToasterProps & { sonner: Sonner; onMounted: (sonner: Sonner) => void }) {
  // Runs after the Toaster's own effects, i.e. once it listens for toasts:
  // a toast sent before that would be lost.
  React.useEffect(() => {
    onMounted(sonner);
  }, [sonner, onMounted]);
  const { Toaster } = sonner;
  return <Toaster {...props} />;
}

/**
 * Lazily mounted sonner <Toaster>. `preload()` fetches and mounts it;
 * `ready()` resolves with the sonner module once the Toaster listens, so
 * `ready().then(({ toast }) => toast.success(…))` always shows the toast.
 */
export function useLazyToaster(props: ToasterProps) {
  const [sonner, setSonner] = React.useState<Sonner | null>(null);
  const mountedRef = React.useRef<Sonner | null>(null);
  const waitersRef = React.useRef<Array<(sonner: Sonner) => void>>([]);

  const preload = React.useCallback(() => {
    loadSonner().then(setSonner, () => {});
  }, []);

  const ready = React.useCallback((): Promise<Sonner> => {
    if (mountedRef.current) return Promise.resolve(mountedRef.current);
    preload();
    return new Promise((resolve) => waitersRef.current.push(resolve));
  }, [preload]);

  const onMounted = React.useCallback((mod: Sonner) => {
    mountedRef.current = mod;
    const waiters = waitersRef.current;
    waitersRef.current = [];
    waiters.forEach((resolve) => resolve(mod));
  }, []);

  const element = sonner ? (
    <MountedToaster sonner={sonner} onMounted={onMounted} {...props} />
  ) : null;

  return { element, preload, ready };
}
