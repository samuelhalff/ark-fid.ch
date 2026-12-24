import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

import { HYDRATION_PENDING_LABEL, hydrationPendingLabel, useHydrated } from "./use-hydrated";

test("useHydrated : false dans le HTML du serveur (bouton rendu désactivé)", () => {
  const Probe = () => createElement("button", { disabled: !useHydrated() }, "Envoyer");
  assert.match(renderToString(createElement(Probe)), /<button disabled="">Envoyer<\/button>/);
});

test("état de chargement accessible dans les 5 langues", () => {
  assert.deepEqual(Object.keys(HYDRATION_PENDING_LABEL).sort(), ["de", "en", "es", "fr", "pt"]);
  assert.equal(hydrationPendingLabel("de"), "Wird geladen…");
  assert.equal(hydrationPendingLabel(undefined), "Chargement…");
});

const src = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");

test("formulaire de contact : bouton d'envoi désactivé jusqu'à l'hydratation, état annoncé", () => {
  const form = src("../components/ui/contact-form.tsx");
  assert.match(form, /const hydrated = useHydrated\(\);/);
  assert.match(form, /type="submit"\s+name="submit"\s+disabled=\{sending \|\| !hydrated\}\s+aria-busy=\{sending \|\| !hydrated \|\| undefined\}[\s\S]{0,200}<HydrationPending hydrated=\{hydrated\} \/>/);
});

test("assistant : envoi et confirmation désactivés jusqu'à l'hydratation", () => {
  const chat = src("../components/agent/AgentChat.tsx");
  assert.match(chat, /const hydrated = useHydrated\(\);/);
  assert.match(chat, /onClick=\{\(\) => void sendMessage\(\)\}\s+disabled=\{[^}]*!hydrated\}\s+aria-busy=\{!hydrated \|\| undefined\}/);
  assert.match(chat, /onClick=\{\(\) => void handleStart\(\)\}\s+disabled=\{[^}]*!hydrated\}\s+aria-busy=\{leadSubmitting \|\| !hydrated \|\| undefined\}/);
});

test("aucune capture ni rejeu d'événements dans le chargeur différé", () => {
  const loader = src("./defer-next-scripts.ts");
  assert.doesNotMatch(loader, /addEventListener|preventDefault|requestSubmit|dispatchEvent/);
});
