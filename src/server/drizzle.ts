import {
  and,
  asc,
  bindIfParam,
  desc,
  isNotNull,
  isNull,
  not,
  or,
  sql,
  type SQL,
  type SQLWrapper,
} from "drizzle-orm";

import type { ListInput } from "../core/list-input";
import {
  planListQuery,
  type ListColumns,
  type ListCondition,
  type ListPlanOptions,
} from "../core/list-query";

/**
 * Drizzle adapter for a server list. A column's `field` is a Drizzle column
 * or any SQL expression (a joined table's column, a `sql` fragment).
 *
 * ```ts
 * const columns = {
 *   name: { field: users.name, type: "text", search: true, sort: true },
 *   status: { field: users.status, type: "enum", filter: true },
 *   createdAt: { field: users.createdAt, type: "date", sort: true, filter: true },
 * } satisfies DrizzleListColumns;
 *
 * list: protectedProcedure.input(listInputFor(columns)).query(async ({ input }) => {
 *   const { where, orderBy, limit, offset } = toDrizzleQuery(columns, input, {
 *     defaultOrderBy: [desc(users.createdAt)],
 *   });
 *   const rows = await db.select().from(users).where(where)
 *     .orderBy(...orderBy).limit(limit).offset(offset);
 *   const total = await db.$count(users, where);
 *   return { rows, total };
 * });
 * ```
 *
 * Only portable SQL is emitted (`lower(...) like`), so it runs on Postgres,
 * MySQL and SQLite alike.
 */
export type DrizzleListColumns = ListColumns<SQLWrapper>;

/** `%`, `_` and the escape itself match literally inside a LIKE pattern. */
function likePattern(term: string): string {
  return `%${term.toLowerCase().replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

function containsText(field: SQLWrapper, term: string): SQL {
  return sql`lower(${field}) like ${likePattern(term)} escape '\\'`;
}

/** Text compares like the local table does: ignoring case. */
function equalsText(field: SQLWrapper, value: string): SQL {
  return sql`lower(${field}) = ${value.toLowerCase()}`;
}

/**
 * `field <op> value`, with the value bound through the column's own encoder
 * (as Drizzle's `eq` does), so a Date reaches a timestamp column correctly.
 * Drizzle's operators are typed per column, which a map of mixed columns can't
 * satisfy; this takes any column or expression.
 */
function compare(field: SQLWrapper, op: "=" | "<>" | ">" | ">=" | "<" | "<=", value: unknown): SQL {
  return sql`${field} ${sql.raw(op)} ${bindIfParam(value, field)}`;
}

function toSql({ field, type, ...condition }: ListCondition<SQLWrapper>) {
  switch (condition.op) {
    case "contains":
      return containsText(field, condition.value);
    case "eq":
      return type === "text" && typeof condition.value === "string"
        ? equalsText(field, condition.value)
        : compare(field, "=", condition.value);
    case "ne":
      return type === "text" && typeof condition.value === "string"
        ? not(equalsText(field, condition.value))
        : compare(field, "<>", condition.value);
    case "gt":
      return compare(field, ">", condition.value);
    case "gte":
      return compare(field, ">=", condition.value);
    case "lt":
      return compare(field, "<", condition.value);
    case "lte":
      return compare(field, "<=", condition.value);
    case "in":
      return sql`${field} in ${condition.values.map((value) => bindIfParam(value, field))}`;
    case "isTrue":
      return compare(field, "=", true);
    case "isFalse":
      // Unset counts as false, as it does in the local table.
      return or(compare(field, "=", false), isNull(field));
    case "isEmpty":
      return type === "text"
        ? or(isNull(field), compare(field, "=", ""))
        : isNull(field);
    case "isNotEmpty":
      return type === "text"
        ? and(isNotNull(field), compare(field, "<>", ""))
        : isNotNull(field);
  }
}

export interface DrizzleListOptions extends ListPlanOptions {
  /** Applied when the client has not sorted. Pass one so paging is stable. */
  defaultOrderBy?: SQL[];
  /** Scope every query (an organisation, soft deletes). ANDed with the rest. */
  where?: SQL;
}

/**
 * Turn a list input into `{ where, orderBy, limit, offset }` for a select.
 * `where` is undefined when nothing narrows the list, which Drizzle reads as
 * no WHERE clause.
 */
export function toDrizzleQuery(
  columns: DrizzleListColumns,
  input: ListInput,
  options: DrizzleListOptions = {},
) {
  const plan = planListQuery(columns, input, options);
  const search =
    plan.search &&
    or(...plan.search.fields.map((field) => containsText(field, plan.search!.term)));

  return {
    where: and(options.where, search, ...plan.conditions.map(toSql)),
    orderBy: plan.sort.length
      ? plan.sort.map(({ field, desc: descending }) =>
          descending ? desc(field) : asc(field),
        )
      : (options.defaultOrderBy ?? []),
    limit: plan.limit,
    offset: plan.offset,
  };
}
