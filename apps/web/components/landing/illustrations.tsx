import { Fragment, type CSSProperties, type ReactNode } from "react";
import { GLYPHS, GLYPH_VIEWBOX, lookupType } from "@archer/catalog";
import { displayColor } from "@/lib/useIsDark";
import { formatLink } from "@/lib/deepLink";
import { SITE_URL } from "@/lib/site";
import { Chip, GitHubMark, Icon, cx } from "../ui";
import { ClientMark, type ClientName } from "./ClientLogos";

// The landing page's product illustrations: small, static drawings of what the
// app shows, built from the same tokens. Decorative only; the words beside
// them carry the meaning.

const PALETTE = [
  "aws.lambda",
  "aws.sqs",
  "aws.s3",
  "kubernetes",
  "postgres",
  "redis",
  "kafka",
  "vercel.nextjs",
  "convex",
  "stripe",
  "clerk",
  "openai",
  "anthropic",
  "agent",
  "mcp",
];

// No "x" between digits: Inter would draw it as a multiplication sign.
const SHARE_SLUG = "k3v9q2";

/** The frame of every panel the illustrations draw (a list, a comment, a payload). */
const CARD = "overflow-hidden rounded-lg border border-line bg-surface text-sm shadow-sm";

/**
 * A catalog type's glyph on its tinted tile, in the type's color for each
 * scheme (near-black brand colors are lifted for dark mode, as on the canvas).
 * `.landing-type-tile` in landing.css picks the one for the page's theme.
 */
const TILE_SIZES = {
  xs: { tile: "size-[18px]", glyph: 11 },
  sm: { tile: "size-[26px]", glyph: 15 },
  md: { tile: "size-[30px]", glyph: 17 },
};

function TypeTile({ tag, size = "md" }: { tag: string; size?: keyof typeof TILE_SIZES }) {
  const entry = lookupType(tag);
  const colors = {
    "--type-light": entry?.color ?? "var(--ink-3)",
    "--type-dark": displayColor(entry?.color, true) ?? "var(--ink-3)",
  } as CSSProperties;
  const { tile, glyph } = TILE_SIZES[size];
  return (
    <span
      className={cx("landing-type-tile flex shrink-0 items-center justify-center rounded-sm", tile)}
      style={colors}
    >
      <svg
        width={glyph}
        height={glyph}
        viewBox={GLYPH_VIEWBOX}
        dangerouslySetInnerHTML={{ __html: GLYPHS[entry?.glyph ?? "box"] ?? GLYPHS.box! }}
      />
    </span>
  );
}

/** Archer's own tile: its initial, in the wordmark's face, on ink. */
function ArcherTile() {
  return (
    <span className="font-display flex size-[26px] shrink-0 items-center justify-center rounded-sm bg-ink text-lg leading-none text-bg">
      A
    </span>
  );
}

export function Palette() {
  return (
    <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
      {PALETTE.map((tag) => (
        <div
          key={tag}
          className="flex h-[70px] flex-col items-center justify-center gap-1.5 rounded-md border border-line bg-surface text-xs text-ink-2"
        >
          <TypeTile tag={tag} />
          {lookupType(tag)?.name}
        </div>
      ))}
      <div className="flex h-[70px] flex-col items-center justify-center gap-1.5 rounded-md border border-dashed border-line-2 text-xs text-ink-2">
        <span className="flex size-[30px] items-center justify-center">
          <Icon.Plus className="size-4" />
        </span>
        Your own
      </div>
    </div>
  );
}

/** How the canvas marks a node (canvas.css): selected, a diff's added or changed, or faded by a trace. */
const NODE_MARKS = {
  plain: "bg-surface",
  selected: "bg-surface ring-2 ring-accent ring-offset-2 ring-offset-ground",
  added: "bg-accent-soft ring-2 ring-accent",
  changed: "bg-warn-soft ring-2 ring-warn",
  faded: "bg-surface opacity-35",
};

/** A component as the canvas draws it; `nested` is the count badge of a component with parts. */
function MiniNode({
  tag,
  label,
  nested,
  mark = "plain",
  className,
}: {
  tag: string;
  label: string;
  nested?: number;
  mark?: keyof typeof NODE_MARKS;
  className?: string;
}) {
  return (
    <div
      className={cx(
        "flex h-12 min-w-0 items-center gap-2 rounded-md border border-line-2 px-2",
        NODE_MARKS[mark],
        className,
      )}
    >
      <TypeTile tag={tag} size="sm" />
      <span className="truncate text-sm font-semibold text-ink">{label}</span>
      {nested !== undefined && (
        <span className="ml-auto flex shrink-0 items-center gap-1 rounded-sm bg-surface-3 px-1 text-xs tabular-nums text-ink-2">
          <Icon.Nested className="size-3" />
          {nested}
        </span>
      )}
    </div>
  );
}

/**
 * A connection between two `MiniNode`s, pointing right; rotate it (`rotate-90`)
 * to point down. `accent` is how a trace lights one and a diff marks one added.
 */
function Arrow({ accent, className }: { accent?: boolean; className?: string }) {
  return (
    <svg
      width={22}
      height={22}
      className={cx("shrink-0", accent ? "text-accent" : "text-[var(--edge)]", className)}
    >
      <path d="M0 11h16" stroke="currentColor" strokeWidth={accent ? 2 : 1.5} />
      <path d="M15 6.5 22 11l-7 4.5z" fill="currentColor" />
    </svg>
  );
}

/** A titled region that holds components, as the canvas draws a plane or an opened component. */
function Plane({ icon, title, label, children }: { icon: ReactNode; title: string; label?: string; children: ReactNode }) {
  return (
    <div className="min-w-0 rounded-lg border border-line-2 bg-surface-2">
      <div className="flex h-8 items-center gap-2 border-b border-line px-2.5 [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-ink-2">
        {icon}
        <span className="truncate text-sm font-semibold text-ink">{title}</span>
        {label && <span className="text-sm text-ink-3">{label}</span>}
      </div>
      <div className="p-2.5">{children}</div>
    </div>
  );
}

export function Nesting() {
  return (
    <Plane
      icon={<svg viewBox={GLYPH_VIEWBOX} dangerouslySetInnerHTML={{ __html: GLYPHS.cloud! }} />}
      title="Private network"
      label={lookupType("aws.vpc")?.name}
    >
      <div className="grid grid-cols-2 gap-2.5">
        <MiniNode tag="kubernetes" label="Jobs" nested={3} />
        <MiniNode tag="aws.rds" label="Orders DB" />
      </div>
    </Plane>
  );
}

/** The clients the first step lists: the connected one first. */
const CLIENTS: ClientName[] = ["Claude Code", "Codex", "Cursor", "OpenCode"];

/** The agent's MCP client, connected to Archer's hosted server, over the other clients that can be. */
export function Connect() {
  return (
    <div className="flex flex-col items-center">
      <div className={cx(CARD, "w-full")}>
        {CLIENTS.map((name, i) => (
          <div
            key={name}
            className={cx(
              "flex h-10 items-center gap-2.5 border-b border-line px-3 last:border-b-0",
              i === 0 ? "font-medium text-ink" : "text-ink-3",
            )}
          >
            <ClientMark name={name} className="size-4 shrink-0" />
            <span className={cx("truncate", i > 0 && "text-ink-2")}>{name}</span>
            {i === 0 && (
              <Chip tone="accent" className="ml-auto shrink-0">
                <Icon.Check className="size-3" />
                Connected
              </Chip>
            )}
          </div>
        ))}
      </div>
      <Arrow accent className="rotate-90" />
      <div className="flex h-12 w-full max-w-[240px] items-center gap-2 rounded-md border border-line-2 bg-surface px-2 shadow-sm">
        <ArcherTile />
        <span className="text-sm font-semibold text-ink">Archer</span>
        <span className="ml-auto text-xs text-ink-3">MCP server</span>
      </div>
    </div>
  );
}

/**
 * The sandbox's document (lib/landingSample.ts) as the agent maps it: web
 * calls the API on the Backend plane and Auth, and the API calls Billing. Web
 * and the first arrow sit level with the API inside the plane, which the
 * plane's padding and its node's half height (11px, 24px) lift off the row's
 * bottom.
 */
export function Mapped() {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-x-1.5 gap-y-1">
      <MiniNode tag="vercel.nextjs" label="Web" className="mb-[11px] self-end" />
      <Arrow className="mb-6 self-end" />
      <Plane icon={<Icon.Plane />} title="Backend">
        <MiniNode tag="vercel.functions" label="API" />
      </Plane>
      <Arrow className="rotate-90 justify-self-center" />
      <Arrow className="col-start-3 rotate-90 justify-self-center" />
      <MiniNode tag="clerk" label="Auth" />
      <MiniNode tag="stripe" label="Billing" className="col-start-3" />
    </div>
  );
}

const CHANGES = [
  { kind: "added", name: "Cache", note: "Added" },
  { kind: "changed", name: "API", note: "Description, source" },
  { kind: "removed", name: "Legacy cron", note: "Removed" },
] as const;

/** Each kind of change in the colors the history's change chips use. */
const CHANGE_MARKS = {
  added: { icon: <Icon.Plus />, cls: "bg-accent-soft text-accent" },
  changed: { icon: <Icon.Pencil />, cls: "bg-warn-soft text-warn" },
  removed: { icon: <Icon.Minus />, cls: "bg-danger-soft text-danger" },
};

/**
 * A revision's diff as the history lists it. `by` heads it with the agent that
 * saved it, as the history names an agent: by its client's name.
 */
export function History({ by }: { by?: string }) {
  return (
    <div className={CARD}>
      {by && (
        <div className="flex h-10 items-center gap-2 border-b border-line bg-surface-2 px-3">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
            <Icon.Bot className="size-3.5" />
          </span>
          <span className="truncate font-medium text-ink">{by}</span>
          <Chip className="ml-auto">agent</Chip>
        </div>
      )}
      {CHANGES.map((change) => (
        <div key={change.name} className="flex h-10 items-center gap-2.5 border-b border-line px-3 last:border-b-0">
          <span
            className={cx(
              "flex size-5 shrink-0 items-center justify-center rounded-full [&>svg]:size-3",
              CHANGE_MARKS[change.kind].cls,
            )}
          >
            {CHANGE_MARKS[change.kind].icon}
          </span>
          <span
            className={cx("truncate font-medium", change.kind === "removed" ? "text-ink-3 line-through" : "text-ink")}
          >
            {change.name}
          </span>
          <span className="ml-auto shrink-0 text-ink-3">{change.note}</span>
        </div>
      ))}
    </div>
  );
}

const THUMBNAIL = [
  ["vercel.nextjs", "Web"],
  ["kubernetes", "API"],
  ["aws.rds", "DB"],
] as const;

/** The share link, then the image it serves embedded in a README, where it follows the diagram. */
export function Share() {
  const host = new URL(SITE_URL).host;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex h-9 items-center gap-2 rounded-md border border-line-2 bg-surface pl-2.5 pr-1 text-sm shadow-sm">
        <Icon.Link className="size-3.5 shrink-0 text-ink-3" />
        <span className="min-w-0 flex-1 truncate text-ink-2">
          {host}/share/{SHARE_SLUG}
        </span>
        <span className="flex h-7 items-center rounded-sm border border-line bg-surface px-2.5 text-xs font-medium text-ink shadow-sm">
          Copy
        </span>
      </div>
      <div className={CARD}>
        <div className="flex h-8 items-center gap-2 border-b border-line bg-surface-2 px-3 text-ink-2">
          <Icon.File className="size-3.5 shrink-0 text-ink-3" />
          README.md
        </div>
        <div className="flex flex-col gap-2 px-3 pb-3 pt-2.5">
          <span className="font-semibold text-ink">Architecture</span>
          {/* The image the link serves: the diagram, drawn small. */}
          <div className="flex items-center justify-center rounded-md border border-line bg-ground px-3 py-4">
            {THUMBNAIL.map(([tag, label], i) => (
              <Fragment key={tag}>
                {i > 0 && <span className="h-px min-w-2 max-w-10 flex-1 bg-[var(--edge)]" />}
                <span className="flex h-7 min-w-0 items-center gap-1.5 rounded-sm border border-line-2 bg-surface pl-1 pr-2 text-xs font-semibold text-ink">
                  <TypeTile tag={tag} size="xs" />
                  <span className="truncate">{label}</span>
                </span>
              </Fragment>
            ))}
          </div>
          <span className="text-xs text-ink-3">The image updates when the diagram changes.</span>
        </div>
      </div>
    </div>
  );
}

const COMMITS = [
  ["4f1c2a9", "Add Redis cache layer"],
  ["b83e011", "Move checkout into Billing"],
];

export function Repo() {
  return (
    <div className={CARD}>
      <div className="flex h-10 items-center gap-2 border-b border-line bg-surface-2 px-3">
        <GitHubMark className="size-4 shrink-0 text-ink" />
        <span className="truncate font-semibold text-ink">acme/platform</span>
        <Chip className="ml-auto shrink-0">
          <Icon.Branch className="size-3" />
          main
        </Chip>
      </div>
      {COMMITS.map(([sha, message]) => (
        <div key={sha} className="flex h-10 items-center gap-2.5 border-b border-line px-3 last:border-b-0">
          <Icon.Commit className="size-4 shrink-0 text-ink-3" />
          <span className="truncate text-ink">{message}</span>
          <span className="ml-auto shrink-0 tabular-nums text-ink-3">{sha}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * Upstream of db on web -> api -> db and api -> cache: `reach` lights web
 * and api and leaves cache out, so the bar counts `UPSTREAM`.
 */
const UPSTREAM = ["web", "api"];
const TRACE_HASH = formatLink({ focus: [], selected: { kind: "component", path: "db" }, trace: "up" });

export function Reach() {
  const host = new URL(SITE_URL).host;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col items-center gap-4 rounded-lg border border-line bg-ground px-3 pb-3 pt-4">
        {/* A column from web down to db where the card is narrow, a row from `lg` up; the
            arrows turn with it. */}
        <div className="grid w-full max-w-[300px] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1 lg:max-w-[400px] lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)]">
          <MiniNode tag="vercel.nextjs" label="Web" className="col-start-1 row-start-1" />
          <Arrow
            accent
            className="col-start-1 row-start-2 rotate-90 justify-self-center lg:col-start-2 lg:row-start-1 lg:rotate-0"
          />
          <MiniNode tag="kubernetes" label="API" className="col-start-1 row-start-3 lg:col-start-3 lg:row-start-1" />
          <Arrow className="col-start-2 row-start-3 lg:col-start-3 lg:row-start-2 lg:rotate-90 lg:justify-self-center" />
          <MiniNode
            tag="redis"
            label="Cache"
            mark="faded"
            className="col-start-3 row-start-3 lg:col-start-3 lg:row-start-3"
          />
          <Arrow
            accent
            className="col-start-1 row-start-4 rotate-90 justify-self-center lg:col-start-4 lg:row-start-1 lg:rotate-0"
          />
          <MiniNode
            tag="aws.rds"
            label="DB"
            mark="selected"
            className="col-start-1 row-start-5 lg:col-start-5 lg:row-start-1"
          />
        </div>
        {/* TraceBar, as it sits over the bottom of the canvas. */}
        <div className="flex h-10 max-w-full items-center gap-2 rounded-xl border border-line bg-surface pl-3 pr-1.5 shadow-md">
          <Icon.Trace className="size-4 shrink-0 text-accent" />
          <span className="min-w-0 truncate text-sm">
            <b>Upstream of DB</b>
            <span className="text-ink-2"> · {UPSTREAM.length} components</span>
          </span>
          <span className="flex size-8 shrink-0 items-center justify-center text-ink-2">
            <Icon.Link className="size-[18px]" />
          </span>
        </div>
      </div>
      {/* The copied link, as the browser's address bar shows it. */}
      <div className="flex h-9 items-center gap-2 rounded-md border border-line-2 bg-surface px-2.5 text-sm shadow-sm">
        <Icon.Link className="size-3.5 shrink-0 text-ink-3" />
        <span className="min-w-0 truncate">
          <span className="text-ink-3">
            {host}/share/{SHARE_SLUG}
          </span>
          <span className="text-ink">{TRACE_HASH}</span>
        </span>
      </div>
    </div>
  );
}

/** The walkthrough comment as `walkthroughComment` writes it, for a pull request that adds a cache. */
export function Walkthrough() {
  return (
    <div className={CARD}>
      <div className="flex h-10 items-center gap-2 border-b border-line bg-surface-2 px-3">
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-surface-3 text-xs font-semibold text-ink-2">
          A
        </span>
        <span className="font-semibold text-ink">archer</span>
        <Chip>bot</Chip>
        <span className="text-ink-3">commented</span>
      </div>
      <div className="flex flex-col gap-3 px-4 py-3">
        <div>
          <div className="font-semibold text-ink">Acme platform</div>
          <div className="text-ink-2">
            1 component added, 1 component changed, as of <span className="font-medium text-ink">4f1c2a9</span>.
          </div>
        </div>
        <div className="flex justify-center rounded-md border border-line bg-ground px-3 py-4">
          {/* Web joins on wider screens: three nodes squeeze their names out on a phone. */}
          <div className="grid w-full max-w-[420px] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)]">
            <div className="hidden min-w-0 sm:block">
              <MiniNode tag="vercel.nextjs" label="Web" />
            </div>
            <span className="hidden sm:flex">
              <Arrow />
            </span>
            <MiniNode tag="kubernetes" label="API" mark="changed" />
            <Arrow accent />
            <MiniNode tag="redis" label="Cache" mark="added" />
          </div>
        </div>
        <ul className="list-disc pl-5 text-ink-2">
          <li>
            Added <span className="font-medium text-ink">cache</span>
          </li>
          <li>
            Changed <span className="font-medium text-ink underline">api</span>: description and sources
          </li>
        </ul>
        <span className="text-ink underline">Open in Archer</span>
      </div>
    </div>
  );
}

/** What the code check reports (docs/cli.md): `W310`, then `W309`. */
const FINDINGS = [
  "Web imports Billing in code, but no connection joins them.",
  "Ledger names a source path that no longer exists.",
];

/**
 * The code check's findings, drawn: Web's code imports Billing's (the dashed
 * line) though no connection joins them, and a source path that is gone. The
 * line runs from Web's middle to Billing's. From `sm` up the API sits between
 * them and 68px is its two arrows with their margins, so each node is a third
 * of the rest; on a phone, where three names don't fit, the two nodes split
 * the row around a 24px gap.
 */
export function CodeCheck() {
  return (
    <div className="flex flex-col gap-4">
      <div className="relative grid grid-cols-2 items-center gap-x-6 pt-5 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-x-0">
        <span className="absolute inset-x-[calc((100%-24px)/4)] top-0 h-5 rounded-t-md border-x-[1.5px] border-t-[1.5px] border-dashed border-warn sm:inset-x-[calc((100%-68px)/6)]" />
        <svg
          width={8}
          height={6}
          className="absolute right-[calc((100%-24px)/4)] top-[14px] translate-x-[calc(50%-0.75px)] text-warn sm:right-[calc((100%-68px)/6)]"
        >
          <path d="M0 0h8L4 6z" fill="currentColor" />
        </svg>
        <span className="absolute left-1/2 top-0 flex size-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-warn bg-surface text-warn">
          <Icon.Warning className="size-3" />
        </span>
        <MiniNode tag="vercel.nextjs" label="Web" />
        <Arrow className="mx-1.5 max-sm:hidden" />
        <MiniNode tag="kubernetes" label="API" className="max-sm:hidden" />
        <Arrow className="mx-1.5 max-sm:hidden" />
        <MiniNode tag="stripe" label="Billing" />
      </div>
      <div className={CARD}>
        {FINDINGS.map((finding) => (
          <div key={finding} className="flex items-start gap-2.5 border-b border-line px-3 py-2.5 last:border-b-0">
            <Icon.Warning className="mt-0.5 size-3.5 shrink-0 text-warn" />
            <span className="text-ink">{finding}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The agents the skill card names. */
const SKILL_AGENTS: ClientName[] = ["Claude Code", "Cursor", "Codex"];

/** The Archer skill, installed, and the agents it works in. */
export function Skill() {
  return (
    <div className={CARD}>
      <div className="flex items-start gap-2.5 p-3">
        <ArcherTile />
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-ink">Archer skill</div>
          <div className="text-ink-3">Keeps the .arch file true to the code</div>
        </div>
        <Chip tone="accent" className="shrink-0">
          <Icon.Check className="size-3" />
          Installed
        </Chip>
      </div>
      <div className="flex flex-wrap gap-1.5 border-t border-line bg-surface-2 px-3 py-2.5">
        {SKILL_AGENTS.map((name) => (
          <span
            key={name}
            className="inline-flex h-6 items-center gap-1.5 rounded-sm border border-line bg-surface px-2 text-xs font-medium text-ink-2"
          >
            <ClientMark name={name} className="size-3 shrink-0" />
            {name}
          </span>
        ))}
      </div>
    </div>
  );
}

const MEMBERS = [
  { name: "You", role: "Owner" },
  { name: "maya@acme.dev", role: "Editor" },
  { name: "sam@acme.dev", role: "Viewer" },
];

export function Team() {
  return (
    <div className={CARD}>
      {MEMBERS.map((m, i) => (
        <div key={m.name} className="flex items-center gap-2.5 border-b border-line px-3 py-2 last:border-b-0">
          <span
            className={cx(
              "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold uppercase",
              i === 0 ? "bg-accent-soft text-accent" : "bg-surface-3 text-ink-2",
            )}
          >
            {m.name[0]}
          </span>
          <span className="truncate text-ink">{m.name}</span>
          <Chip className="ml-auto">{m.role}</Chip>
        </div>
      ))}
    </div>
  );
}

/** The rows of the `users` table payload. */
const USERS = [
  ["id", "uuid"],
  ["email", "text"],
  ["created_at", "timestamptz"],
];

/** A payload's header: its name and format, and what the format's check found. */
function PayloadHeader({ name, format, children }: { name: string; format: string; children?: ReactNode }) {
  return (
    <div className="flex h-9 items-center gap-2 border-b border-line bg-surface-2 px-3">
      <span className="font-semibold text-ink">{name}</span>
      <span className="text-ink-3">{format}</span>
      {children}
    </div>
  );
}

/** Two payloads on one component: a validated table and freeform notes, rendered. */
export function Payload() {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className={CARD}>
        <PayloadHeader name="users" format="Table">
          <Chip tone="accent" className="ml-auto">
            <Icon.Check className="size-3" />
            Valid
          </Chip>
        </PayloadHeader>
        <table className="w-full">
          <thead>
            <tr className="border-b border-line text-left text-ink-3">
              <th className="px-3 py-1.5 font-normal">column</th>
              <th className="px-3 py-1.5 font-normal">type</th>
            </tr>
          </thead>
          <tbody>
            {USERS.map(([column, type]) => (
              <tr key={column} className="border-b border-line last:border-b-0">
                <td className="px-3 py-1.5 text-ink">{column}</td>
                <td className="px-3 py-1.5 text-ink-2">{type}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={CARD}>
        <PayloadHeader name="notes" format="Markdown" />
        <div className="px-3 py-2.5">
          <p className="font-semibold text-ink">Restoring from a backup</p>
          <ul className="list-disc pl-4 pt-1 text-ink-2">
            <li>Restore the latest nightly snapshot.</li>
            <li>Run the migrations, then restart the API.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
