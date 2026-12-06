/**
 * Links into a document: where the reader is and what is picked out, kept in
 * the URL's hash so a copied link reopens the same place. The hash never
 * reaches the server, so prerendered pages (the sandbox, share links) stay
 * static. Pure: the editor and the share viewer read and write it through
 * `useDeepLink`, and the server builds links with `formatLink`.
 *
 *   #view=checkout            a view (absent: the architecture)
 *   #in=web                   the open component (absent: the top level)
 *   #c=web.editor             the selected component or plane
 *   #conn=<connection key>    the selected connection
 *   #c=api&trace=down         everything `api` reaches (up, down or both)
 */

export type TraceDirection = "up" | "down" | "both";

export type LinkSelection =
  | { kind: "component"; path: string }
  | { kind: "connection"; key: string };

export interface LinkState {
  /** A view's id; absent on the architecture. */
  view?: string;
  /** The component whose canvas is open; empty at the top level. */
  focus: string[];
  selected?: LinkSelection;
  /** Reach traced from the selected component; only with a component selected. */
  trace?: TraceDirection;
}

export const EMPTY_LINK: LinkState = { focus: [] };

const TRACES: readonly string[] = ["up", "down", "both"];
const segments = (path: string): string[] => path.split(".").filter((s) => s !== "");

/** Read a location hash (with or without its `#`). Anything unknown is ignored. */
export function parseLink(hash: string): LinkState {
  const params = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
  const state: LinkState = { focus: segments(params.get("in") ?? "") };
  const view = params.get("view");
  if (view) state.view = view;
  const component = segments(params.get("c") ?? "").join(".");
  const connection = params.get("conn");
  if (component) {
    state.selected = { kind: "component", path: component };
    const trace = params.get("trace");
    if (trace && TRACES.includes(trace)) state.trace = trace as TraceDirection;
  } else if (connection) {
    state.selected = { kind: "connection", key: connection };
  }
  return state;
}

/** The hash for a state, `#` included; empty for the document's front door. */
export function formatLink(state: LinkState): string {
  const params = new URLSearchParams();
  if (state.view) params.set("view", state.view);
  if (state.focus.length > 0) params.set("in", state.focus.join("."));
  if (state.selected?.kind === "component") {
    params.set("c", state.selected.path);
    if (state.trace) params.set("trace", state.trace);
  } else if (state.selected?.kind === "connection") {
    params.set("conn", state.selected.key);
  }
  const text = params.toString();
  return text === "" ? "" : `#${text}`;
}

/** A link to a component, opened on the canvas that draws it and selected there. */
export const componentLink = (path: readonly string[]): string =>
  formatLink({ focus: path.slice(0, -1), selected: { kind: "component", path: path.join(".") } });
