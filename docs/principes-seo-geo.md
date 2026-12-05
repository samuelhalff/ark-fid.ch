# Principes SEO et GEO — ark-fid.ch, houle.ai, guide-assurance.ch, ridger.ch

Source canonique : `seo-suivi/docs/principes-seo-geo.md`. Copies identiques dans le dossier `docs/` de chaque site. Toute modification se fait ici, puis est recopiée.

Ce document part d'une liste de 30 conseils SEO/GEO publiée en décembre 2026. Chaque conseil a été lu de façon critique, au regard de la taille de nos sites, du marché suisse multilingue et de nos contraintes juridiques. Verdicts : **Adopté**, **Adapté**, **Rejeté**, **Déjà en place**.

## Règles qui priment sur tout le reste

1. **Exactitude avant visibilité.** Les contenus juridiques, fiscaux et d'assurance suivent la lecture prudente (droit incertain : interprétation prudente, signalée comme telle). Un chiffre cité doit avoir une source et une date.
2. **Les leads comptent, pas le trafic.** Une modification se juge sur les demandes reçues (GA4 `generate_lead`, PostHog, Odoo), pas sur les impressions.
3. **Petits volumes, conclusions prudentes.** ark-fid.ch fait environ 80 clics sur 28 jours. Une variation d'un ou deux clics ne prouve rien. On attend 4 à 6 semaines après une modification avant de juger, et on note chaque intervention dans `seo-suivi/data/interventions.jsonl`.
4. **Une page à la fois.** Boucle : l'agent propose, Sam approuve, on publie, on note dans le journal, on mesure. Jamais de vague de 40 pages.
5. **Aucune action externe sans Sam.** Démarchage, Reddit, e-mails à des auteurs, nouveaux profils : l'agent rédige, Sam publie ou envoie.
6. **Confidentialité.** Les données « propriétaires » publiées sont toujours agrégées et anonymisées : jamais de donnée d'un client, d'un dossier ou d'une facture.

## Phrases d'identité (validées par Sam le 2026-12-05)

Reprises mot pour mot (conseil 13). Les autres langues en sont des traductions fidèles.

- **Ark Fiduciaire** : « Ark Fiduciaire est une fiduciaire genevoise qui tient la comptabilité, la fiscalité, les salaires et l'administration des PME, des fondateurs et des particuliers en Suisse. »
- **houle** : « houle est un cabinet genevois indépendant de conseil et d'intégration en IA, qui choisit pour chaque usage le bon modèle, y compris des modèles hébergés en Suisse quand le secret ou les données l'exigent. »
- **Guide Assurance** : « Guide Assurance explique les assurances en Suisse romande à partir des données officielles et compare les primes LAMal sans recommander d'assureur. »
- **Ridger** : « Ridger est un multi-family office genevois qui coordonne, consolide et rend compte pour les familles et leurs structures, sans gérer d'actifs ni donner de conseil en placement. »

## Les 30 conseils, triés

### Search Console (1 à 6)

| # | Conseil | Verdict | Pour nous |
|---|---|---|---|
| 1 | Partir de GSC sur 16 mois : impressions fortes, CTR faible, aucune page qui répond | **Déjà en place** | `observatoire.py` calcule les pistes requête-page. Sur 16 mois, l'échantillon est utile ; sur 28 jours, il est trop maigre. |
| 2 | Regex des requêtes de 8 mots ou plus | **Adapté** | La regex du texte d'origine est mal échappée. Correcte : `^(?:\S+\s+){7,}\S+$`. Sur un petit site, GSC anonymise beaucoup de ces requêtes longues : on en verra peu. En français, on peut descendre à 6 mots ou plus. |
| 3 | Mettre la question en H2 et y répondre en deux phrases avec un fait concret | **Adopté, avec garde-fou** | Le fait est sourcé et daté. Une réponse juridique incertaine le dit. |
| 4 | Regex des comparaisons (« vs », « alternatives »…) | **Adapté** | Les termes anglais ne suffisent pas. Regex FR/DE/EN : `\b(vs|versus|ou bien|comparatif|comparer|comparaison|différence entre|meilleure?s?|alternatives?|au lieu de|plutôt que|Vergleich|vergleichen|Unterschied|oder|Alternative|statt|compare|difference between|instead of|better than)\b`. |
| 5 | Rafraîchir les pages en positions 4 à 20 avant d'écrire du neuf | **Adopté** | C'est notre priorité par défaut. On ne change ni le titre ni le H1 plus d'une fois toutes les 6 semaines sur une même page. |
| 6 | Maillage interne hebdomadaire : 3 à 5 liens vers les pages en positions 4 à 15, avec un tableau à valider | **Adapté** | Mensuel plutôt qu'hebdomadaire, vu nos volumes. Le tableau « source, ancre, cible, position » est obligatoire avant toute modification. Les ancres varient, pas de mot-clé exact répété partout. |

### Moteurs IA (7 à 11)

| # | Conseil | Verdict | Pour nous |
|---|---|---|---|
| 7 | Bing Webmaster > AI Performance : intentions et pages citées par Copilot | **Adapté, à vérifier** | Non accessible par notre clé API à ce jour. Contrôle manuel mensuel par Sam ; à automatiser si Bing publie un point d'accès. |
| 8 | 30 questions d'acheteur posées chaque semaine à 5 moteurs, notées nommé / cité / recommandé / absent | **Déjà en place, en partie** | Le module GEO de seo-suivi le fait avec gpt-4.1 et Claude, plafond 50 USD/mois. Gemini, Perplexity et Google AI ne seront ajoutés qu'avec l'accord budgétaire de Sam. Les réponses API ne reflètent pas exactement les interfaces grand public. |
| 9 | Garder toutes les URL citées par les modèles ; être mentionné dans les listes qu'ils citent | **Déjà en place** | Les domaines cités sont collectés. Ils alimentent la liste de démarchage, avec l'écart Common Crawl et les mentions sans lien. |
| 10 | llms.txt à la racine et version markdown de chaque page | **Adapté** | llms.txt existe sur les 4 sites : on le garde à jour, c'est peu coûteux. **Rejeté** : les copies markdown de chaque page. Aucun moteur majeur ne s'est engagé à lire llms.txt (Google a dit qu'il ne s'en sert pas), l'affirmation « le markdown est mieux repris » n'est pas démontrée, et des doublons à maintenir créent un risque d'incohérence. |
| 11 | Ne pas bloquer GPTBot, ClaudeBot, PerplexityBot, Google-Extended ; pas de page vide rendue côté client | **Déjà en place** | Vérifié le 2026-12-05 : les 4 robots.txt autorisent ces robots un par un. Next.js rend côté serveur. À recontrôler en lisant le code source (pas la page affichée) après chaque refonte. |

### Contenu de page (12 à 19)

| # | Conseil | Verdict | Pour nous |
|---|---|---|---|
| 12 | Prix, preuves et témoignages dans le HTML brut ; vraies balises `<nav>`, `<header>`, `<button>` | **Adopté** | Les tarifs d'Ark doivent être lisibles sans JavaScript. |
| 13 | Une phrase unique qui dit ce qu'on fait, identique partout | **Adopté, priorité haute** | Une phrase par marque, validée par Sam, reprise mot pour mot sur le site, LinkedIn, Google Business Profile, local.ch, Zefix et Moneyhouse (le but social reste le texte légal). |
| 14 | Pas de slogans : « un [catégorie] qui fait [tâche] pour [qui] », et pour qui ce n'est pas | **Adopté** | Dire aussi qui n'est pas client, par exemple les mandats qu'Ark ne prend pas. |
| 15 | Page comparative : la question de l'acheteur en premier H2, un compromis honnête, dire quand le concurrent gagne | **Adapté** | Pour Ark (fiduciaire) et Ridger, la publicité comparative qui nomme un concurrent doit rester exacte et non trompeuse (LCD, art. 3 al. 1 let. e). Préférer les comparaisons de formules ou de statuts (SA ou Sàrl, fiduciaire ou expert-comptable indépendant) aux comparaisons nominatives. houle.ai peut comparer des outils nommés. |
| 16 | Une page par cas d'usage étroit qu'on peut gagner | **Adopté** | Uniquement là où on a une vraie expérience et des chiffres réels, par exemple « comptabilité d'une Sàrl à Genève sans employé ». Sinon c'est une page mince (voir 18). |
| 17 | Publier ce qu'on est seul à avoir, daté « en date de [mois année] » | **Adopté, priorité haute** | Atouts : statistiques immobilières genevoises Mutatio (agrégées), barèmes fiscaux et calculateurs, primes LAMal pour guide-assurance. Toujours agrégé, jamais de données clients. |
| 18 | Supprimer les pages minces ou qui se chevauchent | **Adopté** | Redirection 301 vers la page qui reste, jamais un 404 sec. Voir `ark-fid.ch/docs/content-cleanup-plan.md`. |
| 19 | Pages programmatiques seulement avec un gabarit serré et un contenu unique | **Adopté** | Pages LBA et outils : une vraie réponse par URL, maillage interne intégré. |

### Hors du site et mesure (20 à 30)

| # | Conseil | Verdict | Pour nous |
|---|---|---|---|
| 20 | Reddit | **Adapté, faible priorité** | Peu pertinent pour une fiduciaire genevoise. Possible pour guide-assurance (r/geneva, r/askswitzerland, frontaliers), de la main de Sam, sans lien parachuté. Jamais de faux comptes. |
| 21 | Vidéo comparative sur YouTube | **Reporté** | Coût élevé, à revoir quand le reste tourne. |
| 22 | Profils identiques (GitHub, Crunchbase, G2, Product Hunt) | **Adapté** | Pour nous : Google Business Profile, local.ch, search.ch, pagesdor.ch, LinkedIn, Moneyhouse. G2 ou Product Hunt seulement pour houle.ai. L'écart Common Crawl confirme local.ch et pagesdor.ch. |
| 23 | Demander l'indexation après chaque publication | **Adapté** | Google n'offre pas d'API pour cela (l'API d'indexation est réservée aux offres d'emploi). IndexNow couvre Bing. Demande manuelle dans GSC seulement pour les pages importantes ; le sitemap suffit pour le reste. |
| 24 | Suivre les visites venues d'IA comme un canal distinct ; demander aux leads ce qu'ils ont tapé | **Déjà en place, en partie** | Le canal IA existe (`canaux.py`). À faire : un champ facultatif « comment nous avez-vous trouvés ? » dans les formulaires. |
| 25 | Tester l'installation par un agent de code | **Non applicable** | — |
| 26 | Boucle hebdomadaire : un site, une page, un journal | **Adopté** | Le rythme de modification est hebdomadaire ; la mesure se fait sur 4 à 6 semaines. |
| 27 | Ne pas publier d'articles IA en masse | **Adopté, avec écart à corriger** | ark-fid.ch publie automatiquement des articles IA deux fois par mois (`ai-ressources-twice-monthly.yml`). À auditer : cannibalisation, pages minces, exactitude juridique. Option : passer en brouillon validé par Sam. |
| 28 | Écrire aux auteurs des listes que citent les modèles | **Adopté, par Sam** | L'agent prépare le texte exact et la preuve ; Sam envoie. |
| 29 | Tester nos propres requêtes de marque ; corriger les faux prix | **Adopté** | Ajouter au panel GEO des requêtes de marque (prix, services, adresse) et comparer avec le site. |
| 30 | Mettre à jour les pages clés tous les 30 à 90 jours, avec les dates écrites dans la page | **Adapté** | Seulement si le contenu change vraiment : prix, barèmes, lois. Changer la date sans changer le fond est une fausse fraîcheur, et c'est interdit. |

## Ce que la liste oublie

- **Google Business Profile et avis.** Pour une fiduciaire à Genève, c'est souvent le premier levier local. Fiche complète, catégories exactes, avis réels demandés aux clients satisfaits, jamais achetés.
- **Expertise visible.** Auteur nommé, titres professionnels (expert fiduciaire, avocat, brevet fédéral), affiliation à un OAR LBA. C'est ce qui fait citer une page juridique.
- **Multilingue.** hreflang correct, traductions réelles et non automatiques non relues, et la même phrase d'identité dans chaque langue.
- **Performance.** Core Web Vitals sous budget ; voir le report de PostHog sur guide-assurance pour le TBT.
- **Données structurées exactes.** Organization, LocalBusiness, FAQ seulement si la FAQ est visible. Voir `ark-fid.ch/docs/geo-structured-data-suite.md`.
- **Cohérence avec le registre.** Raison sociale, adresse et UID identiques à Zefix partout.

## Où c'est automatisé

- **seo-suivi** : GSC et GA4 en direct, pistes requête-page, panel GEO, canal IA, backlinks (Bing, PostHog, Common Crawl, mentions), e-mail du lundi.
- **À la main, par Sam** : Bing AI Performance, demandes d'indexation, profils, démarchage.
