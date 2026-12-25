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
