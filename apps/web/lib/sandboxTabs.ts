import { VIEW_LABELS, allViews, type ArchDoc, type ViewKind } from "@archer/lang";

export interface SandboxTab {
  /** The view's id; null for the architecture. */
  id: string | null;
  kind: ViewKind | "architecture";
  label: string;
  title: string;
}

const capital = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

/**
 * The architecture, then each of the document's views, named for its kind
 * ("Sequence", "State machine"): on the landing page what a visitor needs to
 * see is which kinds of diagram there are. Two of a kind go by their names.
 */
export function sandboxTabs(doc: ArchDoc): SandboxTab[] {
  const views = allViews(doc);
  return [
    { id: null, kind: "architecture", label: "Architecture", title: "The components and their connections" },
    ...views.map((v): SandboxTab => {
      const name = v.node.name ?? v.node.id;
      const kind = capital(VIEW_LABELS[v.kind].one);
      const alone = views.filter((x) => x.kind === v.kind).length === 1;
      return { id: v.node.id, kind: v.kind, label: alone ? kind : name, title: `${kind}: ${name}` };
    }),
  ];
}
