"use client";

import { useEffect, useState, type ReactNode } from "react";
import { bar, crow } from "./ViewDiagrams";
import { Icon, IconButton, cx } from "./ui";

const COLLAPSED_KEY = "archer.dataModelLegend.collapsed";

/**
 * The key in the corner of a data model: what each tag, mark and line end in
 * `ModelDiagram` means. Collapses to a "Key" chip, remembered per browser.
 */
export function DataModelLegend({ className }: { className?: string }) {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSED_KEY) === "1");
    } catch {
      /* default: open */
    }
  }, []);
  const toggle = (next: boolean) => {
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSED_KEY, next ? "1" : "0");
    } catch {
      /* not remembered */
    }
  };

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => toggle(false)}
        aria-expanded={false}
        title="Show what the marks in this diagram mean"
        className={cx(
          "inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 text-xs font-medium text-ink-2 shadow-md transition-colors hover:text-ink",
          className,
        )}
      >
        <Icon.Entities className="h-3.5 w-3.5" />
        Key
      </button>
    );
  }

  return (
    <section
      aria-label="Data model key"
      className={cx("w-[248px] rounded-xl border border-line bg-surface text-xs text-ink-2 shadow-md", className)}
    >
      <header className="flex items-center justify-between border-b border-line py-1 pl-3 pr-1">
        <span className="font-semibold text-ink">Key</span>
        <IconButton label="Hide key" size="sm" aria-expanded onClick={() => toggle(true)}>
          <Icon.ChevronDown />
        </IconButton>
      </header>
      <div className="flex flex-col gap-2.5 px-3 py-2.5">
        <Group title="Fields">
          <Row mark={<span className="v-pill pk">PK</span>}>Primary key: identifies each row</Row>
          <Row mark={<span className="v-pill fk">FK</span>}>Foreign key: refers to another entity</Row>
          <Row mark={<span className="v-pill uq">UQ</span>}>Unique: no two rows share it</Row>
          <Row
            mark={
              <span className="font-medium text-ink">
                name<span className="text-ink-3">?</span>
              </span>
            }
          >
            Optional: may be empty (null)
          </Row>
          <Row mark={<span className="text-ink-3">uuid</span>}>The field&apos;s type, on the right</Row>
          <Row mark={<span className="v-pill">id</span>}>The entity&apos;s id, beside its name</Row>
        </Group>
        <Group title="References">
          <Row mark={<LineEnd d={crow({ x: 1, y: 8, dir: 1 })} />}>Many: the entity with the FK</Row>
          <Row mark={<LineEnd d={bar({ x: 1, y: 8, dir: 1 })} />}>One: the entity it refers to</Row>
          <Row mark={<LineEnd d={crow({ x: 1, y: 8, dir: 1 })} lit />}>The selected entity&apos;s references</Row>
          <p className="leading-snug text-ink-3">
            A line ending at a field refers to that field; at the header, to the whole entity.
          </p>
        </Group>
      </div>
    </section>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-3">{title}</span>
      {children}
    </div>
  );
}

function Row({ mark, children }: { mark: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex w-11 shrink-0 items-center">{mark}</span>
      <span className="min-w-0 leading-snug">{children}</span>
    </div>
  );
}

/** A line end drawn as in the diagram: the end's entity is on the left. */
function LineEnd({ d, lit }: { d: string; lit?: boolean }) {
  const style = { fill: "none", stroke: lit ? "var(--accent)" : "var(--edge-strong)", strokeWidth: lit ? 2 : 1.4 };
  return (
    <svg width="40" height="16" viewBox="0 0 40 16" aria-hidden className="overflow-visible">
      <path d="M1 2 V14" style={{ ...style, stroke: "var(--line-2)", strokeWidth: 1.4 }} />
      <path d={`M1 8 H40 ${d}`} style={style} />
    </svg>
  );
}
