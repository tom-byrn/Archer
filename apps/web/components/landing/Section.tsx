import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, cx } from "../ui";

/** One band of the landing page: a ruled row of the column, with the page's section rhythm. */
export function Section({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <section id={id} className="landing-joints border-b border-line px-5 py-16 sm:px-10 sm:py-24 lg:py-28">
      {children}
    </section>
  );
}

/**
 * Every section's heading. `split` puts the title on the left and the
 * paragraph on the right, bottom-aligned, from `lg` up; `stacked` keeps them
 * in one column. `inverse` is for the agents panel (`text-bg` on `bg-ink`).
 */
export function SectionHeader({
  eyebrow,
  title,
  children,
  link,
  layout = "split",
  inverse = false,
}: {
  eyebrow?: string;
  title: string;
  children?: ReactNode;
  link?: { label: string; href: string };
  layout?: "split" | "stacked";
  inverse?: boolean;
}) {
  return (
    <div
      className={cx(
        "flex flex-col gap-5",
        layout === "split" && "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)] lg:items-end lg:gap-16",
      )}
    >
      <div>
        {eyebrow && (
          <p className={cx("pb-3 text-base font-medium", inverse ? "text-bg/60" : "text-ink-3")}>
            {eyebrow}
          </p>
        )}
        <h2
          className={cx(
            "landing-headline max-w-[20ch] text-display-sm sm:text-display-md",
            inverse ? "text-bg" : "text-ink",
          )}
        >
          {title}
        </h2>
      </div>
      {(children || link) && (
        <div className="flex flex-col items-start gap-4">
          {children && (
            <p className={cx("max-w-[52ch] text-lede", inverse ? "text-bg/70" : "text-ink-2")}>{children}</p>
          )}
          {link && <TextLink href={link.href} label={link.label} inverse={inverse} />}
        </div>
      )}
    </div>
  );
}

/** A link with an arrow, for "read more" under a heading or a point. */
export function TextLink({ href, label, inverse = false }: { href: string; label: string; inverse?: boolean }) {
  return (
    <Link
      href={href}
      className={cx(
        "group inline-flex items-center gap-1.5 rounded-sm text-lg font-medium transition-opacity duration-100 hover:opacity-80",
        inverse ? "text-bg" : "text-ink",
      )}
    >
      {label}
      <Icon.ArrowRight className="size-3.5 transition-transform duration-100 group-hover:translate-x-0.5" />
    </Link>
  );
}

/**
 * A card: an illustration on a tinted panel, then its words. It takes two rows
 * of its grid (`grid-rows-subgrid`), so the panels of one row share a height
 * and every title in the row starts on the same line. `step` is a number shown
 * before the title (how it works). `wide` lets the illustration use the whole
 * panel; otherwise it keeps to a readable width when the card spans a page.
 */
export function Card({
  visual,
  title,
  step,
  wide = false,
  className,
  children,
}: {
  visual: ReactNode;
  title: string;
  step?: number;
  wide?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cx("row-span-2 grid grid-rows-subgrid gap-y-5", className)}>
      {/* Illustrations only: the words under them carry the meaning. */}
      <div
        aria-hidden
        className="landing-panel flex items-center justify-center overflow-hidden rounded-lg border border-line px-5 py-8 sm:px-6 sm:py-10"
      >
        <div className={cx("w-full", !wide && "max-w-[440px]")}>{visual}</div>
      </div>
      <div>
        <h3 className="flex items-center gap-2.5 text-lg font-semibold text-ink">
          {step !== undefined && (
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-line-2 bg-surface text-sm font-medium tabular-nums text-ink-2">
              {step}
            </span>
          )}
          {title}
        </h3>
        <p className="max-w-[60ch] pt-1.5 text-lg text-ink-2">{children}</p>
      </div>
    </div>
  );
}
