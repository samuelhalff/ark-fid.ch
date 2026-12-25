import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * false dans le HTML du serveur et pendant l'hydratation, true dès que React a réellement pris la main
 * (pas de minuterie). Les scripts de Next partent après le premier rendu (src/lib/defer-next-scripts.ts) :
 * les boutons d'envoi restent désactivés jusque-là au lieu de laisser partir un envoi natif.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

/** Texte lu par les lecteurs d'écran sur un bouton d'envoi pas encore actif. */
export const HYDRATION_PENDING_LABEL: Record<string, string> = {
  fr: "Chargement…",
  en: "Loading…",
  de: "Wird geladen…",
  es: "Cargando…",
  pt: "A carregar…",
};

export function hydrationPendingLabel(locale: unknown): string {
  return HYDRATION_PENDING_LABEL[typeof locale === "string" ? locale : "fr"] ?? HYDRATION_PENDING_LABEL.fr;
}
