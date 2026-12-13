import type { ReactNode } from "react";
import { ArcherMark } from "../ArcherLogo";
import { ClientMark } from "./ClientLogos";
import { MCP_TOOL_COUNT } from "@/lib/landingCopy";
import { Icon } from "../ui";
import { Section, SectionHeader, TextLink } from "./Section";


const POINTS: { icon: ReactNode; title: string; body: string; link?: { label: string; href: string } }[] = [
  {
    icon: <Icon.Plug />,
    title: "Hosted MCP server",
    body: `${MCP_TOOL_COUNT} tools to read, write, render and review a project. Sign-in happens in the browser, with no API keys.`,
    link: { label: "MCP docs", href: "/docs/mcp" },
  },
  {
    icon: <Icon.Terminal />,
    title: "CLI",
    body: "Check, format, push and pull documents from your terminal and CI.",
    link: { label: "CLI docs", href: "/docs/cli" },
  },
  {
    icon: <Icon.Code />,
    title: "A language with a spec",
    body: "The document is plain text in the .arch language. The reference and worked examples are written for agents to read.",
    link: { label: "Language reference", href: "/language" },
  },
  {
    icon: <Icon.CheckCircle />,
    title: "Edits you can trust",
    body: "Archer checks each edit before saving it and flags agent changes for your review.",
    link: { label: "Examples", href: "/language/examples" },
  },
];

const clients = ["Claude Code", "Codex", "Cursor", "OpenCode"] as const;
const tools = [
  { icon: Icon.File, label: "Read a file" },
  { icon: Icon.Pencil, label: "Edit a service" },
  { icon: Icon.Diagram, label: "Render a view" },
  { icon: Icon.CheckCircle, label: "Review edits" },
];

// Four horizontal lanes fan into the mark and back out to the tool they call.
function AgentRoutes() {
  return (
    <div aria-hidden className="agent-routes">
      <svg viewBox="0 0 600 320" preserveAspectRatio="none" fill="none" className="absolute inset-y-0 h-full">
        {[40, 120, 200, 280].map((y, i) => {
          const join = 135 + (i === 1 || i === 2 ? 40 : 0);
          const port = 130 + i * 20;
          const d = `M0 ${y}H${join - 55}C${join} ${y} ${join} ${port} ${join + 55} ${port}H${545 - join}C${600 - join} ${port} ${600 - join} ${y} ${655 - join} ${y}H600`;
          return (
            <g key={y}>
              <path d={d} stroke="currentColor" opacity=".3" strokeWidth="1.5" />
              <path d={d} pathLength="100" className="agent-signal" style={{ animationDelay: `${-i * 1.3}s` }} />
            </g>
          );
        })}
      </svg>
      <div className="agent-hub"><ArcherMark size="60%" /></div>
      {clients.map((client, i) => {
        const tool = tools[i]!;
        return (
          <div className="relative flex items-center justify-between" key={client}>
            <span className="agent-port"><ClientMark name={client} />{client}</span>
            <span className="agent-port"><tool.icon />{tool.label}</span>
          </div>
        );
      })}
    </div>
  );
}

/** What agents get, on the inverse panel (`landing-inverse`): ink with page-color text, a raised surface in dark mode. */
export function Agents() {
  return (
    <Section id="agents">
      <div className="landing-inverse overflow-clip rounded-2xl px-5 py-12 sm:px-10 sm:py-14 lg:px-14 lg:py-16">
        <SectionHeader title="Built for agents." layout="stacked" inverse>
          Your agent works on the same document you see, through tools made for it.
        </SectionHeader>
        <AgentRoutes />
        <div className="relative grid gap-x-10 gap-y-10 border-t border-bg/15 pt-10 sm:grid-cols-2 lg:grid-cols-4 lg:gap-x-8">
          {POINTS.map((point) => (
            <div key={point.title} className="flex flex-col items-start">
              <span className="flex size-10 items-center justify-center rounded-md border border-bg/20 bg-bg/5 [&>svg]:size-[18px]">
                {point.icon}
              </span>
              <h3 className="pt-5 text-lg font-semibold">{point.title}</h3>
              <p className="pt-1.5 text-lg text-bg/70">{point.body}</p>
              {point.link && (
                <div className="mt-auto pt-4">
                  <TextLink href={point.link.href} label={point.link.label} inverse />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}
