import { useCallback, useEffect, useMemo, useState } from "react";
import { z } from "zod";

import {
  listInputSchema,
  type ColumnFilter,
  type ListInput,
  type SortState,
} from "../core/list-input";
import type { DataTableColumn } from "./types";
import { PAGE_SIZE_OPTIONS } from "./data-table-pagination";
import { useDebouncedValue } from "./use-debounced-value";
import { usePersistedState } from "./use-persisted-state";

export interface UseDataTableOptions<TRow> {
  columns: DataTableColumn<TRow>[];
  getRowId: (row: TRow) => string;
  pageSize?: number;
  defaultSort?: SortState[];
  debounceMs?: number;
  /** Mirror search, sort, filters, page and page size into the URL, with this prefix. */
  urlKey?: string;
  /**
   * Names the table for its saved column choices and its remembered view.
   * Defaults to `urlKey`, then to the table's column ids.
   */
  storageKey?: string;
  /**
   * Names the remembered view separately from the column choices, for a table
   * that shows different lists (e.g. one per linked device). Defaults to
   * `storageKey`.
   */
  viewKey?: string;
  /**
   * Keep the selection when the page or sort changes. Only for a table that
   * holds every row: a server list only has the current page, so a bulk action
   * could not act on rows selected elsewhere.
   */
  persistSelectionAcrossPages?: boolean;
  /**
   * Remember the view (search, sort, filters, paging) for when the page is
   * visited again. Column choices are saved either way. Default true; turn it off for a picker in
   * a dialog or a wizard, where a stale search would only confuse.
   */
  remember?: boolean;
}

export interface DataTableApi<TRow> {
  search: string;
  setSearch: (value: string) => void;
  sort: SortState[];
  toggleSort: (id: string) => void;
  setSortDirection: (id: string, desc: boolean) => void;
  clearSort: () => void;
  filters: ColumnFilter[];
  upsertFilter: (filter: ColumnFilter) => void;
  removeFilter: (id: string) => void;
  clearFilters: () => void;
  page: number;
  setPage: (page: number) => void;
  pageSize: number;
  setPageSize: (size: number) => void;
  hiddenColumns: Set<string>;
  isColumnVisible: (id: string) => boolean;
  toggleColumn: (id: string) => void;
  resetColumns: () => void;
  selected: Set<string>;
  isSelected: (id: string) => boolean;
  toggleRow: (id: string) => void;
  setPageSelection: (ids: string[], checked: boolean) => void;
  clearSelection: () => void;
  /**
   * The selection stands for every row matching the search and filters, not
   * only the loaded ones. Server lists only; set by "Select all N matching".
   */
  allMatching: boolean;
  setAllMatching: (value: boolean) => void;
  getSelectedRows: (rows: TRow[]) => TRow[];
  getRowId: (row: TRow) => string;
  queryInput: ListInput;
}

/** The table's view params in the URL, each prefixed with `urlKey`. */
type UrlParam = "q" | "sort" | "filters" | "page" | "size";

/** Whether the URL carries any `<urlKey>_*` param, the table's or its page's. */
export function urlCarriesView(
  searchParams: Pick<URLSearchParams, "keys">,
  urlKey: string,
): boolean {
  return [...searchParams.keys()].some((name) => name.startsWith(`${urlKey}_`));
}

function serializeSort(sort: SortState[]): string {
  return sort
    .map((item) => `${item.id}.${item.desc ? "desc" : "asc"}`)
    .join(",");
}

function parseSort(raw: string | null): SortState[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((part) => {
      const [id, direction] = part.split(".");
      if (!id) return null;
      return { id, desc: direction === "desc" } satisfies SortState;
    })
    .filter((item): item is SortState => item !== null);
}

/**
 * How the table is being viewed. The page remembers it (`usePersistedState`),
 * so coming back to the list shows it as it was left.
 */
const viewSchema = z.object({
  search: z.string(),
  sort: listInputSchema.shape.sort,
  filters: listInputSchema.shape.filters,
  page: listInputSchema.shape.page,
  // Wider than the list input's cap: a page may offer larger sizes to a
  // procedure of its own (Server Logs goes to 1,000).
  pageSize: z.number().int().min(1),
});
type TableView = z.infer<typeof viewSchema>;

/** Filters come from the URL, so anyone can hand us any shape: check it. */
function parseFilters(raw: string | null): ColumnFilter[] {
  if (!raw) return [];
  try {
    const parsed = listInputSchema.shape.filters.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

export function useDataTable<TRow>(
  options: UseDataTableOptions<TRow>,
): DataTableApi<TRow> {
  const {
    columns,
    getRowId,
    pageSize: initialPageSize = 25,
    defaultSort = [],
    debounceMs = 300,
    urlKey,
    storageKey = urlKey,
    viewKey,
    persistSelectionAcrossPages = false,
    remember = true,
  } = options;
  const param = useCallback(
    (name: string) => (urlKey ? `${urlKey}_${name}` : name),
    [urlKey],
  );
  const tableKey = storageKey ?? columns.map(({ id }) => id).join(",");

  // A URL that carries any of this table's params (a shared link, or the
  // browser's own history) says what to show; otherwise the remembered view
  // does. A page that keeps its own filters under the same prefix makes the
  // same check (`urlCarriesView`), so the two never mix. Read on the client
  // only: the first render matches the server's, which has no URL to read.
  const viewFromUrl = (): TableView | null => {
    if (!urlKey) return null;
    const searchParams = new URLSearchParams(window.location.search);
    if (!urlCarriesView(searchParams, urlKey)) return null;
    const read = (name: UrlParam) => searchParams.get(param(name));
    const rawSort = read("sort");
    return {
      search: read("q") ?? "",
      // `sort=` (empty) is a cleared sort; no param at all is the default.
      sort: rawSort !== null ? parseSort(rawSort) : defaultSort,
      filters: parseFilters(read("filters")),
      page: Number(read("page")) || 1,
      // Only a size the pager offers: a hand-typed size could exceed what the
      // server accepts.
      pageSize:
        PAGE_SIZE_OPTIONS.find((size) => size === Number(read("size"))) ??
        initialPageSize,
    };
  };
  const [view, setView] = usePersistedState<TableView>(
    `table:${viewKey ?? tableKey}`,
    () => ({
      search: "",
      sort: defaultSort,
      filters: [],
      page: 1,
      pageSize: initialPageSize,
    }),
    { schema: viewSchema, override: viewFromUrl, persist: remember },
  );
  const { search, sort, filters, page, pageSize } = view;
  const defaultHidden = useMemo(
    () => columns.filter((column) => column.defaultHidden).map(({ id }) => id),
    [columns],
  );
  // Saved column choices are read after mount, not in the initialiser: the
  // page is server-rendered, and the server has no localStorage, so reading it
  // during the first render would not match the HTML it hydrates.
  const hiddenStorageKey = `dt:${tableKey}:hidden`;
  const [hiddenColumns, setHiddenColumns] = useState<Set<string>>(
    () => new Set(defaultHidden),
  );
  const [hiddenLoaded, setHiddenLoaded] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [allMatching, setAllMatching] = useState(false);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(hiddenStorageKey);
      if (stored) setHiddenColumns(new Set(JSON.parse(stored) as string[]));
    } catch {
      // Ignore unavailable or malformed local storage.
    }
    setHiddenLoaded(true);
  }, [hiddenStorageKey]);

  // Waits for the read above, or the defaults would overwrite the saved choice.
  useEffect(() => {
    if (!hiddenLoaded) return;
    try {
      window.localStorage.setItem(
        hiddenStorageKey,
        JSON.stringify([...hiddenColumns]),
      );
    } catch {
      // Ignore unavailable local storage.
    }
  }, [hiddenColumns, hiddenStorageKey, hiddenLoaded]);

  // Anything that changes which rows match starts again from page 1.
  const setSearch = useCallback(
    (value: string) => setView((v) => ({ ...v, search: value, page: 1 })),
    [setView],
  );
  const toggleSort = useCallback(
    (id: string) =>
      setView((v) => {
        const current = v.sort[0];
        const sort: SortState[] =
          current?.id !== id
            ? [{ id, desc: false }]
            : current.desc
              ? []
              : [{ id, desc: true }];
        return { ...v, sort, page: 1 };
      }),
    [setView],
  );
  const setSortDirection = useCallback(
    (id: string, desc: boolean) =>
      setView((v) => ({ ...v, sort: [{ id, desc }], page: 1 })),
    [setView],
  );
  const clearSort = useCallback(
    () => setView((v) => ({ ...v, sort: [], page: 1 })),
    [setView],
  );
  const upsertFilter = useCallback(
    (filter: ColumnFilter) =>
      setView((v) => ({
        ...v,
        filters: [...v.filters.filter(({ id }) => id !== filter.id), filter],
        page: 1,
      })),
    [setView],
  );
  const removeFilter = useCallback(
    (id: string) =>
      setView((v) => ({
        ...v,
        filters: v.filters.filter((filter) => filter.id !== id),
        page: 1,
      })),
    [setView],
  );
  const clearFilters = useCallback(
    () => setView((v) => ({ ...v, filters: [], page: 1 })),
    [setView],
  );
  const setPage = useCallback(
    (next: number) => setView((v) => ({ ...v, page: next })),
    [setView],
  );
  const setPageSize = useCallback(
    (size: number) => setView((v) => ({ ...v, pageSize: size, page: 1 })),
    [setView],
  );
  const isColumnVisible = useCallback(
    (id: string) => !hiddenColumns.has(id),
    [hiddenColumns],
  );
  const toggleColumn = useCallback((id: string) => {
    setHiddenColumns((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const resetColumns = useCallback(
    () => setHiddenColumns(new Set(defaultHidden)),
    [defaultHidden],
  );
  const isSelected = useCallback((id: string) => selected.has(id), [selected]);
  const toggleRow = useCallback((id: string) => {
    // Unticking one row means the selection is no longer "all of them".
    setAllMatching(false);
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const setPageSelection = useCallback((ids: string[], checked: boolean) => {
    if (!checked) setAllMatching(false);
    setSelected((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, []);
  const clearSelection = useCallback(() => {
    setSelected(new Set());
    setAllMatching(false);
  }, []);
  const getSelectedRows = useCallback(
    (rows: TRow[]) => rows.filter((row) => selected.has(getRowId(row))),
    [getRowId, selected],
  );
  const criteria = useMemo(
    () => ({ search: search.trim() || undefined, sort, filters }),
    [filters, search, sort],
  );
  const debouncedCriteria = useDebouncedValue(criteria, debounceMs);
  const queryInput = useMemo<ListInput>(
    () => ({ ...debouncedCriteria, page, pageSize }),
    [debouncedCriteria, page, pageSize],
  );
  // A selection only means something against the rows it was made on. Search
  // and filters change which rows exist; on a server list, paging and sorting
  // change which rows are loaded too. Adjusted during render rather than in an
  // effect: this is derived state, and an effect would leave one frame where
  // the banner counts rows that are already gone.
  const rowSetKey = JSON.stringify(
    persistSelectionAcrossPages
      ? [debouncedCriteria.search, debouncedCriteria.filters]
      : queryInput,
  );
  const [selectionRowSetKey, setSelectionRowSetKey] = useState(rowSetKey);
  if (rowSetKey !== selectionRowSetKey) {
    setSelectionRowSetKey(rowSetKey);
    if (selected.size > 0) setSelected(new Set());
    if (allMatching) setAllMatching(false);
  }

  const hasDefaultSort = defaultSort.length > 0;
  // Also runs on mount, so a remembered view shows in the URL straight away.
  useEffect(() => {
    if (!urlKey) return;
    const next = new URLSearchParams(window.location.search);
    const setOrDelete = (name: string, value: string) => {
      if (value) next.set(param(name), value);
      else next.delete(param(name));
    };

    setOrDelete("q", search.trim());
    // An empty value records a cleared sort, so it is not read back as the
    // default sort.
    if (sort.length === 0 && hasDefaultSort) next.set(param("sort"), "");
    else setOrDelete("sort", serializeSort(sort));
    setOrDelete("filters", filters.length ? JSON.stringify(filters) : "");
    setOrDelete("page", page > 1 ? String(page) : "");
    setOrDelete("size", pageSize !== initialPageSize ? String(pageSize) : "");
    const query = next.toString();
    window.history.replaceState(
      window.history.state,
      "",
      query ? `${window.location.pathname}?${query}` : window.location.pathname,
    );
  }, [
    filters,
    hasDefaultSort,
    initialPageSize,
    page,
    pageSize,
    param,
    search,
    sort,
    urlKey,
  ]);

  return {
    search,
    setSearch,
    sort,
    toggleSort,
    setSortDirection,
    clearSort,
    filters,
    upsertFilter,
    removeFilter,
    clearFilters,
    page,
    setPage,
    pageSize,
    setPageSize,
    hiddenColumns,
    isColumnVisible,
    toggleColumn,
    resetColumns,
    selected,
    isSelected,
    toggleRow,
    setPageSelection,
    clearSelection,
    allMatching,
    setAllMatching,
    getSelectedRows,
    getRowId,
    queryInput,
  };
}
