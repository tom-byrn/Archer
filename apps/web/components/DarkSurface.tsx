"use client";

import type { ReactNode } from "react";
import { ForceDark } from "@/lib/useIsDark";

/** Keep the marketing page and its embedded editor dark without changing the viewer's theme. */
export function DarkSurface({ children }: { children: ReactNode }) {
  return (
    <ForceDark.Provider value>
      <div className="dark-surface" data-theme="dark">{children}</div>
    </ForceDark.Provider>
  );
}
