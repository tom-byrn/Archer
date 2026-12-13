"use client";

import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { lookupType } from "@archer/catalog";
import { displayColor, useIsDark } from "@/lib/useIsDark";
import "./sequence.css";
import { resolveColor, findComponent, type ArchDoc, type SequenceNode } from "@archer/lang";
import { HEAD_H, HEAD_W, layoutSequence, type SeqMessage } from "../lib/sequenceLayout";
import { Glyph } from "./nodes";
import { cx } from "./ui";

/**
 * A sequence drawn as a diagram: the participants' cards along the top (with
 * their own glyph, logo, icon and color), lifelines down from them, and the
 * steps in order. Lines are one SVG; cards and labels are HTML over it, so
 * they theme and wrap like the rest of the app. Click a message, note or
 * fragment to select it.
 */
export function SequenceDiagram({
  doc,
  sequence,
  selected,
  onSelect,
  warned,
  current,
  spacious,
  className,
}: {
  doc: ArchDoc;
  sequence: SequenceNode;
  /** Address key of the selected step. */
  selected: string | null;
  onSelect?: (key: string | null) => void;
  /** Steps (address keys) the validator warns about: calls with no connection. */
  warned?: ReadonlySet<string>;
  /** The message number playback is on. */
  current?: number | null;
  spacious?: boolean;
  className?: string;
}) {
  const layout = useMemo(() => layoutSequence(sequence, spacious), [sequence, spacious]);
  const dark = useIsDark();
  const root = useRef<HTMLDivElement>(null);
  const active = layout.messages.find(m => m.key === selected || m.number === current);
  const participants = layout.lifelines.map(l => {
    const component = findComponent(doc, l.path);
    const type = lookupType(component?.type);
    const color = displayColor(resolveColor(component?.color) ?? type?.color, dark);
    return { ...l, component, type, color: color ?? "var(--edge-strong)" };
  });
  const colors = new Map(participants.map(l => [l.key, l.color]));
  const colorOf = (m: SeqMessage) => warned?.has(m.key) ? "var(--warn)" : colors.get(m.to);

  // The step list and next/previous buttons can select off-screen messages.
  useEffect(() => {
    if (!spacious || selected === null) return;
    root.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.scrollIntoView({
      block: "nearest", inline: "center", behavior: "instant",
    });
  }, [selected, spacious]);

  return (
    <div
      ref={root}
      className={cx("seq-map relative select-none", spacious && "seq-roomy", className)}
      style={{ width: layout.width, height: layout.height }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onSelect?.(null);
      }}
    >
      <div className="seq-heads" style={{ height: HEAD_H }}>
        {participants.map(({ key, x, component: c, type, color }) => (
          <div
            key={key}
            className={cx("seq-head", active && [active.from, active.to].includes(key) && "seq-endpoint")}
            style={{ left: x - HEAD_W / 2, width: HEAD_W, "--lane": color } as CSSProperties}
            title={c?.name ? `${c.name} · ${key}` : key}
          >
            <span className="seq-avatar">
              <Glyph tag={c?.type} color={color} icon={c?.icon} size={19} />
            </span>
            <div className="min-w-0">
              <div className="truncate text-base font-semibold">{c?.name ?? key}</div>
              <div className={cx("truncate text-xs", c ? "text-ink-3" : "text-danger")}>
                {c ? type?.name ?? c.type ?? "Component" : "Missing component"}
              </div>
            </div>
          </div>
        ))}
      </div>
      <svg
        width={layout.width}
        height={layout.height}
        className="absolute inset-0"
        role="img"
        aria-label={`Sequence diagram: ${sequence.name ?? sequence.id}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) onSelect?.(null);
        }}
      >
        {participants.map(l => (
          <g key={l.key}>
            <line x1={l.x} x2={l.x} y1={HEAD_H} y2={layout.bottom}
              stroke="var(--line-2)" strokeDasharray="4 5" />
            <circle cx={l.x} cy={layout.bottom} r={3} fill="var(--line-2)" />
          </g>
        ))}

        {layout.frames.map((f) => {
          const on = f.key === selected;
          return (
            <g key={f.key}>
              <rect
                x={f.x}
                y={f.y}
                width={f.w}
                height={f.h}
                rx={14}
                style={{
                  fill: "color-mix(in srgb, var(--surface-2) 38%, transparent)",
                  stroke: on ? "var(--accent)" : "var(--line-2)",
                  strokeWidth: on ? 1.5 : 1,
                }}
              />
              {f.branches.slice(1).map((b) => (
                <line
                  key={b.index}
                  x1={f.x}
                  x2={f.x + f.w}
                  y1={b.y + 4}
                  y2={b.y + 4}
                  style={{ stroke: "var(--line-2)", strokeDasharray: "5 4" }}
                />
              ))}
            </g>
          );
        })}

        {layout.messages.map(m => {
          const on = active === m;
          const dir = m.x2 >= m.x1 ? 1 : -1;
          const length = Math.abs(m.x2 - m.x1);
          const path = m.self
            ? `M${m.x1} ${m.y} h25 q11 0 11 11 t-11 11 h-22`
            : `M${m.x1} ${m.y} H${m.x2 - dir * 4}`;
          return (
            <g key={m.key} className={cx("seq-route", on && "seq-active")}
              style={{ "--lane": colorOf(m) } as CSSProperties}
              onClick={() => onSelect?.(m.key)}>
              {on && !m.self && <rect x={Math.min(m.x1, m.x2) - 12} y={m.y - 51}
                width={length + 24} height={66} rx={14} fill="currentColor" opacity={0.09} />}
              <path d={path} fill="none" stroke="transparent" strokeWidth={20} />
              <path d={path} fill="none" stroke="currentColor" strokeWidth={on ? 2.5 : 1.6}
                strokeDasharray={m.arrow === "-->" ? "6 4" : undefined} />
              <circle cx={m.x1} cy={m.y} r={on ? 5 : 4} stroke="var(--ground)" strokeWidth={1.5} fill="currentColor" />
              <g transform={`translate(${m.x2} ${m.y2}) scale(${m.self ? -1 : dir} 1)`}>
                <path d="M-10 -5 L-2 0 L-10 5" fill={m.arrow === "->" ? "currentColor" : "none"}
                  stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
              </g>
            </g>
          );
        })}
      </svg>

      {layout.frames.map((f) => (
        <div key={f.key} className="pointer-events-none absolute" style={{ left: f.x, top: f.y, width: f.w }}>
          {f.branches.map((b) => (
            <button
              key={b.index}
              type="button"
              aria-pressed={f.key === selected}
              onClick={() => onSelect?.(f.key)}
              className={cx(
                "pointer-events-auto absolute left-2 flex h-6 max-w-[95%] items-center gap-2 whitespace-nowrap rounded-md border px-2 text-xs",
                b.index === 0 ? "bg-surface-3" : "bg-transparent border-transparent",
                f.key === selected ? "border-accent" : "border-line",
              )}
              style={{ top: b.y - f.y + (b.index === 0 ? 6 : 10) }}
            >
              {b.index === 0 ? (
                <span className="font-semibold text-ink">{{ alt: "If", opt: "Optional", par: "Parallel", loop: "Loop" }[f.fragment] ?? f.fragment}</span>
              ) : (
                <span className="font-semibold text-ink-2">Else</span>
              )}
              {b.guard !== undefined && <span className="truncate text-ink-2" title={b.guard}>{b.guard}</span>}
            </button>
          ))}
        </div>
      ))}

      {layout.messages.map(m => {
        const label = m.label ?? (m.arrow === "-->" ? "Reply" : m.arrow === "~>" ? "Async" : "Call");
        return (
          <button
            key={m.key}
            type="button"
            onClick={() => onSelect?.(m.key)}
            aria-pressed={active === m}
            aria-label={`Step ${m.number}, ${m.from} to ${m.to}, ${label}`}
            className="seq-message"
            style={{
              left: m.self ? m.labelX : (m.x1 + m.x2) / 2,
              top: m.self ? m.y2 + 5 : m.y - (spacious ? 10 : 4),
              transform: m.self ? "translateY(-100%)" : "translate(-50%, -100%)",
              maxWidth: m.labelWidth,
              "--lane": colorOf(m),
            } as CSSProperties}
            title={warnedTitle(warned?.has(m.key)) ?? label}
          >
            <span className="seq-number">{m.number}</span>
            <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
            {m.type && <span className="seq-protocol" title={m.type}>{m.type}</span>}
          </button>
        );
      })}

      {layout.notes.map((n) => (
        <button
          key={n.key}
          type="button"
          aria-pressed={n.key === selected}
          onClick={() => onSelect?.(n.key)}
          className={cx(
            "absolute rounded-lg border px-2.5 py-1.5 text-left text-xs leading-4 text-ink",
            n.key === selected ? "border-accent" : "border-line-2",
          )}
          style={{
            left: n.x,
            top: n.y,
            width: n.w,
            minHeight: n.h,
            background: "color-mix(in srgb, var(--warn) 10%, var(--surface))",
          }}
        >
          {n.text}
        </button>
      ))}

    </div>
  );
}

const warnedTitle = (warned: boolean | undefined) =>
  warned ? "No connection carries this call. Add one so the architecture shows it." : undefined;
