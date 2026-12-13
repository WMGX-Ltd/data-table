import type { ReactNode } from "react";

import type {
  DataTableBadge,
  DataTableColumn,
  DataTableColumnType,
} from "./types";

/**
 * Typed column definitions. A plain `DataTableColumn` reads its value as
 * `unknown`; a column built here knows the value's type from the row, so
 * `badge` and `cell` get it typed, `type` only offers renderers that fit it,
 * and a key that is not on the row is a compile error.
 *
 * ```ts
 * const col = columnHelper<User>();
 * const columns = [
 *   col.accessor("email", { header: "Email", type: "email", sortable: true }),
 *   col.accessor("status", { header: "Status", type: "badge", badge: (status) => STATUS[status] }),
 *   col.computed((user) => user.org?.name, { id: "org", header: "Organisation" }),
 *   col.display({ id: "open", header: "", cell: (user) => <OpenButton user={user} /> }),
 * ];
 * ```
 */

/** The renderers that make sense for a value of type `TValue`. */
export type ColumnTypeFor<TValue> = [NonNullable<TValue>] extends [never]
  ? DataTableColumnType
  : [NonNullable<TValue>] extends [boolean]
    ? "boolean"
    : [NonNullable<TValue>] extends [number]
      ? "number" | "money" | "badge" | "id" | "text"
      : [NonNullable<TValue>] extends [Date]
        ? "date"
        : [NonNullable<TValue>] extends [string]
          ? "text" | "email" | "id" | "badge" | "date"
          : DataTableColumnType;

type TypedOptions<TRow, TValue> = Omit<
  DataTableColumn<TRow>,
  "id" | "accessor" | "type" | "badge" | "cell"
> & {
  type?: ColumnTypeFor<TValue>;
  badge?: (value: TValue, row: TRow) => DataTableBadge;
  /** Custom cell; gets the column's value as well as the row. */
  cell?: (row: TRow, value: TValue) => ReactNode;
};

type Key<TRow> = Extract<keyof TRow, string>;

export function columnHelper<TRow>() {
  function build<TValue>(
    id: string,
    read: (row: TRow) => TValue,
    { badge, cell, ...options }: TypedOptions<TRow, TValue>,
  ): DataTableColumn<TRow> {
    return {
      ...options,
      id,
      accessor: read,
      // The table hands these back the value `read` produced, so it is a TValue.
      badge: badge && ((value, row) => badge(value as TValue, row)),
      cell: cell && ((row) => cell(row, read(row))),
    };
  }

  /** A column reading one field of the row; the key is the column id unless `id` is given. */
  function accessor<K extends Key<TRow>>(
    key: K,
    options: TypedOptions<TRow, TRow[K]> & { id?: string },
  ): DataTableColumn<TRow> {
    return build(options.id ?? key, (row) => row[key], options);
  }

  /** A column whose value is worked out from the row. */
  function computed<TValue>(
    read: (row: TRow) => TValue,
    options: TypedOptions<TRow, TValue> & { id: string },
  ): DataTableColumn<TRow> {
    return build(options.id, read, options);
  }

  /** A column with no value of its own: buttons, composite cells. Never exported or filtered. */
  function display(
    options: Omit<
      DataTableColumn<TRow>,
      "accessor" | "type" | "badge" | "sortable" | "filterable" | "options"
    > & { cell: (row: TRow) => ReactNode },
  ): DataTableColumn<TRow> {
    return { exportable: false, hideable: false, ...options };
  }

  return { accessor, computed, display };
}
