"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { parse } from "@archer/lang";
import { DocPreview } from "@/lib/preview";
import { LANDING_SAMPLE } from "@/lib/landingSample";
import { Icon, buttonCls } from "../ui";
import { SandboxTabs, sandboxTabs } from "./SandboxTabs";

const TABS = sandboxTabs(parse(LANDING_SAMPLE).doc);

// Same outer dimensions and header as the loaded sandbox, so nothing shifts when it arrives.
function Placeholder() {
  return (
    <div className="overflow-hidden border border-line-2 bg-surface shadow-md">
      <div className="flex h-11 items-stretch border-b border-line">
        <SandboxTabs tabs={TABS} active={null} />
        <div className="flex shrink-0 items-center gap-1 pl-1 pr-2">
          <span className={buttonCls("ghost", "sm")} aria-hidden style={{ opacity: 0.4 }}>
            <Icon.Reset className="-ml-0.5 size-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </span>
          <Link href="/language/examples" className={buttonCls("ghost", "sm")} aria-label="See more examples">
            <span className="hidden sm:inline">See more</span>
            <Icon.ArrowRight className="size-3.5" />
          </Link>
        </div>
      </div>
      <div className="grid lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="h-[440px] bg-ground p-16 sm:h-[528px]">
          <DocPreview source={LANDING_SAMPLE} />
        </div>
        <div className="h-[220px] border-t border-line bg-[var(--code-bg)] lg:h-auto lg:border-l lg:border-t-0">
          <div className="flex h-9 items-center border-b border-line px-4">
            <span className="mono text-xs text-ink-3">architecture.arch</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// React Flow stays out of the landing page's first load.
const Sandbox = dynamic(() => import("./Sandbox"), { ssr: false, loading: Placeholder });

export function SandboxLoader() {
  return <Sandbox />;
}
