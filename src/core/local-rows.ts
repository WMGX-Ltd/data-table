import { DAY_MS, getCellValue, type ColumnSource } from "./columns";
import type { ColumnFilter, SortState } from "./list-input";

/**
 * Search, filter and sort for tables that own their data outright.
 *
 * Not for server lists: a caller that passes its own `api` is paging on the
 * server from `api.queryInput`, and redoing any of this on one page of that
 * would give answers that are right for the page and wrong for the set.
 */

/** Anything an accessor returns that we know how to put in order. */
function comparableText(value: unknown): string {
  return typeof value === "string" ? value : (JSON.stringify(value) ?? "");
}

/** Nulls last in both directions: "no value" is never the interesting end. */
export function compareValues(a: unknown, b: unknown, desc = false): number {
  const aEmpty = a == null || a === "";
  const bEmpty = b == null || b === "";
  if (aEmpty || bEmpty) return aEmpty === bEmpty ? 0 : aEmpty ? 1 : -1;
  return (desc ? -1 : 1) * compareFilled(a, b);
}

function compareFilled(a: unknown, b: unknown): number {
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") {
    return Number(a) - Number(b);
  }
  return comparableText(a).localeCompare(comparableText(b), undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

/** Text a search or text filter can match against; null when there is none. */
function searchableText(value: unknown): string | null {
  if (typeof value === "string") return value.toLowerCase();
  if (typeof value === "number" || typeof value === "bigint") {
    return String(value);
  }
  return null;
}

/**
 * A date input gives "yyyy-mm-dd", which `new Date` reads as UTC midnight.
 * Read it as local midnight instead, so "before 1 Sep" means the admin's 1 Sep.
 */
function toTime(value: unknown): number | null {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "string") {
    const time = new Date(
      /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00` : value,
    ).getTime();
    return Number.isNaN(time) ? null : time;
  }
  if (typeof value === "number") return value;
  return null;
}

function matchesFilter(
  type: ColumnSource<unknown>["type"],
  value: unknown,
  filter: ColumnFilter,
): boolean {
  const target = filter.value;

  switch (filter.operator) {
    case "isTrue":
      return Boolean(value);
    case "isFalse":
      return !value;
    case "isEmpty":
      return value == null || value === "";
    case "isNotEmpty":
      return value != null && value !== "";
    case "in":
      return (
        Array.isArray(target) && target.map(String).includes(String(value))
      );
    case "contains": {
      const text = searchableText(value);
      return text !== null && text.includes(String(target).toLowerCase());
    }
    case "eq":
    case "ne": {
      const equal =
        type === "number" || type === "money"
          ? Number(value) === Number(target)
          : String(value ?? "").toLowerCase() ===
            String(target ?? "").toLowerCase();
      return filter.operator === "eq" ? equal : !equal;
    }
    case "gt":
    case "gte":
    case "lt":
    case "lte": {
      if (typeof value !== "number") return false;
      const limit = Number(target);
      if (filter.operator === "gt") return value > limit;
      if (filter.operator === "gte") return value >= limit;
      if (filter.operator === "lt") return value < limit;
      return value <= limit;
    }
    case "on": {
      const time = toTime(value);
      const day = toTime(target);
      if (time === null || day === null) return false;
      return time >= day && time < day + DAY_MS;
    }
    case "before":
    case "after": {
      const time = toTime(value);
      const limit = toTime(target);
      if (time === null || limit === null) return false;
      // "After 1 Sep" starts on 2 Sep; the whole of the named day is excluded.
      return filter.operator === "before"
        ? time < limit
        : time >= limit + DAY_MS;
    }
    case "between": {
      if (!Array.isArray(target) || target.length !== 2) return false;
      if (type === "date") {
        const time = toTime(value);
        const from = toTime(target[0]);
        const to = toTime(target[1]);
        if (time === null || from === null || to === null) return false;
        // Both named days are included.
        return time >= from && time < to + DAY_MS;
      }
      if (typeof value !== "number") return false;
      return value >= Number(target[0]) && value <= Number(target[1]);
    }
  }
}

export function applyLocalQuery<TRow>(
  rows: TRow[],
  columns: ColumnSource<TRow>[],
  query: { search: string; filters: ColumnFilter[]; sort: SortState[] },
): TRow[] {
  const search = query.search.trim().toLowerCase();
  const filters = query.filters.flatMap((filter) => {
    const column = columns.find(({ id }) => id === filter.id);
    return column ? [{ filter, column }] : [];
  });

  let result = rows;
  if (search || filters.length > 0) {
    result = rows.filter(
      (row) =>
        (!search ||
          columns.some((column) =>
            searchableText(getCellValue(column, row))?.includes(search),
          )) &&
        filters.every(({ filter, column }) =>
          matchesFilter(column.type, getCellValue(column, row), filter),
        ),
    );
  }

  const sort = query.sort[0];
  const sortColumn = sort && columns.find(({ id }) => id === sort.id);
  if (!sort || !sortColumn?.sortable) return result;

  return [...result].sort((a, b) =>
    compareValues(
      getCellValue(sortColumn, a),
      getCellValue(sortColumn, b),
      sort.desc,
    ),
  );
}
