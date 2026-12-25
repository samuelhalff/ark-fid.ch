"use client";

import * as React from "react";
import Image from "next/image";
import { testimonialAvatarMap } from "@/src/lib/testimonialImages";
import { Star } from "@phosphor-icons/react";

export interface Testimonial {
  name: string;
  rating: number;
  /** Translated accessible name of the star rating. */
  ratingLabel: string;
  /** Translated accessible name of the review card. */
  reviewLabel: string;
  /** Original review text, word for word ("\n" separates paragraphs). */
  text: string;
  /** Language of the original when it differs from the page language. */
  lang?: string;
  sourceLabel: string;
  sourceUrl: string;
  dateLabel: string;
  /** Labelled translation into the page language, when the review is in another language. */
  translation?: string;
  translationNote?: string;
}

interface TestimonialsCarouselProps {
  testimonials: Testimonial[];
  readMore: string;
  readLess: string;
  /** Accessible name of the scrollable list (section title). */
  label?: string;
}

// Quotes longer than this are clamped to five lines with a toggle; the full text stays in the DOM.
const CLAMP_AT = 240;

const StarIcon = ({ filled }: { filled: boolean }) => (
  <Star
    size={18}
    weight={filled ? "fill" : "regular"}
    aria-hidden="true"
    className={filled ? "text-amber-400" : "text-muted-foreground/20"}
  />
);

function StarRating({ rating, label }: { rating: number; label: string }) {
  return (
    <div
      className="flex items-center gap-0.5 shrink-0"
      role="img"
      aria-label={label}
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <StarIcon key={star} filled={star <= rating} />
      ))}
    </div>
  );
}

function TestimonialCard({
  testimonial,
  readMore,
  readLess,
}: {
  testimonial: Testimonial;
  readMore: string;
  readLess: string;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const isLong = testimonial.text.length > CLAMP_AT;
  const quoteId = React.useId();
  const translationId = React.useId();
  const collapsed = isLong && !expanded;
  const avatarSrc = testimonialAvatarMap["/assets/testimonials/avatar.avif"];

  return (
    <article
      aria-label={testimonial.reviewLabel}
      className="shrink-0 w-[min(320px,calc(100vw-3.5rem))] sm:w-[400px] lg:w-[460px]"
    >
      <figure className="m-0 h-full rounded-[24px] bg-surface-warm p-6 shadow-sm transition-colors duration-200 hover:bg-card dark:bg-card dark:hover:bg-surface-warm">
        {/* Header with avatar, name, Google source link, month and rating */}
        <figcaption className="flex items-start justify-between gap-4 mb-4">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-11 h-11 shrink-0 rounded-full bg-white flex items-center justify-center">
              <Image
                src={avatarSrc}
                alt=""
                width={40}
                height={40}
                className="w-10 h-10 rounded-full"
                aria-hidden="true"
                loading="lazy"
                decoding="async"
                placeholder="blur"
                sizes="40px"
                quality={50}
              />
            </div>
            <div className="min-w-0 flex-1">
              <cite className="font-semibold text-base text-foreground not-italic block">
                {testimonial.name}
              </cite>
              <p className="text-sm text-muted-foreground">
                <a
                  href={testimonial.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline decoration-border underline-offset-4 transition-colors hover:text-foreground hover:decoration-current"
                >
                  {testimonial.sourceLabel}
                </a>
                <span> · {testimonial.dateLabel}</span>
              </p>
            </div>
          </div>
          <StarRating rating={testimonial.rating} label={testimonial.ratingLabel} />
        </figcaption>

        {/* Original text, word for word; the full text (and its translation) stays in the HTML when clamped. */}
        <blockquote className="text-[15px] leading-relaxed text-muted-foreground" lang={testimonial.lang}>
          <p id={quoteId} className={`whitespace-pre-line${collapsed ? " line-clamp-5" : ""}`}>
            &quot;{testimonial.text}&quot;
          </p>
        </blockquote>
        {testimonial.translation && testimonial.translationNote ? (
          <p id={translationId} hidden={collapsed} className="mt-3 whitespace-pre-line text-xs leading-relaxed text-muted-foreground">
            <span className="font-medium">{testimonial.translationNote}</span> · &quot;{testimonial.translation}&quot;
          </p>
        ) : null}
        {isLong ? (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={testimonial.translation ? `${quoteId} ${translationId}` : quoteId}
            onClick={() => setExpanded((v) => !v)}
            className="mt-2 rounded-sm text-sm font-medium text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {expanded ? readLess : readMore}
          </button>
        ) : null}
      </figure>
    </article>
  );
}

export default function TestimonialsCarousel({
  testimonials,
  readMore,
  readLess,
  label,
}: TestimonialsCarouselProps) {
  // Display order is the order of src/lib/google-reviews.ts.
  const orderedTestimonials = testimonials;

  // Duplicate for seamless loop
  const duplicatedTestimonials = [
    ...orderedTestimonials,
    ...orderedTestimonials,
  ];

  return (
    // Under 640px and with reduced motion, globals.css stops the animation and
    // turns the strip into a native horizontal scroll (snap, whole cards,
    // second copy hidden); the group is focusable (not a second landmark: the section already is one, under the same name) for keyboard scrolling.
    <div
      className="testimonials-carousel relative mx-auto w-full max-w-[1240px] overflow-hidden"
      role="group"
      aria-label={label}
      tabIndex={0}
    >
      <div data-edge-mask className="pointer-events-none absolute bottom-0 left-0 top-0 z-10 w-8 bg-background sm:w-12" aria-hidden="true" />
      <div data-edge-mask className="pointer-events-none absolute bottom-0 right-0 top-0 z-10 w-8 bg-background sm:w-12" aria-hidden="true" />
      <div
        className="flex animate-testimonials-scroll gap-5 px-5 sm:gap-6 sm:px-14"
        style={{ width: "max-content" }}
      >
        {duplicatedTestimonials.map((testimonial, index) => {
          const duplicate = index >= orderedTestimonials.length;
          // The second copy only fills the marquee loop: hidden from assistive
          // tech and out of the tab order. The App Router renders with Next's
          // bundled React 19, which emits inert="" for `inert: true` (an empty
          // string would be dropped as false).
          const hiddenCopy = duplicate ? { "aria-hidden": true, inert: true } : {};
          return (
            <div
              key={index}
              className="testimonials-slide flex shrink-0"
              data-duplicate={duplicate ? "" : undefined}
              {...hiddenCopy}
            >
              <TestimonialCard
                testimonial={testimonial}
                readMore={readMore}
                readLess={readLess}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
