/**
 * The part of a column the table's logic needs, without any React: where its
 * value comes from and what kind of value it is. The React `DataTableColumn`
 * extends this.
 */

export type DataTableColumnType =
  | "text"
  | "number"
  | "money"
  | "date"
  | "badge"
  | "email"
  | "id"
  | "boolean";

export interface ColumnSource<TRow> {
  id: string;
  type?: DataTableColumnType;
  /** Read the value from a row. Defaults to `row[id]`. */
  accessor?: (row: TRow) => unknown;
  sortable?: boolean;
}

export function getCellValue<TRow>(column: ColumnSource<TRow>, row: TRow): unknown {
  if (column.accessor) return column.accessor(row);
  return (row as Record<string, unknown>)[column.id];
}

export const DAY_MS = 24 * 60 * 60 * 1000;
