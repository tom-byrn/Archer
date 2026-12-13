"use client";

import Link from "next/link";
import { Icon } from "../ui";
import "./docs.css";

const PAGES = {
  reference: { href: "/language", label: "Language reference", icon: Icon.Code },
  examples: { href: "/language/examples", label: "Examples", icon: Icon.Diagram },
  mcp: { href: "/docs/mcp", label: "MCP server", icon: Icon.Plug },
  cli: { href: "/docs/cli", label: "CLI", icon: Icon.Terminal },
};

export function DocsNav({ active, titleId }: { active: keyof typeof PAGES; titleId?: string }) {
  const Mark = PAGES[active].icon;
  return (
    <>
      <nav className="docs-tabs" aria-label="Documentation">
        {Object.entries(PAGES).map(([key, { label, href, icon: Glyph }]) => (
          <Link key={key} href={href} aria-current={key === active ? "page" : undefined}>
            <Glyph className="size-4" /> {label}
          </Link>
        ))}
      </nav>
      <div className="docs-banner">
        <div>
          <p>Documentation</p>
          <h1 id={titleId}>{PAGES[active].label}</h1>
        </div>
        <svg aria-hidden viewBox="0 0 360 148" className="docs-drawing" fill="none" stroke="currentColor">
          <path d="M0 74H148M212 74H360M24 24H95Q107 24 107 36V47Q107 59 119 59H148M212 89H241Q253 89 253 101V112Q253 124 265 124H360" />
          <path strokeDasharray="4 5" d="M24 124H95Q107 124 107 112V101Q107 89 119 89H148M212 59H241Q253 59 253 47V36Q253 24 265 24H360" />
          <g fill="var(--surface)" strokeWidth="1.5">
            <rect x="44" y="12" width="30" height="24" rx="5" />
            <path d="M44 20H74M49 16H52" />
            <path d="M286 66V83C286 91 314 91 314 83V66" />
            <ellipse cx="300" cy="66" rx="14" ry="6" />
            <circle cx="60" cy="124" r="6" />
            <circle cx="300" cy="24" r="6" />
          </g>
          <g stroke="var(--docs-blue)">
            <rect x="148" y="42" width="64" height="64" rx="15" fill="var(--surface)" />
            <rect x="152" y="46" width="56" height="56" rx="12" fill="currentColor" opacity=".12" />
            <g transform="translate(163 57)" color="var(--docs-blue)" fontSize="34"><Mark /></g>
            <path d="M77 74H90M271 124H284" strokeWidth="4" strokeLinecap="round" />
          </g>
        </svg>
      </div>
    </>
  );
}
