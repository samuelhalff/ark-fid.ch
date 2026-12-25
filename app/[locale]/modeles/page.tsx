import Link from "next/link";
import { headers } from "next/headers";
import type { Metadata } from "next";
import PageHero from "@/src/components/site/page-hero";
import { isValidLocale, type Locale } from "@/src/lib/i18n";
import { getModeles } from "@/src/lib/modeles";
import { modelesMetadata } from "./meta";

export const revalidate = false;

export async function generateMetadata(props: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await props.params;
  const d = getModeles(isValidLocale(locale) ? locale : "fr");
  return modelesMetadata(locale, "/modeles", d.hub.title, d.hub.description);
}

export default async function ModelesHub(props: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await props.params;
  const locale: Locale = isValidLocale(raw) ? raw : "fr";
  const d = getModeles(locale);
  const nonce = (await headers()).get("x-nonce") || undefined;
  const base = `https://ark-fid.ch/${locale}`;
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: d.labels.home, item: `${base}/` },
        { "@type": "ListItem", position: 2, name: d.labels.hub, item: `${base}/modeles/` },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: d.hub.h1,
      itemListElement: d.templates.map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.h1, url: `${base}/modeles/${t.slug}/` })),
    },
  ];

  return (
    <div className="min-h-screen">
      <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="mx-auto max-w-[1200px] px-6 py-10 md:py-14">
        <nav aria-label="Breadcrumb" className="mb-6">
          <ol className="flex items-center gap-1 text-sm text-muted-foreground">
            <li><Link href={`/${locale}/`} className="hover:underline">{d.labels.home}</Link></li>
            <li className="flex items-center gap-1"><span>/</span><span aria-current="page" className="font-medium text-foreground">{d.labels.hub}</span></li>
          </ol>
        </nav>
        <PageHero title={d.hub.h1} description={d.hub.intro} />
        <ul className="mt-10 grid gap-4 md:grid-cols-2">
          {d.templates.map((t) => (
            <li key={t.slug} className="rounded-2xl border border-border bg-card p-6">
              <h2 className="text-lg font-semibold">
                <Link href={`/${locale}/modeles/${t.slug}/`} className="hover:underline">{t.h1}</Link>
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">{t.summary}</p>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-sm text-muted-foreground">{d.labels.disclaimer} {d.hub.note}</p>
      </div>
    </div>
  );
}
