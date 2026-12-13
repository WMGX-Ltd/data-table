import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { z } from "zod";

const subscribeNever = () => () => undefined;

/**
 * False while React hydrates server HTML, true for a component mounted on the
 * client (a client-side navigation). The server has no sessionStorage, so a
 * saved value read while hydrating would not match the HTML.
 */
const useCanReadStorage = () =>
  useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );

/** Per page and key. Client only: it reads the current path. */
const storageKeyFor = (key: string) => `view:${window.location.pathname}:${key}`;

function readStored<T>(
  storageKey: string,
  initial: T,
  schema: z.ZodType<T> | undefined,
): { value: T } | null {
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    if (raw === null) return null;
    const stored: unknown = JSON.parse(raw);
    if (schema) {
      const parsed = schema.safeParse(stored);
      return parsed.success ? { value: parsed.data } : null;
    }
    // Without a schema, a value saved by an older build that no longer has the
    // initial's shape is dropped rather than trusted.
    const sameShape =
      typeof stored === typeof initial &&
      Array.isArray(stored) === Array.isArray(initial) &&
      (stored === null) === (initial === null);
    return sameShape ? { value: stored as T } : null;
  } catch {
    return null;
  }
}

export interface PersistedStateOptions<T> {
  /** Validates the saved value; one that fails is ignored. */
  schema?: z.ZodType<T>;
  /**
   * A value that wins over the saved one when it returns non-null, e.g. what
   * the URL says to show. Called on the client only. The value is still saved
   * from then on.
   */
  override?: () => T | null;
  /** False makes it a plain `useState`: nothing is read or saved. */
  persist?: boolean;
}

/**
 * `useState` that the page remembers. Use it for how a list is being viewed
 * (search, filters, sort, tab, page size), so going back to the page, by the
 * browser's back button, a breadcrumb or the sidebar, shows it as it was left.
 *
 * Saved in sessionStorage per pathname and `key`: it lasts for the browser
 * tab, and `key` only has to be unique within the page.
 *
 * ```ts
 * const [status, setStatus] = usePersistedState("status", "all");
 * ```
 */
export function usePersistedState<T>(
  key: string,
  initial: T | (() => T),
  options: PersistedStateOptions<T> = {},
): [T, Dispatch<SetStateAction<T>>] {
  const { schema, persist = true, override } = options;
  const canReadStorage = useCanReadStorage();
  const resolveInitial = () =>
    typeof initial === "function" ? (initial as () => T)() : initial;
  // What the client should start from: the override, then the saved value.
  const restore = (fallback: T): T | null =>
    override?.() ??
    (persist ? (readStored(storageKeyFor(key), fallback, schema)?.value ?? null) : null);

  const [state, setState] = useState<T>(() => {
    const fallback = resolveInitial();
    return canReadStorage ? (restore(fallback) ?? fallback) : fallback;
  });

  // A page loaded fresh hydrates with what the server rendered: restore once
  // mounted instead. Client-side navigations already did in the initialiser.
  const needsRestore = useRef(!canReadStorage);
  useEffect(() => {
    if (!needsRestore.current) return;
    needsRestore.current = false;
    const restored = restore(state);
    if (restored !== null) setState(restored);
    // Once, on mount. It runs before the save below, so the saved value is
    // read before the default is written over it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!persist || needsRestore.current) return;
    try {
      window.sessionStorage.setItem(storageKeyFor(key), JSON.stringify(state));
    } catch {
      // Storage is full or blocked: the page still works, it just forgets.
    }
  }, [persist, key, state]);

  return [state, setState];
}
