import { GitHubMark, Icon } from "../ui";
import { ClientMark } from "./ClientLogos";
import { TypeTile } from "./illustrations";
import { ARCHER_MARK } from "@/lib/archerMark";

/** A cutaway of the checkout path, with each service on the same 2:1 grid. */
function Platform() {
  return (
    <g stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round">
      <path d="M-89 6 0 51 89 6 0-39Z" fill="currentColor" opacity=".12" transform="translate(0 7)" />
      <path d="M-88 0 0 44 88 0V8L0 52-88 8Z" fill="var(--surface-2)" />
      <path d="M0 44V52L88 8V0Z" fill="currentColor" fillOpacity=".18" />
      <path d="M-88 0 0 44 88 0 0-44Z" fill="var(--ground)" />
      <path d="M-78 0 0 39 78 0 0-39Z" fill="currentColor" fillOpacity=".08" strokeOpacity=".4" />
    </g>
  );
}

function Server() {
  return (
    <g stroke="currentColor" strokeLinejoin="round" strokeWidth="1.5">
      {[0, 23, 46].map(y => (
        <g key={y} className="rack" transform={`translate(0 ${-y - 7})`}>
          <path d="M-59 0V-18L0-48 59-18V0L0 30Z" fill="var(--surface)" />
          <path d="M-59-18 0-48 59-18 0 12Z" fill="currentColor" fillOpacity=".25" />
          <path d="M0 30V12L59-18V0Z" fill="currentColor" fillOpacity=".13" />
          <g transform="matrix(1 .5 0 1 -59 -18)" fill="currentColor" stroke="none">
            {Array.from({ length: 10 }, (_, i) => <rect key={i} x={6 + i * 3} y="5" width="1.5" height="8" rx=".75" />)}
            <circle cx="45" cy="9" r="2" /><circle cx="52" cy="9" r="2" />
          </g>
          <path d="M10 15 34 3" strokeOpacity=".65" />
        </g>
      ))}
    </g>
  );
}

function Database() {
  return (
    <g stroke="currentColor" strokeWidth="1.5">
      {[0, 25, 50].map(y => (
        <g key={y} className="disk" transform={`translate(0 ${-y - 6})`}>
          <path d="M-44-20V0a44 21 0 0 0 88 0V-20" fill="var(--surface)" />
          <path d="M-44-20V0a44 21 0 0 0 88 0V-20" fill="url(#db-wall)" />
          <ellipse rx="44" ry="21" cy="-20" fill="var(--surface-2)" />
          <ellipse rx="44" ry="21" cy="-20" fill="currentColor" fillOpacity=".21" />
          {y === 50 && <ellipse rx="33" ry="15" cy="-20" opacity=".5" fill="none" />}
          <circle cx="26" cy="7" r="2.1" fill="currentColor" />
        </g>
      ))}
    </g>
  );
}

function BrowserWindow() {
  return (
    <g transform="matrix(1 .5 0 1 -52 -114)" stroke="currentColor" strokeWidth="1.5">
      <rect x="7" y="-7" width="104" height="88" rx="6" fill="var(--surface-3)" />
      <rect width="104" height="88" rx="6" fill="var(--surface)" />
      <path d="M0 18H104" />
      <g fill="currentColor" stroke="none">
        {[9, 16, 23].map(x => <circle key={x} cx={x} cy="9" r="2" />)}
        <rect x="10" y="28" width="84" height="24" rx="3" opacity=".23" />
        <rect x="10" y="60" width="46" height="4" rx="2" />
        <rect x="10" y="69" width="65" height="4" rx="2" opacity=".45" />
      </g>
    </g>
  );
}

// The agent ports and traces share coordinates on the 640 × 444 drawing.
const clients = [
  { name: "Claude Code", x: 118, y: 121 },
  { name: "Cursor", x: 522, y: 121 },
  { name: "Codex", x: 118, y: 323 },
  { name: "OpenCode", x: 522, y: 323 },
] as const;

function Review() {
  return (
    <div className="map-review">
      <div className="flex items-center gap-[1.4cqw] border-b border-line pb-[2.4cqw]">
        <GitHubMark className="size-[3.6cqw]" /> acme/store
        <span className="ml-auto text-ink-3">#43</span>
      </div>
      <div className="flex items-center gap-[1.4cqw] pt-[3cqw] text-[3.5cqw] font-semibold">
        <TypeTile tag="vercel.functions" /> Checkout API
      </div>
      <div className="flex items-center gap-[1cqw] py-[2cqw] text-ink-2">
        <Icon.File /> services/checkout
      </div>
      <div className="review-row">
        <TypeTile tag="supabase.postgres" /> Postgres
        <span className="ml-auto text-ink-3">Existing</span>
      </div>
      <div className="review-row">
        <TypeTile tag="stripe" /> Billing
        <span className="ml-auto flex items-center gap-[.5cqw] text-viz-1"><Icon.Plus /> Added</span>
      </div>
    </div>
  );
}

export function SystemMap({ step }: { step: number }) {
  return (
    <div className="system-map relative" aria-hidden data-step={step}>
      <svg viewBox="0 0 640 444" className="block w-full">
        <defs>
          <pattern id="map-grid" width="64" height="32" patternUnits="userSpaceOnUse" y="10">
            <path d="M0 0 64 32M0 32 64 0" fill="none" stroke="var(--edge)" strokeWidth=".8" opacity=".32" />
          </pattern>
          <radialGradient id="grid-fade">
            <stop offset=".48" stopColor="white" /><stop offset="1" stopColor="white" stopOpacity="0" />
          </radialGradient>
          <mask id="grid-edges"><ellipse cx="320" cy="222" rx="390" ry="220" fill="url(#grid-fade)" /></mask>
          <linearGradient id="db-wall">
            <stop stopColor="currentColor" stopOpacity=".4" />
            <stop offset=".4" stopColor="currentColor" stopOpacity=".06" />
            <stop offset="1" stopColor="currentColor" stopOpacity=".28" />
          </linearGradient>
        </defs>
        <rect width="640" height="444" fill="url(#map-grid)" mask="url(#grid-edges)" />
        <g className="agent-wires" fill="none">
          <ellipse cx="320" cy="222" rx="157" ry="79" stroke="var(--edge)" strokeDasharray="3 7" />
          {clients.map(({ name, x, y }) => (
            <g key={name} stroke="var(--viz-1)" strokeLinecap="round">
              <path d={`M${x} ${y}L320 222`} pathLength="100" strokeWidth="2" opacity=".65" />
              <path d={`M${x} ${y}L320 222`} pathLength="100" strokeWidth="5" className="map-packet" />
            </g>
          ))}
        </g>
        <g className="checkout-wires" fill="none">
          <path d="M116 212 320 110 524 212M320 110V314" stroke="var(--edge)" strokeWidth="1.5" strokeDasharray="4 6" />
          <path d="M116 212 320 314 524 212" pathLength="100" stroke="var(--viz-1)" strokeWidth="2" />
          <path d="M116 212 320 314 524 212" pathLength="100" stroke="var(--viz-1)" strokeWidth="6" strokeLinecap="round" className="map-packet" />
        </g>
        <g className="map-archer" color="var(--ink-2)">
          <Platform />
          <g className="map-chip">
            <path d="M-63-22 0-54 63-22V-8L0 24-63-8Z" stroke="var(--ink)" strokeLinejoin="round" fill="var(--surface-3)" />
            <path d="M-63-22 0-54 63-22 0 10Z" fill="var(--ink)" />
            <path d={ARCHER_MARK} transform="matrix(.43 .215 -.43 .215 0 -45)" fill="var(--bg)" />
          </g>
        </g>
        <g transform="translate(116 212)" color="var(--ink-2)">
          <g className="map-web"><Platform /><BrowserWindow /></g>
        </g>
        <g transform="translate(524 212)" color="var(--map-cyan)">
          <g className="map-db"><Platform /><Database /></g>
        </g>
        <g className="map-api">
          <Platform />
          <path className="rack-guides" d="M-59 0V-116M59 0V-116M0 30V-86" stroke="currentColor" strokeDasharray="2 4" />
          <Server />
        </g>
        {step === 2 && (
          <g stroke="var(--warn)" fill="var(--surface)" strokeWidth="2">
            <path className="review-leader" d="M210 160H298" pathLength="100" />
            <circle cx="210" cy="160" r="5" />
          </g>
        )}
      </svg>
      {step === 0 && clients.map(({ name, x, y }) => (
        <div className="map-client" key={name} style={{ left: `${x / 6.4}%`, top: `${y / 4.44}%` }}>
          <ClientMark name={name} /> {name}
        </div>
      ))}
      {step === 1 && (
        <>
          <div className="map-label" style={{ left: "18%", top: "66%" }}><TypeTile tag="vercel.nextjs" /> Web app</div>
          <div className="map-label" style={{ left: "82%", top: "66%" }}><TypeTile tag="supabase.postgres" /> Postgres</div>
          <div className="map-label" style={{ left: "50%", top: "90%" }}><TypeTile tag="vercel.functions" /> API</div>
        </>
      )}
      {step === 2 && <Review />}
    </div>
  );
}
