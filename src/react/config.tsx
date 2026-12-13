import {
  createContext,
  useContext,
  type ComponentType,
  type ReactNode,
} from "react";

import { DEFAULT_THEME, type DataTableTheme } from "./theme";
import { cn } from "./utils";

/**
 * What the table needs from the app around it. Every field has a default that
 * works in any React app; a Next.js app passes its `Link` and router so rows
 * navigate client-side, and its toast so actions report back.
 *
 * ```tsx
 * const router = useRouter();
 * <DataTableProvider link={Link} navigate={router.push} notify={(kind, text) => toast[kind](text)}>
 * ```
 */
export interface DataTableConfig {
  /** Renders a row link. Default: a plain `<a>`. */
  link: ComponentType<RowLinkProps>;
  /** Opens a row's `rowHref` from the keyboard. Default: a full page load. */
  navigate: (href: string) => void;
  /** Feedback for copy, export and bulk actions. Default: errors to the console. */
  notify: (kind: "success" | "error", message: string) => void;
  /** Number, money and date formatting. Default: the viewer's locale. */
  locale: string | undefined;
  /** ISO code for `money` columns without their own `currency`. Default USD. */
  currency: string;
  /** Overrides how `date` columns show a value. Default: Intl in `locale`. */
  formatDate?: (date: Date, format: "date" | "datetime" | "relative") => string;
  /** The classes each part is drawn with. See `DataTableTheme`. */
  theme: DataTableTheme;
  /**
   * Joins a part's classes with the ones the table adds. Pass your app's own
   * `cn` when your theme uses custom utilities: plain tailwind-merge reads,
   * say, a `bg-sheen` gloss as a background colour and drops your real one.
   */
  cn: (...classes: Array<string | false | null | undefined>) => string;
}

export interface RowLinkProps {
  href: string;
  className?: string;
  tabIndex?: number;
  "aria-hidden"?: boolean;
  "data-row-link"?: boolean;
  children?: ReactNode;
}

const PlainLink = ({ href, children, ...props }: RowLinkProps) => (
  <a href={href} {...props}>
    {children}
  </a>
);

const DEFAULTS: DataTableConfig = {
  link: PlainLink,
  navigate: (href) => window.location.assign(href),
  notify: (kind, message) => {
    if (kind === "error") console.error(message);
  },
  locale: undefined,
  currency: "USD",
  theme: DEFAULT_THEME,
  cn,
};

const ConfigContext = createContext<DataTableConfig>(DEFAULTS);

/** Set once around the app; a nested provider overrides only what it names. */
export function DataTableProvider({
  children,
  theme,
  ...config
}: Partial<Omit<DataTableConfig, "theme">> & {
  theme?: Partial<DataTableTheme>;
  children: ReactNode;
}) {
  const parent = useContext(ConfigContext);
  return (
    <ConfigContext.Provider
      value={{ ...parent, ...config, theme: { ...parent.theme, ...theme } }}
    >
      {children}
    </ConfigContext.Provider>
  );
}

export const useDataTableConfig = () => useContext(ConfigContext);

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 24 * 3600],
  ["month", 30 * 24 * 3600],
  ["week", 7 * 24 * 3600],
  ["day", 24 * 3600],
  ["hour", 3600],
  ["minute", 60],
];

/** "3 hours ago", "in 2 days": the largest unit that fits. */
function formatRelative(date: Date, locale: string | undefined): string {
  const seconds = (date.getTime() - Date.now()) / 1000;
  const format = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
  }
  return format.format(0, "minute");
}

export function formatDateValue(
  date: Date,
  format: "date" | "datetime" | "relative",
  config: Pick<DataTableConfig, "locale" | "formatDate">,
): string {
  if (config.formatDate) return config.formatDate(date, format);
  if (format === "relative") return formatRelative(date, config.locale);
  return new Intl.DateTimeFormat(config.locale, {
    dateStyle: "medium",
    ...(format === "datetime" ? { timeStyle: "short" } : {}),
  }).format(date);
}

export function formatMoneyValue(value: number, currency: string, locale: string | undefined) {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(value);
}
