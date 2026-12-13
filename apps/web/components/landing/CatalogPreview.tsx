"use client";

import { useState } from "react";
import { CATALOG, lookupType } from "@archer/catalog";
import { Icon, IconButton } from "../ui";
import { TypeTile } from "./illustrations";

const featured = [
  "vercel.nextjs", "supabase.postgres", "stripe", "github", "redis", "anthropic", "kubernetes", "grafana",
  "mongodb", "convex", "vercel", "clerk", "kafka", "mistral", "sentry", "snowflake",
];
const entries = [
  ...featured.flatMap(tag => lookupType(tag) ?? []),
  ...CATALOG.filter(entry => !featured.includes(entry.tag)),
];
const groups = [
  { label: "All", namespaces: [] },
  { label: "AI", namespaces: ["ai", "ai_platforms"] },
  { label: "Cloud", namespaces: ["aws", "azure", "gcp", "vercel"] },
  { label: "Data", namespaces: ["databases", "data", "storage"] },
  { label: "Network", namespaces: ["network", "messaging"] },
];
const PAGE_SIZE = 16;

export function CatalogPreview() {
  const [group, setGroup] = useState(groups[0]!);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const matches = entries.filter(({ namespace, name, tag }) =>
    (!group.namespaces.length || group.namespaces.includes(namespace)) &&
    `${tag} ${name}`.toLowerCase().includes(query.trim().toLowerCase()));
  const start = page * PAGE_SIZE;
  const end = Math.min(start + PAGE_SIZE, matches.length);
  return (
    <div className="mt-10 overflow-clip rounded-2xl border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4">
        <div role="group" aria-label="Component categories" className="flex flex-wrap gap-1">
          {groups.map(g => (
            <button type="button" key={g.label} aria-pressed={g === group}
              className="rounded-lg px-2 py-1.5 text-sm font-medium text-ink-2 hover:bg-surface-2 aria-pressed:bg-surface-3 aria-pressed:text-ink sm:px-4 sm:text-base"
              onClick={() => { setGroup(g); setPage(0); }}>{g.label}</button>
          ))}
        </div>
        <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-bg px-3 text-ink-3 focus-within:border-line-2 max-sm:w-full">
          <Icon.Search />
          <input type="search" aria-label="Search component types" placeholder="Search components" value={query}
            className="min-w-0 flex-1 text-ink placeholder:text-ink-3 focus-visible:shadow-none"
            onChange={e => { setQuery(e.target.value); setPage(0); }} />
        </label>
      </div>
      <ul className="landing-catalog landing-panel grid min-h-[222px] grid-cols-4 content-start gap-2 p-3 sm:grid-cols-8 sm:p-5">
        {matches.slice(start, end).map(({ tag, name }) => (
          <li key={tag} title={name} className="landing-view flex min-h-21 flex-col items-center justify-center gap-2 rounded-lg border border-line bg-surface px-1 py-2 text-center text-xs leading-tight break-words text-ink-2 sm:text-sm">
            <TypeTile tag={tag} />
            <span className="max-w-full [overflow-wrap:anywhere]">{name}</span>
          </li>
        ))}
        {!matches.length && <li className="col-span-full self-center py-16 text-center text-lg text-ink-2">No matches. Try another category or search term.</li>}
      </ul>
      <div className="flex items-center justify-between border-t border-line px-5 py-2 text-ink-2">
        <span aria-live="polite">{matches.length ? `${start + 1}–${end} of ${matches.length}` : "0"} components</span>
        <div className="flex gap-2">
          <IconButton label="Previous components" onClick={() => setPage(page - 1)} disabled={!page}><Icon.ChevronLeft /></IconButton>
          <IconButton label="Next components" onClick={() => setPage(page + 1)} disabled={end === matches.length}><Icon.ChevronRight /></IconButton>
        </div>
      </div>
      <p className="border-t border-line px-5 py-3 text-xs text-ink-3">
        Logos belong to their respective owners. AWS Architecture Icons © Amazon Web Services,{" "}
        <a className="underline underline-offset-2" href="https://creativecommons.org/licenses/by-nd/2.0/">CC BY-ND 2.0</a>.
      </p>
    </div>
  );
}
