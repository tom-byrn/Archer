import Link from "next/link";
import type { CSSProperties } from "react";
import { HEADLINE, LEDE } from "@/lib/landingCopy";
import { Chip, Icon, buttonCls } from "../ui";
import { CopyPromptButton } from "./AgentPrompt";
import { Margins } from "./Margins";
import { SandboxLoader } from "./SandboxLoader";

/** A step of the `landing-rise` load sequence: each piece rises in after the one before. */
const rise = (i: number) => ({ "--i": i }) as CSSProperties;

/** The page's primary call to action (the hero and the closing one). */
export const getStarted = (
  <Link href="/sign-up" className={buttonCls("primary", "lg")}>
    Get started
    <Icon.ArrowRight className="size-3.5" />
  </Link>
);

/**
 * The first screen: the headline and its calls to action on the left, the
 * lede and the agent prompt's copy button on the right, and the live sandbox
 * under both as the product shot. From `lg` up the two sides share rows, so
 * the headline and lede end on one line and the copy button sits level with
 * the other buttons. The headline's first line ("Software architecture")
 * needs the left column's whole width at `text-display`, so it steps down
 * where the column is narrow.
 */
export function Hero() {
  return (
    <section className="landing-joints border-b border-line px-5 pb-12 pt-14 sm:px-10 sm:pb-16 sm:pt-20">
      <Margins band="hero" />
      <div className="grid lg:grid-cols-[minmax(0,1fr)_320px] lg:items-end lg:gap-x-12">
        <div className="landing-rise" style={rise(0)}>
          <Link
            href="#code"
            className="inline-flex items-center gap-2 rounded-md border border-line bg-surface py-1 pl-1 pr-2.5 text-sm text-ink-2 shadow-sm transition-colors duration-100 hover:border-line-2 hover:text-ink"
          >
            <Chip tone="accent">New</Chip>
            Architecture in every pull request
            <Icon.ArrowRight className="size-3" />
          </Link>
          <h1 className="landing-headline pt-6 text-display-sm text-ink sm:text-display lg:text-display-md xl:text-display">{HEADLINE}</h1>
        </div>
        <p className="landing-rise max-w-[46ch] pt-5 text-lede text-ink-2 lg:pt-0" style={rise(1)}>
          {LEDE}
        </p>
        <div className="landing-rise flex flex-wrap gap-3 pt-8" style={rise(2)}>
          {getStarted}
          <Link href="/language" className={buttonCls("secondary", "lg")}>
            View docs
          </Link>
        </div>
        <div className="landing-rise flex flex-wrap items-center gap-x-4 gap-y-2.5 pt-6 lg:pt-8" style={rise(3)}>
          <p className="text-lg text-ink-2">Or let your agent set it up.</p>
          <CopyPromptButton />
        </div>
        <p className="landing-rise pt-3 text-sm text-ink-3 lg:col-start-2" style={rise(3)}>
          Sign in with GitHub. No API keys.
        </p>
      </div>

      <figure id="sandbox" className="scroll-mt-6 pt-12 sm:pt-14">
        <SandboxLoader />
        <figcaption className="pt-4 text-center text-base text-ink-3">
          This is the real editor. Drag a component, play the sequence, and watch the file change.
        </figcaption>
      </figure>
    </section>
  );
}
