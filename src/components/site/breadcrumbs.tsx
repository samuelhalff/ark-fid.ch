import StructuredData from "@/src/components/seo/StructuredData";
import { buildBreadcrumbList } from "@/src/lib/structuredData";
import { getTranslations, isValidLocale } from "@/src/lib/i18n";

const SITE = "https://ark-fid.ch";

/** One breadcrumb step: label and site-relative path ("/fr/services/"). The last step is the current page. */
export type Crumb = { name: string; path: string };

/** Home > Services (> service): the trail of the services index and of the service pages. */
export function serviceCrumbs(
  locale: string,
  labels: { home: string; services: string },
  current?: { name: string; path: string },
): Crumb[] {
  return [
    { name: labels.home, path: `/${locale}/` },
    { name: labels.services, path: `/${locale}/services/` },
    ...(current ? [current] : []),
  ];
}

/**
 * Visible breadcrumb and its BreadcrumbList JSON-LD, built from the same array
 * so they never differ (positions, names and URLs).
 */
export default async function Breadcrumbs({
  items,
  nonce,
  className,
}: {
  items: Crumb[];
  nonce?: string;
  className?: string;
}) {
  if (!items.length) return null;
  // Landmark name in the page language: the locale is the first segment of the trail's paths.
  const pathLocale = items[0].path.split("/")[1] ?? "";
  const ariaLabel = isValidLocale(pathLocale)
    ? ((await getTranslations(pathLocale, "navbar"))("Breadcrumb") as string)
    : "Breadcrumb";
  const jsonLd = buildBreadcrumbList(items.map((c) => ({ name: c.name, item: `${SITE}${c.path}` })));
  const last = items.length - 1;
  return (
    <>
      <StructuredData nonce={nonce} data={jsonLd} />
      <nav aria-label={ariaLabel} className={className}>
        <ol className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
          {items.map((c, i) => (
            <li key={c.path} className="flex items-center gap-1">
              {i > 0 ? (
                <span className="text-muted-foreground" aria-hidden="true">
                  /
                </span>
              ) : null}
              {i === last ? (
                <span aria-current="page" className="font-medium text-foreground">
                  {c.name}
                </span>
              ) : (
                <a href={c.path} className="hover:underline">
                  {c.name}
                </a>
              )}
            </li>
          ))}
        </ol>
      </nav>
    </>
  );
}
