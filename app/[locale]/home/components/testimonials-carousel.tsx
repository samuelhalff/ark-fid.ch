"use client";

import * as React from "react";
import Image from "next/image";
import { testimonialAvatarMap } from "@/src/lib/testimonialImages";
import { Star } from "@phosphor-icons/react";

interface Testimonial {
  name?: string;
  company?: string;
  service?: string;
  testimonial: string;
  rating?: number;
  lang?: string;
  original?: string;
  sourceLabel?: string;
  sourceUrl?: string;
  dateLabel?: string;
  translationNote?: string;
  originalLabel?: string;
}

interface TestimonialsCarouselProps {
  testimonials: Testimonial[];
  anonymousLabel: string;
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

function StarRating({ rating }: { rating: number }) {
  return (
    <div
      className="flex items-center gap-0.5 shrink-0"
      role="img"
      aria-label={`${rating} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <StarIcon key={star} filled={star <= rating} />
      ))}
    </div>
  );
}

// Stars only when the testimonial carries its own rating: never a default.
function getRating(testimonial: Testimonial): number | null {
  const { rating } = testimonial;
  return typeof rating === "number" && rating >= 1 && rating <= 5 ? rating : null;
}

// The dated Google reviews quoted word for word (Pierre S., Mathis L.) lead
// the carousel in their listed order (docs/DECISIONS.md); the others follow,
// named and anonymous interleaved.
function interleaveTestimonials(testimonials: Testimonial[]): Testimonial[] {
  const lead = testimonials.filter((t) => !!t.name && !!t.dateLabel);
  const rest = testimonials.filter((t) => !lead.includes(t));
  const named = rest.filter((t) => !!t.name);
  const anonymous = rest.filter((t) => !t.name);

  const result: Testimonial[] = [...lead];
  let namedIdx = 0;
  let anonIdx = 0;

  // Pattern: anonymous, named, anonymous, anonymous, named, etc.
  while (namedIdx < named.length || anonIdx < anonymous.length) {
    if (anonIdx < anonymous.length) {
      result.push(anonymous[anonIdx++]);
    }
    if (anonIdx < anonymous.length) {
      result.push(anonymous[anonIdx++]);
    }
    if (namedIdx < named.length) {
      result.push(named[namedIdx++]);
    }
  }

  return result;
}

function TestimonialCard({
  testimonial,
  anonymousLabel,
  index,
  readMore,
  readLess,
}: {
  testimonial: Testimonial;
  anonymousLabel: string;
  index: number;
  readMore: string;
  readLess: string;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const isLong = testimonial.testimonial.length > CLAMP_AT;
  const quoteId = React.useId();
  const isNamed = !!testimonial.name;
  const authorName = isNamed ? testimonial.name : anonymousLabel;
  const rating = getRating(testimonial);

  // Named testimonials use male avatar, anonymous alternate between male/female based on index
  const avatarPath = isNamed
    ? "/assets/testimonials/avatar.avif"
    : index % 2 === 0
      ? "/assets/testimonials/avatar.avif"
      : "/assets/testimonials/avatar-female.avif";
  const avatarSrc = testimonialAvatarMap[avatarPath];

  return (
    <article
      aria-label={`Review by ${authorName}`}
      className="shrink-0 w-[min(320px,calc(100vw-3.5rem))] sm:w-[400px] lg:w-[460px]"
    >
      <figure className="m-0 h-full rounded-[24px] bg-surface-warm p-6 shadow-sm transition-colors duration-200 hover:bg-card dark:bg-card dark:hover:bg-surface-warm">
        {/* Header with avatar, name, company and rating */}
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
                {authorName}
              </cite>
              {testimonial.sourceUrl ? (
                <p className="text-sm text-muted-foreground">
                  <a
                    href={testimonial.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-border underline-offset-4 transition-colors hover:text-foreground hover:decoration-current"
                  >
                    {testimonial.sourceLabel}
                  </a>
                  {isNamed && testimonial.company ? (
                    <span> · {testimonial.company}</span>
                  ) : !isNamed && testimonial.service ? (
                    <span> · {testimonial.service}</span>
                  ) : null}
                  {testimonial.dateLabel ? <span> · {testimonial.dateLabel}</span> : null}
                </p>
              ) : isNamed && testimonial.company ? (
                <p className="text-sm text-muted-foreground">
                  {testimonial.company}
                </p>
              ) : testimonial.service ? (
                <p className="text-sm text-muted-foreground">
                  {testimonial.service}
                </p>
              ) : null}
            </div>
          </div>
          {rating !== null ? <StarRating rating={rating} /> : null}
        </figcaption>

        {/* Testimonial quote */}
        <blockquote className="text-[15px] leading-relaxed text-muted-foreground">
          <p id={quoteId} className={isLong && !expanded ? "line-clamp-5" : undefined}>
            &quot;{testimonial.testimonial}&quot;
          </p>
        </blockquote>
        {isLong ? (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={quoteId}
            onClick={() => setExpanded((v) => !v)}
            className="mt-2 rounded-sm text-sm font-medium text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {expanded ? readLess : readMore}
          </button>
        ) : null}
        {testimonial.translationNote && testimonial.original ? (
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
            {testimonial.translationNote}
            {!isLong || expanded ? (
              <>
                {" "}· {testimonial.originalLabel}{" "}
                <span lang={testimonial.lang}>&quot;{testimonial.original}&quot;</span>
              </>
            ) : null}
          </p>
        ) : null}
      </figure>
    </article>
  );
}

export default function TestimonialsCarousel({
  testimonials,
  anonymousLabel,
  readMore,
  readLess,
  label,
}: TestimonialsCarouselProps) {
  const interleavedTestimonials = React.useMemo(
    () => interleaveTestimonials(testimonials),
    [testimonials]
  );

  // Duplicate for seamless loop
  const duplicatedTestimonials = [
    ...interleavedTestimonials,
    ...interleavedTestimonials,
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
          const duplicate = index >= interleavedTestimonials.length;
          return (
            <div
              key={index}
              className="testimonials-slide flex shrink-0"
              data-duplicate={duplicate ? "" : undefined}
            >
              <TestimonialCard
                testimonial={testimonial}
                anonymousLabel={anonymousLabel}
                index={index}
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
