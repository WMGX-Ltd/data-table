import { ArrowDown, ArrowUp, ArrowUpDown, MoreHorizontal } from "lucide-react";
import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  type DragEvent,
  type ReactNode,
} from "react";

import { downloadCsv, toCsv } from "../core/csv";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "./table";
import { cn } from "./utils";
import {
  DataTableCell,
  exportCellValue,
  formatCellValue,
  isExportable,
} from "./cells";
import { getCellValue } from "../core/columns";
import { formatMoneyValue, useDataTableConfig, type DataTableConfig } from "./config";
import { applyLocalQuery } from "../core/local-rows";
import { DataTableBulkBar } from "./data-table-bulk-bar";
import { DataTablePagination } from "./data-table-pagination";
import { DataTableToolbar } from "./data-table-toolbar";
import type { SortState } from "../core/list-input";
import type {
  BulkAction,
  DataTableColumn,
  DataTableFilterOption,
  RowAction,
} from "./types";
import { useDataTable, type DataTableApi } from "./use-data-table";
import { useRenderLimit } from "./use-render-limit";
import { fitsWidth, TableWidthProvider, useElementWidth } from "./use-table-width";
import {
  Button,
  Checkbox,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Skeleton,
} from "./ui";

export interface DataTableProps<TRow> {
  api?: DataTableApi<TRow>;
  columns: DataTableColumn<TRow>[];
  data: TRow[];
  getRowId: (row: TRow) => string;
  total?: number;
  isLoading?: boolean;
  isFetching?: boolean;
  onRowClick?: (row: TRow) => void;
  /** A second click on a row, the way a file list opens what was selected. */
  onRowDoubleClick?: (row: TRow) => void;
  /** Makes rows draggable (native HTML drag); called as a drag starts. */
  onRowDragStart?: (row: TRow, event: DragEvent<HTMLTableRowElement>) => void;
  /**
   * The page a row opens. Use it instead of `onRowClick` when a row navigates:
   * every cell carries a real link, so middle-click, ctrl/cmd-click and "Open
   * in new tab" work, and the focused row opens on Enter. Links and buttons in
   * a cell sit above the row's link; anything else clickable needs `relative`.
   */
  rowHref?: (row: TRow) => string;
  rowClassName?: (row: TRow) => string | undefined;
  /**
   * Content for a full-width row under `row`, or null for none. The caller owns
   * which rows are open, usually with a toggle button in one of its cells.
   */
  renderSubRow?: (row: TRow) => ReactNode;
  /** A "⋯" menu at the end of each row. Return an empty list for none on that row. */
  rowActions?: (row: TRow) => RowAction<TRow>[];
  bulkActions?: BulkAction<TRow>[];
  enableSelection?: boolean;
  enableSearch?: boolean;
  enablePagination?: boolean;
  /**
   * A CSV download of the visible columns. A table that owns its rows exports
   * every row matching the search and filters; a server list exports the
   * loaded page unless `rows` fetches the rest.
   */
  exportCsv?:
    | boolean
    | { filename?: string; rows?: () => TRow[] | Promise<TRow[]> };
  /** Keep the header row in view; the table scrolls inside the card. */
  stickyHeader?: boolean;
  /** A bar under the rows, inside the card, for summaries about the whole list. */
  footer?: ReactNode;
  searchPlaceholder?: string;
  toolbarActions?: ReactNode;
  /** Shown when there are no rows at all. A search or filter that matches nothing says so itself. */
  emptyMessage?: ReactNode;
  title?: ReactNode;
  description?: ReactNode;
  className?: string;
  /**
   * Names the table for its saved column choices and its remembered view
   * (search, filters, sort, paging). Defaults to the column ids, which is
   * enough unless two tables on one page share the same columns.
   */
  storageKey?: string;
  /** Initial sort for a table that owns its rows; a supplied `api` sets its own. */
  defaultSort?: SortState[];
  loadingRows?: number;
}

/**
 * A cell in a `rowHref` row: the row's link fills it, and the cell's own links
 * and buttons are lifted above that link so they keep their clicks.
 */
const LINKED_CELL =
  "relative [&_a:not([data-row-link])]:relative [&_button]:relative";

/**
 * A header's content: a full-width flex row, so every header sits on the same
 * line whatever icons it holds (an inline box aligns to its baseline, and a
 * hidden sort arrow shifted it). Right-aligned headers put the arrow on the
 * left so the text lines up with the numbers under it.
 */
function headerLayout(align?: "left" | "right" | "center") {
  return cn(
    "flex w-full items-center gap-1.5 whitespace-nowrap",
    align === "right" && "flex-row-reverse",
    align === "center" && "justify-center",
  );
}

function alignClass(align?: "left" | "right" | "center") {
  if (align === "right") return "text-right";
  if (align === "center") return "text-center";
  return "text-left";
}

/** The distinct values in a column, as filter options, for `options: "auto"`. */
function distinctOptions<TRow>(
  column: DataTableColumn<TRow>,
  rows: TRow[],
  config: DataTableConfig,
): DataTableFilterOption[] {
  const seen = new Map<string, DataTableFilterOption>();
  for (const row of rows) {
    const value = getCellValue(column, row);
    if (value == null || value === "") continue;
    const key = String(value);
    if (seen.has(key)) continue;
    const badge = column.badge?.(value, row);
    seen.set(key, {
      value: key,
      label: badge?.label ?? (formatCellValue(column, value, config, row) || key),
      dotClassName: badge?.dotClassName,
    });
  }
  return [...seen.values()].sort((a, b) =>
    a.label.localeCompare(b.label, undefined, { numeric: true }),
  );
}

/** A column's footer total over `rows`, or null when it has none. */
function aggregateFor<TRow>(
  column: DataTableColumn<TRow>,
  rows: TRow[],
  config: DataTableConfig,
): ReactNode {
  const { aggregate } = column;
  if (!aggregate) return null;
  if (typeof aggregate === "function") return aggregate(rows);
  if (aggregate === "count") return rows.length.toLocaleString(config.locale);
  const numbers = rows
    .map((row) => getCellValue(column, row))
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  if (!numbers.length) return "—";
  const sum = numbers.reduce((total, value) => total + value, 0);
  const value = aggregate === "sum" ? sum : sum / numbers.length;
  return column.type === "money"
    ? formatMoneyValue(value, column.currency ?? config.currency, config.locale)
    : value.toLocaleString(config.locale, { maximumFractionDigits: 2 });
}

function RowActionsMenu<TRow>({
  row,
  actions,
}: {
  row: TRow;
  actions: RowAction<TRow>[];
}) {
  if (!actions.length) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Row actions">
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {actions.map((action) => (
          <DropdownMenuItem
            key={action.label}
            disabled={action.disabled}
            onSelect={() => action.onSelect(row)}
            className={cn(
              action.destructive && "text-destructive focus:text-destructive",
            )}
          >
            {action.icon && <action.icon />}
            {action.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function DataTable<TRow>({
  api: suppliedApi,
  columns: givenColumns,
  data,
  getRowId,
  total = data.length,
  isLoading = false,
  isFetching = false,
  onRowClick,
  onRowDoubleClick,
  onRowDragStart,
  rowHref,
  rowClassName,
  renderSubRow,
  rowActions,
  bulkActions,
  enableSelection = Boolean(bulkActions),
  enableSearch = false,
  enablePagination = false,
  exportCsv,
  stickyHeader = false,
  footer,
  searchPlaceholder,
  toolbarActions,
  emptyMessage = "No results.",
  title,
  description,
  className,
  storageKey,
  defaultSort,
  loadingRows = 5,
}: DataTableProps<TRow>) {
  const config = useDataTableConfig();
  const RowLink = config.link;
  const localApi = useDataTable({
    columns: givenColumns,
    getRowId,
    storageKey,
    defaultSort,
    persistSelectionAcrossPages: true,
    // Unused when the caller supplies its own api, which remembers its view.
    remember: !suppliedApi,
  });
  const api = suppliedApi ?? localApi;
  const isLocal = !suppliedApi;
  // "auto" options come from the rows, so only a table holding all of them
  // can offer them; a server list's page would offer a misleading subset.
  const columns = useMemo(
    () =>
      givenColumns.map((column) =>
        column.options === "auto"
          ? { ...column, options: isLocal ? distinctOptions(column, data, config) : undefined }
          : column,
      ),
    [givenColumns, data, isLocal, config],
  );
  const cardRef = useRef<HTMLDivElement>(null);
  const tableWidth = useElementWidth(cardRef);
  // The columns the table is wide enough for, which are also all its menus offer.
  const fitting = useMemo(
    () => columns.filter((column) => fitsWidth(column.showFrom, tableWidth)),
    [columns, tableWidth],
  );
  const visibleColumns = fitting.filter((column) =>
    api.isColumnVisible(column.id),
  );
  // A supplied api means the caller pages on the server and `data` is already
  // the page to show. Otherwise this table owns the whole set.
  const matched = isLocal ? applyLocalQuery(data, columns, api) : data;
  const rows =
    !isLocal || !enablePagination
      ? matched
      : matched.slice((api.page - 1) * api.pageSize, api.page * api.pageSize);
  const rowTotal = isLocal ? matched.length : total;
  const { limit, sentinel } = useRenderLimit(!enablePagination, rows.length);
  const shown = rows.length > limit ? rows.slice(0, limit) : rows;
  const pageIds = rows.map((row) => api.getRowId(row));
  const allSelected =
    pageIds.length > 0 && pageIds.every((id) => api.isSelected(id));
  const someSelected = pageIds.some((id) => api.isSelected(id));
  const hasRowActions = Boolean(rowActions);
  const colSpan = Math.max(
    visibleColumns.length + (enableSelection ? 1 : 0) + (hasRowActions ? 1 : 0),
    1,
  );
  const isFiltered = api.search.trim() !== "" || api.filters.length > 0;

  // A remembered page can outlive the rows it pointed at: land on the last one.
  const pageCount = Math.max(1, Math.ceil(rowTotal / api.pageSize));
  const { page, setPage } = api;
  useEffect(() => {
    if (enablePagination && !isLoading && !isFetching && page > pageCount) {
      setPage(pageCount);
    }
  }, [enablePagination, isFetching, isLoading, page, pageCount, setPage]);

  // Shift-click ticks every row between this one and the last one clicked.
  const lastToggled = useRef<number | null>(null);
  function selectRow(index: number, shift: boolean) {
    const id = pageIds[index];
    if (id === undefined) return;
    const checked = !api.isSelected(id);
    const last = lastToggled.current;
    if (shift && last !== null && last < pageIds.length) {
      api.setPageSelection(
        pageIds.slice(Math.min(last, index), Math.max(last, index) + 1),
        checked,
      );
    } else {
      api.toggleRow(id);
    }
    lastToggled.current = index;
  }

  const selectAllMatching = (() => {
    if (!allSelected || rowTotal <= pageIds.length) return undefined;
    if (isLocal) {
      if (api.selected.size >= matched.length) return undefined;
      return () =>
        api.setPageSelection(matched.map((row) => api.getRowId(row)), true);
    }
    return bulkActions?.some((action) => action.onAllMatching)
      ? () => api.setAllMatching(true)
      : undefined;
  })();

  const exportOptions = exportCsv === true ? {} : exportCsv || undefined;
  const onExport =
    exportOptions &&
    (async () => {
      try {
        const source = exportOptions.rows ? await exportOptions.rows() : matched;
        const exported = visibleColumns.filter(isExportable);
        const day = new Date().toISOString().slice(0, 10);
        downloadCsv(
          `${exportOptions.filename ?? storageKey ?? "export"}-${day}`,
          toCsv(
            source,
            exported.map((column) => ({
              header: column.header,
              value: (row: TRow) => exportCellValue(column, row, config),
            })),
          ),
        );
      } catch (error) {
        config.notify("error", error instanceof Error ? error.message : "Export failed");
      }
    });

  // Totals cover every matching row when the table holds them all, and the
  // loaded page on a server list.
  const hasAggregates = visibleColumns.some((column) => column.aggregate);
  const aggregateRows = isLocal ? matched : rows;
  const totalLabel = isLocal || rowTotal <= rows.length ? "Total" : "Page total";
  const labelColumnId = visibleColumns.find((column) => !column.aggregate)?.id;

  return (
    <TableWidthProvider value={tableWidth}>
      <div className={cn("flex flex-col gap-4", className)}>
        {(title != null || description != null) && (
          <div className="flex flex-col gap-0.5">
            {title && <h2 className="text-sm font-semibold">{title}</h2>}
            {description && (
              <p className="text-muted-foreground text-sm">{description}</p>
            )}
          </div>
        )}

        <DataTableToolbar
          columns={fitting}
          api={api}
          enableSearch={enableSearch}
          searchPlaceholder={searchPlaceholder}
          actions={toolbarActions}
          onExport={onExport}
        />

        <div ref={cardRef} className={config.cn("relative overflow-hidden", config.theme.card)}>
          {enableSelection && (api.selected.size > 0 || api.allMatching) && (
            <DataTableBulkBar
              api={api}
              actions={bulkActions ?? []}
              selectedRows={api.getSelectedRows(matched)}
              matchingTotal={rowTotal}
              onSelectAllMatching={selectAllMatching}
            />
          )}

          <Table containerClassName={cn(stickyHeader && "max-h-[70dvh]")}>
            <TableHeader
              className={cn(
                stickyHeader && "bg-card sticky top-0 z-10 [&_th]:bg-muted/50",
              )}
            >
              <TableRow className="border-border hover:bg-transparent">
                {enableSelection && (
                  <TableHead className="w-10 pl-4">
                    <Checkbox
                      aria-label="Select all on this page"
                      checked={
                        allSelected
                          ? true
                          : someSelected
                            ? "indeterminate"
                            : false
                      }
                      onCheckedChange={(value) =>
                        api.setPageSelection(pageIds, value === true)
                      }
                    />
                  </TableHead>
                )}
                {visibleColumns.map((column) => {
                  const sortState = api.sort[0];
                  const isSorted = sortState?.id === column.id;
                  const inner = (
                    <>
                      {column.icon && (
                        <column.icon className="text-muted-foreground size-4" />
                      )}
                      {column.header}
                      {column.sortable &&
                        (isSorted ? (
                          sortState?.desc ? (
                            <ArrowDown className="size-3.5" />
                          ) : (
                            <ArrowUp className="size-3.5" />
                          )
                        ) : (
                          <ArrowUpDown className="text-muted-foreground/40 size-3.5 opacity-0 transition-opacity group-hover/th:opacity-100" />
                        ))}
                    </>
                  );

                  return (
                    <TableHead
                      key={column.id}
                      aria-sort={
                        column.sortable
                          ? isSorted
                            ? sortState?.desc
                              ? "descending"
                              : "ascending"
                            : "none"
                          : undefined
                      }
                      className={cn(
                        "text-foreground/80",
                        alignClass(column.align),
                        column.headerClassName,
                      )}
                    >
                      {column.sortable ? (
                        // A button, not a click handler on the cell: sorting has
                        // to be reachable from the keyboard like every other
                        // control in the table.
                        <button
                          type="button"
                          onClick={() => api.toggleSort(column.id)}
                          className={cn(
                            "group/th hover:text-foreground focus-visible:ring-ring rounded-sm transition-colors outline-none select-none focus-visible:ring-2",
                            headerLayout(column.align),
                          )}
                        >
                          {inner}
                        </button>
                      ) : (
                        <span className={headerLayout(column.align)}>
                          {inner}
                        </span>
                      )}
                    </TableHead>
                  );
                })}
                {hasRowActions && (
                  <TableHead className="w-10">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>

            <TableBody
              className={cn(isFetching && "opacity-60 transition-opacity")}
            >
              {isLoading &&
                Array.from({ length: loadingRows }).map((_, index) => (
                  <TableRow key={`skeleton-${index}`} className="border-border">
                    {enableSelection && (
                      <TableCell className="pl-4">
                        <Skeleton className="size-4 rounded-[5px]" />
                      </TableCell>
                    )}
                    {visibleColumns.map((column) => (
                      <TableCell key={column.id}>
                        <Skeleton className="h-4 w-24" />
                      </TableCell>
                    ))}
                    {hasRowActions && <TableCell />}
                  </TableRow>
                ))}

              {!isLoading &&
                shown.map((row, index) => {
                  const id = api.getRowId(row);
                  const selected = api.isSelected(id);
                  const subRow = renderSubRow?.(row);
                  const href = rowHref?.(row);
                  const openRow = href
                    ? () => config.navigate(href)
                    : onRowClick && (() => onRowClick(row));
                  return (
                    <Fragment key={id}>
                      <TableRow
                        data-state={selected ? "selected" : undefined}
                        className={cn(
                          "border-border",
                          openRow &&
                            "focus-visible:ring-ring cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset",
                          rowClassName?.(row),
                        )}
                        // A linked row's clicks land on the cells' links.
                        onClick={href ? undefined : openRow}
                        onDoubleClick={onRowDoubleClick && (() => onRowDoubleClick(row))}
                        draggable={onRowDragStart ? true : undefined}
                        onDragStart={onRowDragStart && ((event) => onRowDragStart(row, event))}
                        tabIndex={openRow ? 0 : undefined}
                        onKeyDown={
                          openRow
                            ? (event) => {
                                // Only the row itself: Enter on a button or link
                                // inside it belongs to that control.
                                if (event.target !== event.currentTarget) return;
                                if (event.key !== "Enter" && event.key !== " ") {
                                  return;
                                }
                                event.preventDefault();
                                openRow();
                              }
                            : undefined
                        }
                      >
                        {enableSelection && (
                          <TableCell
                            className="pl-4"
                            onClick={(event) => event.stopPropagation()}
                          >
                            <Checkbox
                              aria-label="Select row"
                              checked={selected}
                              // Handled here rather than in onCheckedChange,
                              // which does not say whether shift was held.
                              onClick={(event) => {
                                event.preventDefault();
                                selectRow(index, event.shiftKey);
                              }}
                            />
                          </TableCell>
                        )}
                        {visibleColumns.map((column) => (
                          <TableCell
                            key={column.id}
                            className={cn(
                              alignClass(column.align),
                              column.className,
                              href && LINKED_CELL,
                            )}
                          >
                            {href && (
                              // One per cell, not one per row: a <tr> is not a
                              // dependable containing block for an overlay.
                              // Out of the tab order and hidden from screen
                              // readers; the focusable row is the keyboard path.
                              <RowLink
                                href={href}
                                tabIndex={-1}
                                aria-hidden
                                data-row-link
                                className="absolute inset-0"
                              />
                            )}
                            <DataTableCell column={column} row={row} />
                          </TableCell>
                        ))}
                        {rowActions && (
                          <TableCell
                            className="w-10 py-0 pr-2 text-right"
                            onClick={(event) => event.stopPropagation()}
                          >
                            <RowActionsMenu row={row} actions={rowActions(row)} />
                          </TableCell>
                        )}
                      </TableRow>
                      {subRow != null && subRow !== false && (
                        <TableRow className="border-border hover:bg-transparent">
                          <TableCell
                            colSpan={colSpan}
                            className="bg-muted/40 p-0"
                          >
                            {subRow}
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}

              {!isLoading && shown.length < rows.length && (
                <TableRow ref={sentinel} className="border-border hover:bg-transparent">
                  <TableCell colSpan={colSpan} className="text-muted-foreground py-3 text-center text-xs">
                    {`${rows.length - shown.length} more`}
                  </TableCell>
                </TableRow>
              )}

              {!isLoading && rows.length === 0 && (
                <TableRow className="border-border hover:bg-transparent">
                  <TableCell
                    colSpan={colSpan}
                    className="text-muted-foreground py-12 text-center text-sm"
                  >
                    {isFiltered ? (
                      <div className="flex flex-col items-center gap-2">
                        <span>Nothing matches the search and filters.</span>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            api.setSearch("");
                            api.clearFilters();
                          }}
                        >
                          Clear search and filters
                        </Button>
                      </div>
                    ) : (
                      emptyMessage
                    )}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>

            {hasAggregates && !isLoading && rows.length > 0 && (
              <TableFooter
                className={cn(stickyHeader && "bg-card sticky bottom-0 [&_td]:bg-muted/50")}
              >
                <TableRow className="border-border hover:bg-transparent">
                  {enableSelection && <TableCell />}
                  {visibleColumns.map((column) => (
                    <TableCell
                      key={column.id}
                      className={cn("tabular-nums", alignClass(column.align))}
                    >
                      {column.aggregate ? (
                        aggregateFor(column, aggregateRows, config)
                      ) : column.id === labelColumnId ? (
                        <span className="text-muted-foreground">{totalLabel}</span>
                      ) : null}
                    </TableCell>
                  ))}
                  {hasRowActions && <TableCell />}
                </TableRow>
              </TableFooter>
            )}
          </Table>

          {footer && (
            <div className="border-border border-t px-3 py-2 text-sm">{footer}</div>
          )}
        </div>

        {enablePagination && <DataTablePagination api={api} total={rowTotal} />}
      </div>
    </TableWidthProvider>
  );
}
