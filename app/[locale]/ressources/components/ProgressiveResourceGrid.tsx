"use client";

import { useState } from "react";
import LoadMoreControls from "@/src/components/ui/load-more-controls";
import { cn } from "@/src/lib/utils";
import ResourceGrid from "./ResourceGrid";
import {
  buildResourceCategories,
  type ResourceCategoryId,
  type ResourceCategoryLabels,
} from "@/src/lib/resourceCategories";

interface ArticleResource {
  slug: string;
  title: string;
  description: string;
  author?: string;
  date?: string;
  /** Explicit category, read by the filter (src/lib/resourceCategories.ts). */
  category?: string;
}

interface ProgressiveResourceGridProps {
  articles: ArticleResource[];
  locale?: string;
  labels?: {
    ReadArticle?: string;
    By?: string;
    Published?: string;
  };
  categoryFilter: string;
  categoryLabels: ResourceCategoryLabels;
  step?: number;
  loadMoreLabel: string;
  showAllLabel: string;
}

export default function ProgressiveResourceGrid({
  articles,
  locale,
  labels,
  categoryFilter,
  categoryLabels,
  step = 12,
  loadMoreLabel,
  showAllLabel,
}: ProgressiveResourceGridProps) {
  const categories = buildResourceCategories(articles, categoryLabels);
  const [activeCategory, setActiveCategory] = useState("all");
  const filteredArticles =
    activeCategory === "all"
      ? articles
      : articles.filter(
          (article) => categories.bySlug[article.slug] === activeCategory
        );
  const total = filteredArticles.length;
  const [visibleCount, setVisibleCount] = useState(Math.min(step, total));

  const setFilter = (category: ResourceCategoryId | "all") => {
    setActiveCategory(category);
    const nextTotal =
      category === "all"
        ? articles.length
        : articles.filter(
            (article) => categories.bySlug[article.slug] === category
          ).length;
    setVisibleCount(Math.min(step, nextTotal));
  };

  const countOf = (id: string) =>
    articles.filter((article) => categories.bySlug[article.slug] === id).length;
  const filters: { id: ResourceCategoryId | "all"; label: string; count: number }[] = [
    { id: "all", label: categoryLabels.all, count: articles.length },
    ...categories.items
      .map(({ id, label }) => ({ id: id as ResourceCategoryId, label, count: countOf(id) }))
      .sort((a, b) => b.count - a.count),
  ];

  return (
    <>
      {/* Every topic is visible with its size; one row to swipe on phones, wrapped above. */}
      <div
        role="group"
        aria-label={categoryFilter}
        className="-mx-4 mb-8 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {filters.map(({ id, label, count }) => {
          const active = id === activeCategory;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(id)}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                active
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-background text-foreground hover:border-foreground/40 hover:bg-muted"
              )}
            >
              {label}
              <span className={cn("tabular-nums", active ? "text-muted-inverse" : "text-muted-foreground")}>{count}</span>
            </button>
          );
        })}
      </div>
      <ResourceGrid
        articles={filteredArticles}
        locale={locale}
        visibleCount={visibleCount}
        categoryBySlug={categories.bySlug}
        categoryLabels={categoryLabels}
        labels={labels}
      />
      <LoadMoreControls
        hasMore={visibleCount < total}
        loadMoreLabel={loadMoreLabel}
        showAllLabel={showAllLabel}
        onLoadMore={() =>
          setVisibleCount((current) => Math.min(current + step, total))
        }
        onShowAll={() => setVisibleCount(total)}
      />
    </>
  );
}
