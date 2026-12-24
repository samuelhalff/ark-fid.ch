/**
 * Branchement serveur de `defer-next-scripts.ts` (voir l'en-tête de ce module pour le but).
 *
 * Où : le serveur autonome de Next (`node server.js`, standalone) rend toutes les pages à la demande (nonce CSP
 * par requête), en flux. Il n'existe pas d'option Next pour différer ses scripts, et le middleware ne voit pas le
 * corps des pages. La réécriture se fait donc sur la réponse HTTP elle-même, installée une fois au démarrage par
 * `instrumentation.ts` (même processus que le rendu, aucun changement de déploiement).
 *
 * Comment : pour chaque requête GET de document (ni RSC ni préchargement), `res.write` et `res.end` deviennent des
 * accesseurs sur l'instance. Tant que la réponse n'est pas du HTML, ils rendent la fonction d'origine : la
 * compression de Next, installée au début de la requête, capture donc l'écriture brute vers le socket et
 * s'enregistre « en dessous » via l'accesseur. Une fois le Content-Type text/html posé par le rendu, ils rendent
 * l'écriture réécrite, qui passe le texte décodé (UTF-8, morceaux coupés gérés) au réécriveur puis à la
 * compression. Toute autre réponse (RSC, JSON, images, fichiers statiques) passe telle quelle.
 *
 * Encodage : seule une réponse sans Content-Encoding (ou « identity ») posé par l'application est réécrite ; un
 * corps déjà encodé (gzip, br…) passe octet pour octet. La décision se prend à l'envoi des en-têtes, avant que la
 * compression de Next ne pose son propre Content-Encoding (Next envoie les en-têtes avant le premier morceau) :
 * `writeHead` devient lui aussi un accesseur, appelé avant l'écouteur d'en-têtes de la compression. Sur une réponse
 * réécrite, ETag, Content-Length et Content-MD5 sont retirés (ils décrivaient le corps d'origine).
 *
 * Interrupteur : ARK_DEFER_JS=0 désactive l'installation (retour au comportement de Next).
 */
import http from "node:http";
import { StringDecoder } from "node:string_decoder";

import { NextScriptDeferrer } from "./defer-next-scripts";

const INSTALLED = Symbol.for("ark.deferNextScripts.installed");
const RAW_WRITE = http.ServerResponse.prototype.write as unknown as WriteFn;

type WriteFn = (chunk?: unknown, encoding?: unknown, cb?: unknown) => boolean;
type EndFn = (chunk?: unknown, encoding?: unknown, cb?: unknown) => http.ServerResponse;
type WriteHeadFn = (...args: unknown[]) => http.ServerResponse;

/** En-têtes qui décrivent le corps d'origine : faux une fois le HTML réécrit. */
const STALE_ON_REWRITE = ["content-length", "etag", "content-md5"] as const;

function isDocumentRequest(req: http.IncomingMessage): boolean {
  if (req.method !== "GET") return false;
  const h = req.headers;
  if (h["rsc"] || h["next-router-prefetch"] || h["next-router-state-tree"]) return false;
  const url = req.url ?? "";
  if (url.startsWith("/_next/") || url.startsWith("/api/")) return false;
  const accept = String(h["accept"] ?? "");
  return accept === "" || accept.includes("text/html") || accept.includes("*/*");
}

function toBuffer(chunk: unknown, encoding: unknown): Buffer {
  if (Buffer.isBuffer(chunk)) return chunk;
  if (typeof chunk === "string") return Buffer.from(chunk, typeof encoding === "string" ? (encoding as BufferEncoding) : "utf8");
  if (chunk instanceof Uint8Array) return Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
  return Buffer.from(String(chunk ?? ""));
}

/** Installe la réécriture sur une réponse. Exporté pour les tests. */
export function wrapResponse(req: http.IncomingMessage, res: http.ServerResponse): void {
  if (!isDocumentRequest(req)) return;
  const below: { write: WriteFn; end: EndFn } = {
    write: res.write as unknown as WriteFn,
    end: res.end as unknown as EndFn,
  };
  let mode: "idle" | "rewrite" | "pass" = "idle";
  const decoder = new StringDecoder("utf8");
  const deferrer = new NextScriptDeferrer();

  const htmlType = () => /^text\/html/i.test(String(res.getHeader("content-type") ?? ""));
  const isHtml = () => mode === "rewrite" || (mode === "idle" && htmlType() && res.statusCode !== 304 && res.statusCode !== 206);

  /** Décide une fois, avant l'envoi des en-têtes si possible : réécrire, ou laisser passer tel quel. */
  const decide = () => {
    if (mode !== "idle") return;
    const encoding = String(res.getHeader("content-encoding") ?? "identity").trim().toLowerCase();
    if (
      !htmlType() ||
      res.statusCode === 206 ||
      res.statusCode === 304 ||
      res.hasHeader("content-range") ||
      // Corps déjà encodé par l'application : le décoder en UTF-8 le corromprait.
      (encoding !== "" && encoding !== "identity") ||
      // En-têtes partis sans passer par ici : encodage d'origine inconnu, rien n'est touché.
      res.headersSent
    ) {
      mode = "pass";
      return;
    }
    for (const name of STALE_ON_REWRITE) res.removeHeader(name);
    mode = "rewrite";
  };

  const start = decide;

  // writeHead : appelé par flushHeaders/_implicitHeader, avant l'écouteur d'en-têtes de la compression (qui
  // s'enregistre « en dessous » via le setter et rappelle cette fonction : le second appel va au writeHead d'origine).
  const originalWriteHead = res.writeHead as unknown as WriteHeadFn;
  let belowWriteHead: WriteHeadFn = originalWriteHead;
  let inWriteHead = false;
  const writeHead: WriteHeadFn = function (...args) {
    if (inWriteHead) return originalWriteHead.apply(res, args);
    inWriteHead = true;
    try {
      if (mode === "idle" && !res.headersSent) {
        const last = args[args.length - 1];
        if (Array.isArray(last)) {
          mode = "pass"; // en-têtes bruts : rien n'est touché
        } else if (last && typeof last === "object") {
          // En-têtes passés à writeHead : posés d'abord, pour décider sur l'état complet.
          for (const [name, value] of Object.entries(last as Record<string, unknown>)) {
            if (value !== undefined) res.setHeader(name, value as string | number | readonly string[]);
          }
          args = args.slice(0, -1);
        }
        if (typeof args[0] === "number") res.statusCode = args[0];
        decide();
      }
      return belowWriteHead.apply(res, args);
    } finally {
      inWriteHead = false;
    }
  };

  const write: WriteFn = function (this: http.ServerResponse, chunk, encoding, cb) {
    start();
    if (mode === "pass") return below.write.call(res, chunk, encoding, cb);
    const callback = typeof encoding === "function" ? encoding : cb;
    const out = deferrer.push(decoder.write(toBuffer(chunk, encoding)));
    if (!out) {
      if (typeof callback === "function") process.nextTick(callback as () => void);
      return true;
    }
    const buf = Buffer.from(out, "utf8");
    // Sans compression, le rappel suit l'écriture sur le socket. La compression de Next ne prend que
    // (chunk, encoding) : le rappel est alors appelé après la remise au compresseur (Next n'en passe pas).
    if (below.write === RAW_WRITE) return below.write.call(res, buf, undefined, callback);
    const ok = below.write.call(res, buf);
    if (typeof callback === "function") process.nextTick(callback as () => void);
    return ok;
  };

  const end: EndFn = function (this: http.ServerResponse, chunk, encoding, cb) {
    start();
    if (mode === "pass") return below.end.call(res, chunk, encoding, cb);
    let callback = cb;
    let data = chunk;
    if (typeof chunk === "function") {
      callback = chunk;
      data = undefined;
    } else if (typeof encoding === "function") {
      callback = encoding;
    }
    const text = (data === undefined || data === null ? "" : decoder.write(toBuffer(data, encoding))) + decoder.end();
    const out = deferrer.push(text) + deferrer.flush();
    // La compression de Next n'accepte pas de rappel en premier argument : le rappel suit l'événement finish.
    if (typeof callback === "function") res.once("finish", callback as () => void);
    return out ? below.end.call(res, Buffer.from(out, "utf8")) : below.end.call(res);
  };

  Object.defineProperty(res, "writeHead", {
    configurable: true,
    get: () => writeHead,
    set: (fn: WriteHeadFn) => {
      belowWriteHead = fn;
    },
  });
  Object.defineProperty(res, "write", {
    configurable: true,
    get: () => (isHtml() ? write : below.write),
    set: (fn: WriteFn) => {
      below.write = fn;
    },
  });
  Object.defineProperty(res, "end", {
    configurable: true,
    get: () => (isHtml() ? end : below.end),
    set: (fn: EndFn) => {
      below.end = fn;
    },
  });
}

/** Installation globale, une seule fois par processus : chaque requête HTTP reçue passe par `wrapResponse`. */
export function installDeferNextScripts(): boolean {
  if (process.env.ARK_DEFER_JS === "0") return false;
  const proto = http.Server.prototype as unknown as Record<string | symbol, unknown> & {
    emit: (this: http.Server, event: string | symbol, ...args: unknown[]) => boolean;
  };
  if (proto[INSTALLED]) return true;
  proto[INSTALLED] = true;
  const emit = proto.emit;
  proto.emit = function (this: http.Server, event: string | symbol, ...args: unknown[]) {
    if (event === "request") {
      try {
        wrapResponse(args[0] as http.IncomingMessage, args[1] as http.ServerResponse);
      } catch (error) {
        console.error("[defer-next-scripts] réponse laissée telle quelle :", error);
      }
    }
    return emit.call(this, event, ...args);
  };
  return true;
}
