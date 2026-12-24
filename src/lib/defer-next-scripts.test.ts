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

function loaderSandbox(withPaintTiming: boolean) {
  const timers: { at: number; fn: () => void }[] = [];
  let now = 0;
  const appended: Record<string, unknown>[] = [];
  const listened: string[] = [];
  let paint: ((l: { getEntries: () => { name: string }[] }) => void) | null = null;
  const self: Record<string, unknown> = {
    requestAnimationFrame: (fn: () => void) => timers.push({ at: now + 16, fn }),
    addEventListener: (t: string) => listened.push(t),
  };
  const ctx = {
    self,
    document: {
      currentScript: { nonce: N },
      head: { appendChild: (e: Record<string, unknown>) => appended.push(e) },
      createElement: () => ({}),
      addEventListener: (t: string) => listened.push(t),
    },
    setTimeout: (fn: () => void, ms: number) => timers.push({ at: now + ms, fn }),
    PerformanceObserver: withPaintTiming
      ? class {
          constructor(cb: typeof paint) {
            paint = cb;
          }
          observe() {}
        }
      : undefined,
  };
  vm.runInNewContext(DEFER_LOADER, ctx);
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      timers.sort((x, y) => x.at - y.at);
      const t = timers[0];
      if (!t || t.at > end) break;
      now = t.at;
      timers.shift();
      t.fn();
    }
    now = end;
  };
  const fcp = () => paint?.({ getEntries: () => [{ name: "first-contentful-paint" }] });
  const arkJs = self.__arkJs as { push: (...x: unknown[]) => void };
  return { appended, advance, fcp, arkJs, listened };
}

test("chargeur : scripts lancés juste après le premier rendu, dans l'ordre, avec le nonce", () => {
  const s = loaderSandbox(true);
  s.arkJs.push(["/_next/static/chunks/a.js", "", "", ""], ["/_next/static/chunks/webpack.js", "_R_", "", ""]);
  s.advance(1000);
  assert.equal(s.appended.length, 0, "rien avant le premier rendu");
  s.fcp();
  s.advance(10);
  assert.equal(s.appended.length, 0, "pas dans l'image du premier rendu");
  s.advance(30);
  assert.deepEqual(s.appended.map((e) => [e.src, e.id ?? "", e.async, e.nonce]), [
    ["/_next/static/chunks/a.js", "", true, N],
    ["/_next/static/chunks/webpack.js", "_R_", true, N],
  ]);
  s.arkJs.push(["/_next/static/chunks/late.js", "", "", ""]);
  assert.equal(s.appended.length, 3, "script arrivé plus tard dans le flux : chargé tout de suite");
  s.advance(5000);
  assert.equal(s.appended.length, 3, "chaque script une seule fois");
});

test("chargeur : sans mesure du rendu, départ à 3 s ; aucun écouteur d'événement posé", () => {
  const s = loaderSandbox(false);
  s.arkJs.push(["/_next/static/chunks/a.js", "", "", ""]);
  s.advance(2900);
  assert.equal(s.appended.length, 0);
  s.advance(300);
  assert.equal(s.appended.length, 1);
  assert.deepEqual(s.listened, [], "pas de capture ni de rejeu d'événements");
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

/** Requête brute (sans décompression automatique) : octets et en-têtes tels que reçus. */
function rawGet(port: number, path: string, headers: Record<string, string>) {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
    http
      .get({ host: "127.0.0.1", port, path, headers }, (res) => {
        const parts: Buffer[] = [];
        res.on("data", (c: Buffer) => parts.push(c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(parts) }));
      })
      .on("error", reject);
  });
}

test("serveur : corps déjà encodé laissé intact, validateurs retirés du HTML réécrit", async () => {
  const bytes = Buffer.from(DOC, "utf8");
  const gz = zlib.gzipSync(bytes);
  await withServer(
    (req, res) => {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("ETag", '"orig"');
      res.setHeader("Content-MD5", "x");
      if (req.url === "/pre-gzip/") {
        res.setHeader("Content-Encoding", "gzip");
        res.setHeader("Content-Length", String(gz.length));
        res.end(gz);
        return;
      }
      if (req.url === "/pre-gzip-stream/") {
        res.writeHead(200, { "Content-Encoding": "gzip" });
        res.write(gz.subarray(0, 100));
        res.end(gz.subarray(100));
        return;
      }
      // Comme Next (pipe-readable) : en-têtes envoyés avant le premier morceau.
      res.setHeader("Content-Length", String(bytes.length));
      res.flushHeaders();
      res.write(bytes.subarray(0, 401));
      res.end(bytes.subarray(401));
    },
    async (port) => {
      for (const path of ["/pre-gzip/", "/pre-gzip-stream/"]) {
        for (const enc of ["gzip", "identity", "br"]) {
          const r = await rawGet(port, path, { accept: "text/html", "accept-encoding": enc });
          assert.equal(r.status, 200);
          assert.equal(r.headers["content-encoding"], "gzip", `${path} ${enc}`);
          assert.ok(r.body.equals(gz), `${path} ${enc} : octets gzip identiques`);
          assert.equal(r.headers.etag, '"orig"', "réponse non réécrite : ETag d'origine conservé");
        }
      }
      for (const enc of ["gzip", "identity"]) {
        const r = await rawGet(port, "/flushed/", { accept: "text/html", "accept-encoding": enc });
        const body = (r.headers["content-encoding"] === "gzip" ? zlib.gunzipSync(r.body) : r.body).toString("utf8");
        assert.equal(r.headers["content-encoding"], enc === "gzip" ? "gzip" : undefined, enc);
        assert.deepEqual(pushed(body), EXPECTED, `en-têtes envoyés avant le corps (${enc}) : HTML réécrit`);
        assert.equal(r.headers.etag, undefined, `ETag retiré (${enc})`);
        assert.equal(r.headers["content-md5"], undefined, `Content-MD5 retiré (${enc})`);
        assert.equal(r.headers["content-length"], undefined, `Content-Length d'origine retiré (${enc})`);
      }
    },
  );
});
