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
        <g key={y} transform={`translate(0 ${-y - 7})`}>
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
        <g key={y} transform={`translate(0 ${-y - 6})`}>
          <path d="M-44-20V0a44 21 0 0 0 88 0V-20" fill="var(--surface)" />
          <path d="M-44-20V0a44 21 0 0 0 88 0V-20" fill="url(#db-wall)" />
          <ellipse rx="44" ry="21" cy="-20" fill="var(--surface-2)" />
          <ellipse rx="44" ry="21" cy="-20" fill="currentColor" fillOpacity=".21" />
          <circle cx="26" cy="7" r="2.1" fill="currentColor" />
        </g>
      ))}
      <ellipse rx="33" ry="15" cy="-76" opacity=".5" fill="none" />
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

const services = [
  { x: 116, y: 212, name: "Web app", icon: <BrowserWindow /> },
  { x: 524, y: 212, name: "Postgres", icon: <Database /> },
  { x: 320, y: 314, name: "API", icon: <Server /> },
];

export function SystemMap({ step }: { step: number }) {
  return (
    <svg viewBox="0 0 640 444" className="system-map w-full" aria-hidden data-step={step}>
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
      <g fill="none">
        <path d="M116 212 320 110 524 212M320 110V314" stroke="var(--edge)" strokeWidth="1.5" strokeDasharray="4 6" />
        {["M320 110 116 212", "M320 110 524 212", "M320 110V314", "M116 212 320 314", "M320 314 524 212"].map((d, i) => (
          <g key={d} className={i < 3 ? "map-scan" : "map-checkout"} stroke="var(--viz-1)" strokeLinecap="round">
            <path d={d} strokeWidth="2" opacity=".65" />
            <path d={d} pathLength="100" strokeWidth="5" className="map-packet" style={{ animationDelay: i === 4 ? "1.1s" : "0s" }} />
          </g>
        ))}
      </g>
      <g transform="translate(320 110)" color="var(--ink-2)">
        <Platform />
        <g className="map-chip">
          <path d="M-63-22 0-54 63-22V-8L0 24-63-8Z" stroke="var(--ink)" strokeLinejoin="round" fill="var(--surface-3)" />
          <path d="M-63-22 0-54 63-22 0 10Z" fill="var(--ink)" />
          <path d={ARCHER_MARK} transform="matrix(.43 .215 -.43 .215 0 -45)" fill="var(--bg)" />
        </g>
      </g>
      {services.map(({ x, y, name, icon }) => (
        <g key={name} data-service={name} transform={`translate(${x} ${y})`}>
          <g className="map-service">
            <Platform />
            <g className="map-hardware">{icon}</g>
          </g>
          <text y="84" textAnchor="middle" fill="var(--ink-2)" fontSize="19" fontWeight="550">{name}</text>
        </g>
      ))}
    </svg>
  );
}
