"use client";

import { useParams } from "next/navigation";

import { hydrationPendingLabel } from "@/src/lib/use-hydrated";

/** État de chargement accessible d'un bouton désactivé tant que la page n'est pas hydratée. */
export function HydrationPending({ hydrated }: { hydrated: boolean }) {
  const params = useParams();
  if (hydrated) return null;
  return <span role="status" className="sr-only">{hydrationPendingLabel(params?.locale)}</span>;
}
