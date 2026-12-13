import { Check, Copy, Minus } from "lucide-react";
import { useState, type ReactNode } from "react";

import { getCellValue } from "../core/columns";
import type { CsvValue } from "../core/csv";
import {
  formatDateValue,
  formatMoneyValue,
  useDataTableConfig,
  type DataTableConfig,
} from "./config";
import type { DataTableColumn } from "./types";
import { Badge } from "./ui";
import { cn } from "./utils";

const isEmpty = (value: unknown) => value == null || value === "";

function toDate(value: unknown): Date | null {
  const date =
    value instanceof Date
      ? value
      : typeof value === "string" || typeof value === "number"
        ? new Date(value)
        : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

function formatValue(value: unknown): string {
  if (value == null) return "";
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "bigint" ||
    typeof value === "boolean"
  ) {
    return String(value);
  }
  if (value instanceof Date) return value.toISOString();
  try {
    return JSON.stringify(value);
  } catch {
    return "—";
  }
}

type FormatConfig = Pick<DataTableConfig, "locale" | "currency" | "formatDate">;
type RenderConfig = FormatConfig & Pick<DataTableConfig, "theme" | "cn">;

/**
 * A column's value as text, the way the cell shows it. Used for the cell
 * itself, the hover title of a truncated cell, auto filter options and totals.
 */
export function formatCellValue<TRow>(
  column: DataTableColumn<TRow>,
  value: unknown,
  config: FormatConfig,
  row?: TRow,
): string {
  if (isEmpty(value)) return "";
  switch (column.type) {
    case "money":
      return typeof value === "number"
        ? formatMoneyValue(value, column.currency ?? config.currency, config.locale)
        : formatValue(value);
    case "date": {
      const date = toDate(value);
      return date ? formatDateValue(date, column.format ?? "date", config) : formatValue(value);
    }
    case "badge":
      return (row !== undefined ? column.badge?.(value, row).label : undefined) ?? formatValue(value);
    case "boolean":
      return value ? "Yes" : "No";
    default:
      return formatValue(value);
  }
}

/** A column's value for a CSV: raw numbers and dates, badge labels, no formatting. */
export function exportCellValue<TRow>(
  column: DataTableColumn<TRow>,
  row: TRow,
  config: FormatConfig,
): CsvValue {
  if (column.exportValue) return column.exportValue(row);
  const value = getCellValue(column, row);
  if (value == null) return null;
  if (column.type === "badge") return formatCellValue(column, value, config, row);
  if (column.type === "date") return toDate(value) ?? formatValue(value);
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  return formatValue(value);
}

/** Whether a CSV export includes the column: it needs a value to write. */
export function isExportable<TRow>(column: DataTableColumn<TRow>): boolean {
  if (column.exportable === false) return false;
  return Boolean(column.exportValue ?? column.accessor ?? !column.cell);
}

const Empty = () => <span className="text-muted-foreground">—</span>;

function CopyableId({ text }: { text: string }) {
  const { notify } = useDataTableConfig();
  const [copied, setCopied] = useState(false);
  return (
    <span className="group/id inline-flex max-w-full items-center gap-1">
      <span className="truncate font-mono text-xs">{text}</span>
      <button
        type="button"
        aria-label="Copy"
        onClick={(event) => {
          event.stopPropagation();
          event.preventDefault();
          void navigator.clipboard.writeText(text).then(
            () => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            },
            () => notify("error", "Could not copy"),
          );
        }}
        className={cn(
          "text-muted-foreground hover:text-foreground shrink-0 rounded-sm p-0.5 transition-opacity group-hover/id:opacity-100 focus-visible:opacity-100",
          copied ? "opacity-100" : "opacity-0",
        )}
      >
        {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
      </button>
    </span>
  );
}

function renderValue<TRow>(
  column: DataTableColumn<TRow>,
  row: TRow,
  value: unknown,
  config: RenderConfig,
): ReactNode {
  switch (column.type) {
    case "badge": {
      const meta = column.badge?.(value, row) ?? {};
      const label = meta.label ?? formatValue(value);
      if (!label) return <Empty />;
      return (
        <Badge variant={meta.variant ?? "outline"} className="gap-1.5">
          {meta.dotClassName && (
            <span className={cn("size-1.5 rounded-full", meta.dotClassName)} />
          )}
          {label}
        </Badge>
      );
    }
    case "email":
      return isEmpty(value) ? (
        <Empty />
      ) : (
        <a
          href={`mailto:${formatValue(value)}`}
          onClick={(event) => event.stopPropagation()}
          className="text-muted-foreground hover:text-foreground hover:underline"
        >
          {formatValue(value)}
        </a>
      );
    case "id":
      return isEmpty(value) ? <Empty /> : <CopyableId text={formatValue(value)} />;
    case "number":
    case "money":
      return isEmpty(value) ? (
        <Empty />
      ) : (
        <span className="whitespace-nowrap tabular-nums">
          {formatCellValue(column, value, config)}
        </span>
      );
    case "date": {
      if (isEmpty(value)) return <Empty />;
      const date = toDate(value);
      return (
        <span
          className="text-muted-foreground whitespace-nowrap"
          // "3 hours ago" says when roughly; hovering says exactly.
          title={
            column.format === "relative" && date
              ? formatDateValue(date, "datetime", config)
              : undefined
          }
        >
          {formatCellValue(column, value, config)}
        </span>
      );
    }
    case "boolean":
      // Inline, so the column's `align` centres it like text.
      return value ? (
        <Check className={config.cn("inline-block size-4", config.theme.trueIcon)} />
      ) : (
        <Minus className="text-muted-foreground inline-block size-4" />
      );
    default:
      return isEmpty(value) ? <Empty /> : <span>{formatValue(value)}</span>;
  }
}

export function DataTableCell<TRow>({
  column,
  row,
}: {
  column: DataTableColumn<TRow>;
  row: TRow;
}) {
  const config = useDataTableConfig();
  const value = getCellValue(column, row);
  const content = column.cell ? column.cell(row) : renderValue(column, row, value, config);
  if (!column.truncate) return <>{content}</>;

  const text = formatCellValue(column, value, config, row);
  return (
    <div
      className="truncate"
      style={{ maxWidth: typeof column.truncate === "number" ? column.truncate : "16rem" }}
      title={text || undefined}
    >
      {content}
    </div>
  );
}
