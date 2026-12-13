import { ArcherMark } from "../ArcherLogo";
import { CopyPromptButton } from "./AgentPrompt";
import { GlyphCarousel } from "./GlyphCarousel";
import { getStarted } from "./Hero";

/** Two overlapping banks of contour lines, with the centre clear for the prompt. */
function Contours() {
  return (
    <svg aria-hidden className="landing-contours" fill="none" viewBox="0 0 1440 500" preserveAspectRatio="none">
      {[0, 1].map(side => (
        <g key={side} transform={side ? "translate(1440 0) scale(-1 1)" : undefined}>
          {Array.from({ length: 44 }, (_, i) => {
            const y = 110 + i * 7 + side * 55;
            const peak = 62 + i * 10 - side * 26;
            return (
              <path key={i} stroke={i % 9 === 0 ? "var(--viz-1)" : "currentColor"}
                opacity={i % 9 === 0 ? .68 : .34}
                d={`M-20 ${y} C${135 - i * 3} ${peak + 100} ${150 + i * 4} ${peak - 130} ${235 + i * 3} ${peak + 75} S${420 + i * 3} ${490 - i * 3} 730 ${530 + i * 2}`} />
            );
          })}
        </g>
      ))}
    </svg>
  );
}

/** The band of catalog glyphs, then the closing call to action. */
export function Closing() {
  return (
    <>
      <div className="landing-joints h-24 border-b border-line sm:h-28">
        <GlyphCarousel />
      </div>
      <section id="closing" className="relative isolate flex flex-col items-center overflow-clip px-5 py-20 text-center sm:px-10 sm:py-28">
        <Contours />
        <div className="mb-6 grid size-16 place-items-center rounded-2xl bg-ink text-bg">
          <ArcherMark size={42} />
        </div>
        <h2 className="landing-headline max-w-[16ch] text-display-sm text-ink sm:text-display">
          Map your first system.
        </h2>
        <p className="max-w-[52ch] pt-5 text-lede text-ink-2">
          Start on the canvas, or hand your agent the prompt to connect it and map the codebase you already
          have.
        </p>
        <div className="landing-actions flex flex-wrap justify-center gap-3 pt-8">
          {getStarted}
          <CopyPromptButton />
        </div>
      </section>
    </>
  );
}
