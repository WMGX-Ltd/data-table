import { describe, expect, it } from "vitest";

import { applyLocalQuery } from "./local-rows";
import type { ColumnSource } from "./columns";
import type { ColumnFilter } from "./list-input";

type DataTableColumn<TRow> = ColumnSource<TRow> & { header: string };

interface Row {
  id: string;
  name: string;
  qty: number | null;
  status: string;
  createdAt: Date;
}

const rows: Row[] = [
  {
    id: "1",
    name: "Harbour Pools",
    qty: 5,
    status: "paid",
    createdAt: new Date(2026, 8, 1, 9),
  },
  {
    id: "2",
    name: "Aquatic Centre",
    qty: null,
    status: "failed",
    createdAt: new Date(2026, 8, 2, 23),
  },
  {
    id: "3",
    name: "Swim Local",
    qty: 12,
    status: "paid",
    createdAt: new Date(2026, 8, 3, 0),
  },
];

const columns: DataTableColumn<Row>[] = [
  { id: "name", header: "Name", sortable: true },
  { id: "qty", header: "Qty", type: "number", sortable: true },
  { id: "status", header: "Status", type: "badge" },
  { id: "createdAt", header: "Created", type: "date" },
];

const ids = (result: Row[]) => result.map((row) => row.id);
const none = { search: "", filters: [], sort: [] };

describe("applyLocalQuery", () => {
  it("searches text and numbers case-insensitively", () => {
    expect(
      ids(applyLocalQuery(rows, columns, { ...none, search: "POOL" })),
    ).toEqual(["1"]);
    expect(
      ids(applyLocalQuery(rows, columns, { ...none, search: "12" })),
    ).toEqual(["3"]);
  });

  it("keeps empty values last whichever way a column is sorted", () => {
    const asc = applyLocalQuery(rows, columns, {
      ...none,
      sort: [{ id: "qty", desc: false }],
    });
    const desc = applyLocalQuery(rows, columns, {
      ...none,
      sort: [{ id: "qty", desc: true }],
    });
    expect(ids(asc)).toEqual(["1", "3", "2"]);
    expect(ids(desc)).toEqual(["3", "1", "2"]);
  });

  it("applies every filter", () => {
    const result = applyLocalQuery(rows, columns, {
      ...none,
      filters: [
        { id: "status", operator: "in", value: ["paid"] },
        { id: "qty", operator: "gt", value: 6 },
      ],
    });
    expect(ids(result)).toEqual(["3"]);
  });

  it("reads date filter values as whole local days", () => {
    const between = applyLocalQuery(rows, columns, {
      ...none,
      filters: [
        {
          id: "createdAt",
          operator: "between",
          value: ["2026-09-01", "2026-09-02"],
        },
      ],
    });
    const after = applyLocalQuery(rows, columns, {
      ...none,
      filters: [{ id: "createdAt", operator: "after", value: "2026-09-02" }],
    });
    expect(ids(between)).toEqual(["1", "2"]);
    expect(ids(after)).toEqual(["3"]);
  });
});

describe("applyLocalQuery, newer operators", () => {
  type Row = { id: string; note: string | null; at: string };
  const rows: Row[] = [
    { id: "a", note: "x", at: "2026-09-01T10:00" },
    { id: "b", note: "", at: "2026-09-02T10:00" },
    { id: "c", note: null, at: "2026-09-02T23:00" },
  ];
  const columns: DataTableColumn<Row>[] = [
    { id: "note", header: "Note" },
    { id: "at", header: "At", type: "date" },
  ];
  const ids = (filters: ColumnFilter[]) =>
    applyLocalQuery(rows, columns, { search: "", sort: [], filters }).map(
      (row) => row.id,
    );

  it("matches empty and filled values", () => {
    expect(ids([{ id: "note", operator: "isEmpty", value: null }])).toEqual(["b", "c"]);
    expect(ids([{ id: "note", operator: "isNotEmpty", value: null }])).toEqual(["a"]);
  });

  it("matches the whole of a day with on", () => {
    expect(ids([{ id: "at", operator: "on", value: "2026-09-02" }])).toEqual(["b", "c"]);
  });
});
