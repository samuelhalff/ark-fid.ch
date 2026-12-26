import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import Breadcrumbs from "@/src/components/site/breadcrumbs";
import PageHero from "@/src/components/site/page-hero";
import StructuredData from "@/src/components/seo/StructuredData";
import { getPageMetadata } from "@/src/lib/metadata";
import { getTranslations, type Locale } from "@/src/lib/i18n";
import {
  CSV_URL,
  JSON_URL,
  PAGE_LOCALES,
  PAGE_PATH,
  data,
  isFullYear,
  lastMonthNum,
  lastYear,
  latestMonth,
  monthsOf,
  pctChange,
  share,
  sum,
  svgUrl,
  years,
  yearToDate,
  type PageLocale,
  type Scope,
} from "@/src/lib/barometre";
import { TEXT } from "@/src/lib/barometre-text";

/**
 * Barometer of Geneva and Vaud companies (fr/en/de). Every figure comes from
 * public/assets/data/barometre/barometre-ge-vd.json, rebuilt monthly from the SOGC API
 * by scripts/barometre/build.mjs (see docs/barometre-entreprises.md).
 */
const SITE = "https://ark-fid.ch";
const SCOPES: Scope[] = ["GE", "VD", "ALL"];
const DATA_REPORT_SLUGS = {
  creations: "creations-entreprises-geneve-suisse-romande-statistiques",
  faillites: "faillites-geneve-suisse-romande-statistiques",
};

const asLocale = (l: string): PageLocale | null => ((PAGE_LOCALES as readonly string[]).includes(l) ? (l as PageLocale) : null);

export function generateStaticParams() {
  return PAGE_LOCALES.map((locale) => ({ locale }));
}

export async function generateMetadata(props: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await props.params;
  const l = asLocale(locale);
  if (!l) return {};
  const t = TEXT[l];
  const base = await getPageMetadata(l as Locale, PAGE_PATH, { validLocales: [...PAGE_LOCALES] as Locale[] });
  return {
    ...base,
    title: { absolute: t.metaTitle },
    description: t.metaDescription,
    openGraph: { ...base.openGraph, title: t.metaTitle, description: t.metaDescription },
    twitter: { ...base.twitter, title: t.metaTitle, description: t.metaDescription },
  };
}

function monthName(ym: string, numberLocale: string) {
  const [y, m] = ym.split("-").map(Number);
  return new Intl.DateTimeFormat(numberLocale, { month: "long", year: "numeric", timeZone: "UTC" }).format(Date.UTC(y, m - 1, 1));
}

function monthOnly(m: number, numberLocale: string) {
  return new Intl.DateTimeFormat(numberLocale, { month: "long", timeZone: "UTC" }).format(Date.UTC(2000, m - 1, 1));
}

export default async function BarometrePage(props: { params: Promise<{ locale: string }> }) {
  const { locale } = await props.params;
  const l = asLocale(locale);
  if (!l) notFound();
  const t = TEXT[l];
  const nonce = (await headers()).get("x-nonce") || undefined;
  const tNav = await getTranslations(l as Locale, "navbar");
  const nf = new Intl.NumberFormat(t.numberLocale);
  const fmt = (n: number | null) => (n === null ? t.noBankruptcyData : nf.format(n));
  const pct = (v: number | null) =>
    v === null ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : "±"}${new Intl.NumberFormat(t.numberLocale, { maximumFractionDigits: 1, minimumFractionDigits: 1 }).format(Math.abs(v))} %`;
  const pctShare = (v: number | null) =>
    v === null ? "–" : `${new Intl.NumberFormat(t.numberLocale, { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(v)} %`;

  const pagePath = `/${l}${PAGE_PATH}/`;
  const pageUrl = `${SITE}${pagePath}`;
  const lastLabel = monthName(data.lastMonth, t.numberLocale);
  const updatedLabel = new Intl.DateTimeFormat(t.numberLocale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${data.updated}T00:00:00Z`)
  );
  const period = t.period(monthOnly(1, t.numberLocale), monthOnly(lastMonthNum, t.numberLocale), lastYear, isFullYear);
  const latest = latestMonth();
  const ytd = yearToDate();
  const ytdAll = ytd.cur("ALL");
  const ytdPrev = ytd.prev("ALL");
  const creationsChange = pctChange(ytdAll.creations, ytdPrev.creations);
  const quotePeriod = l === "de" ? (isFullYear ? `im Jahr ${lastYear}` : `von ${period}`) : l === "en" ? (isFullYear ? `in ${lastYear}` : `from ${period}`) : isFullYear ? `en ${lastYear}` : `de ${period}`;
  const quote = t.quote({
    period: quotePeriod,
    creations: nf.format(ytdAll.creations),
    change: creationsChange === null ? null : pct(creationsChange),
    prevYear: lastYear - 1,
    bankruptcies: ytdAll.bankruptcies === null ? null : nf.format(ytdAll.bankruptcies),
  });

  const yearRows = years().map((y) => {
    const rows = monthsOf(y);
    return { year: y, months: rows.length, totals: sum(rows, "ALL") };
  });
  const svg = `${SITE}${svgUrl(l)}`;
  const embed = `<a href="${pageUrl}"><img src="${svg}" alt="${t.embedAlt}" width="760" height="440" loading="lazy" style="max-width:100%;height:auto"></a>\n<p><small>${t.embedCredit}${l === "fr" ? " : " : ": "}<a href="${pageUrl}">ark-fid.ch</a></small></p>`;

  const datasetJsonLd = {
    "@context": "https://schema.org",
    "@type": "Dataset",
    name: t.title,
    description: t.metaDescription,
    url: pageUrl,
    inLanguage: l,
    isAccessibleForFree: true,
    dateModified: data.updated,
    temporalCoverage: `${data.firstMonth}/${data.lastMonth}`,
    spatialCoverage: [
      { "@type": "Place", name: t.canton.GE },
      { "@type": "Place", name: t.canton.VD },
    ],
    creator: { "@type": "Organization", name: "Ark Fiduciaire", url: SITE },
    isBasedOn: "https://amtsblattportal.ch/",
    distribution: [
      { "@type": "DataDownload", encodingFormat: "text/csv", contentUrl: `${SITE}${CSV_URL}` },
      { "@type": "DataDownload", encodingFormat: "application/json", contentUrl: `${SITE}${JSON_URL}` },
    ],
  };

  const th = "px-3 py-2 text-left font-medium";
  const td = "px-3 py-2 tabular-nums";
  const section = "mt-14 scroll-mt-24";
  const h2 = "text-2xl font-semibold tracking-tight sm:text-3xl";

  const compareTable = (rows: { scope: Scope; cur: ReturnType<typeof sum>; prev: ReturnType<typeof sum> | null }[], caption: string) => (
    <div className="mt-6 overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[560px] text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-muted text-muted-foreground">
          <tr>
            <th scope="col" className={th}>{t.colScope}</th>
            <th scope="col" className={th}>{t.creations}</th>
            <th scope="col" className={th}>{t.deletions}</th>
            <th scope="col" className={th}>{t.bankruptcies}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ scope, cur, prev }) => (
            <tr key={scope} className={scope === "ALL" ? "border-t border-border font-semibold" : "border-t border-border"}>
              <th scope="row" className={th}>{t.canton[scope]}</th>
              {(["creations", "deletions", "bankruptcies"] as const).map((k) => (
                <td key={k} className={td}>
                  {fmt(cur[k])}
                  {prev ? (
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      ({t.colPrev.toLowerCase()} {fmt(prev[k])}, {pct(pctChange(cur[k], prev[k]))})
                    </span>
                  ) : null}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-[1240px] px-5 pb-20 pt-6 sm:px-8">
      <StructuredData nonce={nonce} data={datasetJsonLd} />
      <Breadcrumbs
        nonce={nonce}
        className="mb-6 mt-2"
        items={[
          { name: (tNav("Home") as string) || "Home", path: `/${l}/` },
          { name: t.breadcrumb, path: pagePath },
        ]}
      />
      <PageHero eyebrow={t.eyebrow} title={t.title} description={t.intro}>
        <p className="text-sm text-muted-foreground">{t.updated(updatedLabel, lastLabel)}</p>
      </PageHero>

      <section className={section} aria-labelledby="ytd">
        <h2 id="ytd" className={h2}>
          {isFullYear ? t.bilanTitle(lastYear) : t.ytdTitle(period)}
        </h2>
        <p className="mt-2 text-muted-foreground">{t.vs(isFullYear ? String(lastYear - 1) : `${period.replace(String(lastYear), String(lastYear - 1))}`)}</p>
        {compareTable(
          SCOPES.map((scope) => ({ scope, cur: ytd.cur(scope), prev: ytd.prev(scope) })),
          isFullYear ? t.bilanTitle(lastYear) : t.ytdTitle(period)
        )}
      </section>

      <section className={section} aria-labelledby="latest">
        <h2 id="latest" className={h2}>{t.latestTitle(lastLabel)}</h2>
        <p className="mt-2 text-muted-foreground">{t.vs(monthName(`${lastYear - 1}-${data.lastMonth.slice(5, 7)}`, t.numberLocale))}</p>
        {compareTable(
          SCOPES.map((scope) => ({
            scope,
            cur: sum([latest.cur], scope),
            prev: latest.prev ? sum([latest.prev], scope) : null,
          })),
          t.latestTitle(lastLabel)
        )}
      </section>

      <section className={section} aria-labelledby="quote">
        <h2 id="quote" className={h2}>{t.quoteTitle}</h2>
        <blockquote className="mt-5 border-l-4 border-brand pl-5 text-lg leading-8">{quote}</blockquote>
        <p className="mt-3 text-sm text-muted-foreground">{t.citeAs}</p>
      </section>

      <section className={section} aria-labelledby="legal">
        <h2 id="legal" className={h2}>{t.legalTitle}</h2>
        <p className="mt-2 max-w-[70ch] text-muted-foreground">{t.legalIntro}</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={svgUrl(l)} alt={t.chartAlt} width={760} height={440} className="mt-6 h-auto w-full max-w-[760px] rounded-lg border border-border" />
        <div className="mt-6 overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[760px] text-sm">
            <caption className="sr-only">{t.legalTableCaption}</caption>
            <thead className="bg-muted text-muted-foreground">
              <tr>
                <th scope="col" className={th}>{t.colYear}</th>
                {data.legalFormKeys.map((k) => (
                  <th key={k} scope="col" className={th}>{t.legalKeys[k]}</th>
                ))}
                <th scope="col" className={th}>{t.colTotal}</th>
              </tr>
            </thead>
            <tbody>
              {yearRows.map((r) => (
                <tr key={r.year} className="border-t border-border">
                  <th scope="row" className={th}>
                    {r.year}
                    {r.months < 12 ? <span className="block text-xs font-normal text-muted-foreground">{t.partialYear(`${monthOnly(1, t.numberLocale)}–${monthOnly(r.months, t.numberLocale)}`)}</span> : null}
                  </th>
                  {data.legalFormKeys.map((k) => (
                    <td key={k} className={td}>{nf.format(r.totals.legalForms[k])}</td>
                  ))}
                  <td className={`${td} font-semibold`}>{nf.format(r.totals.creations)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={`${section} rounded-xl bg-card p-6 sm:p-8`} aria-labelledby="ai">
        <h2 id="ai" className={h2}>{t.aiTitle}</h2>
        <p className="mt-2 max-w-[70ch] text-muted-foreground">
          {t.aiIntro(data.nameTokens.ai.map((x) => x.toUpperCase()).join("/"), "Tech")}
        </p>
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-muted-foreground">
              <tr>
                <th scope="col" className={th}>{t.colYear}</th>
                <th scope="col" className={th}>{t.colAi}</th>
                <th scope="col" className={th}>{t.colTech}</th>
                <th scope="col" className={th}>{t.colBase}</th>
              </tr>
            </thead>
            <tbody>
              {yearRows.map((r) => (
                <tr key={r.year} className="border-t border-border">
                  <th scope="row" className={th}>{r.year}{r.months < 12 ? "*" : ""}</th>
                  <td className={td}>{nf.format(r.totals.aiNames)} <span className="text-muted-foreground">({pctShare(share(r.totals.aiNames, r.totals.namedEntities))})</span></td>
                  <td className={td}>{nf.format(r.totals.techNames)} <span className="text-muted-foreground">({pctShare(share(r.totals.techNames, r.totals.namedEntities))})</span></td>
                  <td className={td}>{nf.format(r.totals.namedEntities)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-sm text-muted-foreground">
          {isFullYear ? "" : `* ${t.partialYear(`${monthOnly(1, t.numberLocale)}–${monthOnly(lastMonthNum, t.numberLocale)}`)}. `}
          {t.aiNote}
        </p>
      </section>

      <section className={section} aria-labelledby="downloads">
        <h2 id="downloads" className={h2}>{t.downloadsTitle}</h2>
        <ul className="mt-4 space-y-2">
          <li><a className="underline underline-offset-4 hover:text-brand" href={CSV_URL} download>{t.downloads.csv}</a></li>
          <li><a className="underline underline-offset-4 hover:text-brand" href={JSON_URL}>{t.downloads.json}</a></li>
          <li><a className="underline underline-offset-4 hover:text-brand" href={svgUrl(l)}>{t.downloads.svg}</a></li>
        </ul>
        <p className="mt-3 text-sm text-muted-foreground">{t.licence}</p>
      </section>

      <section className={section} aria-labelledby="embed">
        <h2 id="embed" className={h2}>{t.embedTitle}</h2>
        <p className="mt-2 text-muted-foreground">{t.embedIntro}</p>
        <pre className="mt-4 overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-muted p-4 text-xs leading-6">
          <code>{embed}</code>
        </pre>
      </section>

      <section className={section} aria-labelledby="method">
        <h2 id="method" className={h2}>{t.methodTitle}</h2>
        <ul className="mt-4 max-w-[75ch] list-disc space-y-3 pl-5 leading-7">
          {t.method.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
        <h3 className="mt-8 text-xl font-semibold">{t.limitsTitle}</h3>
        <ul className="mt-4 max-w-[75ch] list-disc space-y-3 pl-5 leading-7">
          {t.limits.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      </section>

      <section className={section} aria-labelledby="related">
        <h2 id="related" className={h2}>{t.relatedTitle}</h2>
        <ul className="mt-4 space-y-2">
          <li><a className="underline underline-offset-4 hover:text-brand" href={`/${l}/ressources/articles/${DATA_REPORT_SLUGS.creations}/`}>{t.related.creations}</a></li>
          <li><a className="underline underline-offset-4 hover:text-brand" href={`/${l}/ressources/articles/${DATA_REPORT_SLUGS.faillites}/`}>{t.related.faillites}</a></li>
        </ul>
      </section>
    </div>
  );
}
