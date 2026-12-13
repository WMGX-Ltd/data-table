import { ChevronLeft, Filter, X } from "lucide-react";
import { useState } from "react";

import { cn } from "./utils";
import type {
  ColumnFilter,
  FilterOperator,
} from "../core/list-input";
import {
  OPERATOR_LABELS,
  OPERATORS_BY_TYPE,
  VALUELESS_OPERATORS,
  type DataTableColumn,
  type DataTableFilterOption,
} from "./types";
import type { DataTableApi } from "./use-data-table";
import {
  Badge,
  Button,
  Checkbox,
  Input,
  MenuLabel,
  Popover,
  PopoverContent,
  PopoverTrigger,
  useMenuItemClass,
} from "./ui";

/** The options a filter picks from; `"auto"` has been resolved by the table by now, or has none. */
function listedOptions<TRow>(
  column: DataTableColumn<TRow>,
): DataTableFilterOption[] | undefined {
  return Array.isArray(column.options) ? column.options : undefined;
}

/** A column that lists its options is filtered by picking from them, whatever its type. */
function operatorsFor<TRow>(column: DataTableColumn<TRow>): FilterOperator[] {
  return listedOptions(column)
    ? ["in"]
    : OPERATORS_BY_TYPE[column.type ?? "text"];
}

/** yyyy-mm-dd of a local day, `offset` days from today, as a date input reads it. */
function localDay(offset = 0, from = new Date()): string {
  const day = new Date(from.getFullYear(), from.getMonth(), from.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

/** One-click ranges for a date filter; each applies a `between`. */
const DATE_PRESETS: { label: string; range: () => [string, string] }[] = [
  { label: "Today", range: () => [localDay(), localDay()] },
  { label: "Last 7 days", range: () => [localDay(-6), localDay()] },
  { label: "Last 30 days", range: () => [localDay(-29), localDay()] },
  {
    label: "This month",
    range: () => {
      const now = new Date();
      return [localDay(1 - now.getDate()), localDay()];
    },
  },
];

function describeFilter<TRow>(
  column: DataTableColumn<TRow>,
  filter: ColumnFilter,
): string {
  const label = OPERATOR_LABELS[filter.operator];
  const value = filter.value;
  if (VALUELESS_OPERATORS.has(filter.operator)) {
    return `${column.header} ${label}`;
  }
  if (filter.operator === "in" && Array.isArray(value)) {
    const values = value.map((item) =>
      String(
        listedOptions(column)?.find((option) => option.value === String(item))
          ?.label ?? item,
      ),
    );
    return `${column.header}: ${values.join(", ")}`;
  }
  if (filter.operator === "between" && Array.isArray(value)) {
    return `${column.header} ${label} ${String(value[0])} – ${String(value[1])}`;
  }
  return `${column.header} ${label} ${String(value ?? "")}`;
}

function FilterEditor<TRow>({
  column,
  current,
  onApply,
  onRemove,
  onCancel,
}: {
  column: DataTableColumn<TRow>;
  current?: ColumnFilter;
  onApply: (filter: ColumnFilter) => void;
  onRemove: () => void;
  onCancel: () => void;
}) {
  const menuItem = useMenuItemClass();
  const operators = operatorsFor(column);
  const options = listedOptions(column);
  const [operator, setOperator] = useState<FilterOperator>(
    current?.operator ?? operators[0]!,
  );
  const [text, setText] = useState(
    typeof current?.value === "string" || typeof current?.value === "number"
      ? String(current.value)
      : "",
  );
  const [text2, setText2] = useState(
    Array.isArray(current?.value) && current.value.length === 2
      ? String(current.value[1])
      : "",
  );
  const [selected, setSelected] = useState<string[]>(
    Array.isArray(current?.value) && options ? current.value.map(String) : [],
  );
  const isNumber = column.type === "number" || column.type === "money";
  const isDate = column.type === "date";
  const isBetween = operator === "between";
  const takesValue = !VALUELESS_OPERATORS.has(operator);

  function apply() {
    if (!takesValue) {
      onApply({ id: column.id, operator, value: null });
      return;
    }
    if (options) {
      if (selected.length) {
        onApply({ id: column.id, operator: "in", value: selected });
      }
      return;
    }
    if (isBetween) {
      if (!text || !text2) return;
      onApply({
        id: column.id,
        operator,
        value: isNumber ? [Number(text), Number(text2)] : [text, text2],
      });
      return;
    }
    if (!text) return;
    onApply({
      id: column.id,
      operator,
      value: isNumber ? Number(text) : text,
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onCancel}
          aria-label="Back"
        >
          <ChevronLeft />
        </Button>
        <span className="text-sm font-medium">{column.header}</span>
      </div>
      {operators.length > 1 && (
        <div className="flex flex-wrap gap-1">
          {operators.map((item) => (
            <Button
              key={item}
              size="sm"
              variant={operator === item ? "secondary" : "ghost"}
              onClick={() => setOperator(item)}
            >
              {OPERATOR_LABELS[item]}
            </Button>
          ))}
        </div>
      )}
      {isDate && (
        <div className="flex flex-wrap gap-1">
          {DATE_PRESETS.map((preset) => (
            <Button
              key={preset.label}
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              onClick={() =>
                onApply({ id: column.id, operator: "between", value: preset.range() })
              }
            >
              {preset.label}
            </Button>
          ))}
        </div>
      )}
      {!takesValue ? null : options ? (
        <div className="flex max-h-56 flex-col gap-0.5 overflow-y-auto">
          {options.map((option) => {
            const checked = selected.includes(option.value);
            return (
              <label
                key={option.value}
                className={cn(menuItem, "flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5")}
              >
                <Checkbox
                  checked={checked}
                  onCheckedChange={(value) =>
                    setSelected((currentItems) =>
                      value
                        ? [...currentItems, option.value]
                        : currentItems.filter((item) => item !== option.value),
                    )
                  }
                />
                {option.dotClassName && (
                  <span
                    className={cn("size-2 rounded-full", option.dotClassName)}
                  />
                )}
                <span className="text-sm">{option.label}</span>
              </label>
            );
          })}
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <Input
            autoFocus
            type={isDate ? "date" : isNumber ? "number" : "text"}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && apply()}
            placeholder="Value"
            className="h-8"
          />
          {isBetween && (
            <>
              <span className="text-muted-foreground text-xs">and</span>
              <Input
                type={isDate ? "date" : "number"}
                value={text2}
                onChange={(event) => setText2(event.target.value)}
                onKeyDown={(event) => event.key === "Enter" && apply()}
                placeholder="Value"
                className="h-8"
              />
            </>
          )}
        </div>
      )}
      <div className="flex justify-end gap-2">
        {current && (
          <Button variant="ghost" size="sm" onClick={onRemove}>
            Remove
          </Button>
        )}
        <Button size="sm" onClick={apply}>
          Apply
        </Button>
      </div>
    </div>
  );
}

export function DataTableFilters<TRow>({
  columns,
  api,
}: {
  columns: DataTableColumn<TRow>[];
  api: DataTableApi<TRow>;
}) {
  const menuItem = useMenuItemClass();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const filterable = columns.filter((column) => column.filterable);
  if (!filterable.length) return null;

  const editingColumn = filterable.find(({ id }) => id === editing);
  const close = () => {
    setOpen(false);
    setEditing(null);
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setEditing(null);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Filter"
          className="relative"
        >
          <Filter />
          {api.filters.length > 0 && (
            <span className="bg-primary text-primary-foreground absolute -top-0.5 -right-0.5 flex size-3.5 items-center justify-center rounded-full text-[9px] font-semibold">
              {api.filters.length}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 gap-0 p-2">
        {editingColumn ? (
          <FilterEditor
            column={editingColumn}
            current={api.filters.find(({ id }) => id === editingColumn.id)}
            onApply={(filter) => {
              api.upsertFilter(filter);
              close();
            }}
            onRemove={() => {
              api.removeFilter(editingColumn.id);
              close();
            }}
            onCancel={() => setEditing(null)}
          />
        ) : (
          <div className="flex flex-col gap-0.5">
            <MenuLabel className="text-muted-foreground px-2 py-1.5 text-xs">
              Filter by
            </MenuLabel>
            {filterable.map((column) => (
              <button
                key={column.id}
                type="button"
                onClick={() => setEditing(column.id)}
                className={cn(menuItem, "flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm")}
              >
                <span className="flex-1">{column.header}</span>
                {api.filters.some(({ id }) => id === column.id) && (
                  <span className="bg-primary size-1.5 rounded-full" />
                )}
              </button>
            ))}
            {api.filters.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="mt-1 justify-start"
                onClick={() => {
                  api.clearFilters();
                  close();
                }}
              >
                Clear all filters
              </Button>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function DataTableActiveFilters<TRow>({
  columns,
  api,
}: {
  columns: DataTableColumn<TRow>[];
  api: DataTableApi<TRow>;
}) {
  if (!api.filters.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {api.filters.map((filter) => {
        const column = columns.find(({ id }) => id === filter.id);
        if (!column) return null;
        return (
          <Badge
            key={filter.id}
            variant="secondary"
            className="h-6 gap-1 pr-1 pl-2.5"
          >
            <span className="max-w-52 truncate">
              {describeFilter(column, filter)}
            </span>
            <button
              type="button"
              aria-label={`Remove ${column.header} filter`}
              onClick={() => api.removeFilter(filter.id)}
              className="hover:bg-foreground/10 rounded-full p-0.5"
            >
              <X className="size-3" />
            </button>
          </Badge>
        );
      })}
      <Button variant="ghost" size="sm" onClick={api.clearFilters}>
        Clear
      </Button>
    </div>
  );
}
