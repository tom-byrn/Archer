import type { ReactNode } from "react";
import { CATALOG } from "@archer/catalog";
import { cx } from "../ui";
import {
  CodeCheck,
  History,
  Nesting,
  Palette,
  Payload,
  Reach,
  Repo,
  Share,
  Skill,
  Team,
  Walkthrough,
} from "./illustrations";
import { Card, Section, SectionHeader } from "./Section";

// Rounded down, so the claim stays true as the catalog grows ("80+").
const TYPE_COUNT = Math.floor(CATALOG.length / 10) * 10;

interface Feature {
  title: string;
  body: ReactNode;
  visual: ReactNode;
  /** Columns the card takes from `lg` up. */
  span: 1 | 2 | 3;
}

interface FeatureSection {
  id: string;
  eyebrow: string;
  title: string;
  lede: string;
  columns: 2 | 3;
  cards: Feature[];
}

// Static class names, so Tailwind sees them. Every section stacks its cards below `lg`.
const GRID: Record<FeatureSection["columns"], string> = { 2: "lg:grid-cols-2", 3: "lg:grid-cols-3" };
const SPAN: Record<Feature["span"], string> = { 1: "", 2: "lg:col-span-2", 3: "lg:col-span-3" };

const SECTIONS: FeatureSection[] = [
  {
    id: "product",
    eyebrow: "Canvas",
    title: "Every part of your stack, on one canvas.",
    lede: "Drag components onto a canvas, group them on planes and open any component to see its parts. Everything you draw is also a text file your agent reads and writes.",
    columns: 3,
    cards: [
      {
        title: `${TYPE_COUNT}+ component types`,
        body: (
          <>
            Agents, LLMs, RAG and MCP servers, AWS, GCP, Azure, Vercel, databases, queues and SaaS, each
            with its own glyph. Missing one? Add a custom type and it shows up in everyone&apos;s palette.
          </>
        ),
        visual: <Palette />,
        span: 2,
      },
      {
        title: "Planes and nesting",
        body: "Lay components out on planes, like a frontend and a backend or a VPC. Any component can hold its own parts: double-click to open it, and breadcrumbs lead back out.",
        visual: <Nesting />,
        span: 1,
      },
      {
        title: "Data inside components",
        body: "Attach a schema, an API contract or notes to any component. JSON, YAML and tables are validated as you type, and your agent gets all of it.",
        visual: <Payload />,
        span: 3,
      },
    ],
  },
  {
    id: "code",
    eyebrow: "Code",
    title: "A diagram that stays true to the code.",
    lede: "Link the repository and the diagram follows it. Pull requests show what changed in the architecture, and one command tells you when the code and the diagram disagree.",
    columns: 3,
    cards: [
      {
        title: "Linked to your repo",
        body: "Link a GitHub repo and branch. src paths open the code, and commits sit next to architecture revisions.",
        visual: <Repo />,
        span: 1,
      },
      {
        title: "Architecture in every pull request",
        body: "When a pull request changes the diagram's file, Archer comments with the diagram, the changes marked, and a link to each component. Later pushes update the same comment.",
        visual: <Walkthrough />,
        span: 2,
      },
      {
        title: "Checked against your code",
        body: (
          <>
            <span className="mono">archer check --code</span> reads your JavaScript and TypeScript imports.
            It warns when code depends on something the diagram doesn&apos;t connect, or when a src path is
            gone. Add <span className="mono">--strict</span> to fail CI.
          </>
        ),
        visual: <CodeCheck />,
        span: 2,
      },
      {
        title: "A skill for your agent",
        body: "One command teaches Claude Code, Cursor, Codex and other agents to keep the .arch file true to the code as they change it.",
        visual: <Skill />,
        span: 1,
      },
    ],
  },
  {
    id: "share",
    eyebrow: "Understand and share",
    title: "Answer questions, then send the link.",
    lede: "Trace what a change would touch, read what changed between revisions, and share a link that always shows the current diagram.",
    columns: 2,
    cards: [
      {
        title: "Trace what depends on what",
        body: "Pick a component and light everything it depends on, everything that depends on it, or both. Copy the link and anyone opens the same trace.",
        visual: <Reach />,
        span: 1,
      },
      {
        title: "History with real diffs",
        body: "Every revision is kept, human or agent. Diffs list what was added, removed or changed. Moving boxes around never counts.",
        visual: <History />,
        span: 1,
      },
      {
        title: "Share a live link",
        body: "A read-only link for anyone, and an SVG that stays current, for READMEs and docs.",
        visual: <Share />,
        span: 1,
      },
      {
        title: "Teams and roles",
        body: "Personal and team workspaces with owners, editors and viewers. Invite people by email.",
        visual: <Team />,
        span: 1,
      },
    ],
  },
];

function FeatureSectionView({ section }: { section: FeatureSection }) {
  return (
    <Section id={section.id}>
      <SectionHeader eyebrow={section.eyebrow} title={section.title}>
        {section.lede}
      </SectionHeader>
      <div className={cx("grid gap-x-6 gap-y-12 pt-12 sm:pt-16", GRID[section.columns])}>
        {section.cards.map((card) => (
          <Card
            key={card.title}
            visual={card.visual}
            title={card.title}
            wide={card.span > 1}
            className={SPAN[card.span]}
          >
            {card.body}
          </Card>
        ))}
      </div>
    </Section>
  );
}

/** What Archer does, in three themed sections. */
export function Features() {
  return SECTIONS.map((section) => <FeatureSectionView key={section.id} section={section} />);
}
