import type { ReactNode } from "react";
import { CATALOG } from "@archer/catalog";
import { cx } from "../ui";
import {
  CodeCheck,
  DataModel,
  FlowKinds,
  Handoff,
  Nesting,
  Payload,
  Share,
  Skill,
  Team,
} from "./illustrations";
import { CatalogPreview } from "./CatalogPreview";
import { ChangePreview, TracePreview } from "./ChangePreview";
import { FlowPreview } from "./FlowPreview";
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
  preview: ReactNode;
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
    title: "Explore your stack.",
    lede: `Search ${TYPE_COUNT}+ component types, from agents and databases to cloud services. Add a custom type to share it with your team.`,
    preview: <CatalogPreview />,
    columns: 3,
    cards: [
      {
        title: "Planes and nesting",
        body: "Group services inside a network or environment. Double-click a component to open its internal diagram.",
        visual: <Nesting />,
        span: 1,
      },
      {
        title: "Data inside components",
        body: "Attach a schema, an API contract or notes to any component. JSON, YAML and tables are validated as you type, and your agent gets all of it.",
        visual: <Payload />,
        span: 2,
      },
    ],
  },
  {
    id: "flows",
    eyebrow: "Flows",
    title: "See what happens, step by step.",
    lede: "A flow walks one scenario through your system. Every step carries the icon and color of the component that does it, so you can read who does what at a glance. Press play to follow it.",
    preview: <FlowPreview />,
    columns: 3,
    cards: [
      {
        title: "One view for behavior",
        body: "Steps, decisions, states and outcomes share one flow. It says what a sequence diagram, a flowchart and a state machine would each say, without the notation.",
        visual: <FlowKinds />,
        span: 1,
      },
      {
        title: "Tied to the architecture",
        body: "Each step names the component that does it. When a flow hands work to a component nothing connects it to, Archer warns you and offers the missing connection.",
        visual: <Handoff />,
        span: 1,
      },
      {
        title: "Data models beside it",
        body: "Draw a store's tables, fields and references as another view of the same document, next to the components that use them.",
        visual: <DataModel />,
        span: 1,
      },
    ],
  },
  {
    id: "code",
    eyebrow: "Code",
    title: "Keep diagrams in sync with code.",
    lede: "Link a GitHub repository and branch. When a pull request changes the .arch file, Archer adds a comment showing which components and connections changed.",
    preview: <ChangePreview />,
    columns: 3,
    cards: [
      {
        title: "Checked against your code",
        body: "The CLI's code check reads your JavaScript and TypeScript imports. It warns when code depends on something the diagram doesn't connect, or when a source path is gone, and it can fail CI.",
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
    title: "Trace a change and share it.",
    lede: "Follow a dependency in either direction. Share a link that opens the same trace so your team can review the impact of a change.",
    preview: <TracePreview />,
    columns: 2,
    cards: [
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
      {section.preview}
      <div className={cx("grid gap-x-6 gap-y-12 pt-8", GRID[section.columns])}>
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

/** What Archer does, in four themed sections. */
export function Features() {
  return SECTIONS.map((section) => <FeatureSectionView key={section.id} section={section} />);
}
