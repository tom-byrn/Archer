"use client";

import { useEffect, useRef, useState } from "react";
import { CopyPromptButton } from "./AgentPrompt";
import { Section, SectionHeader } from "./Section";
import { SystemMap } from "./SystemMap";
import { Icon } from "../ui";

const steps = [
  {
    title: "Connect your agent",
    body: "Paste the setup prompt into your coding agent. It connects to Archer over MCP and opens GitHub sign-in in your browser.",
    caption: "Agent connected",
    icon: Icon.Plug,
  },
  {
    title: "Map your repository",
    body: "Ask your agent to trace a checkout. It reads the repository and records how the web app, API and database connect.",
    caption: "Checkout mapped",
    icon: Icon.Diagram,
  },
  {
    title: "Review the changes",
    body: "Select a changed service on the canvas to review its description, source files and connections.",
    caption: "API source changed",
    icon: Icon.Pencil,
  },
];

export function HowItWorks() {
  const [active, setActive] = useState(0);
  const stepsRef = useRef<HTMLDivElement>(null);
  const [manual, setManual] = useState(false);

  // Follow the step nearest the middle of the screen until a visitor chooses one.
  // On phones the illustration sits below the controls, so only change it on tap.
  useEffect(() => {
    const list = stepsRef.current;
    if (!list || manual) return;
    const media = matchMedia("(min-width: 1024px) and (prefers-reduced-motion: no-preference)");
    const update = () => {
      if (!media.matches) return;
      const { top, height } = list.getBoundingClientRect();
      const position = (window.innerHeight / 2 - top) / height;
      setActive(Math.min(steps.length - 1, Math.max(0, Math.floor(position * steps.length))));
    };
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        update();
        window.addEventListener("scroll", update, { passive: true });
      } else {
        window.removeEventListener("scroll", update);
      }
    });
    observer.observe(list);
    media.addEventListener("change", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", update);
      media.removeEventListener("change", update);
    };
  }, [manual]);

  const step = steps[active]!;
  return (
    <Section id="how">
      <SectionHeader eyebrow="How it works" title="From repository to diagram.">
        Start with the code you already have. Your agent maps the system and you review each change on the canvas.
      </SectionHeader>
      <div className="mt-10 grid items-center gap-8 lg:grid-cols-[2fr_3fr] lg:gap-12">
        <div>
          <div ref={stepsRef} className="mb-6 border-l border-line-2">
            {steps.map(({ title, body }, i) => (
              <button key={title} type="button" onClick={() => { setManual(true); setActive(i); }} aria-pressed={i === active}
                className="group -ml-px flex w-full items-start gap-4 border-l-2 border-transparent py-4 pl-5 text-left aria-pressed:border-viz-1 lg:py-5">
                <span className="grid size-7 shrink-0 place-items-center rounded-lg border border-line font-medium text-ink-3 group-aria-pressed:bg-ink group-aria-pressed:text-bg">
                  {i + 1}
                </span>
                <span className="flex-1">
                  <span className="text-[17px] leading-7 font-semibold text-ink-2 group-hover:text-ink group-aria-pressed:text-ink">{title}</span>
                  <span className="mt-1.5 block text-lg text-ink-2 max-lg:group-aria-[pressed=false]:hidden">{body}</span>
                </span>
              </button>
            ))}
          </div>
          <CopyPromptButton />
        </div>
        <div className="system-scene relative">
          <SystemMap step={active} />
          <div className="flex justify-center">
            <div key={active} className="landing-view inline-flex items-center gap-2 rounded-full border border-line-2 bg-surface px-4 py-2 text-base font-medium text-ink-2">
              <step.icon className="size-4" /> {step.caption}
            </div>
          </div>
        </div>
      </div>
    </Section>
  );
}
