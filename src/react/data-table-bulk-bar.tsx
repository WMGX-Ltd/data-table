import { X } from "lucide-react";
import { useState } from "react";

import { useDataTableConfig } from "./config";
import type { BulkAction } from "./types";
import type { DataTableApi } from "./use-data-table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  Button,
  useButtonClass,
} from "./ui";

/**
 * The bar over a table with a selection: the count, a way to widen it to every
 * matching row, and the bulk actions. An action that returns a promise shows
 * as running, and the selection clears once it succeeds.
 */
export function DataTableBulkBar<TRow>({
  api,
  actions,
  selectedRows,
  matchingTotal,
  onSelectAllMatching,
}: {
  api: DataTableApi<TRow>;
  actions: BulkAction<TRow>[];
  /** The selected rows the table holds. */
  selectedRows: TRow[];
  /** How many rows match the search and filters, across every page. */
  matchingTotal: number;
  /** Widen the selection to every matching row, or undefined when it can't be. */
  onSelectAllMatching?: () => void;
}) {
  const { notify } = useDataTableConfig();
  const buttonClass = useButtonClass();
  const [running, setRunning] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{
    action: BulkAction<TRow>;
    message: string;
  } | null>(null);
  const count = api.allMatching ? matchingTotal : api.selected.size;

  async function run(action: BulkAction<TRow>) {
    const result = api.allMatching
      ? action.onAllMatching?.({
          search: api.queryInput.search,
          sort: api.queryInput.sort,
          filters: api.queryInput.filters,
        })
      : action.onClick(selectedRows);
    // A plain callback usually opens a dialog of its own; leave the selection.
    if (!(result instanceof Promise)) return;
    setRunning(action.label);
    try {
      await result;
      api.clearSelection();
    } catch (error) {
      notify("error", error instanceof Error ? error.message : `${action.label} failed`);
    } finally {
      setRunning(null);
    }
  }

  function start(action: BulkAction<TRow>) {
    const message =
      typeof action.confirm === "function" ? action.confirm(count) : action.confirm;
    if (message) setConfirming({ action, message });
    else void run(action);
  }

  return (
    <div className="border-border bg-accent/40 flex flex-wrap items-center gap-2 border-b px-3 py-2 text-sm">
      <span className="font-medium tabular-nums">
        {api.allMatching
          ? `All ${matchingTotal.toLocaleString()} matching selected`
          : `${count.toLocaleString()} selected`}
      </span>
      {onSelectAllMatching && !api.allMatching && (
        <Button
          variant="link"
          size="sm"
          className="h-auto px-1"
          onClick={onSelectAllMatching}
        >
          Select all {matchingTotal.toLocaleString()} matching
        </Button>
      )}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {actions.map((action) => (
          <Button
            key={action.label}
            size="sm"
            variant={action.variant ?? "outline"}
            disabled={
              action.disabled ||
              running !== null ||
              (api.allMatching && !action.onAllMatching)
            }
            onClick={() => start(action)}
          >
            {action.icon && <action.icon />}
            {/* No spinner: a looping animation repaints every frame. */}
            {running === action.label ? `${action.label}…` : action.label}
          </Button>
        ))}
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Clear selection"
          onClick={api.clearSelection}
        >
          <X />
        </Button>
      </div>

      <AlertDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
      >
        <AlertDialogContent>
          <div className="flex flex-col gap-2">
            <AlertDialogTitle>
              {confirming?.action.label} {count.toLocaleString()}{" "}
              {count === 1 ? "row" : "rows"}?
            </AlertDialogTitle>
            <AlertDialogDescription>{confirming?.message}</AlertDialogDescription>
          </div>
          <div className="flex justify-end gap-2">
            <AlertDialogCancel className={buttonClass({ variant: "outline", size: "default" })}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              className={buttonClass({
                variant: confirming?.action.variant === "destructive" ? "destructive" : "default",
                size: "default",
              })}
              onClick={() => {
                if (confirming) void run(confirming.action);
                setConfirming(null);
              }}
            >
              {confirming?.action.label}
            </AlertDialogAction>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
