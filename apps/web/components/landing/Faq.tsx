import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "../ui";
import { Section, SectionHeader } from "./Section";

const FAQ: { q: string; a: ReactNode }[] = [
  {
    q: "Do I need an account to try it?",
    a: (
      <>
        No. You can go to the example{" "}
        <Link
          href="/language/examples"
          className="underline underline-offset-2 hover:text-ink"
        >
          sandboxes
        </Link>{" "}
        to try it out. But you will need to create an account to connect your
        agent.
      </>
    ),
  },
  {
    q: "Which agents work with it?",
    a: "Any MCP client, through the hosted server: Claude Code, Cursor, Codex and more. Agents without MCP can read the language reference and write the file themselves.",
  },
  {
    q: "What does my agent actually get?",
    a: "The whole document, layout block included, plus a short reading guide: every component, what it does, where it lives in the code, how it connects and where it sits on your canvas.",
  },
  {
    q: "Can I start from an existing codebase?",
    a: "Yes. Give your coding agent the prompt at the top of this page: it connects the MCP server, then offers to map the repo into an Archer project.",
  },
  {
    q: "What if my agent gets it wrong?",
    a: "Agent writes go through the same validation as the canvas, so a broken document is rejected, not saved. Agent edits are badged until you review them, and every revision is kept.",
  },
  {
    q: "Can I use my own components?",
    a: "Yes. Add a custom type with its own name, glyph and color. It appears in the palette and validates in every project in the workspace.",
  },
];

/**
 * The questions as a numbered accordion on native `<details>`, so it works
 * without JavaScript; the first starts open.
 */
export function Faq() {
  return (
    <Section id="faq">
      <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,620px)] lg:gap-16">
        <div className="lg:sticky lg:top-10 lg:self-start">
          <SectionHeader
            title="Frequently asked questions"
            layout="stacked"
            link={{ label: "More in the docs", href: "/language" }}
          />
        </div>
        <div className="border-b border-line">
          {FAQ.map(({ q, a }, i) => (
            <details key={q} open={i === 0} className="group border-t border-line">
              <summary className="flex cursor-pointer list-none items-baseline gap-5 py-5 [&::-webkit-details-marker]:hidden">
                <span className="w-5 shrink-0 text-base tabular-nums text-ink-3">{String(i + 1).padStart(2, "0")}</span>
                <span className="flex-1 text-xl text-ink">{q}</span>
                <Icon.Plus className="size-4 shrink-0 self-center text-ink-3 transition-transform duration-200 group-open:rotate-45" />
              </summary>
              <p className="max-w-[60ch] pb-6 pl-10 pr-9 text-lg text-ink-2">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </Section>
  );
}
