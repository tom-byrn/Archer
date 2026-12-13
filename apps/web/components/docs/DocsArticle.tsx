"use client";

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import type { TocEntry } from "@/lib/docs";

// Markdown blocks and generated MCP examples share one copy handler.
async function copyCode(event: MouseEvent<HTMLElement>) {
  const button = (event.target as Element).closest<HTMLButtonElement>(".spec-copy");
  const code = button?.closest(".spec-code")?.querySelector("pre code");
  if (!button || !code) return;
  try {
    await navigator.clipboard.writeText(code.textContent);
    button.textContent = "Copied";
  } catch {
    button.textContent = "Copy failed";
  }
  window.setTimeout(() => { button.textContent = "Copy"; }, 1800);
}

export function DocsArticle({ toc, children }: { toc: TocEntry[]; children: ReactNode }) {
  const [active, setActive] = useState("");
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const sections = toc.map(({ id }) => document.getElementById(id)).reverse();
    const update = () => {
      const current = sections.find((s) => s && s.getBoundingClientRect().top <= 130);
      setActive(current?.id ?? "");
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [toc]);

  const links = (
    <ul>
      {toc.map(({ id, text }) => (
        <li key={id}>
          <a href={`#${id}`} aria-current={id === active ? "location" : undefined}
            onClick={() => { if (menu.current) menu.current.open = false; }}>
            {text}
          </a>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="docs-layout">
      <article className="spec min-w-0" onClick={(event) => void copyCode(event)}>{children}</article>
      {toc.length > 1 && (
        <nav className="docs-toc" aria-label="On this page">
          <details className="lg:hidden" ref={menu}>
            <summary>On this page</summary>
            {links}
          </details>
          <div className="hidden lg:block">
            <p>On this page</p>
            {links}
          </div>
        </nav>
      )}
    </div>
  );
}
