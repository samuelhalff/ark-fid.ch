// Global 404 page that delegates to the localized 404 implementation.
// This ensures unmatched routes (e.g., /fr/unknown) render our rich 404 with
// localized suggestions and services rather than the Next.js default.
import LocaleNotFound from "@/app/[locale]/not-found";

export default function NotFound() {
  // Outside app/[locale] there is no localized layout, hence no <main>: give the page its
  // landmark and the skip-link target here. pt-0 keeps the spacing of the localized 404.
  return (
    <main id="main-content" className="pt-0">
      <LocaleNotFound />
    </main>
  );
}
