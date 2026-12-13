"use client";

import { useState } from "react";
import { GitHubMark, Icon, cx } from "../ui";
import { TypeTile } from "./illustrations";
import { TextLink } from "./Section";

const stages = [
  { title: "Before", commit: "b83e011", detail: "The API reads each product from Postgres, even when the previous request asked for the same item." },
  { title: "After", commit: "4f1c2a9", detail: "The API checks Redis first. A cache miss still goes to Postgres, so the existing database connection stays in place." },
];

function Service({ title, tag, change }: { title: string; tag: string; change?: string }) {
  return (
    <div className={cx("preview-service relative flex h-18 min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border bg-surface text-sm font-medium sm:h-24 sm:text-lg",
      change ? "border-current" : "border-line-2")} style={{ color: change }} data-type={tag}>
      <TypeTile tag={tag} />
      <span className="text-ink">{title}</span>
    </div>
  );
}

export function ChangePreview() {
  const [index, setIndex] = useState(1);
  const stage = stages[index]!;
  return (
    <div className="mt-10 overflow-clip rounded-2xl border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4 sm:px-6">
        <div className="flex items-center gap-2 text-base font-medium sm:text-lg">
          <GitHubMark className="size-5" /> Cache product lookups <span className="text-ink-3">#42</span>
        </div>
        <div role="group" aria-label="Compare versions" className="flex rounded-lg border border-line bg-bg p-1">
          {stages.map(({ title }, i) => <button key={title} type="button" aria-pressed={i === index}
            className="rounded-md px-4 py-1.5 font-medium text-ink-3 hover:text-ink aria-pressed:bg-surface-3 aria-pressed:text-ink"
            onClick={() => setIndex(i)}>{title}</button>)}
        </div>
      </div>
      <div className="grid lg:grid-cols-[1fr_344px]">
        <div className="diff-scene landing-panel grid min-h-[270px] place-items-center px-3 py-10 sm:px-10 lg:min-h-[368px]" aria-hidden>
          <div className="relative grid w-full max-w-[566px] grid-cols-[25%_25%_25%] items-center justify-between">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" fill="none" stroke="var(--edge)"
              className="absolute h-full w-full" strokeWidth=".45">
              <path d={index ? "M25 50H37.5M62.5 50H66Q69 50 69 44V25Q69 19 72 19H85" : "M25 50H37.5M62.5 50H75"} />
              {index === 1 && <path className="landing-traffic" d="M62.5 50H66Q69 50 69 56V75Q69 81 72 81H85" stroke="var(--viz-1)" />}
            </svg>
            <Service title="Web app" tag="vercel.nextjs" />
            <Service title="API" tag="vercel.functions" change={index ? "var(--warn)" : undefined} />
            <div className="grid gap-12 sm:gap-16">
              <div className={cx("motion-safe:transition-transform motion-safe:duration-300", !index && "translate-y-15 sm:translate-y-20")}>
                <Service title="Postgres" tag="supabase.postgres" />
              </div>
              {index ? <div className="cache-node relative">
                <Service title="Redis" tag="redis" change="var(--viz-1)" />
                <span className="absolute -top-2 -right-2 grid size-5 place-items-center rounded-full bg-viz-1 text-white"><Icon.Plus className="size-3" /></span>
              </div>
                : <div className="h-18 sm:h-24" />}
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-5 border-t border-line p-6 lg:border-t-0 lg:border-l lg:p-8" aria-live="polite">
          <div className="flex items-center gap-2 text-ink-3"><Icon.Branch /> acme/store <Icon.Commit className="ml-auto" /> {stage.commit}</div>
          <div>
            <h3 className="text-xl font-semibold tracking-tight">{index ? "One new dependency" : "Direct database reads"}</h3>
            <p className="mt-2 text-lg text-ink-2">{stage.detail}</p>
          </div>
          <div className="divide-y divide-line border-y border-line">
            {index === 1 && <div className="flex items-center gap-2 py-3"><Icon.Plus className="text-viz-1" /> Redis cache <span className="ml-auto text-ink-3">Added</span></div>}
            <div className="flex items-center gap-2 py-3"><Icon.File className={index ? "text-warn" : "text-ink-3"} /> services/catalog <span className="ml-auto text-ink-3">{index ? "Changed" : "Unchanged"}</span></div>
          </div>
          <span className="mt-auto text-sm text-ink-3">Example pull request</span>
        </div>
      </div>
    </div>
  );
}

const directions = [
  { id: "up", label: "Upstream", title: "What calls the API?", body: "The web app starts checkout. If the API changes how it accepts orders, the web app may need to change too." },
  { id: "down", label: "Downstream", title: "What does the API call?", body: "The API sends payment requests to Billing and saves successful orders in Postgres. The web app handles sign-in separately." },
  { id: "both", label: "Both", title: "What could a change affect?", body: "The web app, Billing and Postgres all connect to the API. Auth connects directly to the web app and stays outside this trace." },
] as const;

/** The API's neighbours in the five-component Acme Store example. */
export function TracePreview() {
  const [mode, setMode] = useState<(typeof directions)[number]>(directions[1]);
  const up = mode.id !== "down";
  const down = mode.id !== "up";
  return (
    <div className="mt-10 grid items-center gap-8 lg:grid-cols-[1.65fr_1fr] lg:gap-14">
      <div className="overflow-clip rounded-2xl border border-line bg-surface">
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
          <span className="hidden items-center gap-2 text-ink-2 sm:flex"><Icon.Trace /> Trace API</span>
          <div role="group" aria-label="Trace direction" className="flex gap-1">
            {directions.map(d => <button key={d.id} type="button" aria-pressed={mode === d}
              onClick={() => setMode(d)}
              className="rounded-lg px-2.5 py-2 text-sm font-medium text-ink-2 hover:bg-surface-2 aria-pressed:bg-surface-3 aria-pressed:text-ink sm:text-base">{d.label}</button>)}
          </div>
        </div>
        <div className="trace-scene landing-panel p-4 py-10 sm:p-10" aria-hidden>
          <div className="relative grid grid-cols-[26%_26%_26%] items-center justify-between gap-y-12 sm:gap-y-16">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" stroke="var(--edge)" strokeWidth=".45" fill="none" className="absolute h-full w-full">
              <path d="M13 20V80" opacity=".3" />
              <path d="M25 19C36 19 29 50 38 50" className={up ? "landing-traffic" : "opacity-30"} />
              <path d="M62 50C72 50 65 19 75 19M62 50C72 50 65 81 75 81" className={down ? "landing-traffic" : "opacity-30"} />
            </svg>
            <div className={cx(!up && "opacity-30")}><Service title="Web app" tag="vercel.nextjs" /></div>
            <div className="trace-origin relative row-span-2">
              <Service title="API" tag="vercel.functions" change="var(--viz-1)" />
            </div>
            <div className={cx(!down && "opacity-30")}><Service title="Postgres" tag="supabase.postgres" /></div>
            <div className="opacity-30"><Service title="Auth" tag="clerk" /></div>
            <div className={cx(!down && "opacity-30")}><Service title="Billing" tag="stripe" /></div>
          </div>
        </div>
      </div>
      <div aria-live="polite">
        <p className="eyebrow text-ink-3">Acme Store · {mode.label}</p>
        <h3 className="mt-3 text-2xl font-semibold tracking-tight">{mode.title}</h3>
        <p className="mt-3 mb-5 text-lg text-ink-2">{mode.body}</p>
        <TextLink label="Open this trace in Archer" href={`/sandbox/acme#c=api&trace=${mode.id}`} />
      </div>
    </div>
  );
}
