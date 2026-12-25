"use client";

import { useState } from "react";
import LoadMoreControls from "@/src/components/ui/load-more-controls";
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

  return (
    <>
      <select
        aria-label={categoryFilter}
        className="mb-6 min-h-12 w-full rounded-xl border border-border bg-background px-4 font-medium sm:max-w-sm"
        value={activeCategory}
        onChange={(event) => setFilter(event.currentTarget.value as ResourceCategoryId | "all")}
      >
        <option value="all">{categoryLabels.all} ({articles.length})</option>
        {categories.items.map(({ id, label }) => (
          <option key={id} value={id}>
            {label} ({articles.filter((article) => categories.bySlug[article.slug] === id).length})
          </option>
        ))}
      </select>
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
