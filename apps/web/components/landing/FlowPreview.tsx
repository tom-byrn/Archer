"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
import { Icon, cx } from "../ui";
import { TypeTile } from "./illustrations";
import { TextLink } from "./Section";

/**
 * Who takes part in the Acme Store's checkout (lib/landingSample.ts), in the
 * colors its flow draws them: a component's own color, and one from the
 * flow's cast for the web app, whose brand color is black.
 */
const CAST = {
  web: { name: "Web app", tag: "vercel.nextjs", color: "#8b5cf6" },
  api: { name: "API", tag: "vercel.functions", color: "#3b82f6" },
  billing: { name: "Billing", tag: "stripe", color: "#f43f5e" },
  db: { name: "Postgres", tag: "supabase.postgres", color: "#06b6d4" },
} as const;
type Actor = keyof typeof CAST;

const tint = (by: Actor) => ({ "--c": CAST[by].color }) as CSSProperties;

/** The two arrows out of "Paid?", and what each one leads to. */
const WAYS = [
  {
    id: "yes",
    to: "Order placed",
    by: "db",
    title: "The card is charged and the order is saved.",
    body: "Billing answers that the payment went through. The API saves the order in Postgres, and the web app shows the receipt.",
  },
  {
    id: "no",
    to: "Try another card",
    by: "web",
    title: "The card is declined and nothing is saved.",
    body: "Billing answers that the card was refused. The API never writes to Postgres, and the web app asks for another card.",
  },
] as const;

/** A node off the path that was taken fades, as it does while a flow plays. */
const fade = (on: boolean) => cx("transition-opacity duration-300", !on && "opacity-30");

/** A step, a decision or a state: a card with its component's icon and color. */
function Node({
  kind = "step",
  by,
  name,
  n,
  row,
  on = true,
}: {
  kind?: "step" | "decision" | "state";
  by: Actor;
  name: string;
  n: number;
  row: number;
  on?: boolean;
}) {
  return (
    <div className={cx("col-start-1", fade(on))} style={{ gridRow: row }}>
      <div className={cx("landing-flow-node", kind !== "step" && `landing-flow-${kind}`)} style={tint(by)}>
        <span className={cx("landing-flow-number", on && "landing-flow-been")}>{n}</span>
        <TypeTile tag={CAST[by].tag} size="sm" />
        <span className="min-w-0">
          <span className="landing-flow-actor block truncate">{CAST[by].name}</span>
          <span className="block truncate text-sm leading-[17px] font-semibold text-ink">{name}</span>
        </span>
      </div>
    </div>
  );
}

/** A start (solid) or an end (outlined): a capsule. */
function Cap({ start, by, name, className }: { start?: boolean; by: Actor; name: string; className?: string }) {
  return (
    <span className={cx("landing-flow-cap", start ? "bg-ink text-bg" : "landing-flow-end text-ink", className)} style={tint(by)}>
      {start ? <Icon.Play className="size-3" /> : <Icon.Flag className="size-3.5" />}
      <span className="truncate">{name}</span>
    </span>
  );
}

/** The label an arrow carries, on the arrow. */
function Label({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        "absolute rounded-full border border-line-2 bg-surface px-2 text-xs leading-[16px] whitespace-nowrap text-ink-2",
        className,
      )}
    >
      {children}
    </span>
  );
}

const HEAD = <path d="M0 0h8L4 6z" fill="currentColor" />;

/** An arrow down the spine, from one node to the next; a reply is dashed. */
function Arrow({ row, label, reply, lit = true }: { row: number; label?: string; reply?: boolean; lit?: boolean }) {
  return (
    <div
      className={cx(
        "relative col-start-1 flex h-[34px] justify-center transition-colors duration-300",
        lit ? "text-viz-1" : "text-[var(--edge)] opacity-40",
      )}
      style={{ gridRow: row }}
    >
      <span className={cx("mb-1 border-l-[1.5px] border-current", reply && "border-dashed")} />
      <svg width={8} height={6} className="absolute bottom-0 left-1/2 -translate-x-1/2">
        {HEAD}
      </svg>
      {label && <Label className="top-1/2 left-1/2 -translate-x-1/2 -translate-y-[calc(50%+2px)]">{label}</Label>}
    </div>
  );
}

/** The checkout flow of the Acme Store, with the way out of its decision the reader picked. */
export function FlowPreview() {
  const [way, setWay] = useState<(typeof WAYS)[number]>(WAYS[0]);
  const paid = way.id === "yes";
  return (
    <div className="mt-10 grid items-center gap-8 lg:grid-cols-[1.65fr_1fr] lg:gap-14">
      <div className="overflow-clip rounded-2xl border border-line bg-surface">
        <div className="flex items-center justify-between gap-4 border-b border-line px-4 py-3">
          <span className="flex items-center gap-2 py-2 text-ink-2">
            <Icon.Flow /> Check out
          </span>
          <ul aria-label="Who takes part" className="hidden items-center gap-4 text-sm text-ink-2 sm:flex">
            {Object.values(CAST).map((actor) => (
              <li key={actor.tag} className="flex items-center gap-1.5">
                <TypeTile tag={actor.tag} size="xs" />
                {actor.name}
              </li>
            ))}
          </ul>
        </div>
        <div className="landing-panel px-3 py-8 sm:px-10 sm:py-10" aria-hidden>
          <div className="mx-auto grid w-full max-w-[460px] grid-cols-[minmax(0,54%)_minmax(0,1fr)]">
            <div className="col-start-1 row-start-1 flex justify-center">
              <Cap start by="web" name="Check out" />
            </div>
            <Arrow row={2} label="POST /checkout" />
            <Node row={3} n={2} by="api" name="Check the cart" />
            <Arrow row={4} label="create payment" />
            <Node row={5} n={3} by="billing" name="Charge the card" />
            <Arrow row={6} label="result" reply />
            <Node row={7} n={4} kind="decision" by="api" name="Paid?" />
            <Arrow row={8} label="yes" lit={paid} />
            <Node row={9} n={5} kind="state" by="db" name="Order placed" on={paid} />
            <Arrow row={10} lit={paid} />
            <div className={cx("col-start-1 row-start-11 flex justify-center", fade(paid))}>
              <Cap by="web" name="Show the receipt" />
            </div>
            {/* The other way out of the decision: right, then down. */}
            <div
              className={cx(
                "relative col-start-2 row-span-2 row-start-7 transition-colors duration-300",
                paid ? "text-[var(--edge)] opacity-40" : "text-viz-1",
              )}
            >
              <span className="absolute top-[23px] bottom-1 left-0 w-1/2 rounded-tr-[10px] border-t-[1.5px] border-r-[1.5px] border-dashed border-current" />
              <svg width={8} height={6} className="absolute bottom-0 left-1/2 -translate-x-[calc(50%+0.75px)]">
                {HEAD}
              </svg>
              <Label className="top-[62%] left-1/2 -translate-x-[calc(50%+0.75px)] -translate-y-1/2">no</Label>
            </div>
            <div className={cx("col-start-2 row-start-9 flex min-w-0 justify-center", fade(!paid))}>
              <Cap by="web" name="Try another card" className="max-sm:px-2.5" />
            </div>
          </div>
        </div>
      </div>
      <div>
        <div aria-live="polite">
          <p className="eyebrow text-ink-3">Acme Store · Check out</p>
          <h3 className="mt-3 text-2xl font-semibold tracking-tight">{way.title}</h3>
          <p className="mt-3 mb-5 text-lg text-ink-2">{way.body}</p>
        </div>
        <div role="group" aria-label="Which way?" className="mb-6 rounded-xl border border-line bg-surface p-1.5">
          <p className="px-2.5 pt-1 pb-1.5 text-sm text-ink-3">Paid? Which way?</p>
          {WAYS.map((w) => (
            <button
              key={w.id}
              type="button"
              aria-pressed={w === way}
              onClick={() => setWay(w)}
              className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-surface-2 aria-pressed:bg-surface-3"
            >
              <TypeTile tag={CAST[w.by].tag} size="xs" />
              <span className="font-medium text-ink">{w.to}</span>
              <span className="ml-auto rounded-full border border-line-2 px-2 text-sm text-ink-2">{w.id}</span>
            </button>
          ))}
        </div>
        <TextLink label="Play this flow in Archer" href="/sandbox/acme#view=checkout" />
      </div>
    </div>
  );
}
