import type { ListInput } from "../core/list-input";
import {
  planListQuery,
  type ListColumns,
  type ListCondition,
  type ListPlanOptions,
} from "../core/list-query";

/**
 * Prisma adapter for a server list. A column's `field` is a field name, or a
 * dotted path through to-one relations (`"organization.name"`), which becomes
 * the nested shape Prisma expects in both `where` and `orderBy`.
 *
 * ```ts
 * const columns = {
 *   name: { field: "name", type: "text", search: true, sort: true },
 *   status: { field: "status", type: "enum", filter: true },
 *   org: { field: "organization.name", type: "text", sort: true },
 *   createdAt: { field: "createdAt", type: "date", sort: true, filter: true },
 * } satisfies PrismaListColumns;
 *
 * list: adminProcedure.input(listInputFor(columns)).query(async ({ input }) => {
 *   const query = toPrismaQuery<Prisma.UserWhereInput, Prisma.UserOrderByWithRelationInput>(
 *     columns, input, { defaultOrderBy: [{ createdAt: "desc" }] },
 *   );
 *   const [rows, total] = await db.$transaction([
 *     db.user.findMany(query),
 *     db.user.count({ where: query.where }),
 *   ]);
 *   return { rows, total };
 * });
 * ```
 */
export type PrismaListColumns = ListColumns<string>;

type Where = Record<string, unknown>;

/** `"a.b", x` → `{ a: { b: x } }`. A flat field passes straight through. */
function nest(path: string, value: unknown): Where {
  return path
    .split(".")
    .reduceRight<unknown>((inner, key) => ({ [key]: inner }), value) as Where;
}

function toWhere(condition: ListCondition<string>): Where {
  const at = (value: unknown) => nest(condition.field, value);
  // Text compares like the local table does: ignoring case.
  const text = condition.type === "text" ? { mode: "insensitive" } : {};

  switch (condition.op) {
    case "contains":
      return at({ contains: condition.value, mode: "insensitive" });
    case "eq":
      return at({ equals: condition.value, ...text });
    case "ne":
      return { NOT: at({ equals: condition.value, ...text }) };
    case "gt":
    case "gte":
    case "lt":
    case "lte":
      return at({ [condition.op]: condition.value });
    case "in":
      return at({ in: condition.values });
    case "isTrue":
      return at({ equals: true });
    case "isFalse":
      // Unset counts as false, as it does in the local table.
      return { OR: [at({ equals: false }), at({ equals: null })] };
    case "isEmpty":
      return condition.type === "text"
        ? { OR: [at({ equals: null }), at({ equals: "" })] }
        : at({ equals: null });
    case "isNotEmpty":
      return condition.type === "text"
        ? { AND: [at({ not: null }), at({ not: "" })] }
        : at({ not: null });
  }
}

export interface PrismaListOptions<TWhere, TOrderBy> extends ListPlanOptions {
  /** Applied when the client has not sorted. Pass one so paging is stable. */
  defaultOrderBy?: TOrderBy[];
  /** Scope every query (an organisation, soft deletes). ANDed with the rest. */
  where?: TWhere;
}

/**
 * Turn a list input into `findMany` args: `{ where, orderBy, skip, take }`.
 * Pass the model's `WhereInput` and `OrderByWithRelationInput` types to get
 * them back typed; the map's fields are checked by Prisma at runtime, not here.
 */
export function toPrismaQuery<TWhere = Where, TOrderBy = Where>(
  columns: PrismaListColumns,
  input: ListInput,
  options: PrismaListOptions<TWhere, TOrderBy> = {},
) {
  const plan = planListQuery(columns, input, options);
  const parts: Where[] = plan.conditions.map(toWhere);
  if (plan.search) {
    parts.unshift({
      OR: plan.search.fields.map((field) =>
        nest(field, { contains: plan.search!.term, mode: "insensitive" }),
      ),
    });
  }
  if (options.where) parts.unshift(options.where as Where);

  const orderBy = plan.sort.length
    ? plan.sort.map(({ field, desc }) => nest(field, desc ? "desc" : "asc"))
    : (options.defaultOrderBy ?? []);

  // The plan only holds fields from the map, in the shapes above; the caller's
  // model types are the honest description of what comes out.
  return {
    where: (parts.length ? { AND: parts } : {}) as TWhere,
    orderBy: orderBy as TOrderBy[],
    skip: plan.offset,
    take: plan.limit,
  };
}
