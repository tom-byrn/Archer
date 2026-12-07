"use client";

import Link from "next/link";
import { newsreader } from "@/lib/fonts";
import { HEADLINE } from "@/lib/landingCopy";
import { ThemeToggle } from "../ThemeToggle";
import { buttonCls, cx } from "../ui";
import { Agents } from "./Agents";
import { ClientStrip } from "./ClientLogos";
import { Closing } from "./Closing";
import { DitherBackdrop } from "./Dither";
import { Faq } from "./Faq";
import { Features } from "./Features";
import { Hero } from "./Hero";
import { HowItWorks } from "./HowItWorks";
import { MarginGrid, Margins } from "./Margins";
import { SiteFrame, siteNavLinkCls } from "./SiteFrame";

const FOOTER_COLUMNS: { title: string; links: [label: string, href: string][] }[] = [
  {
    title: "Product",
    links: [
      ["Try the sandbox", "#sandbox"],
      ["Product", "#product"],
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
  ["Product", "#product"],
  ["How it works", "#how"],
  ["Agents", "#agents"],
  ["FAQ", "#faq"],
  ["Docs", "/language"],
];

const header = (
  <>
    <Margins band="header" />
    <Link href="/" className="flex items-center gap-2.5 rounded-sm">
      <span className="font-display text-[19px] leading-none text-ink">Archer</span>
    </Link>
    <nav className="hidden items-center gap-6 pl-4 md:flex">
      {NAV.map(([label, href]) => (
        <Link key={href} href={href} className={siteNavLinkCls}>
          {label}
        </Link>
      ))}
    </nav>
    <div className="ml-auto flex items-center gap-2">
      <ThemeToggle />
      <Link href="/sign-in" className={buttonCls("secondary")}>
        Sign in
      </Link>
      <Link href="/sign-up" className={buttonCls("primary")}>
        Get started
      </Link>
    </div>
  </>
);

const footerNav = (
  <>
    <Margins band="footer" at="top" />
    <div className="grid grid-cols-2 gap-x-10 gap-y-8 px-5 py-10 sm:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))] sm:px-10 sm:py-12">
      <div className="col-span-2 sm:col-span-1">
        <span className="font-display text-[19px] leading-none text-ink">Archer</span>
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
  </>
);

export function Landing() {
  return (
    <SiteFrame
      className={cx(newsreader.variable, "landing-page")}
      backdrop={
        <>
          <DitherBackdrop />
          <MarginGrid />
        </>
      }
      header={header}
      footerNav={footerNav}
      footerExtra={
        <div className="overflow-hidden px-5 pt-4 sm:px-10" aria-hidden>
          <div className="landing-wordmark">Archer</div>
        </div>
      }
    >
      <Hero />
      <ClientStrip />
      <HowItWorks />
      <Features />
      <Agents />
      <Faq />
      <Closing />
    </SiteFrame>
  );
}
