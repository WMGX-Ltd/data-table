import type { ComponentType, ReactNode } from "react";

import type { ColumnSource, DataTableColumnType } from "../core/columns";
import type { CsvValue } from "../core/csv";
import type { FilterOperator, ListInput } from "../core/list-input";

export type { DataTableColumnType };

/** Any icon component that takes a className: lucide, heroicons, your own. */
export type DataTableIcon = ComponentType<{ className?: string }>;

export type DataTableBadgeVariant =
  "default" | "secondary" | "destructive" | "outline";

export interface DataTableBadge {
  label?: string;
  variant?: DataTableBadgeVariant;
  dotClassName?: string;
}

export interface DataTableFilterOption {
  label: string;
  value: string;
  dotClassName?: string;
}

/** A total under a column: a built-in sum or average, or your own over the rows. */
export type DataTableAggregate<TRow> =
  "sum" | "avg" | "count" | ((rows: TRow[]) => ReactNode);

export interface DataTableColumn<TRow> extends ColumnSource<TRow> {
  header: string;
  icon?: DataTableIcon;
  cell?: (row: TRow) => ReactNode;
  filterable?: boolean;
  /**
   * The values a filter picks from. `"auto"` lists the distinct values in the
   * rows, for a table that owns its rows; a server list has only one page, so
   * it falls back to a typed filter there.
   */
  options?: DataTableFilterOption[] | "auto";
  badge?: (value: unknown, row: TRow) => DataTableBadge;
  /** `date` columns: a day (default), a day and time, or "3 hours ago". */
  format?: "date" | "datetime" | "relative";
  /** `money` columns: ISO currency code. Default NZD. */
  currency?: string;
  /** Cut long text to one line, `true` at 16rem or a max width in px; hover shows it all. */
  truncate?: boolean | number;
  /** A total in the table's footer row. Server lists total the current page. */
  aggregate?: DataTableAggregate<TRow>;
  /** The value a CSV export writes. Defaults to the cell's value. */
  exportValue?: (row: TRow) => CsvValue;
  /** Leave out of CSV exports. Columns with neither a value nor `exportValue` always are. */
  exportable?: boolean;
  align?: "left" | "right" | "center";
  hideable?: boolean;
  defaultHidden?: boolean;
  /**
   * The table width in px this column needs before it shows. Below it the
   * column leaves the table and its menus; `useTableWidth` lets another cell
   * pick up its value.
   */
  showFrom?: number;
  className?: string;
  headerClassName?: string;
}

/** The current search and filters, for an action that runs on every matching row. */
export type ListCriteria = Pick<ListInput, "search" | "sort" | "filters">;

export interface BulkAction<TRow> {
  label: string;
  icon?: DataTableIcon;
  /**
   * Every selected row. A server list's selection never leaves the current
   * page. Return a promise to show the action as running and clear the
   * selection when it succeeds.
   */
  onClick: (rows: TRow[]) => unknown;
  /**
   * For a server list: run on every row matching the search and filters, not
   * only the loaded page. Offering it is what shows "Select all N matching";
   * actions without it are disabled while that is on.
   */
  onAllMatching?: (criteria: ListCriteria) => unknown;
  /** Ask before running. A function gets the number of rows it will touch. */
  confirm?: string | ((count: number) => string);
  disabled?: boolean;
  variant?: "default" | "outline" | "ghost" | "destructive";
}

/** One entry in a row's "⋯" menu. */
export interface RowAction<TRow> {
  label: string;
  icon?: DataTableIcon;
  onSelect: (row: TRow) => void;
  disabled?: boolean;
  destructive?: boolean;
}

export const OPERATORS_BY_TYPE: Record<DataTableColumnType, FilterOperator[]> =
  {
    text: ["contains", "eq", "ne", "isEmpty", "isNotEmpty"],
    number: ["eq", "gt", "gte", "lt", "lte", "between", "isEmpty", "isNotEmpty"],
    money: ["eq", "gt", "gte", "lt", "lte", "between", "isEmpty", "isNotEmpty"],
    date: ["on", "before", "after", "between", "isEmpty", "isNotEmpty"],
    badge: ["in"],
    email: ["contains", "eq", "isEmpty", "isNotEmpty"],
    id: ["contains", "eq"],
    boolean: ["isTrue", "isFalse"],
  };

/** Operators that take no value: picking one is the whole filter. */
export const VALUELESS_OPERATORS = new Set<FilterOperator>([
  "isTrue",
  "isFalse",
  "isEmpty",
  "isNotEmpty",
]);

export const OPERATOR_LABELS: Record<FilterOperator, string> = {
  contains: "contains",
  eq: "is",
  ne: "is not",
  gt: "greater than",
  gte: "≥",
  lt: "less than",
  lte: "≤",
  in: "is any of",
  between: "between",
  on: "on",
  before: "before",
  after: "after",
  isTrue: "is true",
  isFalse: "is false",
  isEmpty: "is empty",
  isNotEmpty: "is not empty",
};
