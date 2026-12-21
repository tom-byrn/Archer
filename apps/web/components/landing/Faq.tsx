"use client";

import Link from "next/link";
import { Fragment, type ReactNode, useState } from "react";
import { Icon, cx } from "../ui";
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
    q: "Is it only for architecture diagrams?",
    a: "No. The same document also holds flows, which walk one scenario step by step and say which component does each step, and data models for your stores. A flow covers what you would otherwise draw as a sequence diagram, a flowchart or a state machine, and your agent reads and writes all of it.",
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
 * The questions as an accordion with exactly one answer open, so the list
 * never changes height: choosing a question closes the one that was open, and
 * the open one doesn't close on its own.
 *
 * Every answer opens to the height of the tallest one at the current width.
 * Each panel gets that height from the other answers, laid invisibly in the
 * same grid cell as its own, so no script measures anything and the size is
 * right from the first paint. Two panels trading places (`0fr` and `1fr`
 * rows) always add up to one panel.
 */
export function Faq() {
  const [open, setOpen] = useState(0);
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
          {FAQ.map(({ q }, i) => {
            const isOpen = i === open;
            return (
              <Fragment key={q}>
                <h3 className="border-t border-line">
                  <button
                    type="button"
                    id={`faq-question-${i}`}
                    aria-expanded={isOpen}
                    aria-disabled={isOpen}
                    aria-controls={`faq-answer-${i}`}
                    onClick={() => setOpen(i)}
                    className={cx(
                      "flex w-full items-baseline gap-5 rounded-sm py-5 text-left",
                      isOpen ? "cursor-default" : "cursor-pointer",
                    )}
                  >
                    <span className="flex-1 text-xl text-ink">{q}</span>
                    <Icon.Plus
                      className={cx(
                        "size-4 shrink-0 self-center text-ink-3 motion-safe:transition-[rotate,opacity] motion-safe:duration-200",
                        isOpen && "rotate-45 opacity-0",
                      )}
                    />
                  </button>
                </h3>
                {/* `visibility` keeps a closed answer from the keyboard and
                    screen readers; it turns once the panel has shut. */}
                <div
                  id={`faq-answer-${i}`}
                  role="region"
                  aria-labelledby={`faq-question-${i}`}
                  className={cx(
                    "grid motion-safe:transition-[grid-template-rows,visibility] motion-safe:duration-300",
                    isOpen ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr]",
                  )}
                >
                  <div className="grid overflow-hidden">
                    {FAQ.map(({ q: of, a }, j) => (
                      <p
                        key={of}
                        aria-hidden={j !== i || undefined}
                        className={cx(
                          "col-start-1 row-start-1 max-w-[60ch] pb-6 pr-9 text-lg text-ink-2",
                          j !== i && "invisible",
                        )}
                      >
                        {a}
                      </p>
                    ))}
                  </div>
                </div>
              </Fragment>
            );
          })}
        </div>
      </div>
    </Section>
  );
}
