import { contactHref } from "@/src/lib/contact-service";
import { normalizeArticleUiLabels, type ArticleUiLabels } from "@/src/lib/article-labels";
import { notFound } from "next/navigation";
import { AvailableLocales } from "@/src/components/navigation/available-locales";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import type { Components } from "react-markdown";
import { deadlineTable } from "@/src/lib/deadline-table";
import remarkGfm from "remark-gfm";
import ContactSection from "../components/ContactSection";
import ArticleContextualCTA from "@/src/components/ui/article-contextual-cta";
import { generateMetadataForArticle } from "@/src/lib/metadata";
import { headers } from "next/headers";
import { getTranslations, isValidLocale, type Locale } from "@/src/lib/i18n";
import { locales } from "@/src/lib/i18n-locales";
import RelatedArticles from "@/src/components/ressources/RelatedArticles";
import Breadcrumbs from "@/src/components/navigation/Breadcrumbs";
import { estimateReadingTime } from "@/src/lib/readingTime";
import dynamicImport from "next/dynamic";
import Defer from "@/src/components/Defer";
import {
  buildInternalUrl,
  localizePath,
  normalizeInternalHref,
} from "@/src/lib/paths";
import { getArticleCtaCategory, getCategoryServicePath } from "@/src/lib/articleCta";
import {
  getArticle,
  getIndexableLocalesForSlug,
  isArticleRenderable,
  isIndexableArticleLocale,
  type ResourceArticle,
} from "@/src/lib/articles";
import { loadRessourcesData } from "@/src/lib/ressources";
import {
  fallbackCategoryLabel,
  type ResourceCategoryLabels,
} from "@/src/lib/resourceCategories";
import { extractFaqFromContent } from "@/src/lib/articleFaq";
import {
  buildArticleSchema,
  buildBreadcrumbList,
  buildFAQPage,
  buildTeamPersonId,
  getArkServiceEntityId,
} from "@/src/lib/structuredData";
import {
  findMemberByName,
  findMemberBySlug,
  getMemberSlug,
  isReviewCurrent,
} from "@/src/lib/team";

// Dynamic because the page reads the per-request CSP nonce from headers().
export const dynamic = "force-dynamic";

const ShareButtons = dynamicImport(
  () => import("@/src/components/ui/ShareButtons"),
  { loading: () => null }
);
const ReadingProgress = dynamicImport(
  () => import("@/src/components/ui/reading-progress"),
  { loading: () => null }
);
const BackToTop = dynamicImport(
  () => import("@/src/components/ui/back-to-top"),
  { loading: () => null }
);

type Params = { params: Promise<{ slug: string; locale: string }> };

interface RessourcesDictionary {
  Articles: ResourceArticle[];
  ArticleUiLabels?: ArticleUiLabels;
  Categories?: ResourceCategoryLabels;
  IntroTitle?: string;
  IntroShort?: string;
  ArticlesTitle?: string;
  ArticlesShort?: string;
  ImageAltPrefix?: string;
  By?: string;
  Published?: string;
  LastUpdated?: string;
  ReadingTime?: string;
  Minutes?: string;
  ReadingTimeValue?: string;
  References?: string;
  [key: string]: unknown;
}

// Positions restart in the second Markdown fragment after the contextual CTA.
// Original line numbers also distinguish repeated section headings.
const buildMarkdownComponents = (locale: Locale, lineOffset = 0): Components => ({
  h2({ node, ...props }) {
    const line = node?.position?.start.line;
    return <h2 id={line ? `section-${line + lineOffset}` : undefined} className="scroll-mt-24" {...props} />;
  },
  table({ node: _node, className, ...props }) {
    return (
      <div tabIndex={className === "deadline-table" ? undefined : 0} className="my-6 overflow-x-auto focus-visible:ring-2 focus-visible:ring-brand">
        <table className={["w-full", className].filter(Boolean).join(" ")} {...props} />
      </div>
    );
  },
  a({ node: _node, href, children, ...props }) {
    const normalized = href ? normalizeInternalHref(href, locale) : href;
    return (
      <a href={normalized} {...props}>
        {children}
      </a>
    );
  },
});

function getArticleImageUrl(article: ResourceArticle, locale: Locale) {
  if (article.image) {
    const image = article.image.startsWith("/")
      ? article.image
      : `/assets/${article.image}`;
    return `https://ark-fid.ch${image}`;
  }
  return `https://ark-fid.ch/assets/og/og-${locale}.webp`;
}

function getArticleSection(
  article: ResourceArticle,
  labels?: ResourceCategoryLabels,
) {
  const category = article.category;
  if (!category) return labels?.general || fallbackCategoryLabel("general");
  return (
    labels?.[category as keyof ResourceCategoryLabels] ||
    fallbackCategoryLabel(category)
  );
}

function getArticleStructuredDataContext(
  article: ResourceArticle,
  locale: Locale,
  section: string,
) {
  const serviceLocaleUrl = (path: string) =>
    `https://ark-fid.ch/${locale}${localizePath(path, locale)}/`;

  if (article.category === "liquidation") {
    return {
      schemaType: "BlogPosting" as const,
      about: [{ "@type": "Thing", name: section }],
      isPartOf: { "@type": "CollectionPage", "@id": serviceLocaleUrl("/ressources/articles") },
    };
  }

  if (article.category === "odoo") {
    return {
      schemaType: "TechArticle" as const,
      about: [
        { "@id": getArkServiceEntityId("odoo") },
        { "@type": "Thing", name: "Odoo ERP" },
        { "@type": "Thing", name: "Swiss accounting" },
      ],
      isPartOf: {
        "@type": "WebPage",
        "@id": serviceLocaleUrl("/services/odoo"),
      },
    };
  }

  if (
    article.category === "accounting" ||
    article.category === "tax" ||
    article.category === "payroll"
  ) {
    return {
      schemaType: "BlogPosting" as const,
      about: [{ "@id": getArkServiceEntityId("accounting") }],
      isPartOf: {
        "@type": "WebPage",
        "@id": serviceLocaleUrl("/services/accounting"),
      },
    };
  }

  if (article.category === "incorporation" || article.category === "corporate") {
    return {
      schemaType: "BlogPosting" as const,
      about: [{ "@id": getArkServiceEntityId("incorporation") }],
      isPartOf: {
        "@type": "WebPage",
        "@id": serviceLocaleUrl("/services/incorporation"),
      },
    };
  }

  return {
    schemaType: "BlogPosting" as const,
    about: [],
    isPartOf: undefined,
  };
}

async function loadRessources(locale: Locale): Promise<RessourcesDictionary> {
  const data = loadRessourcesData(locale) as Partial<RessourcesDictionary>;
  const { Articles, ...rest } = data;
  return {
    Articles: Array.isArray(Articles) ? Articles : [],
    ...rest,
  };
}

export default async function ArticlePage(props: Params) {
  const params = await props.params;
  const nonce = (await headers()).get("x-nonce") || undefined;
  const locale: Locale = isValidLocale(params.locale) ? params.locale : "fr";
  // Load the locale-specific translations on the server
  const ressources = await loadRessources(locale);
  const tNav = await getTranslations(locale, "navbar");
  // Use getTranslations for dot-notation access (e.g. "Contact.Title")
  // so nested keys resolve correctly to the active locale.
  const tRessources = await getTranslations(locale, "ressources");
  const agent = await getTranslations(locale, "agent");

  const localArticle = getArticle(locale, params.slug);
  const frArticle = getArticle("fr", params.slug);

  // 404 when the slug does not exist, when a data report (series) has no
  // version in this locale (no French fallback for those), or when the locale
  // copy is identical to the French one (avoids "Soft 404" in GSC).
  if (!isArticleRenderable(locale, params.slug)) return notFound();
  const article = localArticle ?? frArticle;
  if (!article) return notFound();

  const baseUrl = "https://ark-fid.ch";
  const articleUrl = `${baseUrl}/${locale}/ressources/articles/${params.slug}/`;
  const section = getArticleSection(article, ressources.Categories);
  const liquidation = article.slug === "liquidation-societe-suisse";
  const crumbTitle = liquidation ? section : article.title;
  const rehypePlugins = liquidation ? [deadlineTable] : [];
  const breadcrumbJsonLd = buildBreadcrumbList([
    {
      name: (tNav("Home") as string) || "Home",
      item: `${baseUrl}/${locale}/`,
    },
    {
      name: ressources.IntroTitle || "Resources",
      item: `${baseUrl}/${locale}/ressources/`,
    },
    {
      name: ressources.ArticlesTitle || "Articles",
      item: `${baseUrl}/${locale}/ressources/articles/`,
    },
    {
      name: crumbTitle,
      item: articleUrl,
    },
  ]);
  const imageUrl = getArticleImageUrl(article, locale);
  const fullContent = normalizeArticleUiLabels(
    article.content ?? "",
    ressources.ArticleUiLabels,
  );
  const reading = estimateReadingTime(fullContent);

  // Split content roughly at the midpoint (at a heading boundary) so we can
  // inject a contextual CTA in the middle of the article.
  const contents = fullContent.split("\n").flatMap((line, index) => {
    const heading = /^## +(.+)/.exec(line);
    if (!heading) return [];
    const title = heading[1].replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[*`]/g, "");
    return [{ id: `section-${index + 1}`, title }];
  });
  let secondOffset = 0;
  let articleFirstHalf = fullContent;
  let articleSecondHalf: string | null = null;
  {
    const lines = fullContent.split("\n");
    const targetIdx = Math.floor(lines.length / 2);
    // Walk backwards from the midpoint to find a heading (## or ###)
    let splitIdx = -1;
    for (let i = targetIdx; i >= Math.floor(lines.length * 0.3); i--) {
      if (/^#{2,3}\s/.test(lines[i])) {
        splitIdx = i;
        break;
      }
    }
    // Walk forwards if we didn't find one backwards
    if (splitIdx === -1) {
      for (let i = targetIdx; i < Math.floor(lines.length * 0.7); i++) {
        if (/^#{2,3}\s/.test(lines[i])) {
          splitIdx = i;
          break;
        }
      }
    }
    if (splitIdx > 0) {
      secondOffset = splitIdx;
      articleFirstHalf = lines.slice(0, splitIdx).join("\n");
      articleSecondHalf = lines.slice(splitIdx).join("\n");
    }
  }

  // Reviewer: only when reviewedBy + reviewedAt are set, the slug resolves and the
  // review covers the current version. Unknown slug or stale review -> nothing shown.
  const reviewer = isReviewCurrent(article)
    ? findMemberBySlug(article.reviewedBy as string)
    : undefined;
  let reviewerRoleLabel = "";
  if (reviewer) {
    const tTeam = await getTranslations(locale, "team");
    const roleKey = `Role.${reviewer.role}`;
    const roleValue = tTeam(roleKey) as string;
    reviewerRoleLabel = roleValue && roleValue !== roleKey ? roleValue : "";
  }
  // Publication responsible (accountability only; never a review or authorship claim).
  const publicationResponsible = findMemberBySlug("samuel-halff");
  let publicationLabel = "";
  let publicationRoleLabel = "";
  if (publicationResponsible) {
    const tTeamPub = await getTranslations(locale, "team");
    const labelKey = "PublicationResponsible";
    const labelValue = tRessources(labelKey) as string;
    publicationLabel = labelValue && labelValue !== labelKey ? labelValue : "";
    const pubRoleKey = `Role.${publicationResponsible.role}`;
    const pubRoleValue = tTeamPub(pubRoleKey) as string;
    publicationRoleLabel =
      pubRoleValue && pubRoleValue !== pubRoleKey ? pubRoleValue : "";
  }
  const teamPersonRef = (member: NonNullable<typeof reviewer>, jobTitle?: string) => {
    const memberSlug = getMemberSlug(member);
    return {
      id: buildTeamPersonId(locale, memberSlug),
      name: member.name,
      url: `https://ark-fid.ch/${locale}/team/${memberSlug}/`,
      ...(jobTitle ? { jobTitle } : {}),
    };
  };
  // An author that exactly matches a team member name is emitted as that Person.
  const authorMember = findMemberByName(article.author);

  const articleJsonLd = buildArticleSchema({
    ...getArticleStructuredDataContext(article, locale, section),
    headline: article.title,
    description: article.description,
    author: article.author,
    authorUrl: article.authorUrl,
    authorPerson: authorMember ? teamPersonRef(authorMember) : undefined,
    accountablePerson:
      publicationResponsible && publicationLabel
        ? teamPersonRef(publicationResponsible)
        : undefined,
    reviewedBy: reviewer
      ? teamPersonRef(reviewer, reviewerRoleLabel || undefined)
      : undefined,
    datePublished: article.date,
    dateModified: article.updated ?? article.date,
    url: articleUrl,
    locale,
    image: imageUrl,
    keywords: article.tags,
    section,
    timeRequired: reading?.timeRequiredISO,
  });

  // Include supplementary FAQ sections as well as the main questions.
  const faqEntries = extractFaqFromContent(fullContent);
  const faqJsonLd = faqEntries.length > 0 ? buildFAQPage(faqEntries) : null;

  // Locales this article renders in, for the language switchers.
  const renderableLocales = locales.filter((l) => isArticleRenderable(l, params.slug));

  return (
    <div className="relative z-0 mx-auto w-full max-w-[1240px] px-5 py-8 sm:px-8 lg:py-12">
      {/* Same container as the service pages; the reading column stays at max-w-3xl. */}
      <div className="mx-auto max-w-3xl">
      <AvailableLocales
        path={`/${locale}/ressources/articles/${params.slug}/`}
        locales={renderableLocales}
      />
      <Defer rootMargin="300px" idle={200}>
        <ReadingProgress targetSelector="#article-content" />
      </Defer>
      <Defer rootMargin="300px" idle={200}>
        <BackToTop label={tNav("BackToTop") as string} />
      </Defer>
      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }}
      />
      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{ __html: JSON.stringify(articleJsonLd) }}
      />
      {faqJsonLd && (
        <script
          type="application/ld+json"
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd).replace(/</g, "\\u003c") }}
        />
      )}
      <Breadcrumbs
        className="mb-6"
        ariaLabel={tNav("Breadcrumb") as string}
        baseLabel={ressources.IntroShort || "Resources"}
        rootLabel={(tNav("Home") as string) || "Home"}
        segments={[
          {
            segment: "ressources",
            label: ressources.IntroShort || "Resources",
          },
          {
            segment: "articles",
            label: ressources.ArticlesShort || "Articles",
          },
          { segment: params.slug, label: crumbTitle },
        ]}
        maxLabelChars={0}
        hideRootWhenDuplicate={false}
      />
      <h1 className="mb-4 text-balance text-[clamp(2rem,8vw,2.75rem)] font-semibold leading-[1.08] tracking-tight text-foreground hyphens-manual [overflow-wrap:break-word] sm:text-5xl">
        {article.title}
      </h1>
      {/* Feature image intentionally not displayed to keep layout compact */}
      {liquidation ? (
        <aside className="mb-5 border-l-2 border-primary pl-4 text-base leading-7">
          <p>{article.description}</p>
        </aside>
      ) : (
        <p className="mb-4 max-w-[58ch] text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">{article.description}</p>
      )}
      {contents.length >= 3 && (
        <details className="mb-5 rounded-xl bg-surface-warm px-5 py-3">
          <summary className="cursor-pointer font-semibold">{tRessources("Contents") as string}</summary>
          <nav aria-label={tRessources("Contents") as string}>
            <ol className="mt-3 list-decimal space-y-2 pl-5">
              {contents.map(({ id, title }) => (
                <li key={id}><a className="underline underline-offset-4" href={`#${id}`}>{title}</a></li>
              ))}
            </ol>
          </nav>
        </details>
      )}

      <div className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-sm leading-6 text-muted-foreground">
        <p>
          {ressources.By} {article.author}
        </p>
        <p>
          {ressources.Published}{" "}
          <time dateTime={article.date}>{formatDateDeterministic(article.date, locale)}</time>
        </p>
        {publicationResponsible && publicationLabel && (
          <p>
            {publicationLabel}
            {locale === "fr" ? " : " : ": "}
            <Link
              href={`/${locale}/team/${getMemberSlug(publicationResponsible)}/`}
              className="underline underline-offset-2"
            >
              {publicationResponsible.name}
            </Link>
            {publicationRoleLabel ? `, ${publicationRoleLabel}` : ""}
          </p>
        )}
        {reviewer && (() => {
          const reviewedLabelKey = "ReviewedBy";
          const reviewedLabel = tRessources(reviewedLabelKey) as string;
          if (!reviewedLabel || reviewedLabel === reviewedLabelKey) return null;
          return (
            <p>
              {reviewedLabel}{" "}
              <Link
                href={`/${locale}/team/${getMemberSlug(reviewer)}/`}
                className="underline underline-offset-2"
              >
                {reviewer.name}
              </Link>
              {reviewerRoleLabel ? `, ${reviewerRoleLabel}` : ""}
            </p>
          );
        })()}
        {article.updated && article.updated !== article.date && (
          <p>
            {ressources.LastUpdated}{" "}
            <time dateTime={article.updated}>{formatDateDeterministic(article.updated, locale)}</time>
          </p>
        )}
        {reading && (
          <p>
            {typeof ressources.ReadingTimeValue === "string"
              ? ressources.ReadingTimeValue.replace("{minutes}", String(reading.minutes))
              : `${reading.minutes} ${ressources.Minutes ?? "min"}`}
          </p>
        )}
        {Array.isArray(article.tags) && article.tags.length > 0 && (
          <div className="flex w-full flex-wrap gap-2 pt-3">
            {article.tags.map((tag) => (
              <span
                key={tag}
                className="rounded-full bg-surface-warm px-3 py-1 text-xs font-medium text-muted-foreground"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="mb-6 flex min-h-[40px]">
        <Defer
          rootMargin="200px"
          idle={250}
          placeholder={<div className="h-[36px] w-64 rounded-md bg-muted/40" />}
        >
          <ShareButtons
            url={articleUrl}
            title={article.title}
            labels={{
              shareArticle: tRessources("Share.Article") as string,
              shareLinkedIn: tRessources("Share.LinkedIn") as string,
              shareX: tRessources("Share.X") as string,
              shareWhatsApp: tRessources("Share.WhatsApp") as string,
              shareEmail: tRessources("Share.Email") as string,
              copyLink: tRessources("Share.CopyLink") as string,
              copied: tRessources("Share.Copied") as string,
              email: tNav("Email") as string,
            }}
          />
        </Defer>
      </div>

      <article
        id="article-content"
        className="prose prose-base dark:prose-invert max-w-none"
      >
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          rehypePlugins={rehypePlugins}
          components={buildMarkdownComponents(locale)}
        >
          {articleFirstHalf}
        </ReactMarkdown>

        {/* Mid-article contextual CTA — lead magnet touchpoint.
            Category-specific copy + a link to the matching service page;
            falls back to the generic contact/quote pair. */}
        {articleSecondHalf &&
          (() => {
            const ctaCategory = getArticleCtaCategory(params.slug, article.category);
            const servicePath = getCategoryServicePath(ctaCategory);
            const catKey = (field: string) =>
              `ContextualCTA.Categories.${ctaCategory}.${field}`;
            const catText = (field: string): string | null => {
              const key = catKey(field);
              const value = tRessources(key) as string;
              return value && value !== key ? value : null;
            };
            const categoryTitle = servicePath ? catText("Title") : null;
            const serviceCtaLabel = servicePath ? catText("ServiceCTA") : null;
            const toService = servicePath && serviceCtaLabel;
            return (
              <ArticleContextualCTA
                locale={locale}
                title={liquidation ? tRessources("AssistantBlock.Title") : categoryTitle || tRessources("ContextualCTA.Title")}
                description={agent("Guidance")}
                primaryText={agent("Action")}
                primaryHref={`/${locale}/agent/`}
                primaryCta="article_mid_agent"
                secondaryText={toService || agent("WrittenOffer")}
                secondaryHref={servicePath && toService ? buildInternalUrl(servicePath, locale) : contactHref(`/${locale}`, null, "offer")}
                secondaryCta={toService ? "article_mid_service" : "article_mid_contact"}
              />
            );
          })()}

        {articleSecondHalf && (
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            rehypePlugins={rehypePlugins}
            components={buildMarkdownComponents(locale, secondOffset)}
          >
            {articleSecondHalf}
          </ReactMarkdown>
        )}
      </article>

      {/* Sources list from the references array. Roughly half the corpus
          embeds a "### Références" section inside the markdown content —
          only render the array when the content doesn't, to avoid a
          duplicate list. Visible, linked citations also help AI engines
          assess the article's sourcing. */}
      {(() => {
        const refs = (article.references || []).filter(
          (r, i, arr) =>
            r?.url &&
            r?.labelKey &&
            arr.findIndex((o) => o.url === r.url) === i,
        );
        const contentHasRefs =
          /^#{2,3}\s+(Références|References|Referenzen|Referencias|Referências)\b/im.test(
            fullContent,
          );
        if (!refs.length || contentHasRefs) return null;
        return (
          <section className="mt-10 prose prose-base dark:prose-invert max-w-none">
            <h3>{(tRessources("References") as string) || "Références"}</h3>
            <ul>
              {refs.map((r) => (
                <li key={r.url}>
                  <a href={r.url} target="_blank" rel="noopener noreferrer">
                    {r.labelKey}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        );
      })()}
      </div>

      <RelatedArticles currentSlug={params.slug} locale={locale} />

      <ContactSection
        locale={locale}
        eyebrow={tRessources("AssistantBlock.Eyebrow")}
        title={tRessources("AssistantBlock.Title")}
        description={tRessources("AssistantBlock.Description")}
        buttonText={agent("Action")}
        secondaryButtonText={agent("WrittenOffer")}
        primaryHref={`/${locale}/agent/`}
        secondaryHref={contactHref(`/${locale}`, null, "offer")}
        primaryCta="article_end_agent"
        secondaryCta="article_end_contact"
      />
    </div>
  );
}

export async function generateMetadata(props: Params) {
  const params = await props.params;
  const locale: Locale = isValidLocale(params.locale) ? params.locale : "fr";
  const article = getArticle(locale, params.slug) ?? getArticle("fr", params.slug);
  // If article not found, the page component returns notFound() so no metadata needed
  if (!article) return {};

  // hreflang alternates list only indexable versions (ES/PT pages with no
  // impressions are noindex and must not be advertised as alternates).
  const validLocales = getIndexableLocalesForSlug(params.slug);

  const reading = article.content ? estimateReadingTime(article.content) : null;
  const meta = await generateMetadataForArticle(
    locale,
    article.slug,
    article.title,
    article.description,
    validLocales,
    { metaTitle: article.metaTitle, metaDescription: article.metaDescription }
  );
  const robotsConfig: Record<string, unknown> =
    meta && typeof meta.robots === "object" && meta.robots !== null
      ? (meta.robots as Record<string, unknown>)
      : {};
  const shouldIndex = isIndexableArticleLocale(locale, params.slug);
  // Non-indexed versions (pruned ES/PT pages, FR fallbacks for articles that are not
  // translated in this locale) stay "follow" so their links keep passing equity.
  const shouldFollow = robotsConfig.follow !== false;
  return {
    ...meta,
    robots: {
      ...(robotsConfig as Record<string, unknown>),
      index: shouldIndex,
      follow: shouldFollow,
      // Keep the googlebot meta consistent with the robots meta.
      googleBot: {
        ...((robotsConfig.googleBot as Record<string, unknown> | undefined) ?? {}),
        index: shouldIndex,
        follow: shouldFollow,
      },
    },
    other: {
      ...(meta.other || {}),
      estimatedReadingTime: reading ? reading.timeRequiredISO : undefined,
    },
  };
}

function formatDateDeterministic(date?: string, locale: string = "en") {
  if (!date) return "";
  try {
    // Normalize locale (fallback chain)
    const loc = locale || "en";
    return new Intl.DateTimeFormat(loc, {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(date));
  } catch (e) {
    try {
      return new Intl.DateTimeFormat("en-GB", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      }).format(new Date(date));
    } catch {
      return new Date(date).toISOString().split("T")[0];
    }
  }
}
