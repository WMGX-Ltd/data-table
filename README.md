# @wmgx/data-table

A typed React data table that works in two modes: it holds every row and does
search, filters, sorting and paging in the browser, or it drives a server list.
For server lists it ships a query builder for Prisma and Drizzle, so a list
procedure is a column map and three lines.

```sh
bun add @wmgx/data-table zod
```

| Import | Runs | What |
| --- | --- | --- |
| `@wmgx/data-table` | client | `DataTable`, `useDataTable`, `columnHelper`, `DataTableProvider` |
| `@wmgx/data-table/core` | anywhere | the list input schema, query planning, in-memory filtering, CSV |
| `@wmgx/data-table/prisma` | server | `toPrismaQuery` |
| `@wmgx/data-table/drizzle` | server | `toDrizzleQuery` (needs `drizzle-orm`) |

## Styling

The table is Tailwind classes on the standard shadcn tokens (`background`,
`foreground`, `card`, `muted`, `accent`, `primary`, `secondary`,
`destructive`, `border`, `input`, `ring`, `popover`), so it takes your theme's
colours, light and dark. Tell Tailwind v4 to scan it:

```css
@source "../node_modules/@wmgx/data-table/dist";
```

## Set up once

Every option has a default that works in any React app. In Next.js, pass the
router and `Link` so linked rows navigate client-side, and your toast:

```tsx
"use client";
import { DataTableProvider } from "@wmgx/data-table";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

export function Providers({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  return (
    <DataTableProvider
      link={Link}
      navigate={router.push}
      notify={(kind, message) => toast[kind](message)}
      locale="en-NZ"
      currency="NZD"
    >
      {children}
    </DataTableProvider>
  );
}
```

`formatDate` overrides how date columns read, if your app has its own formatter.

## Theme

Out of the box the table uses the standard shadcn tokens. An app with its own
design system passes its classes through `theme`, part by part; each replaces
the default rather than merging with it, so your own utilities always win.

```tsx
import { buttonVariants } from "~/components/ui/button";
import { badgeVariants } from "~/components/ui/badge";

<DataTableProvider
  theme={{
    button: buttonVariants, // ({ variant, size }) => string, cva fits as-is
    badge: (variant) => badgeVariants({ variant }),
    card: "rounded-lg border bg-card shadow-glass-panel",
    floating: "rounded-lg border bg-popover shadow-float", // popovers, menus, the confirm dialog
    menuItem: "hover:glass-hover focus:glass-hover", // a hoverable row in a menu
    checkbox: "...",
    input: "...",
    trueIcon: "text-success", // the tick in boolean columns
  }}
>
```

`DEFAULT_THEME` holds the defaults if you want to build on them.

If your theme uses custom utilities (a `bg-sheen` gloss, a `shadow-glass`
tier), also pass your app's own `cn`: plain tailwind-merge reads them as
colours and shadows and drops the real ones.

```tsx
<DataTableProvider cn={cn} theme={...}>
```

## Columns

`columnHelper` types each column's value from the row. A key that isn't on the
row, or a renderer that doesn't fit the value, is a compile error.

```tsx
const col = columnHelper<Device>();

const columns = [
  col.accessor("id", { header: "ID", type: "id" }), // mono, with a copy button
  col.accessor("status", {
    header: "Status",
    type: "badge",
    filterable: true,
    options: "auto", // the distinct values in the rows
    badge: (status) => STATUS[status], // status is typed
  }),
  col.accessor("balance", { header: "Balance", type: "money", align: "right", aggregate: "sum" }),
  col.accessor("lastSeen", { header: "Last seen", type: "date", format: "relative", sortable: true }),
  col.computed((d) => d.org?.name, { id: "org", header: "Organisation", truncate: true }),
  col.display({ id: "open", header: "", cell: (d) => <OpenButton device={d} /> }),
];
```

| Option | |
| --- | --- |
| `type` | `text` `number` `money` `date` `badge` `email` `id` `boolean`: picks the cell and the filter |
| `format` | dates: `date` (default), `datetime`, `relative` (hover shows the exact time) |
| `currency` | money columns; defaults to the provider's |
| `truncate` | one line, `true` (16rem) or a max width in px; hover shows it all |
| `options` | values a filter picks from, or `"auto"` (local tables) |
| `aggregate` | `sum` `avg` `count` or `(rows) => ReactNode`, in a totals row |
| `exportValue`, `exportable` | what a CSV writes for the column, or `false` to leave it out |
| `showFrom` | the table width in px the column needs; narrower, it leaves the table and its menus. `useTableWidth()` in another cell can show its value instead |
| `sortable`, `filterable`, `hideable`, `defaultHidden`, `align`, `icon`, `className` | |

## A table that holds its rows

```tsx
<DataTable
  columns={columns}
  data={devices}
  getRowId={(device) => device.id}
  enableSearch
  enablePagination
  stickyHeader
  exportCsv={{ filename: "devices" }}
  rowHref={(device) => `/devices/${device.id}`}
  rowActions={(device) => [
    { label: "Edit", icon: Pencil, onSelect: () => edit(device) },
    { label: "Delete", icon: Trash2, destructive: true, onSelect: () => remove(device) },
  ]}
  bulkActions={[
    // A promise shows the action as running and clears the selection when it resolves.
    { label: "Archive", onClick: (rows) => archive.mutateAsync(rows.map((r) => r.id)) },
    {
      label: "Delete",
      variant: "destructive",
      confirm: (count) => `${count} devices will be deleted.`,
      onClick: (rows) => remove.mutateAsync(rows.map((r) => r.id)),
    },
  ]}
/>
```

- `rowHref` makes every cell a real link (middle-click, open in new tab);
  `onRowClick` is for anything else. Links and buttons inside cells keep their clicks.
- Selection supports shift-click ranges and "Select all N matching".
- `renderSubRow` adds a full-width row under a row (you hold which are open).
- Without `enablePagination`, rows render 200 at a time and more mount as you
  scroll, so a few thousand rows stay quick.
- `onRowDoubleClick` opens a row the way a file list does; `onRowDragStart(row, event)`
  makes rows draggable and fills the drag's data.
- `footer` is a bar under the rows; `title` and `description` head the table.
- The view (search, filters, sort, page) is remembered for the browser tab, so
  going back to a list shows it as it was left. `storageKey` names it.

## A server list

```tsx
const table = useDataTable({ columns, getRowId: (d) => d.id, urlKey: "devices" });
const list = api.device.list.useQuery(table.queryInput, { placeholderData: keepPreviousData });

<DataTable
  api={table}
  columns={columns}
  data={list.data?.rows ?? []}
  total={list.data?.total ?? 0}
  getRowId={(d) => d.id}
  isLoading={list.isLoading}
  isFetching={list.isFetching}
  enableSearch
  enablePagination
  bulkActions={[
    {
      label: "Archive",
      onClick: (rows) => archive.mutateAsync({ ids: rows.map((r) => r.id) }),
      // Offers "Select all N matching", and gets the search and filters instead of rows.
      onAllMatching: (criteria) => archive.mutateAsync({ criteria }),
    },
  ]}
/>
```

`urlKey` mirrors the view into the URL (`devices_q`, `devices_sort`, …), and a
URL that carries one wins over the remembered view.

### The procedure

The column map is the allowlist: only what it names can be searched, sorted or
filtered, however the input is crafted. `listInputFor` makes the input schema
from the same map.

```ts
import { listInputFor } from "@wmgx/data-table/core";
import { toPrismaQuery, type PrismaListColumns } from "@wmgx/data-table/prisma";

const columns = {
  name: { field: "name", type: "text", search: true, sort: true },
  org: { field: "organization.name", type: "text", sort: true }, // through a relation
  status: { field: "status", type: "enum", filter: true },
  lastSeen: { field: "lastSeen", type: "date", sort: true, filter: true },
} satisfies PrismaListColumns;

list: protectedProcedure.input(listInputFor(columns)).query(async ({ input }) => {
  const query = toPrismaQuery<Prisma.DeviceWhereInput, Prisma.DeviceOrderByWithRelationInput>(
    columns,
    input,
    { defaultOrderBy: [{ lastSeen: "desc" }], timeZone: "Pacific/Auckland" },
  );
  const [rows, total] = await db.$transaction([
    db.device.findMany(query),
    db.device.count({ where: query.where }),
  ]);
  return { rows, total };
});
```

Drizzle takes columns (or any SQL expression) as fields and emits portable SQL
(`lower(...) like`), so it runs on Postgres, MySQL and SQLite:

```ts
import { toDrizzleQuery, type DrizzleListColumns } from "@wmgx/data-table/drizzle";

const columns = {
  name: { field: devices.name, type: "text", search: true, sort: true },
  status: { field: devices.status, type: "enum", filter: true },
} satisfies DrizzleListColumns;

const { where, orderBy, limit, offset } = toDrizzleQuery(columns, input, {
  defaultOrderBy: [desc(devices.lastSeen)],
});
const rows = await db.select().from(devices).where(where).orderBy(...orderBy).limit(limit).offset(offset);
const total = await db.$count(devices, where);
```

Both take `where` to scope every query (a tenant, soft deletes) and
`defaultOrderBy` so paging is stable. Date filters match whole days in
`timeZone` (default UTC), the way the local table matches them in the browser.

## Filters

Text: contains, is, is not. Numbers and money: comparisons and between. Dates:
on, before, after, between, plus today / last 7 days / last 30 days / this
month. Every type with a value: is empty, is not empty. Badges or anything with
`options`: is any of. A search or filter that matches nothing offers to clear itself.

## Developing

```sh
bun install
bun run test       # vitest
bun run typecheck
bun run build      # tsup -> dist
```
