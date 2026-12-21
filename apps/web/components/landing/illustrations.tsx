import { LogoArt, useLogo } from "../logos";
import { ArcherMark } from "@/components/ArcherLogo";
import { Fragment, type CSSProperties, type ReactNode } from "react";
import { GLYPHS, GLYPH_VIEWBOX, lookupType } from "@archer/catalog";
import { displayColor } from "@/lib/useIsDark";
import { SITE_URL } from "@/lib/site";
import { Chip, Icon, cx } from "../ui";
import { ClientMark, type ClientName } from "./ClientLogos";

// The landing page's product illustrations: small, static drawings of what the
// app shows, built from the same tokens. Decorative only; the words beside
// them carry the meaning.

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
  xs: { tile: "size-[18px]", glyph: 11, box: 18 },
  sm: { tile: "size-[26px]", glyph: 15, box: 26 },
  md: { tile: "size-[30px]", glyph: 17, box: 30 },
  carousel: { tile: "landing-glyph-tile", glyph: 22, box: 44 },
};

export function TypeTile({ tag, size = "md" }: { tag: string; size?: keyof typeof TILE_SIZES }) {
  const logo = useLogo(tag);
  const entry = lookupType(tag);
  const colors = {
    "--type-light": entry?.color ?? "var(--ink-3)",
    "--type-dark": displayColor(entry?.color, true) ?? "var(--ink-3)",
  } as CSSProperties;
  const { tile, glyph, box } = TILE_SIZES[size];
  if (logo?.kind === "tile") return <LogoArt logo={logo} size={box} className="shrink-0" />;
  return (
    <span
      className={cx("landing-type-tile flex shrink-0 items-center justify-center rounded-sm", tile)}
      style={colors}
    >
      {logo ? <LogoArt logo={logo} size={Math.round(box * .82)} /> : (
        <svg
          width={glyph}
          height={glyph}
          viewBox={GLYPH_VIEWBOX}
          dangerouslySetInnerHTML={{ __html: GLYPHS[entry?.glyph ?? "box"] ?? GLYPHS.box! }}
        />
      )}
    </span>
  );
}

/** Archer's symbol on ink. */
function ArcherTile() {
  return (
    <span className="flex size-[26px] shrink-0 items-center justify-center rounded-sm bg-ink text-lg leading-none text-bg">
      <ArcherMark size={18} />
    </span>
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
      icon={<TypeTile tag="aws.vpc" size="xs" />}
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

/** What a flow is made of: its kinds of node, and what each says. */
const FLOW_KINDS = [
  { icon: Icon.Play, name: "Start", says: "What sets it off" },
  { icon: Icon.Step, name: "Step", says: "Something a component does" },
  { icon: Icon.Decision, name: "Decision", says: "A question, and its answers" },
  { icon: Icon.State, name: "State", says: "A status it rests in" },
  { icon: Icon.Flag, name: "End", says: "An outcome" },
];

export function FlowKinds() {
  return (
    <div className={CARD}>
      {FLOW_KINDS.map((kind) => (
        <div key={kind.name} className="flex items-center gap-2.5 border-b border-line px-3 py-2 last:border-b-0">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-sm bg-surface-3 text-ink-2">
            <kind.icon className="size-3.5" />
          </span>
          <span className="font-semibold text-ink">{kind.name}</span>
          <span className="ml-auto truncate text-ink-3">{kind.says}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * A hand-off the architecture has no connection for: the flow passes work
 * from the API to Billing (the dashed arrow), and Archer says so.
 */
export function Handoff() {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center">
        <MiniNode tag="kubernetes" label="API" />
        <span className="relative mx-1.5 flex w-12 items-center text-warn">
          <span className="mr-1.5 grow border-t-[1.5px] border-dashed border-current" />
          <svg width={6} height={8} className="absolute right-0">
            <path d="M0 0v8l6-4z" fill="currentColor" />
          </svg>
        </span>
        <MiniNode tag="stripe" label="Billing" />
      </div>
      <div className={CARD}>
        <div className="flex items-start gap-2.5 px-3 py-2.5">
          <Icon.Warning className="mt-0.5 size-3.5 shrink-0 text-warn" />
          <span className="text-ink">Step 3 hands over from API to Billing, but no connection joins them.</span>
        </div>
        <div className="flex items-center gap-2 border-t border-line bg-surface-2 px-3 py-2">
          <span className="text-ink-3">API to Billing</span>
          <Chip tone="accent" className="ml-auto shrink-0">
            <Icon.Plus className="size-3" />
            Add connection
          </Chip>
        </div>
      </div>
    </div>
  );
}

/** The fields of the two entities, with what marks each: a key, or the entity it refers to. */
const ENTITIES: { name: string; fields: [name: string, type: string, mark?: string][] }[] = [
  {
    name: "User",
    fields: [
      ["id", "uuid", "Key"],
      ["email", "text"],
    ],
  },
  {
    name: "Order",
    fields: [
      ["id", "uuid", "Key"],
      ["user_id", "uuid", "User"],
      ["total", "int"],
    ],
  },
];

/** A store's data model: two entities, and the reference from one to the other. */
export function DataModel() {
  return (
    <div className="grid items-start gap-3 sm:grid-cols-[5fr_7fr]">
      {ENTITIES.map((entity) => (
        <div key={entity.name} className={CARD}>
          <div className="flex h-9 items-center gap-2 border-b border-line bg-surface-2 px-3">
            <Icon.Entities className="size-3.5 text-ink-2" />
            <span className="font-semibold text-ink">{entity.name}</span>
          </div>
          {entity.fields.map(([name, type, mark]) => (
            <div key={name} className="flex items-center gap-2 border-b border-line px-3 py-1.5 last:border-b-0">
              <span className="text-ink">{name}</span>
              <span className="text-ink-3">{type}</span>
              {mark === "Key" ? (
                <Chip className="ml-auto shrink-0">Key</Chip>
              ) : (
                mark && (
                  <span className="ml-auto flex shrink-0 items-center gap-1 font-medium text-viz-1">
                    <Icon.ArrowRight className="size-3" />
                    {mark}
                  </span>
                )
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
