import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import PageHero from "@/src/components/site/page-hero";
import { contactHref } from "@/src/lib/contact-service";
import { isValidLocale, type Locale } from "@/src/lib/i18n";
import { locales } from "@/src/lib/i18n-locales";
import { boldSegments, docxHref, getModeles, modelesContentLocale, modeleSlugs } from "@/src/lib/modeles";
import { modelesMetadata } from "../meta";

export const revalidate = false;
export const dynamicParams = false;

export function generateStaticParams() {
  return locales.flatMap((locale) => modeleSlugs().map((slug) => ({ locale, slug })));
}

type Props = { params: Promise<{ locale: string; slug: string }> };

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { locale, slug } = await props.params;
  const t = getModeles(isValidLocale(locale) ? locale : "fr").templates.find((x) => x.slug === slug);
  if (!t) return {};
  return modelesMetadata(locale, `/modeles/${slug}`, t.title, t.description);
}

export default async function ModelePage(props: Props) {
  const { locale: raw, slug } = await props.params;
  const locale: Locale = isValidLocale(raw) ? raw : "fr";
  const d = getModeles(locale);
  const t = d.templates.find((x) => x.slug === slug);
  if (!t) notFound();
  const nonce = (await headers()).get("x-nonce") || undefined;
  const base = `https://ark-fid.ch/${locale}`;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: d.labels.home, item: `${base}/` },
      { "@type": "ListItem", position: 2, name: d.labels.hub, item: `${base}/modeles/` },
      { "@type": "ListItem", position: 3, name: t.h1, item: `${base}/modeles/${t.slug}/` },
    ],
  };
  const multi = t.variants.length > 1;
  const sep = modelesContentLocale(locale) === "fr" ? "\u00a0: " : ": ";

  return (
    <div className="min-h-screen">
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="mx-auto max-w-[860px] px-6 py-10 md:py-14">
        <nav aria-label="Breadcrumb" className="mb-6">
          <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
            <li><Link href={`/${locale}/`} className="hover:underline">{d.labels.home}</Link></li>
            <li className="flex items-center gap-1"><span>/</span><Link href={`/${locale}/modeles/`} className="hover:underline">{d.labels.hub}</Link></li>
            <li className="flex items-center gap-1"><span>/</span><span aria-current="page" className="font-medium text-foreground">{t.h1}</span></li>
          </ol>
        </nav>
        <PageHero title={t.h1} description={t.summary} />

        <div className="mt-8 space-y-3 rounded-2xl bg-surface-warm p-6 text-sm dark:bg-card">
          <p><strong>{d.labels.when}{sep}</strong>{t.when}</p>
          <p><strong>{d.labels.where}{sep}</strong>{t.where}</p>
          <p className="font-medium" data-modele-avis>{d.labels.disclaimer}</p>
        </div>

        {t.variants.map((v) => (
          <section key={v.file} className="mt-10">
            <h2 className="text-xl font-semibold">{multi ? `${d.labels.template}${sep}${v.label}` : d.labels.template}</h2>
            <p className="mt-3">
              <a href={docxHref(locale, v.file)} download className="font-medium text-brand-hover underline">
                {d.labels.download}{multi ? ` (${v.label})` : ""}
              </a>
            </p>
            <div className="mt-4 space-y-3 rounded-2xl border border-border bg-card p-6 font-mono text-[13px] leading-relaxed">
              {v.blocks.map((b, i) => (
                <p key={i}>
                  {b.split("\n").map((line, j) => (
                    <span key={j}>
                      {j > 0 && <br />}
                      {boldSegments(line).map((s, k) => (s.bold ? <strong key={k}>{s.text}</strong> : <span key={k}>{s.text}</span>))}
                    </span>
                  ))}
                </p>
              ))}
            </div>
          </section>
        ))}

        <section className="mt-10">
          <h2 className="text-xl font-semibold">{d.labels.notes}</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5">{t.notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </section>

        <section className="mt-10">
          <h2 className="text-xl font-semibold">{d.labels.legal}</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            {t.legal.map((l) => (
              <li key={l.url}><a href={l.url} rel="noopener" target="_blank" className="underline">{l.label}</a>{sep}{l.text}</li>
            ))}
          </ul>
        </section>

        <p className="mt-10 text-sm">
          {d.labels.help}{" "}
          <Link href={contactHref(`/${locale}`, null, "offer")} className="underline">{d.labels.contact}</Link>
          {" · "}
          <Link href={`/${locale}/modeles/`} className="underline">{d.labels.all}</Link>
        </p>
      </div>
    </div>
  );
}
