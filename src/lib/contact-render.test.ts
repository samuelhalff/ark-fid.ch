import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { DomUtils, parseDocument } from "htmlparser2";
import { renderToReadableStream } from "react-dom/server";

import { CONTACT_SERVICE_IDS } from "./contact-service.ts";

const LOCALES = ["fr", "en", "de", "es", "pt"] as const;

test("contact action cards take their names from visible text in every locale", async (context) => {
  const require = createRequire(import.meta.url);
  context.mock.method(require("next/headers"), "headers", async () => new Headers());
  const { default: ContactPage } = await import("../../app/[locale]/contact/page.tsx");
  for (const locale of LOCALES) {
    const page = await ContactPage({ params: Promise.resolve({ locale }) });
    const stream = await renderToReadableStream(page);
    await stream.allReady;
    const doc = parseDocument(await new Response(stream).text());
    const select = DomUtils.findOne(el => el.name === "select" && el.attribs.name === "subject", doc.children);
    assert.ok(select && "disabled" in select.attribs, locale);
    const options = DomUtils.getElementsByTagName("option", select).map(el => el.attribs.value).filter(Boolean);
    assert.deepEqual(options.sort(), [...CONTACT_SERVICE_IDS].sort(), locale);
    const cards = DomUtils.findAll(el => el.attribs["data-surface"] === "action-card", doc.children);
    assert.equal(cards.length, 3, locale);
    for (const card of cards) {
      const text = DomUtils.textContent(card).trim();
      assert.ok(text, locale);
      assert.equal(card.attribs["aria-label"], undefined, `${locale}: ${text}`);
      for (const link of DomUtils.getElementsByTagName("a", card.children)) {
        assert.equal(link.attribs["aria-label"], undefined, `${locale}: ${text}`);
      }
    }
  }
});
