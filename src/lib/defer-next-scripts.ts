/**
 * LCP mobile : les scripts de Next (chunks async du <head>, runtime webpack et son préchargement) ne partent
 * qu'après le premier rendu de contenu (FCP), la première interaction ou 3 s au plus tard, au lieu de
 * concurrencer la CSS et les polices du premier écran. Lighthouse (lantern) compte dans le LCP toute requête
 * lancée avant lui : les ~200 Ko de JS de React/Next le repoussaient au-delà de 2,5 s.
 *
 * Même liste de scripts, mêmes attributs, chargement async comme avant : l'hydratation est seulement décalée.
 * Les données RSC en ligne (self.__next_f.push) et les autres scripts en ligne restent à leur place.
 * Avant l'hydratation, aucune action n'est perdue : un clic sur un bouton est mis en attente puis rejoué,
 * un envoi de formulaire est retenu puis relancé, et les champs modifiés sont signalés à React.
 *
 * Ce module est pur (aucune dépendance Node) : la réécriture du flux HTML est branchée côté serveur par
 * `defer-next-scripts-node.ts`, appelé depuis `instrumentation.ts`. Les pages sont toutes dynamiques (nonce
 * CSP par requête) : une réécriture après `next build` ne les couvrirait pas.
 */

export const DEFER_MARK = "ark-defer-js";

/**
 * Script inséré, ES5, exécuté une fois par page. `__arkJs.push([src, id, integrity, crossOrigin])`.
 * Avant l'hydratation de chaque élément (clé `__reactProps$` posée par React) :
 * - clic sur un bouton : retenu (chaque clic, dans l'ordre), rejoué quand CE bouton est hydraté ;
 * - saisie (événements input/change) : dernière valeur notée, remise et signalée à React quand CE champ est
 *   hydraté ;
 * - envoi de formulaire : retenu tant que CE formulaire n'est pas hydraté, et aussi quand React ne l'a pas
 *   pris en charge (écouteur en bulle sur window : envoi non empêché d'un formulaire sans `action`, cas d'un
 *   arbre hydraté mais pas encore validé) ; jamais d'envoi natif qui mettrait les champs dans l'URL. Relancé
 *   une fois ses champs et boutons en attente rejoués.
 * Clics et saisies ne sont retenus qu'avant l'hydratation du <body> : ensuite React rejoue lui-même les
 * événements des zones encore déshydratées, et un bouton hors React (contenu HTML injecté) n'est jamais bloqué.
 * Le rejeu est marqué (`rj`) pour ne pas être pris pour une action directe.
 * Une action faite en direct sur un élément déjà hydraté annule ce qui était en attente pour lui (pas de
 * valeur ancienne réécrite, pas de double envoi). Après 20 s, ce qui n'est toujours pas hydraté est abandonné.
 */
export const DEFER_LOADER = `(function(w,d){var c=d.currentScript,n=c&&c.nonce,s=0,f=0,h=0,a=[],q=[],m=[],ti=0,tk=0,rj=0;
function load(x){var e=d.createElement("script");e.src=x[0];if(x[1])e.id=x[1];if(x[2])e.integrity=x[2];if(x[3])e.crossOrigin=x[3];if(n)e.nonce=n;e.async=true;d.head.appendChild(e)}
w.__arkJs={push:function(){for(var i=0;i<arguments.length;i++){if(f)load(arguments[i]);else a.push(arguments[i])}}};
function go(){if(f)return;f=1;for(var i=0;i<a.length;i++)load(a[i]);a=[];veille()}
function une(){if(!s){s=1;setTimeout(go,0)}}
function pret(e){for(var k in e)if(k.indexOf("__reactProps$")===0)return 1;return 0}
function sans(l,t,k){for(var i=l.length-1;i>=0;i--)if(l[i][k]===t)l.splice(i,1)}
function ecoute(ev){une();if(rj)return;var t=ev.target,y=ev.type;if(!t||!t.closest)return;
if(y==="click"){if(h)return;var b=t.closest("button,[role=button]");if(!b||b.disabled||b.type==="submit")return;if(pret(b))sans(q,b,"b");else{ev.preventDefault();ev.stopImmediatePropagation();q.push({b:b});veille()}}
else if(y==="submit"){if(pret(t))sans(q,t,"f");else retenir(ev,t)}
else if((y==="input"||y==="change")&&/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)){sans(m,t,"e");if(!h&&!pret(t)){m.push({e:t,v:t.value,c:t.checked});veille()}}}
function retenir(ev,t){ev.preventDefault();sans(q,t,"f");q.push({f:t});veille()}
["click","submit","input","change","keydown","pointerdown","touchstart"].forEach(function(t){d.addEventListener(t,ecoute,true)});
w.addEventListener("submit",function(ev){var t=ev.target;if(!rj&&!ev.defaultPrevented&&t&&t.tagName==="FORM"&&!t.hasAttribute("action"))retenir(ev,t)});
function dans(fo,i){for(var j=0;j<m.length;j++)if(fo.contains(m[j].e))return 1;for(var k=0;k<i;k++)if(q[k].b&&fo.contains(q[k].b))return 1;return 0}
function rejouer(){for(var i=0;i<m.length;i++){var x=m[i],e=x.e,k=e.type==="checkbox"||e.type==="radio";if(!e.isConnected){m.splice(i--,1);continue}if(!pret(e))continue;m.splice(i--,1);
if(k)e.checked=x.c;else e.value=x.v;var r=e._valueTracker;if(r)r.setValue(k?String(!x.c):"\\u0000");rj=1;try{e.dispatchEvent(new Event(e.tagName==="SELECT"?"change":k?"click":"input",{bubbles:true}))}finally{rj=0}}
for(var j=0;j<q.length;j++){var y=q[j],el=y.b||y.f;if(!el.isConnected){q.splice(j--,1);continue}if(!pret(el)||y.f&&dans(el,j))continue;q.splice(j--,1);
rj=1;try{if(y.b)el.click();else if(el.requestSubmit)el.requestSubmit();else el.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}))}finally{rj=0}}}
function tic(){if(!h&&pret(d.body)){h=1;d.documentElement.setAttribute("data-ark-js","1")}if(h)rejouer();if(++tk>400){m=[];q=[]}if(tk>400||h&&!m.length&&!q.length){clearInterval(ti);ti=0}}
function veille(){if(f&&!ti){tk=0;ti=setInterval(tic,50)}}
try{new PerformanceObserver(function(l){if(l.getEntries().some(function(e){return e.name==="first-contentful-paint"}))une()}).observe({type:"paint",buffered:true})}catch(e){}
setTimeout(une,3000)})(self,document)`;

const CHUNK_SRC_RE = /^\/_next\/static\/chunks\/[A-Za-z0-9_\-./%[\]~]+\.js$/;
const SAFE_VALUE_RE = /^[A-Za-z0-9+/=_\-.:]*$/;
const TAG_RE = /<script\b([^<>]*)><\/script>|<link\b([^<>]*?)\/?>/g;
const ATTR_RE = /\s+([A-Za-z][\w:-]*)(?:="([^"]*)")?/g;
const SCRIPT_ATTRS = new Set(["src", "async", "nonce", "id", "integrity", "crossorigin"]);
const LINK_ATTRS = new Set(["rel", "as", "fetchpriority", "nonce", "href", "integrity", "crossorigin"]);
/** Au-delà, la fin du morceau n'est pas une balise visée (balise coupée entre deux morceaux du flux). */
const MAX_HELD = 1024;

type Attrs = Map<string, string>;

function parseAttrs(raw: string, allowed: Set<string>): Attrs | null {
  const attrs: Attrs = new Map();
  let rest = raw;
  ATTR_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ATTR_RE.exec(raw))) {
    const name = m[1].toLowerCase();
    if (!allowed.has(name)) return null;
    const value = m[2] ?? "";
    if (name !== "src" && name !== "href" && !SAFE_VALUE_RE.test(value)) return null;
    attrs.set(name, value);
    rest = rest.replace(m[0], "");
  }
  return rest.trim() === "" ? attrs : null;
}

type Entry = [string, string, string, string];

/** Script de Next à différer : chunk async de /_next/static/chunks (le polyfill noModule n'est pas visé). */
function scriptEntry(raw: string): { entry: Entry; nonce: string } | null {
  const attrs = parseAttrs(raw, SCRIPT_ATTRS);
  if (!attrs || !attrs.has("async")) return null;
  const src = attrs.get("src") ?? "";
  if (!CHUNK_SRC_RE.test(src)) return null;
  return {
    entry: [src, attrs.get("id") ?? "", attrs.get("integrity") ?? "", attrs.get("crossorigin") ?? ""],
    nonce: attrs.get("nonce") ?? "",
  };
}

/** Préchargement bas niveau du runtime webpack : il lancerait le téléchargement avant le premier rendu. */
function isScriptPreload(raw: string): boolean {
  const attrs = parseAttrs(raw, LINK_ATTRS);
  return Boolean(
    attrs &&
      attrs.get("rel") === "preload" &&
      attrs.get("as") === "script" &&
      CHUNK_SRC_RE.test(attrs.get("href") ?? ""),
  );
}

const jsonForScript = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

/**
 * Réécriture en flux d'un document HTML de Next : `push` reçoit les morceaux dans l'ordre et rend le texte à
 * envoyer ; `flush` rend ce qui reste en fin de document. Une balise coupée entre deux morceaux est retenue
 * jusqu'au suivant. Chaque groupe de scripts retirés est remplacé, à la place du premier, par un script en
 * ligne (même nonce) ; le premier groupe du document porte le chargeur.
 */
export class NextScriptDeferrer {
  private held = "";
  private loaderSent = false;
  removed = 0;

  push(text: string): string {
    let input = this.held + text;
    this.held = "";
    // Retenue : balise ouverte non fermée (`<scr`), ou script ouvert sans son `</script>`.
    let cut = -1;
    const lt = input.lastIndexOf("<");
    if (lt >= 0 && input.indexOf(">", lt) < 0) cut = lt;
    const sc = input.lastIndexOf("<script");
    if (sc >= 0 && input.indexOf("</script>", sc) < 0) cut = cut < 0 ? sc : Math.min(cut, sc);
    if (cut >= 0 && input.length - cut <= MAX_HELD) {
      this.held = input.slice(cut);
      input = input.slice(0, cut);
    }
    return this.rewrite(input);
  }

  flush(): string {
    const rest = this.held;
    this.held = "";
    return this.rewrite(rest);
  }

  private rewrite(input: string): string {
    if (!input.includes("/_next/static/chunks/")) return input;
    const entries: Entry[] = [];
    let nonce = "";
    const MARK = "\u0000ark-defer\u0000";
    const out = input.replace(TAG_RE, (tag, scriptAttrs?: string, linkAttrs?: string) => {
      if (scriptAttrs !== undefined) {
        const found = scriptEntry(scriptAttrs);
        if (!found) return tag;
        if (entries.length && found.nonce !== nonce) return tag;
        nonce = found.nonce;
        entries.push(found.entry);
        return entries.length === 1 ? MARK : "";
      }
      return linkAttrs !== undefined && isScriptPreload(linkAttrs) ? "" : tag;
    });
    if (!entries.length) return out;
    this.removed += entries.length;
    const nonceAttr = nonce ? ` nonce="${nonce}"` : "";
    const call = `self.__arkJs.push.apply(self.__arkJs,${jsonForScript(entries)})`;
    const script = this.loaderSent
      ? `<script${nonceAttr}>${call}</script>`
      : `<script id="${DEFER_MARK}"${nonceAttr}>${DEFER_LOADER};${call}</script>`;
    this.loaderSent = true;
    return out.replace(MARK, () => script);
  }
}

/** Réécriture d'un document complet (tests, pages déjà en mémoire). */
export function deferNextScripts(html: string): string {
  const d = new NextScriptDeferrer();
  return d.push(html) + d.flush();
}
