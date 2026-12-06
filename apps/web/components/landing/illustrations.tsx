import { Fragment, type CSSProperties } from "react";
import { GLYPHS, GLYPH_VIEWBOX, lookupType } from "@archer/catalog";
import { displayColor } from "@/lib/useIsDark";
import { SKILL_SOURCE, skillInstallCommand } from "@/lib/agentSkill";
import { formatLink } from "@/lib/deepLink";
import { SITE_URL } from "@/lib/site";
import { Chip, GitHubMark, Icon, cx } from "../ui";
import { highlight } from "./SourcePane";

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

const SHARE_SLUG = "k3v9x2";

// A payload as the detail panel shows it, and as it reads in the file. Kept valid:
// `table` payloads must parse as a Markdown table.
const USERS = [
  ["id", "uuid"],
  ["email", "text"],
  ["created_at", "timestamptz"],
];
const PAYLOAD_SOURCE = `component db "Postgres" @supabase.postgres {
  users table \`\`\`
  | column     | type        |
  | ---------- | ----------- |
${USERS.map(([c, t]) => `  | ${c!.padEnd(10)} | ${t!.padEnd(11)} |`).join("\n")}
  \`\`\`
}`;

/**
 * A catalog type's glyph on its tinted tile, in the type's color for each
 * scheme (near-black brand colors are lifted for dark mode, as on the canvas).
 * `.landing-type-tile` in landing.css picks the one for the page's theme.
 */
function TypeTile({ tag, size = "md" }: { tag: string; size?: "sm" | "md" }) {
  const entry = lookupType(tag);
  const colors = {
    "--type-light": entry?.color ?? "var(--ink-3)",
    "--type-dark": displayColor(entry?.color, true) ?? "var(--ink-3)",
  } as CSSProperties;
  const px = size === "sm" ? 15 : 17;
  return (
    <span
      className={cx(
        "landing-type-tile flex shrink-0 items-center justify-center rounded-sm",
        size === "sm" ? "size-[26px]" : "size-[30px]",
      )}
      style={colors}
    >
      <svg
        width={px}
        height={px}
        viewBox={GLYPH_VIEWBOX}
        dangerouslySetInnerHTML={{ __html: GLYPHS[entry?.glyph ?? "box"] ?? GLYPHS.box! }}
      />
    </span>
  );
}

/** A shell command, broken only between words so a narrow card never splits a flag. */
export function Command({ command, comment }: { command: string; comment?: string }) {
  return (
    <div className="mono border border-line bg-[var(--code-bg)] px-3 py-3 text-xs leading-[18px] text-[var(--code-fg)]">
      {comment && <div className="text-[var(--tok-comment)]"># {comment}</div>}
      <span className="text-ink-3">$</span>
      {command.split(" ").map((word, i) => (
        <Fragment key={i}>
          {" "}
          <span className="whitespace-nowrap">{word}</span>
        </Fragment>
      ))}
    </div>
  );
}

/** Archer source, highlighted as the sandbox's code pane colors it; `file` names it in a header. */
export function ArchSource({ source, file }: { source: string; file?: string }) {
  return (
    <div className="border border-line bg-[var(--code-bg)]">
      {file && (
        <div className="mono border-b border-line px-3 py-1.5 text-xs text-ink-3">{file}</div>
      )}
      <pre className="mono overflow-x-auto py-3 text-xs leading-[18px] text-[var(--code-fg)]">
        {source.split("\n").map((line, i) => (
          <span key={i} className="block min-h-[18px] px-3">
            {highlight(line)}
          </span>
        ))}
      </pre>
    </div>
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
        <span className="mono ml-auto flex shrink-0 items-center gap-1 rounded-sm bg-surface-3 px-1 text-xs text-ink-2">
          <Icon.Nested className="size-3" />
          {nested}
        </span>
      )}
    </div>
  );
}

export function Nesting() {
  return (
    <div className="rounded-lg border border-line-2 bg-surface-2">
      <div className="flex h-8 items-center gap-2 border-b border-line px-2.5">
        <svg
          width={16}
          height={16}
          viewBox={GLYPH_VIEWBOX}
          className="text-ink-2"
          dangerouslySetInnerHTML={{ __html: GLYPHS.cloud! }}
        />
        <span className="text-sm font-semibold text-ink">Private network</span>
        <span className="mono text-xs text-ink-3">aws.vpc</span>
      </div>
      <div className="grid grid-cols-2 gap-2.5 p-3">
        <MiniNode tag="kubernetes" label="Jobs" nested={3} />
        <MiniNode tag="aws.rds" label="Orders DB" />
      </div>
    </div>
  );
}

const DIFF = [
  { mark: "+", markCls: "text-accent", id: "cache", note: "added" },
  { mark: "~", markCls: "text-warn", id: "api", note: "desc, src" },
  { mark: "−", markCls: "text-danger", id: "legacy_cron", note: "removed" },
];

/**
 * A revision's diff as the history lists it. `by` heads it with the agent that
 * saved it, as the history names an agent: by its client's name.
 */
export function History({ by }: { by?: string }) {
  return (
    <div className="border border-line bg-[var(--code-bg)] text-sm">
      {by && (
        <div className="flex items-center gap-2 border-b border-line bg-surface px-3 py-2">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
            <Icon.Bot className="size-3.5" />
          </span>
          <span className="truncate font-medium text-ink">{by}</span>
          <Chip className="ml-auto">agent</Chip>
        </div>
      )}
      {DIFF.map((d) => (
        <div key={d.id} className="mono flex gap-2.5 border-b border-line px-3 py-2 last:border-b-0">
          <span className={d.markCls}>{d.mark}</span>
          <span className={d.note === "removed" ? "text-ink-3 line-through" : "text-ink"}>{d.id}</span>
          <span className="ml-auto text-ink-3">{d.note}</span>
        </div>
      ))}
    </div>
  );
}

export function Share() {
  const host = new URL(SITE_URL).host;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex h-8 items-center gap-2 border border-line-2 bg-surface pl-2.5 pr-1">
        <span className="mono min-w-0 flex-1 truncate text-sm text-ink-2">
          {host}/share/{SHARE_SLUG}
        </span>
        <span className="cursor-default border border-line bg-surface px-2 py-0.5 text-xs font-medium text-ink shadow-sm">
          Copy
        </span>
      </div>
      <div className="mono truncate border border-line bg-[var(--code-bg)] px-2.5 py-2 text-sm text-ink-2">
        ![Architecture](…/{SHARE_SLUG}/<span className="text-[var(--tok-string)]">image.svg</span>)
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
    <div className="border border-line bg-surface text-sm">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <GitHubMark className="size-3.5 text-ink-2" />
        <span className="font-semibold text-ink">acme/platform</span>
        <span className="mono text-xs text-ink-3">main</span>
      </div>
      {COMMITS.map(([sha, message]) => (
        <div key={sha} className="flex gap-2.5 border-b border-line px-3 py-1.5 last:border-b-0">
          <span className="mono text-ink-3">{sha}</span>
          <span className="truncate text-ink-2">{message}</span>
        </div>
      ))}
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

/**
 * Upstream of db on web -> api -> db and api -> cache: `reach` lights web
 * and api and leaves cache out, so the bar counts `UPSTREAM`.
 */
const UPSTREAM = ["web", "api"];
const TRACE_HASH = formatLink({ focus: [], selected: { kind: "component", path: "db" }, trace: "up" });

export function Reach() {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col items-center gap-4 border border-line bg-ground px-3 pb-3 pt-4">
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
      <div className="mono truncate border border-line bg-[var(--code-bg)] px-2.5 py-2 text-sm text-ink-2">
        …/share/{SHARE_SLUG}
        <span className="text-[var(--tok-string)]">{TRACE_HASH}</span>
      </div>
    </div>
  );
}

/** The walkthrough comment as `walkthroughComment` writes it, for a pull request that adds a cache. */
export function Walkthrough() {
  return (
    <div className="border border-line bg-surface text-sm">
      <div className="flex items-center gap-2 border-b border-line bg-surface-2 px-3 py-2">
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
            1 component added, 1 component changed, as of <code className="mono text-ink">4f1c2a9</code>.
          </div>
        </div>
        <div className="flex justify-center border border-line bg-ground px-3 py-4">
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
            Added <code className="mono text-ink">cache</code>
          </li>
          <li>
            Changed <code className="mono text-ink underline">api</code>: description and sources
          </li>
        </ul>
        <span className="text-ink underline">Open in Archer</span>
      </div>
    </div>
  );
}

const CHECK = [
  {
    at: "architecture.arch:12:1",
    code: "W310",
    message: "web imports billing in code (apps/web/checkout.tsx → services/billing/index.ts), but no connection joins them",
  },
  {
    at: "architecture.arch:20:3",
    code: "W309",
    message: 'billing.ledger names src "services/billing/ledger", but there is no such file or folder in the code',
  },
];

/** `archer check --code` as docs/cli.md shows it. */
export function CodeCheck() {
  return (
    <div className="mono flex flex-col gap-1.5 border border-line bg-[var(--code-bg)] px-3 py-3 text-xs leading-[18px] text-[var(--code-fg)] [overflow-wrap:anywhere]">
      <div>
        <span className="text-ink-3">$ </span>archer check architecture.arch --code
      </div>
      {CHECK.map((d) => (
        <div key={d.code}>
          {d.at}: <span className="text-warn">warning</span> {d.code}: {d.message}
        </div>
      ))}
      <div>ok — 1 file, 0 errors, 2 warnings</div>
    </div>
  );
}

export function Skill() {
  return (
    <div className="flex flex-col gap-2">
      <Command command={skillInstallCommand(SITE_URL)} />
      <div className="flex items-center gap-2 border border-line bg-surface px-3 py-2 text-sm">
        <Icon.File className="size-3.5 shrink-0 text-ink-3" />
        <span className="mono truncate text-ink-2">{SKILL_SOURCE}</span>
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
    <div className="border border-line bg-surface text-sm">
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

export function Payload() {
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
      <div className="border border-line bg-surface">
        <div className="flex h-9 items-center gap-2 border-b border-line px-3">
          <span className="text-sm font-semibold text-ink">users</span>
          <span className="mono text-xs text-ink-3">table</span>
          <Chip tone="accent" className="ml-auto">
            <Icon.Check className="size-3" />
            Valid
          </Chip>
        </div>
        <table className="mono w-full text-sm">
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
                <td className="px-3 py-1.5 text-[var(--tok-type)]">{type}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ArchSource source={PAYLOAD_SOURCE} />
    </div>
  );
}
