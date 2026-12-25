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

export { HYDRATION_PENDING_LABEL, hydrationPendingLabel } from "./hydration-label";
