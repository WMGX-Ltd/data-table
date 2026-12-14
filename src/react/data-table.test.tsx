import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { columnHelper } from "./column-helper";
import { DataTableProvider } from "./config";
import { DataTable } from "./data-table";

interface Invoice {
  id: string;
  customer: string;
  amount: number;
  paid: boolean;
}

const col = columnHelper<Invoice>();
const columns = [
  col.accessor("id", { header: "ID", type: "id" }),
  col.accessor("customer", { header: "Customer", sortable: true }),
  col.accessor("amount", { header: "Amount", type: "money", aggregate: "sum" }),
  col.accessor("paid", { header: "Paid", type: "boolean" }),
];
const rows: Invoice[] = [
  { id: "inv_1", customer: "Acme", amount: 120, paid: true },
  { id: "inv_2", customer: "Globex", amount: 80.5, paid: false },
];

describe("DataTable", () => {
  it("renders rows, formatted values and totals on the server", () => {
    const html = renderToString(
      <DataTableProvider locale="en-NZ" currency="NZD">
        <DataTable
          columns={columns}
          data={rows}
          getRowId={(row) => row.id}
          rowHref={(row) => `/invoices/${row.id}`}
        />
      </DataTableProvider>,
    );
    expect(html).toContain("Globex");
    expect(html).toContain("$80.50");
    expect(html).toContain("$200.50");
    expect(html).toContain('href="/invoices/inv_1"');
  });

  it("draws its parts with the provider's theme instead of the defaults", () => {
    const html = renderToString(
      <DataTableProvider theme={{ card: "app-card", badge: () => "app-badge", trueIcon: "app-yes" }}>
        <DataTable columns={columns} data={rows} getRowId={(row) => row.id} />
      </DataTableProvider>,
    );
    expect(html).toContain("app-card");
    expect(html).toContain("app-yes");
    expect(html).not.toContain("shadow-sm");
  });

  it("joins themed classes with the app's own cn", () => {
    const html = renderToString(
      <DataTableProvider theme={{ card: "bg-card bg-sheen" }} cn={(...classes) => classes.filter(Boolean).join(" ")}>
        <DataTable columns={columns} data={rows} getRowId={(row) => row.id} />
      </DataTableProvider>,
    );
    // Plain tailwind-merge would keep only the last bg-* class.
    expect(html).toContain("bg-card bg-sheen");
  });

  it("shows the empty message", () => {
    const html = renderToString(
      <DataTable columns={columns} data={[]} getRowId={(row) => row.id} emptyMessage="No invoices" />,
    );
    expect(html).toContain("No invoices");
  });

  it("renders every column before it can measure, and draggable rows when asked", () => {
    const html = renderToString(
      <DataTable
        columns={[...columns, col.computed((row) => row.customer, { id: "wide", header: "Wide only", showFrom: 4000 })]}
        data={rows}
        getRowId={(row) => row.id}
        onRowDragStart={() => {}}
      />,
    );
    expect(html).toContain("Wide only");
    expect(html.match(/draggable="true"/g)).toHaveLength(rows.length);
  });

  it("renders an unpaged table's rows in steps", () => {
    const many = Array.from({ length: 250 }, (_, index) => ({ ...rows[0]!, id: `inv_${index}` }));
    const html = renderToString(<DataTable columns={columns} data={many} getRowId={(row) => row.id} />);
    expect(html).toContain("inv_199");
    expect(html).not.toContain("inv_200");
    expect(html).toContain("50 more");
  });
});
