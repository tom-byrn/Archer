import type { ReactNode } from "react";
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
    body: "A broken document is rejected, not saved. Agent edits are badged until you review them.",
    link: { label: "Examples", href: "/language/examples" },
  },
];

/** What agents get, on the inverse panel (`landing-inverse`): ink with page-color text, a raised surface in dark mode. */
export function Agents() {
  return (
    <Section id="agents">
      <div className="landing-inverse rounded-xl px-6 py-12 sm:px-10 sm:py-14 lg:px-14 lg:py-16">
        <SectionHeader title="Built for agents." layout="stacked" inverse>
          Your agent works on the same document you see, through tools made for it.
        </SectionHeader>
        <div className="grid gap-x-10 gap-y-10 pt-12 sm:grid-cols-2 sm:pt-14 lg:grid-cols-4 lg:gap-x-8">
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
