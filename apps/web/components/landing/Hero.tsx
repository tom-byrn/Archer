import Link from "next/link";
import { HEADLINE, LEDE } from "@/lib/landingCopy";
import { Icon, buttonCls } from "../ui";
import { CopyPromptButton } from "./AgentPrompt";
import { SandboxLoader } from "./SandboxLoader";

export const getStarted = (
  <Link href="/sign-up" className={buttonCls("primary", "lg")}>
    Get started
    <Icon.ArrowRight className="size-4" />
  </Link>
);

/** Echo the canvas's routed connections in the margins of the hero. */
function Traces() {
  return (
    <svg aria-hidden="true" className="landing-traces" viewBox="0 0 1440 480" fill="none">
      <defs>
        <g id="circuit">
          <path d="M0 58H132Q148 58 148 74V166Q148 182 164 182H238Q254 182 254 198V270Q254 286 270 286H336" />
          <path d="M0 286H102Q118 286 118 302V360Q118 376 134 376H310" />
          <path d="M26 182H148M254 262V328Q254 344 238 344H208Q192 344 192 360V480" />
          <g fill="var(--bg)">
            <circle cx="148" cy="182" r="5" />
            <circle cx="254" cy="262" r="5" />
            <circle cx="192" cy="376" r="5" />
          </g>
          <g fill="currentColor" stroke="none">
            <circle cx="336" cy="286" r="3" />
            <circle cx="310" cy="376" r="3" />
          </g>
        </g>
      </defs>
      <use href="#circuit" stroke="currentColor" />
      <use href="#circuit" transform="translate(1440 -26) scale(-1 1)" stroke="currentColor" />
    </svg>
  );
}

export function Hero() {
  return (
    <section className="landing-hero relative isolate px-3 pt-12 sm:px-10 sm:pt-12">
      <Traces />
      <div className="landing-rise flex flex-col items-center px-2 text-center">
        <Link href="#code" className="landing-announcement">
          <Icon.Branch className="size-3.5" />
          Architecture in every pull request
          <Icon.ChevronRight className="size-3" />
        </Link>
        <h1 className="landing-headline mt-6">{HEADLINE}</h1>
        <p className="mt-5 max-w-[52ch] text-[16px] leading-relaxed text-balance text-ink-2 sm:text-[18px]">
          {LEDE}
        </p>
        <div className="landing-actions mt-7 flex flex-wrap justify-center gap-2.5">
          {getStarted}
          <CopyPromptButton />
        </div>
      </div>
      <figure id="sandbox" className="mt-12 scroll-mt-6">
        <SandboxLoader />
        <figcaption className="px-3 pt-4 text-center text-base text-ink-3">
          Select a component to inspect it, or switch views to play the checkout flow and open the data model.
        </figcaption>
      </figure>
    </section>
  );
}
