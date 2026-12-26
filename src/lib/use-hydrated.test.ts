import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { CONTACT_PENDING_SCRIPT } from "./contact-pending.ts";
import postcss from "postcss";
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

test("reduced-motion scrolls can reach the lazy form without an interrupted animation", () => {
  const styles = postcss.parse(src("../../app/globals.css"));
  styles.walkDecls("scroll-behavior", (decl) => {
    if (decl.value !== "smooth" || decl.parent?.type !== "rule" || !decl.parent.selectors.includes("html")) return;
    const media = decl.parent.parent;
    assert.ok(media?.type === "atrule" && media.name === "media");
    assert.match(media.params, /prefers-reduced-motion:\s*no-preference/);
  });
});

test("early contact activations reveal the notice without replay or interception once ready", () => {
  const notice = { hidden: true };
  let click!: (e: Event) => void;
  const document = {
    addEventListener(type: string, handler: typeof click, capture: boolean) {
      assert.equal(type, "click");
      assert.equal(capture, true);
      click = handler;
    },
    getElementById: (id: string) => id === "contact-loading" ? notice : null,
  };
  runInNewContext(CONTACT_PENDING_SCRIPT, { document, Event });
  for (const pending of [true, true, false]) {
    notice.hidden = true;
    const event = new Event("click", { cancelable: true, bubbles: true });
    const retries: string[] = [];
    const button = new EventTarget();
    button.addEventListener("contact-retry", (e) => {
      assert.ok(e.bubbles);
      retries.push(e.type);
    });
    const target = { closest: (selector: string) => pending && selector === "button[data-contact-pending]" && button };
    Object.defineProperty(event, "target", { value: target });
    click(event);
    assert.equal(event.defaultPrevented, pending);
    assert.equal(event.cancelBubble, pending);
    assert.equal(notice.hidden, !pending);
    assert.deepEqual(retries, pending ? ["contact-retry"] : []);
  }
});

test("contact locks before lazy validation and only enables native submit after hydration", () => {
  const form = src("../components/ui/contact-form.tsx");
  assert.match(form, /const hydrated = useHydrated\(\);/);
  assert.match(form, /<ContactSubmit labels=\{labels\} hydrated=\{hydrated\} busy=\{sending \|\| form\.formState\.isSubmitting\}/);
  assert.match(form, /event\.preventDefault\(\);\s+if \(!hydrated \|\| submittingRef.current\) return;\s+submittingRef.current = true;\s+try \{\s+await form.handleSubmit/);
  const button = src("../components/ui/contact-request.tsx");
  assert.match(button, /type=\{hydrated \? "submit" : "button"\}/);
  assert.match(button, /disabled=\{busy\}/);
});

test("assistant : envoi et confirmation désactivés jusqu'à l'hydratation", () => {
  const chat = src("../components/agent/AgentChat.tsx");
  assert.match(chat, /const hydrated = useHydrated\(\);/);
  assert.match(chat, /onClick=\{\(\) => void sendMessage\(\)\}\s+disabled=\{[^}]*!hydrated\}\s+aria-busy=\{!hydrated \|\| undefined\}/);
  assert.match(chat, /onClick=\{\(\) => void handleStart\(\)\}\s+disabled=\{[^}]*!hydrated\}\s+aria-busy=\{leadSubmitting \|\| !hydrated \|\| undefined\}/);
});

test("useHydrated : champs en lecture seule dans le HTML du serveur (aucune saisie perdue avant l'hydratation)", () => {
  const Probe = () => {
    const hydrated = useHydrated();
    return createElement("input", { readOnly: !hydrated, "aria-busy": !hydrated || undefined, value: "", onChange: () => {} });
  };
  assert.match(renderToString(createElement(Probe)), /<input readonly="" aria-busy="true" value=""\/>/);
});

/** Chaque balise de champ du fichier, avec ses attributs (jusqu'à la fermeture de la balise). */
const fieldTags = (code: string, tag: string) =>
  [...code.matchAll(new RegExp(`<${tag}\\b[\\s\\S]*?\\n\\s*\\/?>\\n`, "g"))].map((m) => m[0]);

test("formulaire de contact : champs texte en lecture seule et listes/case désactivées jusqu'à l'hydratation", () => {
  const form = src("../components/ui/contact-form.tsx");
  const texts = [...fieldTags(form, "Input"), ...fieldTags(form, "Textarea")];
  assert.equal(texts.length, 6);
  for (const tag of texts) {
    assert.match(tag, /readOnly=\{!hydrated\}/, tag);
    assert.match(tag, /aria-busy=\{!hydrated \|\| undefined\}/, tag);
  }
  const consent = fieldTags(form, "input").filter((tag) => tag.includes('type="checkbox"'));
  assert.equal(consent.length, 1);
  assert.match(consent[0], /required/);
  assert.match(consent[0], /checked=\{field.value\}/);
  assert.match(consent[0], /field.onChange\(event.target.checked\)/);
  const others = [...fieldTags(form, "select"), ...consent];
  assert.equal(others.length, 3);
  for (const tag of others) {
    assert.match(tag, /disabled=\{sending \|\| !hydrated\}/, tag);
    assert.match(tag, /aria-busy=\{!hydrated \|\| undefined\}/, tag);
  }
  assert.match(form, /id="contact-form"[\s\S]{0,200}aria-busy=\{sending \|\| !hydrated \|\| undefined\}/);
});

test("assistant : message, e-mail, nom et téléphone en lecture seule jusqu'à l'hydratation", () => {
  const chat = src("../components/agent/AgentChat.tsx");
  const texts = [...fieldTags(chat, "Input"), ...fieldTags(chat, "Textarea")];
  assert.equal(texts.length, 4);
  for (const tag of texts) {
    assert.match(tag, /readOnly=\{!hydrated\}/, tag);
    assert.match(tag, /aria-busy=\{!hydrated \|\| undefined\}/, tag);
  }
});

test("aucune capture ni rejeu d'événements dans le chargeur différé", () => {
  const loader = src("./defer-next-scripts.ts");
  assert.doesNotMatch(loader, /addEventListener|preventDefault|requestSubmit|dispatchEvent/);
});

test("contact : erreur persistante et accessible au clavier à côté du bouton de renvoi", () => {
  const form = src("../components/ui/contact-form.tsx");
  assert.match(form, /form\.setError\("root", \{ type: "send", message \}\)/);
  assert.match(form, /ref=\{failureRef\} tabIndex=\{-1\} role="alert"[\s\S]{0,250}<ContactSubmit/);
  assert.doesNotMatch(form, /useLazyToaster/);
});
