"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/**
 * Draws a fixed-size diagram (it sizes itself) scaled down to the width its
 * scroller has, so opening the inspector beside it doesn't cut its right side
 * off. Never scales up; below `min` it stops shrinking and the scroller
 * scrolls. The child gets the zoom, so drags can follow the pointer.
 */
export function FitWidth({
  children,
  gutter,
  min = 0.55,
}: {
  children: (zoom: number) => ReactNode;
  /** Horizontal room the scroller's content keeps around the diagram (both sides together). */
  gutter: number;
  min?: number;
}) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ room: 0, w: 0, h: 0 });

  useLayoutEffect(() => {
    const scroller = outer.current?.closest(".overflow-auto") as HTMLElement | null | undefined;
    const content = inner.current?.firstElementChild as HTMLElement | null | undefined;
    if (!scroller || !content) return;
    const measure = () =>
      setSize({ room: scroller.clientWidth - gutter, w: content.offsetWidth, h: content.offsetHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(scroller);
    ro.observe(content);
    return () => ro.disconnect();
  }, [gutter]);

  const zoom = size.w > 0 && size.room > 0 ? Math.min(1, Math.max(min, size.room / size.w)) : 1;
  return (
    <div
      ref={outer}
      className="mx-auto"
      style={size.w > 0 ? { width: size.w * zoom, height: size.h * zoom } : undefined}
    >
      <div ref={inner} className="w-max" style={zoom === 1 ? undefined : { transform: `scale(${zoom})`, transformOrigin: "0 0" }}>
        {children(zoom)}
      </div>
    </div>
  );
}
