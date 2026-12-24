"use client";

import { useEffect, useSyncExternalStore } from "react";

// Lets a page tell the language switchers which locales it exists in, so they
// never link to a 404 (e.g. data reports published in fr/en/de only). Pages
// that do not declare anything keep the default behaviour: every locale.

type Declared = { path: string; locales: readonly string[] };

let declared: Declared | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit() {
  listeners.forEach((listener) => listener());
}

function normalize(path: string) {
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    // keep the raw path when it is not valid percent-encoding
  }
  return decoded.replace(/\/+$/, "") || "/";
}

/** Locales the current page exists in, or null when the page declared none. */
export function useAvailableLocales(pathname: string): readonly string[] | null {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => declared,
    () => null,
  );
  return snapshot && normalize(snapshot.path) === normalize(pathname)
    ? snapshot.locales
    : null;
}

export function AvailableLocales({
  path,
  locales,
}: {
  path: string;
  locales: readonly string[];
}) {
  const key = locales.join(",");
  useEffect(() => {
    const entry: Declared = { path, locales: key.split(",") };
    declared = entry;
    emit();
    return () => {
      if (declared === entry) {
        declared = null;
        emit();
      }
    };
  }, [path, key]);
  return null;
}
