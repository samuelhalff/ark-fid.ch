"use client";

interface LoadMoreControlsProps {
  hasMore: boolean;
  loadMoreLabel: string;
  showAllLabel: string;
  onLoadMore: () => void;
  onShowAll: () => void;
}

export default function LoadMoreControls({
  hasMore,
  loadMoreLabel,
  showAllLabel,
  onLoadMore,
  onShowAll,
}: LoadMoreControlsProps) {
  if (!hasMore) {
    return null;
  }

  return (
    <div className="flex items-center gap-3 justify-center mt-8">
      <button
        type="button"
        className="inline-flex min-h-11 items-center rounded-full border border-foreground/25 px-5 text-sm font-medium transition-colors hover:border-foreground hover:bg-foreground hover:text-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        onClick={onLoadMore}
      >
        {loadMoreLabel}
      </button>
      <button
        type="button"
        className="inline-flex min-h-11 items-center px-3 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        onClick={onShowAll}
      >
        {showAllLabel}
      </button>
    </div>
  );
}
