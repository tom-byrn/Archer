import { CopyPromptButton } from "./AgentPrompt";
import { GlyphCarousel } from "./GlyphCarousel";
import { getStarted } from "./Hero";
import { Margins } from "./Margins";

/** The band of catalog glyphs, then the closing call to action. */
export function Closing() {
  return (
    <>
      <div className="landing-joints h-24 border-b border-line sm:h-28">
        <Margins band="glyphs" />
        <GlyphCarousel />
      </div>
      <section className="flex flex-col items-center px-5 py-20 text-center sm:px-10 sm:py-28">
        <h2 className="landing-headline max-w-[16ch] text-display-sm text-ink sm:text-display">
          Design systems, with your AI agents.
        </h2>
        <p className="max-w-[52ch] pt-5 text-lede text-ink-2">
          Start on the canvas, or hand your agent the prompt to connect it and map the codebase you already
          have.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-8">
          {getStarted}
          <CopyPromptButton />
        </div>
      </section>
    </>
  );
}
