/**
 * Accusé « demande reçue » de l'assistant : il appartient à un seul message, celui dont le serveur a
 * confirmé l'enregistrement dans la note du lead (`messageSaved`, app/api/agent/chat/route.ts). Effacé
 * avant chaque nouvel envoi ; jamais repris d'un envoi précédent ni d'un ancien état enregistré.
 */
export type RequestReceipt = string | null;

export type SendAttempt = {
  /** id du message envoyé. */
  messageId: string;
  /** Le lead a été créé par le serveur (pas une session interne sans lead). */
  leadCreated: boolean;
  /** Le serveur a confirmé que CE message est enregistré dans la note du lead. */
  messageSaved: boolean;
  /** L'assistant a répondu normalement : aucun accusé séparé à afficher. */
  replied: boolean;
};

/** Accusé à afficher après un envoi : seulement pour ce message, seulement s'il est enregistré et sans réponse. */
export function receiptAfterAttempt(attempt: SendAttempt): RequestReceipt {
  if (attempt.replied) return null;
  return attempt.leadCreated && attempt.messageSaved && attempt.messageId ? attempt.messageId : null;
}

/** Accusé affiché seulement si son message est encore dans l'historique. */
export function visibleReceipt(receipt: RequestReceipt, messages: readonly { id?: unknown }[]): RequestReceipt {
  return receipt && messages.some((message) => message.id === receipt) ? receipt : null;
}

/**
 * Accusé repris après rechargement : uniquement l'id de message enregistré (jamais l'ancien booléen), et
 * seulement si ce message est dans l'historique repris.
 */
export function restoredReceipt(saved: {
  leadCreated?: unknown;
  requestReceivedFor?: unknown;
  messages?: readonly { id?: unknown }[];
}): RequestReceipt {
  if (saved.leadCreated !== true) return null;
  const id = typeof saved.requestReceivedFor === "string" && saved.requestReceivedFor ? saved.requestReceivedFor : null;
  return visibleReceipt(id, saved.messages ?? []);
}
