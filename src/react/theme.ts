/**
 * The classes each part of the table is drawn with. The defaults use the
 * standard shadcn tokens; an app with its own look passes its own through
 * `DataTableProvider`'s `theme`, usually straight from its design system:
 *
 * ```tsx
 * <DataTableProvider theme={{ button: buttonVariants, badge: (variant) => badgeVariants({ variant }) }}>
 * ```
 *
 * A part's classes are replaced, not merged: an app's own utilities are
 * unknown to the table's class merging and could otherwise lose to a default.
 */

export type ButtonVariant = "default" | "secondary" | "outline" | "ghost" | "destructive" | "link";
export type ButtonSize = "default" | "sm" | "icon-sm";
export type BadgeVariant = "default" | "secondary" | "destructive" | "outline";

export interface DataTableTheme {
  /** Every button: toolbar icons, pager, bulk actions, dialog buttons. */
  button: (options: { variant: ButtonVariant; size: ButtonSize }) => string;
  /** Badge cells and filter chips. */
  badge: (variant: BadgeVariant) => string;
  /** The frame around the rows. */
  card: string;
  /** Popovers, menus and the confirm dialog's surface. */
  floating: string;
  /** A hoverable row in a menu or popover. */
  menuItem: string;
  checkbox: string;
  input: string;
  /** The tick in a `boolean` column. */
  trueIcon: string;
}

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  default: "bg-primary text-primary-foreground hover:bg-primary/90",
  secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80",
  outline: "border border-input bg-background hover:bg-accent hover:text-accent-foreground",
  ghost: "hover:bg-accent hover:text-accent-foreground",
  destructive: "bg-destructive text-white hover:bg-destructive/90",
  link: "text-primary underline-offset-4 hover:underline",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  default: "h-9 px-4",
  sm: "h-8 px-3 text-xs",
  "icon-sm": "size-8",
};

const BADGE_VARIANTS: Record<BadgeVariant, string> = {
  default: "bg-primary text-primary-foreground border-transparent",
  secondary: "bg-secondary text-secondary-foreground border-transparent",
  destructive: "bg-destructive border-transparent text-white",
  outline: "text-foreground",
};

export const DEFAULT_THEME: DataTableTheme = {
  button: ({ variant, size }) =>
    `inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]}`,
  badge: (variant) =>
    `inline-flex w-fit shrink-0 items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${BADGE_VARIANTS[variant]}`,
  card: "border-border bg-card rounded-lg border shadow-sm",
  floating: "bg-popover text-popover-foreground rounded-md border shadow-md",
  menuItem: "hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground",
  checkbox:
    "border-input data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground data-[state=checked]:border-primary data-[state=indeterminate]:bg-primary data-[state=indeterminate]:text-primary-foreground data-[state=indeterminate]:border-primary focus-visible:ring-ring rounded-[4px] border outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-50",
  input:
    "border-input bg-background placeholder:text-muted-foreground focus-visible:ring-ring rounded-md border outline-none focus-visible:ring-2 disabled:opacity-50",
  trueIcon: "text-foreground",
};
