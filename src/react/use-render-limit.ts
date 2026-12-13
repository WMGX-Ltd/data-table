import { useEffect, useRef, useState } from "react";

/** Rows an unpaged table renders at a time; more render as the last one nears the view. */
export const RENDER_STEP = 200;

/**
 * How many rows an unpaged table renders, and the row to watch: when it comes
 * within 600px of the view the limit grows by `RENDER_STEP`, so a few thousand
 * rows never mount at once.
 */
export function useRenderLimit(enabled: boolean, total: number) {
  const [limit, setLimit] = useState(RENDER_STEP);
  const sentinel = useRef<HTMLTableRowElement>(null);
  const hasMore = enabled && total > limit;
  useEffect(() => {
    const element = sentinel.current;
    if (!hasMore || !element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setLimit((n) => n + RENDER_STEP);
      },
      { rootMargin: "600px 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [hasMore, limit]);
  return { limit: enabled ? limit : Infinity, sentinel };
}
