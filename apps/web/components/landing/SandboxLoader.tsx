"use client";

import { useEffect, useState } from "react";

/** Keep editor shortcuts, panels and document URLs local to the embedded page. */
export function SandboxLoader() {
  const [src, setSrc] = useState("");
  useEffect(() => {
    const narrow = window.matchMedia("(max-width: 639px)").matches;
    setSrc(`/sandbox/acme?preview=1${narrow ? "&narrow=1" : ""}`);
  }, []);
  return (
    <div className="landing-sandbox h-[536px] sm:h-[648px]">
      {src && (
        <iframe title="Acme architecture in Archer" className="block h-full w-full border-0" src={src} />
      )}
    </div>
  );
}
