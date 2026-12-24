import assert from "node:assert/strict";
import http from "node:http";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";
import zlib from "node:zlib";

import { DEFER_LOADER, DEFER_MARK, NextScriptDeferrer, deferNextScripts } from "./defer-next-scripts";
import { installDeferNextScripts } from "./defer-next-scripts-node";

const N = "abc123";
const chunk = (name: string, extra = "") => `<script src="/_next/static/chunks/${name}.js" async="" nonce="${N}"${extra}></script>`;
const DOC =
  `<!DOCTYPE html><html lang="fr"><head><meta charSet="utf-8"/>` +
  `<link rel="preload" href="/assets/fonts/Inter-Regular.woff2?v=2" as="font" type="font/woff2" crossorigin="anonymous"/>` +
  `<link rel="stylesheet" href="/_next/static/css/a.css" nonce="${N}" data-precedence="next"/>` +
  `<link rel="preload" as="script" fetchPriority="low" nonce="${N}" href="/_next/static/chunks/webpack-1.js"/>` +
  chunk("4bd1b696-1") + chunk("main-app-2") + chunk("app/%5Blocale%5D/page-3") +
  `<script nonce="${N}">window.x=1</script>` +
  `<script src="/_next/static/chunks/polyfills-4.js" noModule="" nonce="${N}"></script>` +
  `<script type="module" src="/_next/static/chunks/esm-5.js" async=""></script>` +
  `<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async=""></script>` +
  `</head><body><main><h1>Comptabilité à Genève — été</h1></main>` +
  `<script src="/_next/static/chunks/webpack-1.js" nonce="${N}" id="_R_" async=""></script>` +
  `<script nonce="${N}">self.__next_f.push([1,"0:\\u003cdiv\\u003e"])</script></body></html>`;

const EXPECTED = [
  ["/_next/static/chunks/4bd1b696-1.js", "", "", ""],
  ["/_next/static/chunks/main-app-2.js", "", "", ""],
  ["/_next/static/chunks/app/%5Blocale%5D/page-3.js", "", "", ""],
  ["/_next/static/chunks/webpack-1.js", "_R_", "", ""],
];

/** Listes passées à __arkJs.push, dans l'ordre du document. */
function pushed(html: string): string[][] {
  const lists = [...html.matchAll(/self\.__arkJs\.push\.apply\(self\.__arkJs,(\[.*?\]\])\)/g)];
  return lists.flatMap((m) => JSON.parse(m[1]) as string[][]);
}

test("retire les scripts de Next et le préchargement du runtime, garde le reste", () => {
  const out = deferNextScripts(DOC);
  assert.doesNotMatch(out, /<script src="\/_next\/static\/chunks\/(4bd1b696|main-app|app\/|webpack)/);
  assert.doesNotMatch(out, /rel="preload" as="script"/);
  assert.match(out, /Inter-Regular\.woff2/, "préchargement des polices conservé");
  assert.match(out, /a\.css/);
  assert.match(out, /polyfills-4\.js" noModule=""/, "polyfill noModule non visé");
  assert.match(out, /type="module" src="\/_next\/static\/chunks\/esm-5\.js"/, "attribut inconnu : balise intacte");
  assert.match(out, /turnstile\/v0\/api\.js/);
  assert.match(out, /self\.__next_f\.push/, "données RSC en ligne intactes");
  assert.match(out, /Comptabilité à Genève — été/);
  assert.ok(!out.includes("\u0000"), "aucun caractère NUL dans le HTML");
  assert.equal(out.split(`id="${DEFER_MARK}"`).length, 2, "un seul chargeur");
  assert.ok(out.indexOf(DEFER_MARK) < out.indexOf("</head>"), "chargeur dans le <head>");
  assert.match(out, new RegExp(`<script id="${DEFER_MARK}" nonce="${N}">`), "nonce CSP repris");
  assert.deepEqual(pushed(out), EXPECTED);
});

test("flux : même résultat quelle que soit la coupure, balises et caractères UTF-8 coupés compris", () => {
  for (let cut = 1; cut < DOC.length; cut++) {
    const d = new NextScriptDeferrer();
    const out = d.push(DOC.slice(0, cut)) + d.push(DOC.slice(cut)) + d.flush();
    assert.deepEqual(pushed(out), EXPECTED, `coupure ${cut}`);
    assert.equal(out.split(`id="${DEFER_MARK}"`).length, 2, `coupure ${cut}`);
    assert.doesNotMatch(out, /rel="preload" as="script"/);
    assert.match(out, /Comptabilité à Genève — été/);
  }
});

test("document sans script de Next : inchangé", () => {
  const html = `<html><head></head><body><p>a < b</p><script>if(a<b){}</script></body></html>`;
  assert.equal(deferNextScripts(html), html);
});

/* ---------- Chargeur dans un DOM minimal ---------- */

type Listener = (ev: FakeEvent) => void;
class FakeEvent {
  defaultPrevented = false;
  stopped = false;
  type: string;
  target: FakeEl;
  constructor(type: string, target: FakeEl) {
    this.type = type;
    this.target = target;
  }
  preventDefault() { this.defaultPrevented = true; }
  stopImmediatePropagation() { this.stopped = true; }
}
class FakeEl {
  attrs: Record<string, string> = {};
  dispatched: string[] = [];
  clicked = 0;
  submitted = 0;
  isConnected = true;
  type = "";
  disabled = false;
  value = "";
  checked = false;
  _valueTracker?: { setValue: (v: string) => void; last?: string };
  tagName: string;
  closestMatch: FakeEl | null;
  constructor(tagName: string, closestMatch: FakeEl | null = null) {
    this.tagName = tagName;
    this.closestMatch = closestMatch;
  }
  parent: FakeEl | null = null;
  closest(_sel: string) { return this.closestMatch; }
  contains(el: FakeEl | null): boolean {
    for (let x = el; x; x = x.parent) if (x === this) return true;
    return false;
  }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  dispatchEvent(ev: { type: string }) { this.dispatched.push(ev.type); return true; }
  onClick?: () => void;
  click() {
    this.clicked++;
    this.onClick?.();
  }
  hasAttribute(k: string) { return k in this.attrs; }
  requestSubmit() { this.submitted++; }
}

function loaderSandbox() {
  const timers: { at: number; fn: () => void; every?: number }[] = [];
  let now = 0;
  const appended: Record<string, unknown>[] = [];
  const listeners: Record<string, Listener[]> = {};
  const winListeners: Record<string, Listener[]> = {};
  const body = new FakeEl("BODY");
  const html = new FakeEl("HTML");
  const document = {
    currentScript: { nonce: N },
    head: { appendChild: (e: Record<string, unknown>) => appended.push(e) },
    body,
    documentElement: html,
    createElement: () => ({}),
    addEventListener: (t: string, fn: Listener) => { (listeners[t] ??= []).push(fn); },
  };
  const ctx = {
    self: {
      addEventListener: (t: string, fn: Listener) => { (winListeners[t] ??= []).push(fn); },
    } as Record<string, unknown>,
    document,
    Event: class {
      type: string;
      constructor(type: string) {
        this.type = type;
      }
    },
    setTimeout: (fn: () => void, ms: number) => timers.push({ at: now + ms, fn }),
    setInterval: (fn: () => void, ms: number) => { const t = { at: now + ms, fn, every: ms }; timers.push(t); return t; },
    clearInterval: (t: { every?: number }) => { const i = timers.indexOf(t as never); if (i >= 0) timers.splice(i, 1); },
  };
  vm.runInNewContext(DEFER_LOADER, ctx);
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const t = timers[0];
      if (!t || t.at > end) break;
      now = t.at;
      if (t.every) t.at += t.every; else timers.shift();
      t.fn();
    }
    now = end;
  };
  /** Capture sur document, puis `react` (gestionnaire de la racine React), puis bulle sur window. */
  const fire = (type: string, target: FakeEl, react?: (ev: FakeEvent) => void) => {
    const ev = new FakeEvent(type, target);
    for (const fn of listeners[type] ?? []) if (!ev.stopped) fn(ev);
    if (!ev.stopped) react?.(ev);
    for (const fn of winListeners[type] ?? []) if (!ev.stopped) fn(ev);
    return ev;
  };
  const arkJs = ctx.self.__arkJs as { push: (...x: unknown[]) => void };
  return { appended, advance, fire, body, html, arkJs };
}

test("chargeur : rien avant le premier rendu, tout au plus tard à 3 s, ajouts tardifs chargés aussitôt", () => {
  const s = loaderSandbox();
  s.arkJs.push(["/_next/static/chunks/a.js", "", "", ""], ["/_next/static/chunks/webpack.js", "_R_", "", ""]);
  s.advance(2900);
  assert.equal(s.appended.length, 0, "aucun script avant 3 s sans rendu ni interaction");
  s.advance(200);
  assert.deepEqual(s.appended.map((e) => [e.src, e.id ?? "", e.async, e.nonce]), [
    ["/_next/static/chunks/a.js", "", true, N],
    ["/_next/static/chunks/webpack.js", "_R_", true, N],
  ]);
  s.arkJs.push(["/_next/static/chunks/late.js", "", "", ""]);
  assert.equal(s.appended.length, 3, "script arrivé plus tard dans le flux : chargé tout de suite");
});

const hydrate = (el: FakeEl) => ((el as unknown as Record<string, unknown>)["__reactProps$x1"] = {});
const button = (parent: FakeEl | null = null) => {
  const b = new FakeEl("BUTTON");
  b.closestMatch = b;
  b.type = "button";
  b.parent = parent;
  return b;
};

test("chargeur : clic, saisie et envoi avant l'hydratation rejoués après, élément par élément", () => {
  const s = loaderSandbox();
  s.arkJs.push(["/_next/static/chunks/a.js", "", "", ""]);
  const menu = button();
  const click = s.fire("click", menu);
  assert.ok(click.defaultPrevented && click.stopped, "clic retenu");
  s.advance(1);
  assert.equal(s.appended.length, 1, "la première interaction lance le chargement");
  s.fire("click", menu);

  const form = new FakeEl("FORM");
  const field = new FakeEl("INPUT");
  field.parent = form;
  field.type = "email";
  field._valueTracker = { setValue(v) { this.last = v; } };
  field.value = "jean";
  s.fire("input", field);
  field.value = "jeanne@example.com";
  s.fire("input", field);
  const consent = button(form);
  s.fire("click", consent);
  assert.ok(s.fire("submit", form).defaultPrevented, "envoi retenu");
  assert.ok(s.fire("submit", form).defaultPrevented, "second envoi retenu (une seule relance)");

  s.advance(500);
  assert.equal(menu.clicked, 0, "pas de rejeu avant l'hydratation");
  hydrate(s.body);
  s.advance(100);
  assert.equal(s.html.attrs["data-ark-js"], "1");
  assert.equal(menu.clicked + form.submitted + field.dispatched.length, 0, "éléments pas encore hydratés : rien de rejoué");
  hydrate(menu);
  hydrate(form);
  s.advance(100);
  assert.equal(menu.clicked, 2, "chaque clic rejoué, sans attendre le formulaire");
  assert.equal(form.submitted, 0, "l'envoi attend le champ et la case du formulaire");
  assert.ok(s.fire("submit", new FakeEl("FORM")).defaultPrevented, "autre formulaire non hydraté : toujours retenu après l'hydratation du body");
  field.value = ""; // React remet la valeur contrôlée à l'état initial pendant l'hydratation
  hydrate(field);
  s.advance(100);
  assert.equal(field.value, "jeanne@example.com", "dernière saisie restaurée");
  assert.deepEqual(field.dispatched, ["input"], "saisie signalée à React une fois");
  assert.equal(field._valueTracker.last, "\u0000");
  assert.equal(form.submitted, 0, "la case cochée avant l'envoi passe d'abord");
  hydrate(consent);
  s.advance(100);
  assert.equal(consent.clicked, 1);
  assert.equal(form.submitted, 1, "envoi relancé une fois");
  s.advance(1000);
  assert.equal(menu.clicked + form.submitted, 3, "pas de second rejeu");
  assert.ok(!s.fire("click", menu).defaultPrevented, "bouton hydraté : clic direct");
});

test("chargeur : une action directe sur un élément hydraté annule l'attente (ni valeur ancienne, ni double envoi)", () => {
  const s = loaderSandbox();
  s.arkJs.push(["/_next/static/chunks/a.js", "", "", ""]);
  const form = new FakeEl("FORM");
  const field = new FakeEl("INPUT");
  field.parent = form;
  field.type = "text";
  field.value = "ancien";
  s.fire("input", field);
  s.fire("submit", form);
  const toggle = button();
  s.fire("click", toggle);
  hydrate(field);
  hydrate(form);
  hydrate(toggle);
  field.value = "nouveau";
  assert.ok(!s.fire("input", field).defaultPrevented);
  assert.ok(!s.fire("submit", form, (ev) => ev.preventDefault()).stopped, "envoi direct laissé à React");
  assert.ok(!s.fire("click", toggle).defaultPrevented);
  hydrate(s.body);
  s.advance(300);
  assert.equal(field.value, "nouveau", "valeur récente conservée");
  assert.equal(field.dispatched.length, 0);
  assert.equal(form.submitted, 0, "pas de second envoi");
  assert.equal(toggle.clicked, 0, "pas de clic ancien rejoué");
});

test("chargeur : formulaire jamais hydraté : aucun envoi natif, abandon après 20 s", () => {
  const s = loaderSandbox();
  s.arkJs.push(["/_next/static/chunks/a.js", "", "", ""]);
  const form = new FakeEl("FORM");
  assert.ok(s.fire("submit", form).defaultPrevented);
  hydrate(s.body);
  s.advance(25000);
  assert.equal(form.submitted, 0);
  hydrate(form);
  s.advance(1000);
  assert.equal(form.submitted, 0, "envoi abandonné, pas relancé tardivement");
});

test("chargeur : clics répétés tous rejoués, même quand le rejeu repasse par l'écouteur", () => {
  const s = loaderSandbox();
  s.arkJs.push(["/_next/static/chunks/a.js", "", "", ""]);
  const more = button();
  more.onClick = () => s.fire("click", more); // un vrai .click() redéclenche les écouteurs du document
  for (let i = 0; i < 3; i++) s.fire("click", more);
  hydrate(s.body);
  hydrate(more);
  s.advance(200);
  assert.equal(more.clicked, 3);
});

test("chargeur : touche, pointeur ou toucher sur un champ n'effacent pas la saisie en attente", () => {
  const s = loaderSandbox();
  s.arkJs.push(["/_next/static/chunks/a.js", "", "", ""]);
  const field = new FakeEl("INPUT");
  field.type = "text";
  field.value = "Jeanne";
  s.fire("input", field);
  for (const t of ["keydown", "pointerdown", "touchstart"]) s.fire(t, field);
  field.value = "";
  hydrate(s.body);
  hydrate(field);
  s.advance(200);
  assert.equal(field.value, "Jeanne");
  assert.deepEqual(field.dispatched, ["input"]);
});

test("chargeur : formulaire hydraté mais non pris en charge par React : envoi natif bloqué puis relancé", () => {
  const s = loaderSandbox();
  s.arkJs.push(["/_next/static/chunks/a.js", "", "", ""]);
  hydrate(s.body);
  s.advance(200);
  const form = new FakeEl("FORM");
  hydrate(form); // clé de props posée, gestionnaire React pas encore actif
  assert.ok(s.fire("submit", form).defaultPrevented, "pas d'envoi GET avec les champs dans l'URL");
  s.advance(100);
  assert.equal(form.submitted, 1, "relancé (requestSubmit) pour React");
  const handled = s.fire("submit", form, (ev) => ev.preventDefault());
  assert.ok(handled.defaultPrevented);
  s.advance(100);
  assert.equal(form.submitted, 1, "envoi pris en charge par React : rien de plus");
  const native = new FakeEl("FORM");
  native.attrs.action = "/recherche/";
  hydrate(native);
  assert.ok(!s.fire("submit", native).defaultPrevented, "formulaire avec action : laissé au navigateur");
});

test("chargeur : après l'hydratation du body, un bouton hors React n'est jamais bloqué", () => {
  const s = loaderSandbox();
  s.arkJs.push(["/_next/static/chunks/a.js", "", "", ""]);
  s.advance(3100); // premier rendu manqué : chargement à 3 s
  hydrate(s.body);
  s.advance(200);
  assert.ok(!s.fire("click", button()).defaultPrevented);
});

test("chargeur : un bouton déjà hydraté et un bouton d'envoi ne sont pas retenus", () => {
  const s = loaderSandbox();
  const hydrated = button();
  hydrate(hydrated);
  assert.ok(!s.fire("click", hydrated).defaultPrevented);
  const send = button();
  send.type = "submit";
  assert.ok(!s.fire("click", send).defaultPrevented, "l'envoi passe par l'événement submit");
});

/* ---------- Branchement serveur avec la compression de Next ---------- */

const require = createRequire(import.meta.url);
const compression = require("next/dist/compiled/compression") as () => (
  req: http.IncomingMessage,
  res: http.ServerResponse,
  next: () => void,
) => void;

async function withServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void,
  run: (port: number) => Promise<void>,
) {
  installDeferNextScripts();
  const compress = compression();
  const server = http.createServer((req, res) => {
    compress(req, res, () => {}); // même ordre que le serveur de Next (router-server)
    handler(req, res);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  try {
    await run((server.address() as { port: number }).port);
  } finally {
    server.close();
  }
}

async function get(port: number, path: string, headers: Record<string, string> = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${path}`, { headers });
  return { status: res.status, type: res.headers.get("content-type"), body: await res.text() };
}

test("serveur : HTML en flux réécrit sous la compression, le reste intact", async () => {
  const bytes = Buffer.from(DOC, "utf8");
  const accent = bytes.indexOf(Buffer.from("é", "utf8")) + 1; // coupure au milieu d'un caractère UTF-8
  const cuts = [37, 400, 401, 873, accent, bytes.length - 30].sort((a, b) => a - b);
  await withServer(
    (req, res) => {
      if (req.url === "/data") {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ html: DOC }));
        return;
      }
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      if (req.url === "/range/") {
        const part = bytes.subarray(0, accent);
        res.statusCode = 206;
        res.setHeader("Content-Range", `bytes 0-${accent - 1}/${bytes.length}`);
        res.setHeader("Content-Length", String(part.length));
        res.end(part);
        return;
      }
      if (req.url === "/callbacks/") {
        let n = 0;
        const done = () => {
          if (++n === 3) res.end();
        };
        res.write(bytes.subarray(0, 401), done);
        res.write(bytes.subarray(401, 873), done);
        res.write(bytes.subarray(873), done);
        return;
      }
      if (req.url === "/static/") {
        res.setHeader("Content-Length", String(bytes.length));
        res.end(bytes);
        return;
      }
      let at = 0;
      for (const c of cuts) {
        res.write(new Uint8Array(bytes.subarray(at, c)));
        at = c;
      }
      res.end(bytes.subarray(at));
    },
    async (port) => {
      for (const enc of ["gzip, br", "identity"]) {
        for (const path of ["/fr/", "/static/"]) {
          const r = await get(port, path, { accept: "text/html", "accept-encoding": enc });
          assert.equal(r.status, 200);
          assert.deepEqual(pushed(r.body), EXPECTED, `${path} ${enc}`);
          assert.match(r.body, /Comptabilité à Genève — été/);
          assert.ok(r.body.endsWith("</body></html>"));
        }
      }
      const range = await fetch(`http://127.0.0.1:${port}/range/`, { headers: { accept: "text/html", "accept-encoding": "identity" } });
      assert.equal(range.status, 206);
      assert.deepEqual(Buffer.from(await range.arrayBuffer()), bytes.subarray(0, accent), "réponse partielle : octets intacts");
      for (const enc of ["gzip", "identity"]) {
        const cb = await get(port, "/callbacks/", { accept: "text/html", "accept-encoding": enc });
        assert.deepEqual(pushed(cb.body), EXPECTED, `rappels d'écriture appelés (${enc})`);
      }
      const rsc = await get(port, "/fr/", { accept: "*/*", rsc: "1", "accept-encoding": "gzip" });
      assert.equal(rsc.body, DOC, "requête RSC : réponse non touchée");
      const json = await get(port, "/data", { accept: "*/*", "accept-encoding": "gzip" });
      assert.equal(JSON.parse(json.body).html, DOC, "JSON non touché");
    },
  );
  assert.equal(zlib.constants.Z_OK, 0);
});
