import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type RefObject,
} from "react";

/**
 * The measured width of the table's card in px, or `null` before the first
 * measurement. Columns drop by the table's width rather than the window's,
 * because a sidebar or a rail narrows one without the other.
 */
const TableWidthContext = createContext<number | null>(null);

export const TableWidthProvider = TableWidthContext.Provider;

/**
 * The table's width, for a cell that folds a dropped column's value into
 * itself. `null` means not measured yet, which renders as if there were room.
 */
export function useTableWidth(): number | null {
  return useContext(TableWidthContext);
}

/** Whether a column that wants `showFrom` px has them. Unmeasured counts as yes. */
export function fitsWidth(showFrom: number | undefined, width: number | null) {
  return showFrom == null || width == null || width >= showFrom;
}

// Measured before paint, so a phone never shows a desktop's columns for a frame.
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/** The width of `ref`'s element, kept up to date as it resizes. */
export function useElementWidth(ref: RefObject<HTMLElement | null>) {
  const [width, setWidth] = useState<number | null>(null);

  useIsomorphicLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    setWidth(element.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);

  return width;
}
