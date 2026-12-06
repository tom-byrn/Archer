"use client";

import { useEffect, useRef } from "react";
import { connectionKey, findComponent, findPlane, findView, type ArchDoc } from "@archer/lang";
import { formatLink, parseLink, type LinkState } from "./deepLink";
import { reach, withHolders } from "./reach";

/**
 * A link as far as this document goes: a view it has, else the canvas of a
 * component it has, with a selection that resolves and a trace only from a
 * component. Everything else is dropped.
 */
export function resolveLink(doc: ArchDoc, link: LinkState): LinkState {
  if (link.view && findView(doc, link.view)) return { view: link.view, focus: [] };
  const out: LinkState = { focus: findComponent(doc, link.focus) ? link.focus : [] };
  const sel = link.selected;
  if (sel?.kind === "component") {
    const path = sel.path.split(".");
    if (findComponent(doc, path)) {
      out.selected = sel;
      if (link.trace) out.trace = link.trace;
    } else if (findPlane(doc, path)) out.selected = sel;
  } else if (sel?.kind === "connection" && doc.connections.some((c) => connectionKey(c) === sel.key)) {
    out.selected = sel;
  }
  return out;
}

/**
 * What a link that lands should bring into view on its canvas (paths): all
 * a trace lights, or the selected component when it's drawn there. Nothing
 * for a view or a connection.
 */
export function linkReveal(doc: ArchDoc, link: LinkState): string[] {
  const s = link.selected;
  if (link.view || s?.kind !== "component") return [];
  if (link.trace) return [...withHolders(reach(doc, s.path, link.trace).components)];
  return s.path.split(".").slice(0, -1).join(".") === link.focus.join(".") ? [s.path] : [];
}

/** The address of `hash` on this page: the URL to copy for "Copy link to here". */
export const linkTo = (hash: string): string =>
  typeof window === "undefined" ? hash : `${window.location.origin}${window.location.pathname}${hash}`;

/**
 * Keep where the reader is in the URL's hash, for the editor and the share
 * viewer. On mount and on `hashchange` the hash is read and `apply` gets it,
 * resolved against `doc`; as `here` changes the hash is rewritten in place
 * (`history.replaceState`: no history entries, no scroll jump). Returns the
 * hash for `here`, `#` included.
 */
export function useDeepLink(doc: ArchDoc, here: LinkState, apply: (link: LinkState) => void): string {
  const hash = formatLink(here);
  const latest = useRef({ doc, apply });
  latest.current = { doc, apply };

  useEffect(() => {
    const read = () => latest.current.apply(resolveLink(latest.current.doc, parseLink(window.location.hash)));
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  // The first render is still the document's front door, from before the
  // link was applied: writing it would clear the hash. So only a change is
  // written, the applied link first.
  const shown = useRef<string | null>(null);
  useEffect(() => {
    if (shown.current === null || shown.current === hash) {
      shown.current = hash;
      return;
    }
    shown.current = hash;
    const { pathname, search } = window.location;
    window.history.replaceState(window.history.state, "", `${pathname}${search}${hash}`);
  }, [hash]);

  return hash;
}
