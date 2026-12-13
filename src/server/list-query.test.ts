import { PgDialect, boolean, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import { toDrizzleQuery, type DrizzleListColumns } from "./drizzle";
import { listInputSchema, type ListInput } from "../core/list-input";
import { planListQuery, zonedDayStart } from "../core/list-query";
import { toPrismaQuery, type PrismaListColumns } from "./prisma";

const input = (partial: Partial<ListInput>): ListInput =>
  listInputSchema.parse(partial);

const prismaColumns = {
  name: { field: "name", type: "text", search: true, sort: true, filter: true },
  org: { field: "organization.name", type: "text", sort: true },
  createdAt: { field: "createdAt", type: "date", filter: true },
  secret: { field: "passwordHash", type: "text" },
} satisfies PrismaListColumns;

describe("planListQuery", () => {
  it("drops sorts and filters the map does not allow", () => {
    const plan = planListQuery(
      prismaColumns,
      input({
        sort: [{ id: "secret", desc: false }],
        filters: [
          { id: "secret", operator: "eq", value: "x" },
          { id: "unknown", operator: "eq", value: "x" },
        ],
      }),
    );
    expect(plan.sort).toEqual([]);
    expect(plan.conditions).toEqual([]);
  });

  it("reads a bare date as whole days in the given zone", () => {
    const plan = planListQuery(
      prismaColumns,
      input({
        filters: [
          { id: "createdAt", operator: "between", value: ["2026-09-01", "2026-09-02"] },
        ],
      }),
      { timeZone: "Pacific/Auckland" },
    );
    expect(plan.conditions).toEqual([
      expect.objectContaining({ op: "gte", value: new Date("2026-08-31T12:00:00Z") }),
      // 2 Sep is included; 3 Sep NZ midnight is after the switch to NZDT.
      expect.objectContaining({ op: "lt", value: new Date("2026-09-02T12:00:00Z") }),
    ]);
  });

  it("finds day starts across a DST change", () => {
    // NZ daylight saving starts 27 Sep 2026: midnight is still +12, the next day +13.
    expect(zonedDayStart("2026-09-27", "Pacific/Auckland")).toEqual(
      new Date("2026-09-26T12:00:00Z"),
    );
    expect(zonedDayStart("2026-09-28", "Pacific/Auckland")).toEqual(
      new Date("2026-09-27T11:00:00Z"),
    );
  });
});

describe("toPrismaQuery", () => {
  it("builds nested where and orderBy, with search and scope", () => {
    const query = toPrismaQuery(
      prismaColumns,
      input({
        search: "acme",
        sort: [{ id: "org", desc: true }],
        filters: [{ id: "name", operator: "isEmpty", value: null }],
        page: 3,
        pageSize: 10,
      }),
      { where: { deletedAt: null } },
    );
    expect(query).toEqual({
      where: {
        AND: [
          { deletedAt: null },
          { OR: [{ name: { contains: "acme", mode: "insensitive" } }] },
          { OR: [{ name: { equals: null } }, { name: { equals: "" } }] },
        ],
      },
      orderBy: [{ organization: { name: "desc" } }],
      skip: 20,
      take: 10,
    });
  });

  it("falls back to the default order", () => {
    const query = toPrismaQuery(prismaColumns, input({}), {
      defaultOrderBy: [{ createdAt: "desc" }],
    });
    expect(query.orderBy).toEqual([{ createdAt: "desc" }]);
    expect(query.where).toEqual({});
  });
});

describe("toDrizzleQuery", () => {
  const users = pgTable("users", {
    name: text("name"),
    active: boolean("active"),
    createdAt: timestamp("created_at"),
  });
  const columns = {
    name: { field: users.name, type: "text", search: true, sort: true, filter: true },
    active: { field: users.active, type: "boolean", filter: true },
  } satisfies DrizzleListColumns;
  const dialect = new PgDialect();

  it("builds portable SQL with escaped search", () => {
    const query = toDrizzleQuery(
      columns,
      input({
        search: "50%_off",
        sort: [{ id: "name", desc: true }],
        filters: [{ id: "active", operator: "isFalse", value: null }],
      }),
    );
    const where = dialect.sqlToQuery(query.where!);
    expect(where.sql).toBe(
      `(lower("users"."name") like $1 escape '\\' and ("users"."active" = $2 or "users"."active" is null))`,
    );
    expect(where.params).toEqual(["%50\\%\\_off%", false]);
    expect(dialect.sqlToQuery(query.orderBy[0]!).sql).toBe(`"users"."name" desc`);
    expect(query).toMatchObject({ limit: 25, offset: 0 });
  });

  it("leaves where undefined when nothing narrows the list", () => {
    expect(toDrizzleQuery(columns, input({})).where).toBeUndefined();
  });
});
