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

test("guarded SSR preselects only allowlisted contact choices and keeps the callback phone rule", async context => {
  const require = createRequire(import.meta.url);
  context.mock.method(require("next/headers"), "headers", async () => new Headers());
  const { default: ContactPage } = await import("../../app/[locale]/contact/page.tsx");
  for (const locale of LOCALES) {
    // No preselection without a valid arrival intent: the visitor must choose.
    const cases: [{ service?: string | string[]; intent?: string | string[] }, string | undefined, string][] = [
      [{ intent: "offer", service: "outsourcing" }, "offer", "outsourcing"],
      [{ intent: "callback", service: "payroll" }, "callback", "payroll"],
      [{ intent: "offer" }, "offer", ""],
      [{ intent: "invalid", service: "invalid" }, undefined, ""],
      [{ intent: ["offer", "callback"], service: ["payroll"] }, undefined, ""],
      [{}, undefined, ""],
    ];
    for (const [query, intent, subject] of cases) {
      const page = await ContactPage({ params: Promise.resolve({ locale }), searchParams: Promise.resolve(query) });
      const stream = await renderToReadableStream(page);
      await stream.allReady;
      const html = await new Response(stream).text();
      const [form] = DomUtils.getElementsByTagName("form", parseDocument(html));
      const radio = DomUtils.findOne(el => el.attribs.name === "leadIntent" && "checked" in el.attribs, form.children);
      assert.equal(radio?.attribs.value, intent, locale);
      const topic = DomUtils.findOne(el => el.name === "select" && el.attribs.name === "subject", form.children);
      const selected = DomUtils.getElementsByTagName("option", topic!).find(el => "selected" in el.attribs);
      assert.equal(selected?.attribs.value, subject);
      const phone = DomUtils.findOne(el => el.attribs.name === "phone", form.children);
      assert.ok(phone && ("required" in phone.attribs) === (intent === "callback"));
      const before = html.slice(0, html.indexOf("<form"));
      for (const href of ["tel:+41225125050", "mailto:info@ark-fid.ch", "https://wa.me/41225125050"]) {
        assert.ok(before.includes(href), href);
      }
    }
  }
});

test("assistant links, drafts and checklist follow the selected service in every locale", async context => {
  const require = createRequire(import.meta.url);
  context.mock.method(require("next/headers"), "headers", async () => new Headers());
  const { default: AgentPage } = await import("../../app/[locale]/agent/page.tsx");
  const { getTranslations } = await import("./i18n.ts");
  for (const locale of LOCALES) {
    const t = await getTranslations(locale, "agent");
    for (const [service, key] of [
      [undefined, "Volume"], ["accounting", "Entries"], ["payroll", "Employees"],
      ["incorporation", "Canton"], ["domiciliation", "Canton"], ["outsourcing", "Tasks"],
    ]) {
      const page = await AgentPage({ params: Promise.resolve({ locale }), searchParams: Promise.resolve({ service }) });
      const stream = await renderToReadableStream(page);
      await stream.allReady;
      const html = await new Response(stream).text();
      const doc = parseDocument(html);
      const checklist = DomUtils.getElementById("estimate-checklist", doc);
      assert.ok(checklist && html.indexOf('id="estimate-checklist"') > html.indexOf('id="agent-chat-input"'));
      for (const item of ["LegalForm", key, "Vat", "Start"]) {
        assert.ok(DomUtils.textContent(checklist).includes(t("Checklist." + item)), locale + item);
      }
      const links = DomUtils.getElementsByTagName("a", doc).map(el => el.attribs.href);
      for (const intent of ["offer", "callback"]) {
        assert.ok(links.includes(`/${locale}/contact/?${service ? "service=" + service + "&" : ""}intent=${intent}`));
      }
      const buttons = DomUtils.getElementsByTagName("button", doc).map(el => DomUtils.textContent(el));
      for (const item of t("Suggestions.Items")) {
        assert.equal(buttons.includes(item.label), !service || item.service === service, item.label);
      }
    }
  }
});

test("home and directory offers open contact directly, with directory channels before resources", async context => {
  const require = createRequire(import.meta.url);
  context.mock.method(require("next/headers"), "headers", async () => new Headers());
  const { default: Home } = await import("../../app/[locale]/page.tsx");
  const { default: Services } = await import("../../app/[locale]/services/page.tsx");
  for (const locale of LOCALES) {
    for (const Page of [Home, Services]) {
      const stream = await renderToReadableStream(await Page({ params: Promise.resolve({ locale }) }));
      await stream.allReady;
      const html = await new Response(stream).text();
      const offer = `/${locale}/contact?intent=offer`;
      const links = DomUtils.getElementsByTagName("a", parseDocument(html));
      assert.ok(links.some(link => link.attribs.href?.replace("/?", "?") === offer), locale);
      if (Page === Services) {
        const catalogue = html.lastIndexOf("data-service-card");
        const resources = html.indexOf(`href="/${locale}/ressources/"`);
        assert.ok(catalogue > 0 && resources > catalogue);
        const actions = html.slice(catalogue, resources).replace("/?", "?");
        for (const link of [offer, "tel:+41225125050", "https://wa.me/41225125050"]) {
          assert.ok(actions.includes(link), locale + link);
        }
      }
    }
  }
});
