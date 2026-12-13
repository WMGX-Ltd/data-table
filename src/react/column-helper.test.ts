import { describe, expect, it } from "vitest";

import { getCellValue } from "../core/columns";
import { columnHelper } from "./column-helper";

interface Order {
  id: string;
  total: number;
  status: "open" | "shipped";
  org: { name: string } | null;
}

const col = columnHelper<Order>();
const order: Order = { id: "o1", total: 12.5, status: "shipped", org: { name: "Acme" } };

describe("columnHelper", () => {
  it("reads a key, and hands badge and cell the typed value", () => {
    const status = col.accessor("status", {
      header: "Status",
      type: "badge",
      badge: (value) => ({ label: value.toUpperCase() }),
    });
    expect(status.id).toBe("status");
    expect(status.badge?.(getCellValue(status, order), order)).toEqual({ label: "SHIPPED" });

    const total = col.accessor("total", {
      header: "Total",
      type: "money",
      cell: (_row, value) => value.toFixed(2),
    });
    expect(total.cell?.(order)).toBe("12.50");
  });

  it("computes a value under its own id", () => {
    const org = col.computed((row) => row.org?.name, { id: "org", header: "Org" });
    expect(getCellValue(org, order)).toBe("Acme");
  });

  it("rejects keys and renderers that do not fit the row", () => {
    // @ts-expect-error not a key of Order
    col.accessor("missing", { header: "Missing" });
    // @ts-expect-error a number is not a date
    col.accessor("total", { header: "Total", type: "date" });
    // @ts-expect-error a computed column needs an id
    col.computed((row) => row.total, { header: "Total" });
  });
});
