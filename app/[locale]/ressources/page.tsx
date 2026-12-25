import React from "react";
import { type Metadata } from "next";
import { headers } from "next/headers";
import { Suspense } from "react";
import FAQSection from "./components/FAQSection";
import ContactSection from "./articles/components/ContactSection";
import ProgressiveResourceGrid from "./components/ProgressiveResourceGrid";
import { notFound } from "next/navigation";
import { generateMetadataForPage } from "@/src/lib/metadata";
import { getTranslations, isValidLocale, type Locale } from "@/src/lib/i18n";
import { buildInternalUrl } from "@/src/lib/paths";
import PageHero from "@/src/components/site/page-hero";
import SectionHeading from "@/src/components/site/section-heading";
import Reveal from "@/src/components/motion/reveal";
import { CaretDown } from "@phosphor-icons/react/dist/ssr";
import {
  buildResourceCategories,
  fallbackCategoryLabel,
  type ResourceCategoryId,
  type ResourceCategoryLabels,
} from "@/src/lib/resourceCategories";
import { loadRessourcesData } from "@/src/lib/ressources";
import { isArticleRenderable } from "@/src/lib/articles";

type ArticlesSearchParams = Record<string, string | string[] | undefined>;

interface RessourceArticle {
  slug: string;
  title: string;
  description: string;
  author?: string;
  date?: string;
  category?: string;
  tags?: string[];
  series?: string;
}

interface FAQEntry {
  q: string;
  a: string;
}

interface FAQContent {
  Title?: string;
  Items?: FAQEntry[];
}

interface RessourcesLinks {
  Accounting?: string;
  Tax?: string;
  Payroll?: string;
}

interface RessourcesData {
  IntroTitle?: string;
  IntroLead?: string;
  IntroText?: string;
  IntroShort?: string;
  ArticlesShort?: string;
  ArticlesTitle?: string;
  LoadMoreArticles?: string;
  ShowAllArticles?: string;
  ReadArticle?: string;
  By?: string;
  Published?: string;
  Categories?: ResourceCategoryLabels;
  Articles: RessourceArticle[];
  FAQ?: FAQContent;
  Links?: RessourcesLinks;
  Contact?: {
    Title?: string;
    Description?: string;
    ButtonText?: string;
  };
}

function stripMarkdown(input: string) {
  return input
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_#>~-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function loadRessources(locale: Locale): Promise<RessourcesData> {
  try {
    const data = loadRessourcesData(locale) as Partial<RessourcesData> & {
      Files?: unknown;
      Articles?: unknown;
    };
    const normalizeArticles = (input: unknown): RessourceArticle[] => {
      if (!Array.isArray(input)) return [];
      return input.filter((article): article is RessourceArticle => {
        if (!article || typeof article !== "object") return false;
        const candidate = article as Partial<RessourceArticle>;
        return Boolean(
          candidate.slug && candidate.title && candidate.description
        );
      });
    };
    const normalizeFaq = (input: unknown): FAQContent | undefined => {
      if (!input || typeof input !== "object") return undefined;
      const faq = input as { Title?: unknown; Items?: unknown };
      const items = Array.isArray(faq.Items)
        ? faq.Items.filter((entry): entry is FAQEntry => {
            if (!entry || typeof entry !== "object") return false;
            const candidate = entry as Partial<FAQEntry>;
            return Boolean(candidate.q && candidate.a);
          })
        : undefined;
      return {
        Title: typeof faq.Title === "string" ? faq.Title : undefined,
        Items: items,
      };
    };

    return {
      IntroTitle: data.IntroTitle,
      IntroLead: data.IntroLead,
      IntroText: data.IntroText,
      IntroShort: data.IntroShort,
      ArticlesShort: data.ArticlesShort,
      ArticlesTitle: data.ArticlesTitle,
      LoadMoreArticles: data.LoadMoreArticles,
      ShowAllArticles: data.ShowAllArticles,
      ReadArticle: data.ReadArticle,
      By: data.By,
      Published: data.Published,
      Categories: data.Categories,
      Articles: normalizeArticles(data.Articles),
      FAQ: normalizeFaq(data.FAQ),
      Links: data.Links,
      Contact: data.Contact,
    };
  } catch (error) {
    if (locale !== "fr") {
      return loadRessources("fr");
    }
    notFound();
  }
}

export const dynamic = "force-dynamic";

export default async function RessourcesPage(
  props: {
    params: Promise<{ locale: string }>;
  }
) {
  const params = await props.params;
  const nonce = (await headers()).get("x-nonce") || undefined;
  const requestedLocale = params?.locale;
  const locale: Locale = isValidLocale(requestedLocale)
    ? requestedLocale
    : "fr";
  const tNav = await getTranslations(locale, "navbar");
  const tRessources = await getTranslations(locale, "ressources");

  const ressources = await loadRessources(locale);
  const ressourcesFr =
    locale === "fr" ? ressources : await loadRessources("fr");

  const articlesLocale = ressources.Articles;
  const articlesFr = ressourcesFr.Articles;
  const articlesMap = new Map(
    articlesLocale.map((article) => [article.slug, article])
  );
  // Only articles whose page renders in this locale: a data report (series)
  // without a local version, or a copy identical to the French one, is a 404 there.
  const articlesCanonical = [...articlesFr]
    .filter((article) => !article.series || articlesMap.has(article.slug))
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
    .filter((article) => isArticleRenderable(locale, article.slug))
    .map((article) => articlesMap.get(article.slug) ?? article);

  const labels = {
    ReadArticle: ressources.ReadArticle || "Read Article",
    By: ressources.By || "By",
    Published: ressources.Published || "Published on",
  };
  const categoryLabels: ResourceCategoryLabels = ressources.Categories || {
    all: locale === "fr" ? "Tous" : "All",
    accounting: locale === "fr" ? "Comptabilité" : "Accounting",
    tax: locale === "fr" ? "Fiscalité" : "Tax",
    payroll: locale === "fr" ? "Paie" : "Payroll",
    corporate: locale === "fr" ? "Sociétés" : "Corporate",
    international: "International",
    digital: "Digital",
  };

  const links = ressources.Links || {};
  const resourcesLabel = (tNav("Ressources") as string) || "Resources";
  const articleCategories = buildResourceCategories(
    articlesCanonical,
    categoryLabels,
  );
  const articlesByCategory = articleCategories.items
    .map((category) => ({
      ...category,
      articles: articlesCanonical.filter(
        (article) => articleCategories.bySlug[article.slug] === category.id,
      ),
    }))
    .filter((category) => category.articles.length > 0);
  const faqItems = ressources.FAQ?.Items || [];
  // The client grid only needs what a card shows (and what its category filter reads):
  // never the article bodies, which made the HTML ~500 KB.
  const articleCards = articlesCanonical.map(
    ({ slug, title, description, author, date, category }) => ({
      slug,
      title,
      description,
      author,
      date,
      category,
    }),
  );

  return (
    <div className="mx-auto max-w-[1240px] px-5 py-10 sm:px-8 relative z-0">
      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "BreadcrumbList",
            itemListElement: [
              {
                "@type": "ListItem",
                position: 1,
                name: (tNav("Home") as string) || "Home",
                item: `https://ark-fid.ch/${locale}/`,
              },
              {
                "@type": "ListItem",
                position: 2,
                name: resourcesLabel,
                item: `https://ark-fid.ch/${locale}/ressources/`,
              },
            ],
          }),
        }}
      />
      {faqItems.length > 0 && (
        <script
          type="application/ld+json"
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "FAQPage",
              mainEntity: faqItems.map((item) => ({
                "@type": "Question",
                name: stripMarkdown(item.q),
                acceptedAnswer: {
                  "@type": "Answer",
                  text: stripMarkdown(item.a),
                },
              })),
            }),
          }}
        />
      )}
      <nav aria-label={(tNav("Breadcrumb") as string) || "Breadcrumb"} className="mt-8 mb-8">
        <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
          <li>
            <a
              href={`/${locale}/`}
              className="hover:underline focus:outline-none focus:ring-2 focus:ring-primary rounded-sm"
            >
              {(tNav("Home") as string) || "Home"}
            </a>
          </li>
          <li className="flex items-center gap-1">
            <span className="text-muted-foreground">/</span>
            <span aria-current="page" className="font-medium text-foreground">
              {resourcesLabel}
            </span>
          </li>
        </ol>
      </nav>
      {/* The articles come first (#11 of the round-5 reviews): a one-line
          lead under the H1, then the list; the longer note follows it. */}
      <Reveal className="mb-8">
        <PageHero
          eyebrow={ressources.IntroShort || "Ressources"}
          title={ressources.IntroTitle || "Resources"}
          description={ressources.IntroLead || ressources.IntroText || ""}
        />
      </Reveal>

      <section id="articles" className="mb-20">
        <Reveal className="mb-6 max-w-3xl">
          <SectionHeading
            title={ressources.ArticlesTitle || "Articles"}
            align="left"
            titleClassName="text-3xl sm:text-4xl"
          />
        </Reveal>
        <Suspense
          fallback={
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6 mt-8">
              <div className="h-40 rounded-lg bg-muted/40" />
              <div className="h-40 rounded-lg bg-muted/40" />
              <div className="h-40 rounded-lg bg-muted/40" />
            </div>
          }
        >
          <ProgressiveResourceGrid
            articles={articleCards}
            locale={locale}
            labels={labels}
            categoryFilter={tRessources("CategoryFilter") as string}
            categoryLabels={categoryLabels}
            step={12}
            loadMoreLabel={ressources.LoadMoreArticles || "Load more articles"}
            showAllLabel={ressources.ShowAllArticles || "Show all"}
          />
        </Suspense>
        <nav
          aria-label={ressources.ArticlesTitle || resourcesLabel}
          className="mt-12 border-t border-border/70 pt-8 text-sm"
        >
          {/* Full directory, one native disclosure per category: every
              article link stays in the HTML without repeating the list above
              at full length. */}
          <div className="grid items-start gap-3 md:grid-cols-2 lg:grid-cols-3">
            {articlesByCategory.map((category) => (
              <details
                key={category.id}
                data-resource-directory
                className="group rounded-2xl bg-surface-warm px-4 py-3 shadow-sm dark:bg-card"
              >
                <summary className="flex list-none cursor-pointer select-none items-center [&::-webkit-details-marker]:hidden justify-between gap-3 rounded-sm py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                  <h3 className="text-sm font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    {category.label ||
                      categoryLabels[category.id as ResourceCategoryId] ||
                      fallbackCategoryLabel(category.id)}
                    <span className="ml-2 font-normal tabular-nums">
                      ({category.articles.length})
                    </span>
                  </h3>
                  <CaretDown
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                  />
                </summary>
                <ul className="mt-3 space-y-2 pb-2">
                  {category.articles.map((article) => (
                    <li key={article.slug}>
                      <a
                        href={buildInternalUrl(
                          `/ressources/articles/${article.slug}`,
                          locale,
                        )}
                        className="text-foreground underline-offset-4 hover:underline"
                      >
                        {article.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        </nav>
        <div className="mt-12 max-w-3xl space-y-4 text-base leading-7 text-muted-foreground">
          {ressources.IntroText ? <p>{ressources.IntroText}</p> : null}
          <div className="flex flex-wrap gap-2">
            {[
              {
                label: links.Accounting || "accounting",
                href: buildInternalUrl("/services/accounting", locale),
              },
              {
                label: links.Tax || "tax",
                href: buildInternalUrl("/services/taxes", locale),
              },
              {
                label: links.Payroll || "payroll",
                href: buildInternalUrl("/services/payroll", locale),
              },
            ].map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="inline-flex items-center rounded-full bg-surface-warm px-3 py-1.5 text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground shadow-sm transition-colors hover:text-brand-hover"
              >
                {item.label}
              </a>
            ))}
          </div>
        </div>
      </section>
      <FAQSection faq={ressources.FAQ || {}} locale={locale} />

      <ContactSection
        locale={locale}
        title={
          (tRessources("Contact.Title") as string) ||
          "Questions about our resources?"
        }
        description={
          (tRessources("Contact.Description") as string) ||
          "Our experts are here to help you understand the details and implications for your business. Get personalized advice tailored to your situation."
        }
        buttonText={
          (tRessources("Contact.ButtonText") as string) || "Contact Our Team"
        }
        secondaryButtonText={
          (tRessources("Contact.SecondaryButtonText") as string) ||
          "Get immediate guidance"
        }
      />
    </div>
  );
}

export async function generateMetadata(
  props: {
    params: Promise<{ locale: string }>;
    searchParams?: Promise<ArticlesSearchParams>;
  }
): Promise<Metadata> {
  const searchParams = await props.searchParams;
  const params = await props.params;

  const { locale } = params;

  const targetLocale = isValidLocale(locale) ? locale : "fr";
  const baseMetadata = await generateMetadataForPage(targetLocale, "/ressources");

  const hasQueryParams = searchParams && Object.keys(searchParams).length > 0;

  if (hasQueryParams) {
    return {
      ...baseMetadata,
      robots: {
        index: false,
        follow: true,
        googleBot: {
          index: false,
          follow: true,
        },
      },
    };
  }

  return baseMetadata;
}
