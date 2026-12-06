import type { ReactNode } from "react";
import { SITE_URL } from "@/lib/site";
import { ArchSource, Command, History } from "./illustrations";
import { Card, Section, SectionHeader } from "./Section";

/** Lines of the sandbox's document (lib/landingSample.ts), as the formatter writes them. */
const MAPPED = `arch "Acme" v0.2

component web "Web app" @vercel.nextjs

component billing "Billing" @stripe

plane backend "Backend" {
  component api "API" @vercel.functions
}

api -> billing @http : "checkout"
web -> api @http`;

const STEPS: { title: string; body: string; visual: ReactNode }[] = [
  {
    title: "Connect your agent",
    body: "Paste the prompt into Claude Code, Cursor or Codex. It adds the hosted MCP server and you sign in with GitHub in the browser.",
    // The prompt's Claude Code step (AgentPrompt.tsx).
    visual: <Command comment="Claude Code" command={`claude mcp add --transport http archer ${SITE_URL}/mcp`} />,
  },
  {
    title: "It maps your codebase",
    body: "Your agent reads the repository and writes the architecture as a document: the components, what runs inside them and how they connect.",
    visual: <ArchSource source={MAPPED} file="architecture.arch" />,
  },
  {
    title: "Review it on your canvas",
    body: "Every save is validated and shows up on your canvas straight away. Agent edits are badged until you review them, and every revision is kept.",
    visual: <History by="Claude Code" />,
  },
];

export function HowItWorks() {
  return (
    <Section id="how">
      <SectionHeader eyebrow="How it works" title="Your agent maps the code. You review the diagram.">
        Archer works with the coding agent you already use, and the diagram starts from the code you
        have.
      </SectionHeader>
      <div className="grid gap-x-6 gap-y-12 pt-12 sm:pt-16 lg:grid-cols-3">
        {STEPS.map((step, i) => (
          <Card key={step.title} visual={step.visual} title={step.title} step={String(i + 1).padStart(2, "0")}>
            {step.body}
          </Card>
        ))}
      </div>
    </Section>
  );
}
