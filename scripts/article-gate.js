#!/usr/bin/env node
"use strict";

/**
 * Publication gate for AI-written articles (new and refreshed).
 *
 * The articles are drafted by Azure OpenAI. Before anything is committed, a model from
 * another provider (Claude, Anthropic API) reads the French article like a cautious
 * Swiss lawyer: it checks the laws, articles, dates, thresholds and figures against
 * official sources (the article's own references first, then its own web searches),
 * and checks the topic against the articles already published.
 *
 * Exit 0: publish. Exit 1: blocked (the workflow fails, nothing is committed, and the
 * failure e-mail is the only notification). Any doubt blocks: a missing key, an API
 * error or an unreadable answer all count as "block".
 *
 * Usage:
 *   node scripts/article-gate.js --slug=<slug>      # one article (refresh workflow)
 *   node scripts/article-gate.js --new=<file>       # articles whose slug is not listed in <file>
 */

const fs = require("fs");
const path = require("path");

const ROOT = process.cwd();
const FR_FILE = process.env.ARTICLE_GATE_FILE || path.join(ROOT, "src", "translations", "fr", "ressources.json");
const MODEL = process.env.ARTICLE_GATE_MODEL || "claude-opus-5-5";
const MAX_CONTINUATIONS = 6;

const SYSTEM = `Tu es le dernier contrôle avant la publication d'un article sur ark-fid.ch, le site d'Ark Fiduciaire SA (fiduciaire à Genève). L'article paraît sous le nom d'un avocat associé : une erreur juridique publiée engage sa réputation. Personne ne relira après toi.

Ta mission, dans cet ordre :

1. Doublon. On te donne la liste des articles déjà publiés. Si l'article traite essentiellement du même sujet, pour le même lecteur, qu'un article existant (même s'il est formulé autrement), c'est un doublon : bloque et indique le slug existant. Un angle voisin mais distinct (autre public, autre question) n'est pas un doublon.

2. Exactitude. Repère chaque affirmation vérifiable : loi ou ordonnance citée (nom, abréviation, numéro RS), article de loi, date d'entrée en vigueur, délai, seuil, taux, montant, calcul, autorité compétente, procédure cantonale. Vérifie chacune avec des sources officielles : d'abord les références citées par l'article, puis tes propres recherches (fedlex.admin.ch, admin.ch, ge.ch, vd.ch, ch.ch, estv.admin.ch, bsv.admin.ch, seco.admin.ch, zefix.ch, kmu.admin.ch). Une source officielle introuvable ou illisible ne prouve rien : cherche une autre source officielle.

3. Prudence. L'article ne doit pas donner de conseil personnel présenté comme certain, ni présenter une lecture incertaine du droit comme acquise, ni promettre un résultat (fiscal, juridique) au lecteur.

Bloque si au moins un de ces cas se présente :
- doublon d'un article existant ;
- une affirmation contredite par une source officielle (loi inexistante, mauvais article, mauvaise date, mauvais seuil ou taux, calcul faux, champ d'application déformé) ;
- une affirmation juridique ou chiffrée importante que tu n'arrives à confirmer par aucune source officielle ;
- un conseil personnel ou une interprétation incertaine présentée comme sûre.

N'invente pas de problème : une formulation simplifiée mais juste, un choix éditorial, un style perfectible ne sont pas des motifs de blocage. Les détails sans portée juridique ni chiffrée ne bloquent pas.

Réponds uniquement avec le JSON demandé, en français. Pour chaque problème, cite mot pour mot le passage fautif, explique l'erreur en une ou deux phrases et donne l'URL de la source qui la montre (ou "" si aucune source ne confirme le passage).`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["verdict", "duplicate_of", "summary", "problems"],
  properties: {
    verdict: { type: "string", enum: ["publish", "block"] },
    duplicate_of: { type: "string" },
    summary: { type: "string" },
    problems: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["quote", "issue", "source"],
        properties: {
          quote: { type: "string" },
          issue: { type: "string" },
          source: { type: "string" },
        },
      },
    },
  },
};

function parseArgs(argv) {
  const out = {};
  for (const arg of argv) {
    const m = /^--([a-z-]+)=(.*)$/.exec(arg);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

function loadArticles() {
  const data = JSON.parse(fs.readFileSync(FR_FILE, "utf8"));
  return Array.isArray(data.Articles) ? data.Articles : [];
}

function pickTargets(articles, args) {
  if (args.slug) {
    const a = articles.find((x) => x.slug === args.slug);
    if (!a) throw new Error(`article ${args.slug} introuvable dans ${FR_FILE}`);
    return [a];
  }
  if (args.new) {
    const known = new Set(
      fs.readFileSync(args.new, "utf8").split("\n").map((s) => s.trim()).filter(Boolean),
    );
    return articles.filter((a) => a.slug && !known.has(a.slug));
  }
  throw new Error("usage: --slug=<slug> | --new=<file of existing slugs>");
}

function articleText(a) {
  const parts = [`# ${a.title || ""}`, a.description ? `Description : ${a.description}` : ""];
  if (Array.isArray(a.tags) && a.tags.length) parts.push(`Mots-clés : ${a.tags.join(", ")}`);
  parts.push("", a.content || "");
  if (Array.isArray(a.references) && a.references.length) {
    parts.push("", "Références déclarées :");
    for (const r of a.references) parts.push(`- ${r.labelKey || r.title || ""} ${r.url || ""}`.trim());
  }
  return parts.join("\n");
}

function existingList(articles, slug) {
  return articles
    .filter((a) => a.slug && a.slug !== slug)
    .map((a) => `- ${a.slug} : ${a.title || ""}`)
    .join("\n");
}

function getClient() {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY absent");
  const mod = require("@anthropic-ai/sdk");
  const Anthropic = mod.default || mod;
  return new Anthropic();
}

async function review(client, article, articles) {
  const user = `Articles déjà publiés (slug : titre) :\n${existingList(articles, article.slug)}\n\n---\n\nArticle à contrôler (slug : ${article.slug}) :\n\n${articleText(article)}`;
  const messages = [{ role: "user", content: user }];
  const params = {
    model: MODEL,
    max_tokens: 32000,
    system: SYSTEM,
    thinking: { type: "adaptive" },
    output_config: { effort: "high", format: { type: "json_schema", schema: SCHEMA } },
    tools: [
      { type: "web_search_20260209", name: "web_search", max_uses: 12 },
      { type: "web_fetch_20260209", name: "web_fetch", max_uses: 12, max_content_tokens: 40000 },
    ],
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
  };

  let response;
  for (let i = 0; i <= MAX_CONTINUATIONS; i++) {
    response = await client.beta.messages.stream({ ...params, messages }).finalMessage();
    if (response.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: response.content });
  }
  if (response.stop_reason === "refusal") throw new Error("le modèle a refusé la demande");
  if (response.stop_reason !== "end_turn") throw new Error(`arrêt inattendu : ${response.stop_reason}`);

  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  const verdict = JSON.parse(text);
  const u = response.usage || {};
  verdict.usage = `${u.input_tokens || 0} in + ${u.cache_read_input_tokens || 0} cache / ${u.output_tokens || 0} out`;
  return verdict;
}

function report(slug, v) {
  const lines = [`### ${v.verdict === "publish" ? "Publié" : "Bloqué"} : ${slug}`, "", v.summary || ""];
  if (v.duplicate_of) lines.push("", `Doublon de : ${v.duplicate_of}`);
  for (const p of v.problems || []) {
    lines.push("", `- « ${p.quote} »`, `  ${p.issue}${p.source ? ` (${p.source})` : ""}`);
  }
  if (v.usage) lines.push("", `_${MODEL}, ${v.usage}_`);
  return lines.join("\n");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const articles = loadArticles();
  const targets = pickTargets(articles, args);
  if (!targets.length) {
    console.log("Aucun nouvel article à contrôler.");
    return 0;
  }

  const client = getClient();
  let blocked = 0;
  const out = [];
  for (const a of targets) {
    let v;
    try {
      v = await review(client, a, articles);
    } catch (err) {
      v = { verdict: "block", duplicate_of: "", summary: `Contrôle impossible : ${err.message}`, problems: [] };
    }
    // A duplicate or any listed problem blocks, whatever the verdict field says.
    if (v.duplicate_of || (v.problems && v.problems.length)) v.verdict = "block";
    if (v.verdict !== "publish") blocked++;
    const text = report(a.slug, v);
    out.push(text);
    console.log(text + "\n");
  }

  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Contrôle avant publication\n\n${out.join("\n\n")}\n`);
  }
  return blocked ? 1 : 0;
}

if (require.main === module) {
  main().then(
    (code) => process.exit(code),
    (err) => {
      console.error(`Contrôle impossible : ${err.message}`);
      process.exit(1);
    },
  );
}

module.exports = { parseArgs, pickTargets, articleText, existingList, SCHEMA };
