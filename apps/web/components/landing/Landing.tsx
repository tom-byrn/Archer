"use client";

import { LogoProvider } from "../logos";
import { ArcherLogo } from "@/components/ArcherLogo";
import Link from "next/link";
import { HEADLINE } from "@/lib/landingCopy";
import { DarkSurface } from "../DarkSurface";
import { buttonCls } from "../ui";
import { Agents } from "./Agents";
import { ClientStrip } from "./ClientLogos";
import { Closing } from "./Closing";
import { Faq } from "./Faq";
import { Features } from "./Features";
import { Hero } from "./Hero";
import { HowItWorks } from "./HowItWorks";
import { SiteFrame, siteNavLinkCls } from "./SiteFrame";

const FOOTER_COLUMNS: { title: string; links: [label: string, href: string][] }[] = [
  {
    title: "Product",
    links: [
      ["Explore the canvas", "#sandbox"],
      ["Product", "#product"],
      ["Flows", "#flows"],
      ["How it works", "#how"],
      ["FAQ", "#faq"],
    ],
  },
  {
    title: "Docs",
    links: [
      ["Language reference", "/language"],
      ["MCP server", "/docs/mcp"],
      ["CLI", "/docs/cli"],
    ],
  },
  {
    title: "Account",
    links: [
      ["Sign in", "/sign-in"],
      ["Create an account", "/sign-up"],
    ],
  },
];

const NAV: [label: string, href: string][] = [
  ["Canvas", "#sandbox"],
  ["Product", "#product"],
  ["How it works", "#how"],
  ["Agents", "#agents"],
  ["FAQ", "#faq"],
  ["Docs", "/language"],
];

const header = (
  <>
    <Link href="/" className="flex items-center gap-2.5 rounded-sm">
      <ArcherLogo className="text-[22px]" />
    </Link>
    <nav className="hidden items-center gap-5 pl-3 md:flex lg:gap-7 lg:pl-5">
      {NAV.map(([label, href]) => (
        <Link key={href} href={href} className={siteNavLinkCls}>
          {label}
        </Link>
      ))}
    </nav>
    <div className="ml-auto flex items-center gap-2">
      <Link href="/sign-in" className={buttonCls("ghost")}>
        Sign in
      </Link>
      <Link href="/sign-up" className={buttonCls("primary")}>
        Get started
      </Link>
    </div>
  </>
);

const footerNav = (
  <div className="grid grid-cols-2 gap-x-10 gap-y-8 px-5 py-10 sm:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))] sm:px-10 sm:py-12">
    <div className="col-span-2 sm:col-span-1">
      <ArcherLogo className="text-[22px]" />
      <p className="max-w-[30ch] pt-3 text-base text-ink-3">{HEADLINE}</p>
    </div>
    {FOOTER_COLUMNS.map((column) => (
      <nav key={column.title} aria-label={column.title}>
        <p className="text-sm font-medium text-ink-3">{column.title}</p>
        <ul className="flex flex-col gap-2.5 pt-3">
          {column.links.map(([label, href]) => (
            <li key={href}>
              <Link href={href} className={siteNavLinkCls}>
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    ))}
  </div>
);

export function Landing() {
  return (
    <DarkSurface>
      <LogoProvider>
        <SiteFrame
          className="landing-page arch-editor"
          header={header}
          footerNav={footerNav}
        >
          <Hero />
          <ClientStrip />
          <HowItWorks />
          <Features />
          <Agents />
          <Faq />
          <Closing />
        </SiteFrame>
      </LogoProvider>
    </DarkSurface>
  );
}
