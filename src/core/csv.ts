/** A value one CSV cell can hold; a Date is written as its ISO timestamp. */
export type CsvValue = string | number | boolean | Date | null | undefined;

export interface CsvColumn<Row> {
  header: string;
  value: (row: Row) => CsvValue;
}

/**
 * A string a spreadsheet would run as a formula (one starting = + - @, a tab or
 * a CR), prefixed with a single quote so it is read as text. Numbers never are,
 * so negatives stay numeric.
 */
export const neutraliseFormula = (text: string): string =>
  /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;

/** One escaped CSV field: formula-neutralised, and quoted when it has to be. */
export function csvField(value: CsvValue): string {
  if (value === null || value === undefined) return "";
  const text =
    typeof value === "string"
      ? neutraliseFormula(value)
      : value instanceof Date
        ? value.toISOString()
        : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv<Row>(rows: Row[], columns: CsvColumn<Row>[]): string {
  const header = columns.map((column) => csvField(column.header)).join(",");
  const body = rows.map((row) =>
    columns.map((column) => csvField(column.value(row))).join(","),
  );
  return [header, ...body].join("\r\n");
}

/** Hand CSV text to the browser as a download. The BOM keeps Excel reading it as UTF-8. */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
