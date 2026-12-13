import type { ColumnFilter, ListInput } from "./list-input";

/**
 * The ORM-agnostic half of a server list: checks a `ListInput` against a column
 * map and turns it into a plan of plain conditions. The Prisma (`./prisma`) and
 * Drizzle (`./drizzle`) adapters each turn that plan into their own query.
 *
 * The column map is the allowlist. A client can only search, sort or filter by
 * an id the map names, and only in the ways the map allows, so a private field
 * is never reachable however the input is crafted.
 */

export type ListColumnType = "text" | "number" | "date" | "boolean" | "enum";

/**
 * One column a list can be queried by. `field` is whatever the ORM adapter
 * needs to address it: a (dotted) field path for Prisma, a column for Drizzle.
 */
export interface ListColumnSpec<TField> {
  field: TField;
  type: ListColumnType;
  /** Part of the free-text search. Text and enum columns only. */
  search?: boolean;
  sort?: boolean;
  filter?: boolean;
}

export type ListColumns<TField> = Record<string, ListColumnSpec<TField>>;

export type ListScalar = string | number | boolean | Date;

/**
 * One condition the query must meet. Filters that span a range (a date "on",
 * "between") arrive as two conditions, which are ANDed like every other.
 */
export type ListCondition<TField> = {
  field: TField;
  type: ListColumnType;
} & (
  | { op: "contains"; value: string }
  | { op: "eq" | "ne" | "gt" | "gte" | "lt" | "lte"; value: ListScalar }
  | { op: "in"; values: ListScalar[] }
  | { op: "isTrue" | "isFalse" | "isEmpty" | "isNotEmpty" }
);

export interface ListPlan<TField> {
  search?: { term: string; fields: TField[] };
  conditions: ListCondition<TField>[];
  sort: { field: TField; desc: boolean }[];
  page: number;
  pageSize: number;
  limit: number;
  offset: number;
}

export interface ListPlanOptions {
  /**
   * The zone a bare date ("2026-09-01") is a day in. A date filter matches
   * whole days in it: "on 1 Sep" is 1 Sep 00:00 to 2 Sep 00:00 there.
   * Default UTC.
   */
  timeZone?: string;
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Minutes `timeZone` is ahead of UTC at `instant`. */
function zoneOffsetMinutes(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return Math.round((asUtc - instant.getTime()) / 60_000);
}

/** The instant a calendar day starts in `timeZone`, `addDays` after the named one. */
export function zonedDayStart(
  date: string,
  timeZone: string,
  addDays = 0,
): Date | null {
  const match = DATE_ONLY.exec(date);
  if (!match) return null;
  const wallClock = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]) + addDays,
  );
  // Twice, so a day that starts just after a DST change lands on the right side.
  let instant = wallClock;
  for (let i = 0; i < 2; i++) {
    instant = wallClock - zoneOffsetMinutes(new Date(instant), timeZone) * 60_000;
  }
  return new Date(instant);
}

function toNumber(value: unknown): number | null {
  const number = typeof value === "number" ? value : Number(value);
  return typeof value !== "boolean" && value !== "" && Number.isFinite(number)
    ? number
    : null;
}

/** A filter value as the column's type, or null when it is not one. */
function coerce(type: ListColumnType, value: unknown): ListScalar | null {
  if (value == null) return null;
  if (type === "number") return toNumber(value);
  if (type === "date") {
    if (typeof value !== "string" && typeof value !== "number") return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : null;
}

function dateConditions<TField>(
  spec: ListColumnSpec<TField>,
  filter: ColumnFilter,
  timeZone: string,
): ListCondition<TField>[] {
  const base = { field: spec.field, type: spec.type };
  // A bare day covers the whole of it; a full timestamp is an exact instant.
  const start = (value: unknown, addDays = 0) =>
    typeof value === "string" && DATE_ONLY.test(value)
      ? zonedDayStart(value, timeZone, addDays)
      : (coerce("date", value) as Date | null);
  const range = (from: Date | null, to: Date | null): ListCondition<TField>[] =>
    from && to
      ? [
          { ...base, op: "gte", value: from },
          { ...base, op: "lt", value: to },
        ]
      : [];

  const value = filter.value;
  switch (filter.operator) {
    case "on":
      return range(start(value), start(value, 1));
    case "before": {
      const limit = start(value);
      return limit ? [{ ...base, op: "lt", value: limit }] : [];
    }
    case "after": {
      // "After 1 Sep" starts on 2 Sep: the named day is excluded.
      const limit = start(value, 1);
      return limit ? [{ ...base, op: "gte", value: limit }] : [];
    }
    case "between":
      // Both named days are included.
      return Array.isArray(value) && value.length === 2
        ? range(start(value[0]), start(value[1], 1))
        : [];
    default:
      return [];
  }
}

function filterConditions<TField>(
  spec: ListColumnSpec<TField>,
  filter: ColumnFilter,
  timeZone: string,
): ListCondition<TField>[] {
  const base = { field: spec.field, type: spec.type };
  const { operator, value } = filter;

  switch (operator) {
    case "isTrue":
    case "isFalse":
    case "isEmpty":
    case "isNotEmpty":
      return [{ ...base, op: operator }];
    case "contains":
      return typeof value === "string" && value.trim()
        ? [{ ...base, op: "contains", value: value.trim() }]
        : [];
    case "in": {
      if (!Array.isArray(value)) return [];
      const values = value
        .map((item) => coerce(spec.type, item))
        .filter((item): item is ListScalar => item !== null);
      return values.length ? [{ ...base, op: "in", values }] : [];
    }
    case "on":
    case "before":
    case "after":
      return spec.type === "date" ? dateConditions(spec, filter, timeZone) : [];
    case "between": {
      if (spec.type === "date") return dateConditions(spec, filter, timeZone);
      if (!Array.isArray(value) || value.length !== 2) return [];
      const from = coerce(spec.type, value[0]);
      const to = coerce(spec.type, value[1]);
      return from !== null && to !== null
        ? [
            { ...base, op: "gte", value: from },
            { ...base, op: "lte", value: to },
          ]
        : [];
    }
    case "eq":
    case "ne":
    case "gt":
    case "gte":
    case "lt":
    case "lte": {
      const coerced = coerce(spec.type, value);
      return coerced === null ? [] : [{ ...base, op: operator, value: coerced }];
    }
  }
}

/**
 * Check `input` against `columns` and plan the query. Anything the map does not
 * allow, or a value that is not the column's type, is dropped rather than
 * rejected: a stale saved view should still load, minus what no longer applies.
 */
export function planListQuery<TField>(
  columns: ListColumns<TField>,
  input: ListInput,
  { timeZone = "UTC" }: ListPlanOptions = {},
): ListPlan<TField> {
  const term = input.search?.trim();
  const searchFields = Object.values(columns)
    .filter((spec) => spec.search && (spec.type === "text" || spec.type === "enum"))
    .map((spec) => spec.field);

  const conditions = input.filters.flatMap((filter) => {
    const spec = columns[filter.id];
    return spec?.filter ? filterConditions(spec, filter, timeZone) : [];
  });

  const sort = input.sort.flatMap(({ id, desc }) => {
    const spec = columns[id];
    return spec?.sort ? [{ field: spec.field, desc }] : [];
  });

  return {
    search:
      term && searchFields.length ? { term, fields: searchFields } : undefined,
    conditions,
    sort,
    page: input.page,
    pageSize: input.pageSize,
    limit: input.pageSize,
    offset: (input.page - 1) * input.pageSize,
  };
}
