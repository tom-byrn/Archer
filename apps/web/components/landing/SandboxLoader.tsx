"use client";

import dynamic from "next/dynamic";
import { DocPreview } from "@/lib/preview";
import { LANDING_SAMPLE, LANDING_TABS } from "@/lib/landingSample";
import { SandboxHeader } from "./SandboxTabs";

// Same outer dimensions and header as the loaded sandbox, so nothing shifts when it arrives.
function Placeholder() {
  return (
    <div className="landing-sandbox">
      <SandboxHeader tabs={LANDING_TABS} active={null} />
      <div className="landing-stage">
        <div className="hidden border-r border-line lg:block" />
        <div className="h-[420px] bg-ground p-12 sm:h-[528px]">
          <DocPreview source={LANDING_SAMPLE} />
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
