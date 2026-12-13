"use client";

import { useState } from "react";
import { CopyPromptButton } from "./AgentPrompt";
import { Connect, History, Mapped } from "./illustrations";
import { Section, SectionHeader } from "./Section";
import { Icon } from "../ui";

const steps = [
  {
    title: "Connect your agent",
    body: "Paste the setup prompt into your coding agent. It connects to Archer over MCP and opens GitHub sign-in in your browser.",
    caption: "Claude Code connects to Archer",
    visual: <Connect />,
  },
  {
    title: "Map your repository",
    body: "Ask your agent to trace a checkout. It reads the repository and records which services handle the request in a shared .arch file.",
    caption: "Acme Store · Checkout",
    visual: <Mapped />,
  },
  {
    title: "Review the changes",
    body: "Inspect each revision on the canvas. Open a changed component to check its description, source files and connections.",
    caption: "Revision history · Latest changes",
    visual: <History by="Claude Code" />,
  },
];

export function HowItWorks() {
  const [active, setActive] = useState(0);
  const step = steps[active]!;
  return (
    <Section id="how">
      <SectionHeader eyebrow="How it works" title="From repository to diagram.">
        Start with the code you already have. Your agent maps the system and you review each change on the canvas.
      </SectionHeader>
      <div className="mt-10 grid items-center gap-8 lg:grid-cols-[2fr_3fr] lg:gap-16">
        <div>
          <div className="mb-6 border-t border-line">
            {steps.map(({ title, body }, i) => (
              <button key={title} type="button" onClick={() => setActive(i)} aria-pressed={i === active}
                className="group flex w-full items-start gap-4 border-b border-line py-5 text-left">
                <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-line font-medium text-ink-3 group-aria-pressed:bg-ink group-aria-pressed:text-bg">
                  {i + 1}
                </span>
                <span className="flex-1">
                  <span className="text-[17px] leading-7 font-semibold text-ink-2 group-hover:text-ink group-aria-pressed:text-ink">{title}</span>
                  {i === active && <span className="mt-2 block text-lg text-ink-2">{body}</span>}
                </span>
                <Icon.ChevronRight className="mt-1.5 size-4 text-ink-3 group-aria-pressed:rotate-90" />
              </button>
            ))}
          </div>
          <CopyPromptButton />
        </div>
        <div className="landing-panel overflow-hidden rounded-2xl border border-line">
          <div className="flex items-center gap-2 border-b border-line bg-surface px-5 py-3 text-ink-2" aria-live="polite">
            <Icon.Diagram /> {step.caption}
          </div>
          <div key={active} className="landing-view grid min-h-[324px] place-items-center px-5 py-8 sm:min-h-[380px]" aria-hidden>
            <div className="w-full max-w-[390px]">{step.visual}</div>
          </div>
        </div>
      </div>
    </Section>
  );
}
