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
 * Interrupteur : ARK_DEFER_JS=0 désactive l'installation (retour au comportement de Next).
 */
import http from "node:http";
import { StringDecoder } from "node:string_decoder";

import { NextScriptDeferrer } from "./defer-next-scripts";

const INSTALLED = Symbol.for("ark.deferNextScripts.installed");
const RAW_WRITE = http.ServerResponse.prototype.write as unknown as WriteFn;

type WriteFn = (chunk?: unknown, encoding?: unknown, cb?: unknown) => boolean;
type EndFn = (chunk?: unknown, encoding?: unknown, cb?: unknown) => http.ServerResponse;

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

  const isHtml = () =>
    mode === "rewrite" ||
    (mode === "idle" && /^text\/html/i.test(String(res.getHeader("content-type") ?? "")) && res.statusCode !== 304 && res.statusCode !== 206);

  const start = () => {
    if (mode !== "idle") return;
    // Réponse partielle (Range) ou longueur déjà envoyée : octets transmis tels quels.
    if (res.statusCode === 206 || res.hasHeader("content-range") || (res.headersSent && res.hasHeader("content-length"))) {
      mode = "pass";
      return;
    }
    if (!res.headersSent) res.removeHeader("content-length");
    mode = "rewrite";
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
