"use client";

/**
 * Thumbnail of an Archer document: the same SVG the share embed serves
 * (`lib/svg.ts`), rendered in the browser and shown as an <img>. No network,
 * no stored images — it is derived from the source on every change. Draws
 * product logos under a LogoProvider (the dashboard), glyphs elsewhere.
 */

import { useContext, useMemo, useSyncExternalStore } from "react";
import { LogoContext } from "@/components/logos";
import type { renderArchSvg } from "@/lib/svg";
import { useIsDark } from "@/lib/useIsDark";

// The renderer (the language, layout and every icon's artwork) is a chunk of
// its own, fetched as soon as this module loads on the client so it arrives
// alongside the page's data instead of blocking first paint.
type Render = typeof renderArchSvg;
let render: Render | undefined;
let loading: Promise<void> | undefined;
const listeners = new Set<() => void>();
const load = () =>
  (loading ??= import("@/lib/svg").then(
    (m) => {
      render = m.renderArchSvg;
      for (const l of listeners) l();
    },
    // Offline or a stale deploy: keep the placeholder, and try again on the next mount.
    () => {
      loading = undefined;
    },
  ));
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  void load();
  return () => {
    listeners.delete(notify);
  };
};
if (typeof window !== "undefined") void load();

export function DocPreview({
  source,
  className,
}: {
  source: string;
  className?: string;
}) {
  const isDark = useIsDark();
  const logos = useContext(LogoContext);
  // The theme is only known on the client; wait for it (and the renderer)
  // through hydration rather than flash light. A preview mounted later (a dashboard card that
  // arrives with its data) knows it already, and draws with its card.
  const renderSvg = useSyncExternalStore(subscribe, () => render, () => undefined);

  const src = useMemo(() => {
    if (!renderSvg) return null;
    const svg = renderSvg(source, {
      theme: isDark ? "dark" : "light",
      showTitle: false,
      background: false,
      logos,
    });
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }, [source, isDark, renderSvg, logos]);

  if (!src) return <div className={className} aria-hidden style={{ width: "100%", height: "100%" }} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- inline SVG data URI; next/image has nothing to optimise
    <img
      src={src}
      alt=""
      aria-hidden
      draggable={false}
      className={className}
      style={{ display: "block", width: "100%", height: "100%", objectFit: "contain" }}
    />
  );
}
