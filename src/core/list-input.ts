import { z } from "zod";

/**
 * The query shape a `DataTable` produces (`api.queryInput`) and a server list
 * procedure accepts. Kept free of server imports so the client table can use
 * the same types.
 */

export const filterOperatorSchema = z.enum([
  "contains",
  "eq",
  "ne",
  "gt",
  "gte",
  "lt",
  "lte",
  "in",
  "between",
  "on",
  "before",
  "after",
  "isTrue",
  "isFalse",
  "isEmpty",
  "isNotEmpty",
]);
export type FilterOperator = z.infer<typeof filterOperatorSchema>;

const filterScalarSchema = z.union([z.string(), z.number()]);

function listInputObject<TId extends z.ZodType<string>>(id: TId) {
  return z.object({
    search: z.string().trim().max(200).optional(),
    sort: z
      .array(z.object({ id, desc: z.boolean() }))
      .max(1)
      .default([]),
    filters: z
      .array(
        z.object({
          id,
          operator: filterOperatorSchema,
          value: z.union([
            filterScalarSchema,
            z.array(filterScalarSchema),
            z.null(),
          ]),
        }),
      )
      .max(20)
      .default([]),
    page: z.number().int().min(1).default(1),
    pageSize: z.number().int().min(1).max(200).default(25),
  });
}

/**
 * List input restricted to the given column ids, so a procedure only ever sees
 * sorts and filters it knows how to translate into a query.
 *
 * ```ts
 * list: adminProcedure
 *   .input(createListInputSchema(["name", "createdAt"]))
 *   .query(({ input }) => ...)
 * ```
 */
export function createListInputSchema<
  const TColumns extends readonly [string, ...string[]],
>(columns: TColumns) {
  return listInputObject(z.enum(columns));
}

/**
 * List input restricted to the ids of a server column map (`ListColumns`), so
 * the schema and the map a procedure queries with cannot drift apart.
 *
 * ```ts
 * const columns = { name: { field: "name", type: "text", sort: true } } satisfies ListColumns<string>;
 * list: adminProcedure.input(listInputFor(columns)).query(...)
 * ```
 */
export function listInputFor<TColumns extends Record<string, unknown>>(
  columns: TColumns,
) {
  // Object.keys loses the key type; the map's own keys are the enum.
  const ids = Object.keys(columns) as [
    Extract<keyof TColumns, string>,
    ...Extract<keyof TColumns, string>[],
  ];
  return createListInputSchema(ids);
}

/** Unrestricted list input, for tables whose column ids are open-ended. */
export const listInputSchema = listInputObject(z.string());

export type ListInput = z.infer<typeof listInputSchema>;
export type SortState = ListInput["sort"][number];
export type ColumnFilter = ListInput["filters"][number];

/** What a list procedure returns: one page of rows plus the size of the set. */
export interface ListResult<TRow> {
  rows: TRow[];
  total: number;
}
